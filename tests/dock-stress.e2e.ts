import { expect, test } from "@playwright/test";

import { scenarios } from "./browser/dock-scenarios.mjs";

// The scenarios are shared with `scripts/test-browser.mjs`, which can run them on
// any installed Playwright build (see AGENTS.md on cached browser revisions).
for (const scenario of scenarios) {
  test(`Dock rail: ${scenario.name}`, async ({ browser }) => {
    await scenario.run({ browser });
    expect(true).toBe(true);
  });
}
