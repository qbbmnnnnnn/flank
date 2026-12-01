// Run the Dock browser scenarios with a Playwright build that is already on
// this machine. Nothing is downloaded: when the selected build needs a Chromium
// revision that is not cached, the script says so and exits.
//
//   node scripts/test-browser.mjs                       # project Playwright
//   FLANK_PLAYWRIGHT_ROOT=<dir with node_modules/playwright> node scripts/test-browser.mjs
//   FLANK_PLAYWRIGHT_FILTER=hover scripts/test-browser.mjs
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const { DOCK_URL, scenarios } = await import("../tests/browser/dock-scenarios.mjs");
const filter = process.env.FLANK_PLAYWRIGHT_FILTER ?? "";

function fail(message, code = 2) {
  console.error(message);
  process.exit(code);
}

/** Locate a Playwright library: the override root first, then the project's. */
function loadPlaywright() {
  const candidates = [];
  if (process.env.FLANK_PLAYWRIGHT_ROOT) {
    const require = createRequire(join(process.env.FLANK_PLAYWRIGHT_ROOT, "package.json"));
    candidates.push({ require, name: "playwright" }, { require, name: "@playwright/test" });
  }
  candidates.push({ require: createRequire(join(root, "package.json")), name: "@playwright/test" });
  for (const { require, name } of candidates) {
    try {
      return { library: require(name), version: require(`${name}/package.json`).version, name, require };
    } catch { /* try the next */ }
  }
  return fail(process.env.FLANK_PLAYWRIGHT_ROOT
    ? `No Playwright library found under FLANK_PLAYWRIGHT_ROOT=${process.env.FLANK_PLAYWRIGHT_ROOT}`
    : "The project's @playwright/test is not installed. Run `npm ci --include=dev`.");
}

/** The Chromium revision a Playwright build expects, and whether it is cached. */
function chromiumBuild({ require, version }) {
  const core = dirname(require.resolve("playwright-core/package.json"));
  const entry = JSON.parse(readFileSync(join(core, "browsers.json"), "utf8")).browsers.find((browser) => browser.name === "chromium");
  const directory = join(process.env.LOCALAPPDATA ?? "", "ms-playwright", `chromium-${entry.revision}`);
  return { version, revision: entry.revision, browserVersion: entry.browserVersion, directory, cached: existsSync(join(directory, "chrome-win64", "chrome.exe")) };
}

/** Reuse a running dev server, or start one for the duration of the run. */
async function ensureDevServer(url) {
  const base = new URL(url).origin;
  const alive = () => fetch(base, { signal: AbortSignal.timeout(1500) }).then((response) => response.ok, () => false);
  if (await alive()) return () => {};
  console.log(`Starting the Vite dev server at ${base} ...`);
  const child = spawn(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "dev"], { cwd: root, stdio: "ignore", shell: process.platform === "win32" });
  for (let attempt = 0; attempt < 150; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (await alive()) return () => child.kill();
  }
  child.kill();
  return fail(`The dev server did not come up at ${base}`);
}

async function main() {
  const playwright = loadPlaywright();
  const build = chromiumBuild(playwright);
  if (!build.cached) {
    return fail([
      `Playwright ${playwright.name} ${build.version} wants Chromium build v${build.revision} (${build.browserVersion}), which is not cached.`,
      `Expected under ${build.directory}.`,
      "Per AGENTS.md nothing is downloaded automatically: point FLANK_PLAYWRIGHT_ROOT at an installed",
      "Playwright build whose Chromium revision is cached (for example the Playwright MCP's 1.57 / v1200) and retry.",
    ].join("\n"));
  }
  console.log(`Playwright ${playwright.name} ${build.version}, Chromium v${build.revision} (${build.browserVersion})`);

  const stopServer = await ensureDevServer(DOCK_URL);
  const browser = await playwright.library.chromium.launch({ headless: true });
  const selected = scenarios.filter((scenario) => scenario.name.includes(filter));
  const failures = [];
  const started = Date.now();
  for (const scenario of selected) {
    const t0 = Date.now();
    try {
      const stats = await scenario.run({ browser });
      console.log(`  ok    ${scenario.name}${stats ? `  ${JSON.stringify(stats)}` : ""}  ${Date.now() - t0}ms`);
    } catch (error) {
      failures.push(scenario.name);
      console.log(`  FAIL  ${scenario.name}  ${Date.now() - t0}ms\n        ${String(error.message ?? error).split("\n").join("\n        ")}`);
    }
  }
  await browser.close();
  stopServer();
  console.log(`\n${selected.length - failures.length}/${selected.length} scenarios passed in ${Date.now() - started}ms`);
  if (failures.length) process.exit(1);
}

main().catch((error) => fail(error.stack ?? String(error)));
