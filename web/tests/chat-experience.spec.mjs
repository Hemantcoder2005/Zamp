import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const response = await page.request.post("/api/auth/sign-in", { data: {
    email: process.env.DEMO_EMAIL || "demo@demo.com",
    password: process.env.DEMO_PASSWORD || "demo123",
  } });
  expect(response.status()).toBe(200);
});

test("360px chat shows six readable questions and an anchored composer", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/chat");
  await expect(page.locator(".chat-starter-grid button")).toHaveCount(6);
  await expect(page.getByPlaceholder("Type invoice number, seller name, or tap a question above")).toBeVisible();
  const measurements = await page.evaluate(() => {
    const composer = document.querySelector(".chat-composer-area").getBoundingClientRect();
    const card = document.querySelector(".chat-starter-grid button");
    return { width: document.documentElement.scrollWidth, viewport: innerWidth, composerBottom: composer.bottom,
      viewportHeight: innerHeight, cardFont: parseFloat(getComputedStyle(card).fontSize),
      cardHeight: card.getBoundingClientRect().height, hindiFont: document.fonts.check("16px sans-serif", "शर्मा") };
  });
  expect(measurements.width).toBeLessThanOrEqual(measurements.viewport + 1);
  expect(measurements.composerBottom).toBeLessThanOrEqual(measurements.viewportHeight + 1);
  expect(measurements.cardFont).toBeGreaterThanOrEqual(16);
  expect(measurements.cardHeight).toBeGreaterThanOrEqual(48);
  expect(measurements.hindiFont).toBeTruthy();
  await page.getByRole("combobox", { name: "Language" }).selectOption("hi");
  await expect(page.getByRole("button", { name: "किन इनवॉइस की जाँच चाहिए?" })).toBeVisible();
  const screenText = await page.locator(".chat-workspace").innerText();
  expect(screenText).not.toMatch(/\b(prompt|query|run|OCR|classification|payload|confidence|blocked|evidence|token)\b/i);
});

test("first-time user gets this invoice total with one tap and no typing", async ({ page }) => {
  const documentId = "11111111-1111-4111-8111-111111111111";
  const conversationId = "22222222-2222-4222-8222-222222222222";
  const answerId = "33333333-3333-4333-8333-333333333333";
  let sent = null;
  await page.route("**/api/chats/documents", (route) => route.fulfill({ json: [{ id: documentId, name: "invoice.pdf", status: "looks_good" }] }));
  await page.route("**/api/chats/ignored", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/chats", (route) => route.request().method() === "POST" ? route.fulfill({ json: { id: conversationId, document_ids: [documentId], title: "New conversation" } }) : route.fulfill({ json: [] }));
  await page.route("**/api/chats/*/messages", (route) => {
    sent = route.request().postDataJSON();
    const answer = { version: 2, intent: "FieldLookup", headline: "Total: Rs 50,000", cards: [{ id: documentId, name: "invoice.pdf", seller: "Sharma", number: "INV-1001", date: "2026-12-01", total: "Rs 50,000", status: "looks_good", reason: "The details look complete.", missing: [], edited: false, pageId: documentId, page: 1 }], groups: [{ status: "looks_good", label: "Looks good", count: 1 }], chips: ["What is missing?", "What is written on page 1?", "Export this list"] };
    return route.fulfill({ json: { id: answerId, role: "assistant", content: JSON.stringify(answer), answer, citations: [], gaps: [], mode: "evidence" } });
  });
  await page.goto(`/chat?document=${documentId}`);
  await expect(page.locator(".chat-starter-grid button")).toHaveCount(6);
  await page.getByRole("button", { name: "What is the total of this invoice?" }).click();
  await expect(page.getByRole("heading", { name: "Total: Rs 50,000" })).toBeVisible();
  expect(sent).toEqual({ content: "What is the total of this invoice?" });
  await expect(page.locator(".chat-followups button")).toHaveCount(3);
});
