import { test, expect } from "@playwright/test";

test("login headline types, erases and writes another final line", async ({ page }) => {
  await page.goto("/login");
  const lines = page.locator(".login-story h1");
  await expect(lines).not.toHaveText("Your business.Your documents.All making sense.");
  await expect(lines).toHaveText("Your business.Your documents.All making sense.", { timeout: 6000 });
  await expect(lines).toHaveText("Your business.Your documents.All in one place.", { timeout: 10000 });
  await expect(page.locator(".preview-question")).toContainText("Where’s the invoice from my supplier?");
});

test("login headline shows full text when reduced motion is requested", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await expect(page.locator(".login-story h1")).toHaveText("Your business.Your documents.All making sense.");
});
