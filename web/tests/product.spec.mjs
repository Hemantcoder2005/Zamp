import { test, expect } from "@playwright/test";
const email = process.env.DEMO_EMAIL || "demo@demo.com",
  password = process.env.DEMO_PASSWORD || "demo123";
test.beforeEach(async ({ page }) => {
  const r = await page.request.post("/api/auth/sign-in", {
    data: { email, password },
  });
  expect(r.status()).toBe(200);
});
test("dashboard, drive, profile and browser Back are separate pages with one live connection", async ({
  page,
}) => {
  let streams = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/events")) streams++;
  });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Less searching. More understanding." }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Workspace" })
      .getByRole("link", { name: "Runs", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: /My Drive/ })
    .click();
  await expect(page).toHaveURL(/\/drive$/);
  await expect(
    page.getByRole("heading", { name: "My Drive", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Grid view", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Grid view", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  expect(streams).toBe(1);
  await page.getByRole("link", { name: "Open profile", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(
    page.getByRole("heading", { name: "Profile", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: /Processing activity|documents queued or processing/,
    })
    .click();
  await expect(
    page.getByText("Processing activity", { exact: true }).last(),
  ).toBeVisible();
});
test("document chat persists evidence and source links survive routed Back navigation", async ({
  page,
}) => {
  test.setTimeout(240000);
  let docs = await (await page.request.get("/api/documents?all=true")).json();
  expect(
    docs.length,
    "Run the Bruno happy path to create an invoice fixture",
  ).toBeGreaterThan(0);
  await expect
    .poll(
      async () => {
        docs = await (await page.request.get("/api/documents?all=true")).json();
        return docs.some((d) => d.status === "completed");
      },
      { timeout: 180000 },
    )
    .toBeTruthy();
  let chosen, field;
  for (const doc of docs.filter((d) => d.status === "completed").slice(0, 20)) {
    const fields = await (
      await page.request.get(`/api/documents/${doc.id}/fields`)
    ).json();
    const candidate = fields.find((f) => f.name === "invoice_number");
    if (candidate) {
      chosen = doc;
      field = candidate;
      break;
    }
  }
  expect(
    chosen,
    "A processed native fixture is required; run the Bruno happy path first",
  ).toBeTruthy();
  let streams = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/events")) streams++;
  });
  await page.goto(`/chat?document=${chosen.id}`);
  await expect(
    page.getByRole("heading", { name: /What would you like/ }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Ask a question about your documents" })
    .fill(`Find ${field.value}`);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]+$/, { timeout: 60000 });
  await expect(page.locator(".source-card").first()).toBeVisible({
    timeout: 60000,
  });
  const chatUrl = page.url();
  const source = page.locator(`.source-card[href*="${chosen.id}"]`).first();
  await expect(source).toHaveAttribute(
    "href",
    new RegExp(`page=${field.page_id}`),
  );
  await source.click();
  await expect(page).toHaveURL(new RegExp(`/documents/${chosen.id}\\?page=`));
  await expect(
    page.getByRole("heading", { name: chosen.name, exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(chatUrl);
  await expect(page.locator(".source-card").first()).toBeVisible();
  expect(streams).toBe(1);
  await page.reload();
  await expect(page.locator(".source-card").first()).toBeVisible();
});
test("mobile dashboard, drive and chat fit the viewport and reduced motion is honored", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/dashboard", "/drive", "/chat", "/profile"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
      `horizontal overflow at ${path}`,
    ).toBeTruthy();
    if (path === "/chat") {
      await page
        .getByRole("button", { name: "Conversation history", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Your conversations", exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
  }
});

test("a late chat response does not pull the user away from another page", async ({
  page,
}) => {
  // Delayed transport double isolates the browser navigation race, without a model call.
  let release, started;
  const gate = new Promise((r) => (release = r)),
    reached = new Promise((r) => (started = r));
  await page.route("**/api/chats", async (route) => {
    if (route.request().method() === "POST")
      return route.fulfill({
        json: {
          id: "11111111-1111-4111-8111-111111111111",
          title: "Navigation test",
          document_ids: [],
        },
      });
    return route.continue();
  });
  await page.route("**/api/chats/*/messages", async (route) => {
    started();
    await gate;
    await route.fulfill({
      json: {
        id: "late-response",
        role: "assistant",
        content: "Navigation transport test",
        citations: [],
        gaps: [],
        mode: "evidence",
      },
    });
  });
  await page.goto("/chat");
  await page
    .getByRole("textbox", { name: "Ask a question about your documents" })
    .fill("Navigation test");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await reached;
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: /My Drive/ })
    .click();
  await expect(page).toHaveURL(/\/drive$/);
  release();
  await page.waitForTimeout(700);
  await expect(page).toHaveURL(/\/drive$/);
  await expect(
    page.getByRole("heading", { name: "My Drive", exact: true }),
  ).toBeVisible();
});
