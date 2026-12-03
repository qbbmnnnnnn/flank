// Native smoke test for the Dock, driven over the WebView2 DevTools protocol.
//
// Prerequisite (see AGENTS.md): a second instance built from its own
// CARGO_TARGET_DIR with a TAURI_CONFIG identifier override, launched with
//   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333
//   flank.exe --background
//
//   node scripts/smoke-dock-native.mjs --port 9333 --pid <flank.exe pid> [--out <dir>]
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
const out = resolve(args.out ?? join(process.env.TEMP ?? process.env.TEMP ?? ".", "opencode", `flank-dock-smoke-${Date.now()}`));
if (!pid) {
  console.error("Usage: node scripts/smoke-dock-native.mjs --port <cdp port> --pid <flank.exe pid> [--out dir]");
  process.exit(2);
}
mkdirSync(out, { recursive: true });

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
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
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
  const list = await waitFor("the Dock and panel webviews", async () => {
    const all = await targets();
    const dock = all.find((target) => target.url.includes("#/dock") && !target.url.includes("dock-panel"));
    const panel = all.find((target) => target.url.includes("#/dock-panel"));
    return dock && panel && { dock, panel };
  });
  const dock = await connect(list.dock.webSocketDebuggerUrl);
  const panel = await connect(list.panel.webSocketDebuggerUrl);
  await dock.evaluate(`document.querySelector('[data-control="add"]') !== null || new Promise((r) => setTimeout(() => r(document.querySelector('[data-control="add"]') !== null), 4000))`);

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
  const panelFull = samples.filter((row) => row.win === "panel" && row.visible && row.rgn && row.rgn[2] - row.rgn[0] >= 530 && row.rgn[3] - row.rgn[1] >= 680 && row.t > at("settled") - 150 && row.t < at("settled"));
  check(panelFull.length === 0, `panel region tightened after the burst (${panelFull.length} full-window rows right before settling)`);
  const settled = lastRow("panel", at("settled"));
  const settledWinWidth = settled?.rect ? settled.rect[2] - settled.rect[0] : 536;
  const settledRgnWidth = Array.isArray(settled?.rgn) ? settled.rgn[2] - settled.rgn[0] : Infinity;
  check(settled?.visible && settledRgnWidth < settledWinWidth * 0.85, `panel region at rest is the paper, not the window (${settled?.rgn?.join(",")} inside ${settledWinWidth}px)`);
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
