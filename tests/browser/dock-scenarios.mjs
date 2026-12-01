// Browser scenarios for the Dock rail in the web preview (/#/dock).
//
// Framework-agnostic on purpose: `tests/dock-stress.e2e.ts` wraps them for
// `@playwright/test`, and `scripts/test-browser.mjs` runs them with any
// Playwright library build that is already installed (no download).

/** Dev server serving the web preview; `FLANK_DEV_URL` overrides it. */
export const DOCK_URL = `${process.env.FLANK_DEV_URL ?? "http://localhost:1420"}/#/dock`;


/** Minimal assertions: a thrown error fails the scenario under any runner. */
export function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function equal(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\n  expected: ${JSON.stringify(expected)}\n  received: ${JSON.stringify(actual)}`);
  }
}

export function okLess(actual, bound, message) {
  if (!(actual < bound)) throw new Error(`${message} (received ${actual}, bound ${bound})`);
}

const tabs = (page) => page.locator(".note-list .note-tab:not(.guide)");
const tabIds = async (page) => tabs(page).evaluateAll((elements) => elements.map((element) => element.getAttribute("data-id")));

/** Right-side rail: cards overhang the screen edge, so aim inside the visible strip. */
async function tabCenter(page, index) {
  const box = await tabs(page).nth(index).boundingBox();
  if (!box) throw new Error(`tab ${index} is not visible`);
  const viewport = page.viewportSize();
  return { x: Math.min(box.x + box.width - 6, (viewport?.width ?? 1280) - 6), y: box.y + box.height / 2 };
}

async function openDock(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: options.reducedMotion ?? "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") errors.push(`${message.type()}: ${message.text()}`);
  });
  await page.goto(DOCK_URL);
  await tabs(page).first().waitFor();
  // Let the entrance animation finish so measurements start from rest.
  await page.waitForTimeout(1400);
  return { context, page, errors };
}

/** Sample requestAnimationFrame gaps on the page for `ms` milliseconds. */
function sampleFrames(page, ms) {
  return page.evaluate((duration) => new Promise((resolve) => {
    const gaps = [];
    let last = performance.now();
    const start = last;
    const longTasks = [];
    let observer;
    try {
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTasks.push(entry.duration);
      });
      observer.observe({ type: "longtask", buffered: false });
    } catch { /* older engines */ }
    const tick = (now) => {
      gaps.push(now - last);
      last = now;
      if (now - start < duration) requestAnimationFrame(tick);
      else {
        observer?.disconnect();
        resolve({ gaps, longTasks });
      }
    };
    requestAnimationFrame(tick);
  }), ms);
}

function summarize(gaps) {
  const sorted = [...gaps].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  return { frames: gaps.length, median: at(0.5), p95: at(0.95), max: sorted.at(-1) ?? 0 };
}

async function longPressDrag(page, source, target) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("sortable note is not visible");
  const x = Math.min(1280 - 8, from.x + from.width - 8);
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await page.mouse.move(x, to.y + to.height - 8, { steps: 12 });
  await page.mouse.up();
}

export const scenarios = [
  {
    name: "hover sweep: tabs return to rest, nothing sticks, no errors",
    async run({ browser }) {
      const { context, page, errors } = await openDock(browser);
      try {
        const count = await tabs(page).count();
        for (let round = 0; round < 20; round++) {
          for (let index = 0; index < count; index++) {
            const point = await tabCenter(page, index);
            await page.mouse.move(point.x, point.y, { steps: 2 });
          }
        }
        await page.mouse.move(4, 4);
        await page.waitForTimeout(700);
        const state = await tabs(page).evaluateAll((elements) => elements.map((element) => ({
          transform: element.style.transform,
          classes: element.className,
        })));
        for (const tab of state) {
          check(!/\b(nearest|actions)\b/.test(tab.classes), `a tab kept an interaction class: ${tab.classes}`);
          // Cards carry a static tilt; only a leftover translation means a stuck tween.
          const translate = /translate(?:3d)?\(([^)]*)\)|matrix\([^,]*,[^,]*,[^,]*,[^,]*,\s*([^,]+),\s*([^)]+)\)/.exec(tab.transform ?? "");
          const moved = translate && (translate[1] ? translate[1].split(",").some((value) => Math.abs(parseFloat(value)) > 0.01) : Math.abs(parseFloat(translate[2])) > 0.01 || Math.abs(parseFloat(translate[3])) > 0.01);
          check(!moved, `a tab stayed extended: ${tab.transform}`);
        }
        check(errors.length === 0, `console reported problems:\n${errors.join("\n")}`);
      } finally {
        await context.close();
      }
    },
  },
  {
    name: "frame budget: rapid hover and clicks keep the main thread responsive",
    async run({ browser }) {
      const { context, page, errors } = await openDock(browser);
      try {
        const count = await tabs(page).count();
        const points = [];
        for (let index = 0; index < count; index++) points.push(await tabCenter(page, index));
        const sampling = sampleFrames(page, 3000);
        const until = Date.now() + 2800;
        let index = 0;
        let engaged = false;
        while (Date.now() < until) {
          const point = points[index % points.length];
          await page.mouse.move(point.x, point.y, { steps: 1 });
          if (index % 7 === 0) await page.mouse.down().then(() => page.mouse.up());
          // The rail must actually react to the sweep, or the budget proves nothing.
          if (index % 11 === 0) engaged = engaged || (await page.locator(".note-tab.nearest, .note-tab.active").count()) > 0;
          index += 1;
        }
        check(engaged, "the sweep never engaged the rail (no tab became nearest or active)");
        const { gaps, longTasks } = await sampling;
        const stats = summarize(gaps);
        okLess(stats.p95, 34, `frame p95 during the stress (headless Chromium) is too high`);
        okLess(stats.max, 120, "a frame took longer than 120ms during the stress");
        okLess(longTasks.filter((duration) => duration > 50).length, 1, "the stress produced long tasks (>50ms)");
        check(errors.length === 0, `console reported problems:\n${errors.join("\n")}`);
        return stats;
      } finally {
        await context.close();
      }
    },
  },
  {
    name: "quick actions: a double click archives once, without an error toast",
    async run({ browser }) {
      const { context, page, errors } = await openDock(browser);
      try {
        const before = await tabs(page).count();
        const first = tabs(page).first();
        const point = await tabCenter(page, 0);
        await page.mouse.move(point.x, point.y);
        await first.locator(".quick-actions button[aria-label='归档']").waitFor({ state: "visible" });
        // Resolve the button once: after the first archive the first tab is another note.
        const archive = await first.getByRole("button", { name: "归档" }).elementHandle();
        await archive.dispatchEvent("click");
        await archive.dispatchEvent("click");
        await archive.dispose();
        await page.waitForTimeout(300);
        equal(await tabs(page).count(), before - 1, "a double click must archive exactly one note");
        const errorToast = page.getByText(/归档失败|删除失败/);
        equal(await errorToast.count(), 0, "a conflict toast was shown for a double click");
        check(errors.length === 0, `console reported problems:\n${errors.join("\n")}`);
      } finally {
        await context.close();
      }
    },
  },
  {
    name: "sorting: dragging the first of three notes to the end reorders the rail",
    async run({ browser }) {
      const { context, page, errors } = await openDock(browser);
      try {
        equal(await tabs(page).count(), 3, "the preview should start with three notes");
        const before = await tabIds(page);
        await longPressDrag(page, tabs(page).nth(0), tabs(page).nth(2));
        await page.waitForTimeout(400);
        equal(await tabIds(page), [before[1], before[2], before[0]], "the DOM order did not follow the drop");
        check(!(await page.locator(".note-list").evaluate((element) => element.classList.contains("sorting"))), "the list stayed in sorting mode");
        check(errors.length === 0, `console reported problems:\n${errors.join("\n")}`);
      } finally {
        await context.close();
      }
    },
  },
  {
    name: "sorting: a click right after a drop is swallowed, the next one opens the note",
    async run({ browser }) {
      const { context, page } = await openDock(browser);
      try {
        await longPressDrag(page, tabs(page).nth(0), tabs(page).nth(2));
        // Opening a note marks its tab active; that is the observable effect in the preview.
        const target = await tabCenter(page, 1);
        await page.mouse.click(target.x, target.y);
        await page.waitForTimeout(80);
        equal(await page.locator(".note-tab.active").count(), 0, "the click that ended the drag should be swallowed");
        await page.waitForTimeout(200);
        await page.mouse.click(target.x, target.y);
        await page.locator(".note-tab.active").waitFor({ timeout: 1500 });
      } finally {
        await context.close();
      }
    },
  },
  {
    name: "collapse and expand: five quick rounds end with the rail visible",
    async run({ browser }) {
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const { context, page, errors } = await openDock(browser, { reducedMotion });
        try {
          const collapse = page.getByRole("button", { name: "收起便签栏" });
          for (let round = 0; round < 5; round++) {
            // Controls auto-hide after an expand; hovering a card reveals them again.
            const point = await tabCenter(page, 0);
            await page.mouse.move(point.x - 30, point.y);
            await page.mouse.move(point.x, point.y);
            await collapse.waitFor({ state: "visible", timeout: 3000 });
            await collapse.click();
            const launcher = page.locator(".collapsed-launcher");
            await launcher.waitFor({ state: "visible", timeout: 2000 });
            await page.waitForTimeout(60);
            await launcher.press("Enter");
            await page.locator(".dock-rail").waitFor({ state: "visible", timeout: 2000 });
            await page.waitForTimeout(60);
          }
          await page.waitForTimeout(600);
          check(await page.locator(".dock-rail").isVisible(), "the rail ended up hidden");
          check(!(await page.locator(".collapsed-launcher").isVisible()), "the launcher ended up visible next to the rail");
          check(errors.length === 0, `console reported problems:\n${errors.join("\n")}`);
        } finally {
          await context.close();
        }
      }
    },
  },
];
