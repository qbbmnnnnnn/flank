import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`guide note reveals and auto-hides Dock controls (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/#/dock");
    // Empty the isolated browser preview, never a desktop note database.
    const samples = page.locator(".note-tab:not(.guide)");
    await expect(samples).toHaveCount(3);
    for (let remaining = 3; remaining > 0; remaining--) {
      await samples.first().getByRole("button", { name: "归档" }).dispatchEvent("click");
      await expect(samples).toHaveCount(remaining - 1);
    }

    const guide = page.locator(".note-tab.guide .title");
    const controls = page.locator(".rail-controls > button");
    await expect(guide).toBeVisible();
    await expect(controls).toHaveCount(3);
    await guide.hover();
    for (const button of await controls.all()) await expect(button).toBeVisible();

    await page.mouse.move(0, 0);
    for (const button of await controls.all()) await expect(button).toBeHidden();
    await expect(guide).toBeVisible();
    await guide.hover();
    await expect(page.getByRole("button", { name: "新建便签" })).toBeVisible();
  });
}
