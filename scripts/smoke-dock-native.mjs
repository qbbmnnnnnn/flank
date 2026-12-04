// Native smoke test for the Dock, driven over the WebView2 DevTools protocol.
//
// Prerequisite (see AGENTS.md): a second instance built from its own
// CARGO_TARGET_DIR with a TAURI_CONFIG identifier override, launched with
//   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333
//   WEBVIEW2_USER_DATA_FOLDER=<isolated temporary directory>
//   flank.exe
//
//   node scripts/smoke-dock-native.mjs --port 9333 --pid <flank.exe pid> [--out <dir>] [--reload-only]
//   node scripts/smoke-dock-native.mjs --port 9333 --startup-only
//
// The script seeds a few notes in the smoke instance's own database, then runs
// a hover sweep and a burst of rapid clicks while a PowerShell sampler records
// both windows' native region, visibility, style bits and DWM border colour
// frame by frame. The report answers three questions:
//   - does the region follow the final state (no stuck full-window panel)?
//   - how often does the region change during a hover (per-frame chase = lag)?
//   - does any frame show caption/border styles or a non-DWM_NONE border (ghost)?
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const args = Object.fromEntries(process.argv.slice(2).map((argument, index, all) => (argument.startsWith("--") ? [argument.slice(2), all[index + 1]] : null)).filter(Boolean));
const port = Number(args.port ?? 9333);
const pid = Number(args.pid);
const startupOnly = process.argv.includes("--startup-only");
const reloadOnly = process.argv.includes("--reload-only");
const out = resolve(args.out ?? join(process.env.TEMP ?? process.env.TEMP ?? ".", "opencode", `flank-dock-smoke-${Date.now()}`));
if (!pid && !startupOnly) {
  console.error("Usage: node scripts/smoke-dock-native.mjs --port <cdp port> [--pid <flank.exe pid> | --startup-only] [--out dir]");
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
const check = (condition, message) => {
  console.log(`  ${condition ? "ok   " : "FAIL "} ${message}`);
  if (!condition) failures.push(message);
};

/** A DevTools session to one webview. */
async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const logs = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.consoleAPICalled' && ['warning', 'error'].includes(message.params.type)) {
      logs.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
    }
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const requestId = ++id;
      pending.set(requestId, { resolve, reject });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
  return {
    send,
    logs,
    async evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    close: () => socket.close(),
  };
}

async function targets() {
  const response = await fetch(`http://127.0.0.1:${port}/json`);
  return response.json();
}

async function waitFor(description, probe, timeout = 15000) {
  const until = Date.now() + timeout;
  let lastError;
  while (Date.now() < until) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(120);
  }
  throw new Error(`timed out waiting for ${description}${lastError ? ` (${lastError.message})` : ""}`);
}

async function main() {
  console.log(`Connecting to the smoke instance on port ${port} ...`);
  const list = await waitFor("the Flank webviews", async () => {
    const all = await targets();
    const dock = all.find((target) => new URL(target.url).hash === "#/dock");
    const panel = all.find((target) => new URL(target.url).hash === "#/dock-panel");
    const mainWindow = dock && all.find((target) => {
      const url = new URL(target.url);
      return target.type === "page" && url.origin === new URL(dock.url).origin && url.pathname === "/" && url.hash === "#/";
    });
    return dock && panel && mainWindow && { dock, panel, mainWindow };
  });
  const dock = await connect(list.dock.webSocketDebuggerUrl);
  const panel = await connect(list.panel.webSocketDebuggerUrl);
  const mainWindow = await connect(list.mainWindow.webSocketDebuggerUrl);
  const isVisible = (session) => session.evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:window|is_visible')`);
  await waitFor("the Flank frontends to mount", async () =>
    await dock.evaluate(`!!document.querySelector('.note-list .note-tab')`) &&
    await mainWindow.evaluate(`!!document.querySelector('.library-app')`) &&
    await panel.evaluate(`!!document.querySelector('.dock-panel-window')`));
  check(await isVisible(dock), "Dock is visible at startup with default settings");
  check(!(await isVisible(mainWindow)), "main window stays hidden after frontend startup");
  check(!(await isVisible(panel)), "note panel stays hidden until requested");
  if (startupOnly && !failures.length) {
    await dock.evaluate(`document.querySelector('[data-control="settings"]').click()`);
    await waitFor("the Dock settings button to open the main window", () => isVisible(mainWindow));
    check(true, "Dock settings button opens the main window on request");
    await mainWindow.evaluate(`window.__TAURI_INTERNALS__.invoke('close_main_window')`);
    check(!(await isVisible(mainWindow)), "closing the main window returns it to the background");
  }
  if (reloadOnly && !failures.length) {
    await dock.evaluate(`window.__dockSmokeBeforeReload = true`);
    const menuTarget = await waitFor("Dock menu webview", async () => (await targets()).find((target) => new URL(target.url).hash === "#/dock-menu"));
    const menu = await connect(menuTarget.webSocketDebuggerUrl);
    await Promise.all([dock, panel, menu].map((session) => session.send('Runtime.enable')));
    const openMenu = async (selector) => {
      await dock.evaluate(`(() => {
        const target = document.querySelector(${JSON.stringify(selector)});
        const rect = target.getBoundingClientRect();
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: Math.max(4, Math.min(innerWidth - 4, rect.left + rect.width / 2)), clientY: rect.top + rect.height / 2 }));
      })()`);
      await waitFor("the Dock menu to appear and focus its container", async () =>
        await isVisible(menu) && await menu.evaluate(`document.hasFocus() && document.activeElement?.matches('[role=menu]')`));
    };
    const selectCreate = async (selector) => {
      await openMenu(selector);
      await menu.evaluate(`document.querySelector('[data-action="create-note"]').click()`);
      await waitFor('the new-note editor to show and receive title focus', async () =>
        !(await isVisible(menu)) && await isVisible(panel) && await panel.evaluate(`document.hasFocus() && document.activeElement?.matches('.editor-title')`));
    };
    await selectCreate('.note-tab');
    check(true, 'the first menu action opens the focused new-note editor');
    const draft = `Reload ${Date.now()}`;
    await panel.evaluate(`(() => { const el = document.querySelector('.editor-title'); el.value = ${JSON.stringify(draft)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const selectReload = async (selector) => {
      await openMenu(selector);
      check(await menu.evaluate(`(() => {
        const el = document.querySelector('.note-context-menu');
        const items = [...el.querySelectorAll('[role=menuitem]')];
        return items.map(item => item.dataset.action).join(',') === 'create-note,reload' &&
          items.every(item => {
            const icon = getComputedStyle(item.querySelector('svg'));
            return icon.width === '20px' && icon.height === '20px' && icon.strokeWidth === '1.8px' &&
              getComputedStyle(item).fontSize === '15px' && item.getBoundingClientRect().height >= 39;
          }) && getComputedStyle(el).borderRadius === '14px' && getComputedStyle(el).boxShadow === 'none';
      })()`), "Dock popup has two ordered actions, 20px icons and no shadow");
      await menu.evaluate(`document.querySelector('[data-action="reload"]').click()`);
      try {
        await waitFor("the Dock WebView to reload and fade in", async () =>
          await dock.evaluate(`!window.__dockSmokeBeforeReload && !!document.querySelector('.note-tab') && !document.querySelector('.dock-window.reload-reveal')`) && await isVisible(dock));
      } catch (error) {
        console.error('Reload state:', await dock.evaluate(`({ old: !!window.__dockSmokeBeforeReload, classes: document.querySelector('.dock-window')?.className, opacity: document.querySelector('.dock-window')?.style.opacity, marker: sessionStorage.getItem('flank:dock-reload') })`), { dockVisible: await isVisible(dock), menuVisible: await isVisible(menu), logs: [...dock.logs, ...panel.logs, ...menu.logs] });
        throw error;
      }
    };
    const watchFade = `(() => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const sample = () => {
        const rail = document.querySelector('.dock-window');
        if (rail) {
          const opacity = Number(getComputedStyle(rail).opacity);
          if (opacity > 0 && opacity < 1) {
            const phase = window.__dockSmokeBeforeReload ? 'out' : 'in';
            sessionStorage.setItem('smoke:dock-fade-' + phase, '1');
          }
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    })()`;
    await dock.evaluate(watchFade);
    let sawFadeIn = false;
    let sampling = true;
    const monitorFadeIn = (async () => {
      while (sampling && !sawFadeIn) {
        try {
          sawFadeIn = await dock.evaluate(`(() => {
            const rail = document.querySelector('.dock-window.reload-reveal');
            if (!rail || window.__dockSmokeBeforeReload) return false;
            const opacity = Number(getComputedStyle(rail).opacity);
            return opacity > 0 && opacity < 1;
          })()`);
        } catch { /* The old renderer can disappear mid-sample. */ }
        await sleep(16);
      }
    })();
    try { await selectReload('.note-tab'); }
    finally { sampling = false; await monitorFadeIn; }
    if (!(await dock.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`))) {
      check(await dock.evaluate(`sessionStorage.getItem('smoke:dock-fade-out') === '1'`), 'the outgoing Dock renders intermediate opacity frames');
      check(sawFadeIn, 'the incoming Dock renders intermediate opacity frames');
    }
    check(await dock.evaluate(`Array.from(document.querySelectorAll('.note-tab')).some(tab => tab.getAttribute('aria-label')?.includes(${JSON.stringify(draft)}))`), "the draft is present after reload");
    check(!(await isVisible(panel)) && !(await isVisible(mainWindow)), "reload keeps the note panel and main window hidden");
    await dock.evaluate(`window.__dockSmokeBeforeReload = true; document.querySelector('[data-control="collapse"]').click()`);
    await waitFor("the collapsed Dock animation to finish", () => dock.evaluate(`(() => {
      return !!document.querySelector('.dock-window.collapsed[aria-busy="false"] .collapsed-launcher') && innerWidth <= 41;
    })()`));
    await selectCreate('.collapsed-launcher');
    check(await dock.evaluate(`!!document.querySelector('.dock-window.collapsed')`), 'new note also opens from the collapsed launcher');
    await selectReload('.collapsed-launcher');
    check(await dock.evaluate(`!document.querySelector('.dock-window.collapsed')`), "reloading from the collapsed launcher restores the expanded Dock");
    await menu.evaluate(`(() => {
      const surface = document.querySelector('.dock-context-menu');
      window.__smokeMenuSurface = surface;
      window.__smokeMenuEntrance = { starts: 0, frames: [] };
      surface.addEventListener('animationstart', () => {
        window.__smokeMenuEntrance.starts += 1;
        const sample = () => {
          const opacity = Number(getComputedStyle(surface).opacity);
          window.__smokeMenuEntrance.frames.push(opacity);
          if (opacity < 1 && surface.classList.contains('is-open')) requestAnimationFrame(sample);
        };
        sample();
      });
    })()`);
    await openMenu('.note-tab');
    const styleItem = `(() => {
      const item = document.querySelector('[role=menuitem]');
      const style = getComputedStyle(item);
      const rect = item.getBoundingClientRect();
      return { focused: document.activeElement === item, outline: style.outlineStyle, background: style.backgroundColor, hovered: item.matches(':hover'), x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`;
    await menu.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await waitFor('menu entrance to settle', () => menu.evaluate(`getComputedStyle(document.querySelector('.dock-context-menu')).opacity === '1'`));
    const entrance = await menu.evaluate(`({ ...window.__smokeMenuEntrance, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches })`);
    if (!entrance.reduced) {
      check(entrance.starts === 1 && entrance.frames.some((opacity) => opacity > 0 && opacity < 1) && entrance.frames.every((opacity, index) => index === 0 || opacity >= entrance.frames[index - 1]), 'the menu fades in once with no opacity reversal');
    }
    const idle = await menu.evaluate(styleItem);
    check(!idle.focused && idle.outline === 'none' && idle.background === 'rgba(0, 0, 0, 0)', 'mouse-open menu has no preselected item or blue focus ring');
    check(await menu.evaluate(`window.__smokeMenuSurface === document.querySelector('.dock-context-menu')`), 'the menu surface stays mounted across repeated opens');
    await menu.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: idle.x, y: idle.y });
    await waitFor('the hovered menu item to change background', async () => {
      const hovered = await menu.evaluate(styleItem);
      return hovered.hovered && hovered.background !== idle.background && hovered.outline === 'none';
    });
    check(true, 'hover highlights the item with a background, without a focus ring');
    await menu.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await waitFor('hover highlight to clear', async () => (await menu.evaluate(styleItem)).background === idle.background);
    await menu.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await waitFor('keyboard navigation to highlight the item without an outline', async () => {
      const item = await menu.evaluate(styleItem);
      return item.focused && item.outline === 'none' && item.background !== idle.background;
    });
    await menu.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await waitFor('ArrowDown to visit the reload action', () => menu.evaluate(`document.activeElement?.dataset.action === 'reload'`));
    await menu.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await waitFor('ArrowUp to return to the new-note action', () => menu.evaluate(`document.activeElement?.dataset.action === 'create-note'`));
    check(true, 'keyboard navigation highlights either action without a focus ring');
    await menu.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await waitFor('Escape to dismiss the Dock menu', async () => !(await isVisible(menu)));
    check(true, 'Escape closes the menu without reloading');

    const invoke = (session, command, data = {}) => session.evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(data)})`);
    const monitors = (await invoke(dock, 'plugin:window|available_monitors')).sort((a, b) => a.position.x - b.position.x);
    if (monitors.length >= 2 && monitors[0].position.x !== monitors.at(-1).position.x) {
      const priorSide = (await invoke(dock, 'get_settings')).dockSide;
      try {
        for (const [monitor, side] of [[monitors.at(-1), 'left'], [monitors[0], 'right']]) {
          await invoke(dock, 'save_settings', { patch: { dockSide: side } });
          await waitFor(`the Dock to apply ${side} alignment`, () => dock.evaluate(`!!document.querySelector('.dock-${side}')`));
          await sleep(300);
          const value = { Physical: { x: monitor.position.x + 150, y: monitor.position.y + 50 } };
          await invoke(dock, 'plugin:window|set_position', { value });
          await sleep(300);
          await invoke(dock, 'resize_and_snap_dock', { anchorSide: side, logicalWidth: 104, logicalHeight: 720 });
          const onEdge = async () => {
            const pos = await invoke(dock, 'plugin:window|outer_position');
            const size = await invoke(dock, 'plugin:window|outer_size');
            return side === 'left' ? pos.x === monitor.position.x : pos.x + size.width === monitor.position.x + monitor.size.width;
          };
          await waitFor(`${side} side of monitor x=${monitor.position.x} to be set`, onEdge);
          await dock.evaluate('window.__dockSmokeBeforeReload = true');
          await selectReload('.note-tab');
          check(await onEdge(), `reload stays on the ${side} edge of monitor x=${monitor.position.x} (scale ${monitor.scaleFactor})`);
        }
      } finally {
        await invoke(dock, 'save_settings', { patch: { dockSide: priorSide } });
      }
    } else {
      console.log('  skip  two horizontally arranged monitors are required for the seam check');
    }
    menu.close();
  }
  mainWindow.close();
  if (startupOnly || reloadOnly || failures.length) {
    dock.close();
    panel.close();
    if (failures.length) process.exitCode = 1;
    return;
  }
  mkdirSync(out, { recursive: true });

  const tabCount = () => dock.evaluate(`document.querySelectorAll('.note-list .note-tab:not(.guide)').length`);
  const tabPoints = () => dock.evaluate(`[...document.querySelectorAll('.note-list .note-tab:not(.guide)')].map((tab) => { const r = tab.getBoundingClientRect(); return { x: Math.max(4, Math.min(window.innerWidth - 6, r.left + 18)), y: r.top + r.height / 2 }; })`);
  const mouse = (type, point) => dock.send("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });

  // --- seed notes in the smoke instance's own database -----------------------
  console.log("Seeding notes ...");
  let seeded = await tabCount();
  for (let index = seeded; index < 4; index++) {
    await dock.evaluate(`document.querySelector('[data-control="add"]').click()`);
    await waitFor("the new-note editor", () => panel.evaluate(`!!document.querySelector('.editor-title')`));
    await panel.evaluate(`(() => { const el = document.querySelector('.editor-title'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Smoke ${index + 1}'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor("the note to appear on the rail", async () => (await tabCount()) === index + 1, 6000);
    await panel.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await waitFor("the panel to close", () => panel.evaluate(`!document.querySelector('.note-panel')`), 4000);
  }
  await sleep(500);

  // --- sampler ----------------------------------------------------------------
  const samplePath = join(out, "regions.jsonl");
  const shots = join(out, "shots");
  const seconds = 16;
  console.log(`Sampling native state for ${seconds}s (screenshots in ${shots}) ...`);
  const sampler = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(root, "scripts", "native", "dock-region-sampler.ps1"), "-ProcessId", String(pid), "-Seconds", String(seconds), "-Out", samplePath, "-Shots", shots, "-ShotEveryMs", "110"], { stdio: "inherit" });
  const samplerDone = new Promise((resolve) => sampler.once("exit", resolve));
  await sleep(2200);

  const phases = [];
  const mark = (name) => phases.push({ name, at: Date.now() });

  // IPC round trips while the rail is being driven: a blocked main thread shows here.
  const latency = [];
  const probeLatency = (async () => {
    for (let index = 0; index < 60; index++) {
      const started = performance.now();
      await dock.evaluate(`window.__TAURI_INTERNALS__.invoke('get_settings').then(() => null)`);
      latency.push(performance.now() - started);
      await sleep(70);
    }
  })();

  mark("hover");
  let points = await tabPoints();
  const hoverUntil = Date.now() + 1600;
  while (Date.now() < hoverUntil) {
    for (const point of points) {
      await mouse("mouseMoved", point);
      await sleep(16);
    }
  }
  await mouse("mouseMoved", { x: 50, y: 5 });
  mark("hover-end");
  await sleep(900);

  mark("clicks");
  let clicks = 0;
  const clickUntil = Date.now() + 3200;
  while (Date.now() < clickUntil) {
    points = await tabPoints();
    const point = points[clicks % points.length];
    await mouse("mousePressed", point);
    await mouse("mouseReleased", point);
    clicks += 1;
    await sleep(70);
  }
  mark("clicks-end");

  mark("settle");
  await sleep(1400);
  mark("settled");
  const panelState = await panel.evaluate(`(() => { const p = document.querySelector('.note-panel'); return p ? { title: p.querySelector('h1')?.textContent ?? '', opacity: getComputedStyle(p).opacity, visibility: getComputedStyle(p).visibility } : null; })()`);

  await panel.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(700);
  mark("closed");
  await probeLatency;
  await sleep(Math.max(0, seconds * 1000 - (Date.now() - (phases[0].at - 2200)) + 400));
  await samplerDone;
  dock.close();
  panel.close();

  // --- analysis ---------------------------------------------------------------
  const rows = readFileSync(samplePath, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const anchor = rows.find((row) => row.wall)?.wall ?? 0;
  // A region read as NULLREGION for one frame while Windows swaps it is a
  // sampling artefact (the screenshots show the Dock intact); keep it aside.
  const swaps = rows.filter((row) => row.win === "dock" && row.visible && row.rgnType === 0).length;
  const samples = rows.filter((row) => row.win && !(row.win === "dock" && row.visible && row.rgnType === 0));
  const at = (name) => phases.find((phase) => phase.name === name).at - anchor;
  const changes = (win, from, to) => {
    let count = 0;
    let previous;
    for (const row of samples) {
      if (row.win !== win || row.t < from || row.t > to) continue;
      const key = `${row.rgnType}:${row.rgn?.join(",")}`;
      if (previous !== undefined && key !== previous) count += 1;
      previous = key;
    }
    return count;
  };
  const lastRow = (win, atTime) => samples.filter((row) => row.win === win && row.t <= atTime).at(-1);
  const sorted = [...latency].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const max = sorted.at(-1) ?? 0;

  console.log("\nNative report");
  check(samples.length > 20, `sampler captured ${samples.length} state rows`);
  const hoverChanges = changes("dock", at("hover"), at("hover-end"));
  check(hoverChanges <= 12, `Dock region changed ${hoverChanges} times during a 1.6s hover sweep (per-frame chasing would be 40+)`);
  const width = (rect) => rect[2] - rect[0];
  const hasPaperRegion = (row) => row?.visible && row.rgn && width(row.rgn) < width(row.rect) * 0.85;
  const panelFull = samples.filter((row) => row.win === "panel" && row.visible && !hasPaperRegion(row) && row.t > at("settled") - 150 && row.t < at("settled"));
  check(panelFull.length === 0, `panel region tightened after the burst (${panelFull.length} full-window rows right before settling)`);
  const settled = lastRow("panel", at("settled"));
  check(hasPaperRegion(settled), `panel region at rest is the paper, not the window (${settled?.rgn?.join(",")} inside ${settled ? width(settled.rect) : "?"}px)`);
  const closed = lastRow("panel", at("closed"));
  check(closed && !closed.visible, "panel window hidden after Escape");
  // Both windows set DWMWA_BORDER_COLOR = NONE (the panel on show, the Dock with
  // its first region update). Builds that do not expose the attribute report it
  // through a failing HRESULT; there the pixel screenshots are the evidence.
  const supported = samples.filter((row) => row.borderHr === 0);
  const bordered = supported.filter((row) => !row.borderNone);
  check(supported.length === 0 || bordered.length === 0, supported.length
    ? `no frame ever left a DWM border on either window (${bordered.length} rows)`
    : "DWMWA_BORDER_COLOR is not exposed by this Windows build; border check deferred to screenshots");
  check(swaps <= 2, `at most a couple of transient region reads during swaps (received ${swaps})`);
  const captioned = samples.filter((row) => row.caption);
  check(captioned.length === 0, `no frame ever exposed Win32 caption/border styles on either window (${captioned.length} rows)`);
  const dockStyleChanges = new Set(samples.filter((row) => row.win === "dock").map((row) => `${row.caption}`)).size;
  check(dockStyleChanges === 1, `Dock style bits never churned during the burst (${dockStyleChanges} distinct states)`);
  const dockFinal = lastRow("dock", at("closed"));
  check(dockFinal?.visible && dockFinal.rgnType > 0, `Dock keeps a window region (${dockFinal?.rgn?.join(",")})`);
  check(p95 < 60, `IPC round trip p95 ${p95.toFixed(1)}ms, max ${max.toFixed(1)}ms during the burst`);
  check(panelState && panelState.visibility !== "hidden" && Number(panelState.opacity) > 0.9, `panel DOM visible after the burst (${JSON.stringify(panelState)})`);
  check(clicks >= 20, `${clicks} rapid clicks were dispatched`);

  writeFileSync(join(out, "report.json"), JSON.stringify({ phases, clicks, latency: { p95, max }, hoverChanges, panelState, settled, closed }, null, 2));
  console.log(`\nArtifacts: ${out}`);
  if (failures.length) process.exit(1);
}

main().catch((error) => {
  console.error(error.stack ?? String(error));
  process.exit(1);
});
