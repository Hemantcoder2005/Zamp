import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { pool, passwordHash } from "../lib/core.mjs";
const fixtures = process.env.FIXTURE_DIR || "/app/bruno/fixtures";
const control = process.env.TEST_CONTROL_DIR || "/app/test-control";
const email = process.env.DEMO_EMAIL || "demo@demo.com",
  password = process.env.DEMO_PASSWORD || "demo123";
let testUser,
  secondPassword = "Temporary-isolation-123!";
const upload = async (request, name = "native-invoice.pdf") => {
  const r = await request.post("/api/documents/upload", {
    multipart: {
      files: {
        name,
        mimeType: "application/pdf",
        buffer: readFileSync(join(fixtures, name)),
      },
    },
  });
  expect(r.status()).toBe(201);
  const d = await r.json();
  expect(
    (
      await request.put(`/api/documents/${d.id}/order`, {
        data: { page_ids: d.pages.map((p) => p.id) },
      })
    ).ok(),
  ).toBeTruthy();
  return d;
};
const start = async (request, d) => {
  const r = await request.post(`/api/documents/${d.id}/runs`);
  expect(r.status()).toBe(201);
  return r.json();
};
async function finished(request, id) {
  await expect
    .poll(
      async () => (await (await request.get(`/api/runs/${id}`)).json()).status,
      { timeout: 180000 },
    )
    .toBe("completed");
  return (await request.get(`/api/runs/${id}`)).json();
}
async function workerCommand(command) {
  const marker = join(control, command),
    done = marker + ".done";
  if (existsSync(done)) unlinkSync(done);
  writeFileSync(marker, "1");
  await expect.poll(() => existsSync(done), { timeout: 30000 }).toBeTruthy();
}
async function login(page, who = email, pass = password) {
  await page.goto("/");
  await page.getByLabel("Email address", { exact: true }).fill(who);
  await page.getByLabel("Password", { exact: true }).fill(pass);
  await page
    .getByRole("button", { name: "Sign in to workspace", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: /^My Drive/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "My Drive", exact: true }),
  ).toBeVisible();
}
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  testUser = {
    id: randomUUID(),
    email: `isolation-${randomUUID()}@example.test`,
  };
  await pool.query(
    "INSERT INTO users(id,email,password_hash,name) VALUES($1,$2,$3,$4)",
    [
      testUser.id,
      testUser.email,
      passwordHash(secondPassword),
      "Temporary isolation reviewer",
    ],
  );
});
test.afterAll(async () => {
  if (testUser) {
    await pool.query("DELETE FROM sessions WHERE user_id=$1", [testUser.id]);
    await pool.query("DELETE FROM users WHERE id=$1", [testUser.id]);
  }
  await pool.end();
});

test("stopped worker stays queued; same browser tab receives result without refresh", async ({
  page,
}) => {
  await workerCommand("stop-worker");
  await login(page);
  await page
    .locator("input[type=file]")
    .setInputFiles(join(fixtures, "native-invoice.pdf"));
  await expect(
    page.getByRole("heading", { name: "Confirm the page order" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirm page order", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByRole("button", { name: "Process", exact: true }).click();
  await expect(page.getByText("Queued", { exact: true }).first()).toBeVisible();
  const uploadedId = (
    await (await page.request.get("/api/documents?all=true")).json()
  )[0].id;
  const initialUrl = page.url();
  const tabMarker = await page.evaluate(
    () => (window.__inspectionTab = crypto.randomUUID()),
  );
  let navigations = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      navigations++;
  });
  await expect
    .poll(async () => {
      const d = (
        await (await page.request.get("/api/documents?all=true")).json()
      )[0];
      return d.status;
    })
    .toBe("queued");
  // A real wait is intentional: prove that queue state is durable while the consumer is stopped.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await expect(page.getByText("Queued", { exact: true }).first()).toBeVisible();
  await workerCommand("start-worker");
  await expect(
    page.locator(".field-value").getByText("INV-1001", { exact: true }),
  ).toBeVisible({
    timeout: 120000,
  });
  await page.getByRole("tab", { name: "Page findings" }).click();
  await expect(
    page.getByRole("button", { name: "Page 1 · native", exact: true }),
  ).toBeVisible();
  expect(navigations).toBe(0);
  expect(await page.evaluate(() => window.__inspectionTab)).toBe(tabMarker);
  expect(page.url()).toBe(initialUrl);
  await page
    .getByRole("link", { name: /^My Drive/ })
    .first()
    .click();
  await page
    .locator(`[data-document-id="${uploadedId}"]`)
    .getByRole("link")
    .first()
    .click();
  await page.getByRole("tab", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Processing history" }),
  ).toBeVisible();
});

test("simultaneous users cannot read each other files, results or events; SSE replays once", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  try {
    const pa = await a.newPage(),
      pb = await b.newPage();
    await Promise.all([login(pa), login(pb, testUser.email, secondPassword)]);
    const d = await upload(pa.request),
      r = await start(pa.request, d);
    await finished(pa.request, r.id);
    const detail = await (
      await pa.request.get(`/api/documents/${d.id}`)
    ).json();
    for (const path of [
      `documents/${d.id}`,
      `documents/${d.id}/files/${d.pages[0].file_id}`,
      `documents/${d.id}/pages/${d.pages[0].id}/preview`,
      `documents/${d.id}/fields`,
      `documents/${d.id}/search?q=INV`,
      `runs/${r.id}`,
      `runs/${r.id}/stages`,
      `runs/${r.id}/pages`,
      `runs/${r.id}/readiness`,
    ])
      expect((await pb.request.get(`/api/${path}`)).status()).toBe(404);
    expect(
      (await pb.request.post(`/api/documents/${d.id}/runs`)).status(),
    ).toBe(404);
    expect(
      (
        await pb.request.patch(`/api/documents/${d.id}`, {
          data: { name: "stolen" },
        })
      ).status(),
    ).toBe(404);
    await pa.evaluate(() => {
      window.seen = [];
      window.sse = new EventSource("/api/events?after=0");
      window.sse.addEventListener("update", (e) =>
        window.seen.push({ id: e.lastEventId, ...JSON.parse(e.data) }),
      );
    });
    await expect
      .poll(() =>
        pa.evaluate(() => window.seen.some((e) => e.type === "run.completed")),
      )
      .toBeTruthy();
    const cursor = await pa.evaluate(() => {
      window.sse.close();
      return window.seen.at(-1).id;
    });
    await pa.request.patch(`/api/documents/${d.id}`, {
      data: { name: "replay-one" },
    });
    await pa.request.patch(`/api/documents/${d.id}`, {
      data: { name: "replay-two" },
    });
    // Use fetch with Last-Event-ID to verify the exact server replay contract.
    const replay = await pa.evaluate(async (cursor) => {
      const abort = new AbortController();
      const response = await fetch("/api/events", {
        headers: { "Last-Event-ID": cursor },
        signal: abort.signal,
      });
      const reader = response.body.getReader();
      let text = "";
      while ((text.match(/event: update/g) || []).length < 2) {
        const { value, done } = await reader.read();
        if (done) break;
        text += new TextDecoder().decode(value);
      }
      abort.abort();
      return text;
    }, cursor);
    const ids = [...replay.matchAll(/^id: (\d+)$/gm)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((n) => BigInt(n) > BigInt(cursor))).toBeTruthy();
    await pb.evaluate(() => {
      window.events = [];
      window.sse = new EventSource("/api/events?after=0");
      window.sse.addEventListener("update", (e) =>
        window.events.push(JSON.parse(e.data)),
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(await pb.evaluate(() => window.events)).toEqual([]);
    await pa.getByRole("button", { name: "Sign out" }).click();
    expect((await pa.request.get("/api/profile")).status()).toBe(401);
  } finally {
    await a.close();
    await b.close();
  }
});

test("folder cycle rejected; ownership also applies to mutation targets", async ({
  page,
}) => {
  await login(page);
  const a = await (
      await page.request.post("/api/folders", { data: { name: "Parent" } })
    ).json(),
    b = await (
      await page.request.post("/api/folders", {
        data: { name: "Child", parent_id: a.id },
      })
    ).json();
  expect(
    (
      await page.request.patch(`/api/folders/${a.id}`, {
        data: { parent_id: b.id },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await page.request.patch(`/api/folders/${a.id}`, {
        data: { name: "Renamed parent" },
      })
    ).ok(),
  ).toBeTruthy();
  expect(
    (
      await page.request.patch(`/api/folders/${b.id}`, {
        data: { parent_id: null },
      })
    ).ok(),
  ).toBeTruthy();
});

test("real native, scanned, mixed, purchase-order and missing-number PDFs preserve evidence", async ({
  page,
}) => {
  test.setTimeout(600000);
  await login(page);
  for (const [name, kind] of [
    ["native-invoice.pdf", "native"],
    ["scanned-invoice.pdf", "scanned"],
    ["mixed-invoice.pdf", "mixed"],
    ["purchase-order.pdf", "native"],
    ["missing-number.pdf", "native"],
  ]) {
    const d = await upload(page.request, name),
      r = await start(page.request, d);
    await finished(page.request, r.id);
    const findings = await (
      await page.request.get(`/api/runs/${r.id}/pages`)
    ).json();
    expect(findings[0].classification).toBe(kind);
    const fields = await (
      await page.request.get(`/api/documents/${d.id}/fields`)
    ).json();
    if (kind === "native" && name === "native-invoice.pdf")
      expect(fields.length).toBe(5);
    if (name === "mixed-invoice.pdf")
      expect(findings[0].text).toContain("INV-1001");
    if (name === "missing-number.pdf")
      expect(fields.some((f) => f.name === "invoice_number")).toBeFalsy();
  }
});

test("skipped OCR page remains visible; correction updates current-revision search", async ({
  page,
}) => {
  test.setTimeout(300000);
  await login(page);
  const d = await upload(page.request, "skipped-page.pdf"),
    r = await start(page.request, d);
  await finished(page.request, r.id);
  const findings = await (
    await page.request.get(`/api/runs/${r.id}/pages`)
  ).json();
  expect(findings).toHaveLength(2);
  // This suite runs with OCR intentionally unset in the dev fixture environment.
  if (!process.env.OCR_ENDPOINT) {
    expect(findings[1].skipped).toBeTruthy();
    expect(
      (
        await (
          await page.request.get(`/api/documents/${d.id}/search?q=INV`)
        ).json()
      ).gaps.length,
    ).toBe(1);
  }
  const fields = await (
      await page.request.get(`/api/documents/${d.id}/fields`)
    ).json(),
    field = fields.find((f) => f.name === "invoice_number");
  expect(
    (
      await page.request.get(
        `/api/documents/${d.id}/fields/${field.id}/evidence`,
      )
    ).status(),
  ).toBe(200);
  const correction = await page.request.post(
    `/api/documents/${d.id}/fields/${field.id}/corrections`,
    {
      data: {
        value: "INV-CORRECTED",
        reason: "Browser acceptance test source review",
      },
    },
  );
  expect(correction.status()).toBe(201);
  const results = await (
    await page.request.get(
      `/api/documents/${d.id}/search?q=INV-CORRECTED&field=invoice_number`,
    )
  ).json();
  expect(results.fields[0].value).toBe("INV-CORRECTED");
  expect(results.fields[0].machine_value).toBe("INV-1001");
  expect(results.fields[0].page_id).toBe(field.page_id);
  expect(results.revision).toBe(2);
  const again = await page.request.post(`/api/runs/${r.id}/rerun`);
  expect(again.status()).toBe(201);
  const second = await again.json();
  expect(second.id).not.toBe(r.id);
  await finished(page.request, second.id);
  expect(
    (await page.request.get(`/api/runs/${r.id}/stages`)).ok(),
  ).toBeTruthy();
});

test("duplicate delivery executes once; abandoned pending delivery is reclaimed", async ({
  page,
}) => {
  test.setTimeout(300000);
  await login(page);
  await workerCommand("stop-worker");
  const d = await upload(page.request),
    r = await start(page.request, d);
  const { redis } = await import("../lib/core.mjs");
  try {
    await redis.xgroup(
      "CREATE",
      "invoice:runs",
      "invoice-workers",
      "0",
      "MKSTREAM",
    );
  } catch (e) {
    if (!String(e).includes("BUSYGROUP")) throw e;
  }
  // Leave an actually pending delivery owned by a consumer that never finishes.
  const message = await redis.xadd("invoice:runs", "*", "run_id", r.id);
  await redis.xclaim(
    "invoice:runs",
    "invoice-workers",
    "crashed-test-consumer",
    0,
    message,
    "FORCE",
    "IDLE",
    65000,
  );
  await redis.xadd("invoice:runs", "*", "run_id", r.id);
  await workerCommand("start-worker");
  await finished(page.request, r.id);
  const events = await pool.query(
    "SELECT count(*)::int AS count FROM events WHERE run_id=$1 AND type='run.completed'",
    [r.id],
  );
  expect(events.rows[0].count).toBe(1);
  const fields = await pool.query(
    "SELECT count(*)::int AS count FROM fields WHERE run_id=$1",
    [r.id],
  );
  expect(fields.rows[0].count).toBe(5);
  // Hold the run in the active state so this asserts the API's concurrency
  // guard rather than depending on how quickly the worker completes it.
  await workerCommand("stop-worker");
  const competing = await Promise.all([
    page.request.post(`/api/documents/${d.id}/runs`),
    page.request.post(`/api/documents/${d.id}/runs`),
  ]);
  expect(competing.map((x) => x.status()).sort()).toEqual([201, 409]);
  const next = await competing.find((x) => x.status() === 201).json();
  await workerCommand("start-worker");
  await finished(page.request, next.id);
  redis.disconnect();
});

test("PostgreSQL outbox survives Redis outage and SSE keeps polling committed updates", async ({
  page,
}) => {
  await login(page);
  const d = await upload(page.request);
  await workerCommand("stop-redis");
  try {
    const r = await start(page.request, d);
    expect(
      (
        await pool.query("SELECT run_id FROM dispatch_outbox WHERE run_id=$1", [
          r.id,
        ])
      ).rowCount,
    ).toBe(1);
    expect(
      (await (await page.request.get(`/api/runs/${r.id}`)).json()).status,
    ).toBe("queued");
    await page.request.patch(`/api/documents/${d.id}`, {
      data: { name: "Redis recovery invoice" },
    });
    await expect(
      page.getByRole("link", { name: /Redis recovery invoice/ }),
    ).toBeVisible();
    await workerCommand("start-redis");
    await finished(page.request, r.id);
  } finally {
    await workerCommand("start-redis");
  }
});

test("disconnect during a queued run replays each missed processing event once", async ({
  page,
}) => {
  await login(page);
  await workerCommand("stop-worker");
  const d = await upload(page.request),
    r = await start(page.request, d);
  const cursor = (
    await pool.query(
      "SELECT event_seq FROM users WHERE id=(SELECT user_id FROM runs WHERE id=$1)",
      [r.id],
    )
  ).rows[0].event_seq;
  // No live stream is connected for this consumer while the real worker executes.
  await workerCommand("start-worker");
  await finished(page.request, r.id);
  const text = await page.evaluate(async (cursor) => {
    const response = await fetch(`/api/events?once=true&after=${cursor}`);
    return response.text();
  }, cursor);
  const events = text
    .split("\n\n")
    .filter((x) => x.includes("event: update"))
    .map((x) => JSON.parse(x.split("\ndata: ")[1]));
  const runEvents = events.filter((e) => e.run_id === r.id);
  expect(runEvents.some((e) => e.type === "run.started")).toBeTruthy();
  expect(runEvents.filter((e) => e.type === "run.completed")).toHaveLength(1);
  expect(new Set(runEvents.map((e) => e.seq)).size).toBe(runEvents.length);
  const last = events.at(-1).seq;
  const second = await page.evaluate(
    async (cursor) =>
      (await fetch(`/api/events?once=true&after=${cursor}`)).text(),
    last,
  );
  expect(second).not.toContain("event: update");
});
