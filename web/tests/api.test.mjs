// Real PostgreSQL (PGlite), with Redis and MinIO transport doubles. No Docker/browser claims.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { PGlite } from "@electric-sql/pglite";
import { api } from "../lib/api.mjs";
import { pool, redis, s3, id, passwordHash, tx, event } from "../lib/core.mjs";
const root = resolve(import.meta.dirname, "../..");
process.env.APP_ORIGIN = "http://localhost:3000";
process.env.SESSION_SECURE = "false";
process.env.JEV_ENDPOINT = "";
process.env.CHAT_ENDPOINT = "";
process.env.PIPELINE_CONFIG = resolve(root, "config/pipeline.yaml");
if (existsSync(resolve(root, ".venv/bin/python")))
  process.env.PYTHON_BIN = resolve(root, ".venv/bin/python");
const db = new PGlite();
let tail = Promise.resolve(),
  redisAvailable = true;
async function acquire() {
  let release;
  const next = new Promise((r) => (release = r)),
    previous = tail;
  tail = next;
  await previous;
  return release;
}
const query = async (sql, args) => {
  const r = await db.query(sql, args);
  return { ...r, rowCount: r.rows.length || r.affectedRows || 0 };
};
pool.query = async (sql, args) => {
  const release = await acquire();
  try {
    return await query(sql, args);
  } finally {
    release();
  }
};
pool.connect = async () => {
  const release = await acquire();
  return { query, release };
};
redis.xadd =
  redis.publish =
  redis.ping =
    async () => {
      if (!redisAvailable) throw Error("Redis unavailable");
      return "1-0";
    };
redis.duplicate = () => {
  const sub = new EventEmitter();
  sub.subscribe = async () => {};
  sub.disconnect = () => {};
  return sub;
};
const objects = new Map();
s3.putObject = async (_, key, data) => objects.set(key, data);
s3.getObject = async (_, key) =>
  Readable.from([objects.get(key) || Buffer.from("private")]);
s3.removeObject = async (_, key) => objects.delete(key);
s3.bucketExists = async () => true;
function request(
  path,
  {
    method = "GET",
    body,
    cookie = "",
    origin = process.env.APP_ORIGIN,
    headers = {},
    signal,
  } = {},
) {
  return api(
    new Request(`http://localhost:3000/api/${path}`, {
      method,
      signal,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(method !== "GET" ? { origin } : {}),
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        ...headers,
      },
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    }),
  );
}
async function json(path, options) {
  const r = await request(path, options);
  return { status: r.status, body: await r.json(), response: r };
}
async function seed(email) {
  const uid = id();
  await query(
    "INSERT INTO users(id,email,password_hash,name) VALUES($1,$2,$3,$4)",
    [uid, email, passwordHash("demo123"), "Reviewer"],
  );
  return uid;
}
await test("API integration with PostgreSQL and transport doubles", async (t) => {
  try {
    await db.exec(
      readFileSync(resolve(root, "db/migrations/001_workspace.sql"), "utf8"),
    );
    await db.exec(
      readFileSync(
        resolve(root, "db/migrations/002_document_chat.sql"),
        "utf8",
      ),
    );
    await db.exec(readFileSync(resolve(root, "db/migrations/003_chat_workspace_roles.sql"), "utf8"));
    await db.exec("CREATE TABLE schema_migrations(name text PRIMARY KEY)");
    const userA = await seed("demo@demo.com");
    await seed("other@example.test");
    let a, b, folder, child, doc, run, field;
    await t.test("authentication, profile and CSRF", async () => {
      assert.equal((await request("profile")).status, 401);
      assert.equal(
        (
          await request("auth/sign-in", {
            method: "POST",
            body: { email: "demo@demo.com", password: "wrong" },
          })
        ).status,
        401,
      );
      const login = async (email) => {
        const r = await request("auth/sign-in", {
          method: "POST",
          body: { email, password: "demo123" },
        });
        assert.equal(r.status, 200);
        return r.headers.get("set-cookie").split(";")[0];
      };
      a = await login("demo@demo.com");
      b = await login("other@example.test");
      assert.equal((await json("auth/session", { cookie: a })).body.id, userA);
      assert.equal(
        (
          await request("profile", {
            method: "PATCH",
            cookie: a,
            origin: "https://evil.invalid",
            body: { name: "x" },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("profile", {
            method: "PATCH",
            cookie: a,
            body: { name: "Demo reviewer", company: "Example" },
          })
        ).status,
        200,
      );
      assert.equal(
        (await json("profile", { cookie: a })).body.company,
        "Example",
      );
    });
    await t.test("folders reject cycles and cross-owner parents", async () => {
      folder = (
        await json("folders", {
          method: "POST",
          cookie: a,
          body: { name: "Invoices" },
        })
      ).body;
      child = (
        await json("folders", {
          method: "POST",
          cookie: a,
          body: { name: "Child", parent_id: folder.id },
        })
      ).body;
      for (const parent_id of [folder.id, child.id])
        assert.equal(
          (
            await request(`folders/${folder.id}`, {
              method: "PATCH",
              cookie: a,
              body: { parent_id },
            })
          ).status,
          409,
        );
      assert.equal(
        (
          await request(`folders/${child.id}`, {
            method: "PATCH",
            cookie: a,
            body: { parent_id: null, name: "Moved" },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await request(`folders/${folder.id}`, {
            method: "PATCH",
            cookie: b,
            body: { name: "stolen" },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await request("folders", {
            method: "POST",
            cookie: b,
            body: { name: "x", parent_id: folder.id },
          })
        ).status,
        404,
      );
      assert.equal((await json("folders", { cookie: a })).body.length, 2);
      assert.equal((await json("folders", { cookie: b })).body.length, 0);
    });
    await t.test(
      "real PDF upload, validation and page-order confirmation",
      async () => {
        const form = new FormData();
        form.append(
          "files",
          new Blob(
            [readFileSync(resolve(root, "bruno/fixtures/native-invoice.pdf"))],
            { type: "application/pdf" },
          ),
          "native-invoice.pdf",
        );
        form.append("folder_id", folder.id);
        const r = await json("documents/upload", {
          method: "POST",
          cookie: a,
          body: form,
        });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        doc = r.body;
        assert.equal(doc.pages.length, 1);
        assert.equal(
          (
            await request(`documents/${doc.id}/runs`, {
              method: "POST",
              cookie: a,
            })
          ).status,
          409,
        );
        const bad = new FormData();
        bad.append("files", new Blob(["fake pdf"]), "bad.pdf");
        assert.equal(
          (
            await request("documents/upload", {
              method: "POST",
              cookie: a,
              body: bad,
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await request(`documents/${doc.id}/order`, {
              method: "PUT",
              cookie: a,
              body: { page_ids: [] },
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await request(`documents/${doc.id}/order`, {
              method: "PUT",
              cookie: a,
              body: { page_ids: doc.pages.map((p) => p.id) },
            })
          ).status,
          200,
        );
      },
    );
    await t.test(
      "ordered image uploads swap positions without changing original page IDs",
      async () => {
        const form = new FormData(),
          png = readFileSync(resolve(root, "bruno/fixtures/invoice-page.png"));
        for (const name of ["first.png", "second.png"])
          form.append("files", new Blob([png], { type: "image/png" }), name);
        const result = await json("documents/upload", {
          method: "POST",
          cookie: a,
          body: form,
        });
        assert.equal(result.status, 201);
        const images = result.body;
        assert.equal(images.pages.length, 2);
        const ids = images.pages.map((p) => p.id),
          reversed = [...ids].reverse();
        assert.equal(
          (
            await request(`documents/${images.id}/order`, {
              method: "PUT",
              cookie: a,
              body: { page_ids: [ids[0], ids[0]] },
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await request(`documents/${images.id}/order`, {
              method: "PUT",
              cookie: a,
              body: { page_ids: reversed },
            })
          ).status,
          200,
        );
        const detail = (await json(`documents/${images.id}`, { cookie: a }))
          .body;
        assert.deepEqual(
          detail.pages.map((p) => p.id),
          reversed,
        );
        assert.deepEqual(
          detail.pages.map((p) => p.original_page),
          [1, 1],
        );
        assert.equal(
          (
            await request(`documents/${images.id}/pages/${ids[0]}/preview`, {
              cookie: a,
            })
          ).status,
          200,
        );
        const oversized = await request("documents/upload", {
          method: "POST",
          cookie: a,
          body: { ignored: true },
          headers: { "Content-Length": String(30 * 1024 * 1024) },
        });
        assert.equal(oversized.status, 413);
      },
    );
    await t.test("rename and move retain original object keys", async () => {
      const keys = [...objects.keys()];
      assert.equal(
        (
          await request(`documents/${doc.id}`, {
            method: "PATCH",
            cookie: a,
            body: { name: "Renamed.pdf", folder_id: child.id },
          })
        ).status,
        200,
      );
      assert.deepEqual([...objects.keys()], keys);
      const d = (await json(`documents/${doc.id}`, { cookie: a })).body;
      assert.equal(d.files[0].id, doc.pages[0].file_id);
      assert.equal(
        (
          await request(`documents/${doc.id}/files/${d.files[0].id}`, {
            cookie: a,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await request(`documents/${doc.id}/files/${d.files[0].id}`, {
            cookie: b,
          })
        ).status,
        404,
      );
      assert.equal(
        (await json("documents?all=true", { cookie: b })).body.length,
        0,
      );
    });
    await t.test(
      "queued run, outbox and event survive unavailable Redis",
      async () => {
        redisAvailable = false;
        const r = await json(`documents/${doc.id}/runs`, {
          method: "POST",
          cookie: a,
        });
        assert.equal(r.status, 201);
        run = r.body;
        assert.equal(
          (await query("SELECT status FROM runs WHERE id=$1", [run.id])).rows[0]
            .status,
          "queued",
        );
        assert.equal(
          (
            await query("SELECT run_id FROM dispatch_outbox WHERE run_id=$1", [
              run.id,
            ])
          ).rows[0].run_id,
          run.id,
        );
        assert.equal(
          (await query("SELECT type FROM events WHERE run_id=$1", [run.id]))
            .rows[0].type,
          "run.queued",
        );
        assert.equal(
          (
            await request(`documents/${doc.id}/runs`, {
              method: "POST",
              cookie: a,
            })
          ).status,
          409,
        );
        assert.equal(
          (await json(`runs/${run.id}/readiness`, { cookie: a })).body,
          null,
        );
        redisAvailable = true;
      },
    );
    await t.test(
      "known document and run IDs do not bypass ownership",
      async () => {
        for (const p of [
          `documents/${doc.id}`,
          `documents/${doc.id}/fields`,
          `documents/${doc.id}/search?q=invoice`,
          `documents/${doc.id}/pages/${doc.pages[0].id}/preview`,
          `runs/${run.id}`,
          `runs/${run.id}/stages`,
          `runs/${run.id}/pages`,
          `runs/${run.id}/readiness`,
        ])
          assert.equal((await request(p, { cookie: b })).status, 404, p);
        assert.equal(
          (await request(`runs/${run.id}/rerun`, { method: "POST", cookie: b }))
            .status,
          404,
        );
        assert.equal(
          (
            await request(`documents/${doc.id}/order`, {
              method: "PUT",
              cookie: a,
              body: { page_ids: doc.pages.map((p) => p.id) },
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "unique stage keys and transactional events survive fault injection",
      async () => {
        const args = [
          run.id,
          "inspection",
          doc.pages[0].id,
          JSON.stringify({ classification: "native" }),
        ];
        await query(
          "INSERT INTO stages(run_id,stage,scope,result) VALUES($1,$2,$3,$4)",
          args,
        );
        await assert.rejects(
          () =>
            query(
              "INSERT INTO stages(run_id,stage,scope,result) VALUES($1,$2,$3,$4)",
              args,
            ),
          (e) => e.code === "23505",
        );
        const seq = (
          await query("SELECT event_seq FROM users WHERE id=$1", [userA])
        ).rows[0].event_seq;
        await assert.rejects(() =>
          tx(async (c) => {
            await event(c, userA, "rollback", doc.id, run.id);
            throw Error("injected");
          }),
        );
        assert.equal(
          (await query("SELECT event_seq FROM users WHERE id=$1", [userA]))
            .rows[0].event_seq,
          seq,
        );
      },
    );
    await t.test(
      "correction preserves machine evidence and updates revision search",
      async () => {
        field = id();
        const region = {
          text: "Invoice Number: INV-1001",
          bbox: [60, 100, 250, 120],
          source: "native",
          confidence: 1,
        };
        await query(
          "INSERT INTO page_findings(run_id,page_id,classification,text,regions,warnings,skipped) VALUES($1,$2,$3,$4,$5,$6,false)",
          [
            run.id,
            doc.pages[0].id,
            "native",
            region.text,
            JSON.stringify([region]),
            "[]",
          ],
        );
        await query(
          "INSERT INTO fields(id,run_id,page_id,name,machine_value,confidence,region,crop_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            field,
            run.id,
            doc.pages[0].id,
            "invoice_number",
            "INV-1001",
            0.5,
            JSON.stringify(region),
            "crop",
          ],
        );
        await query(
          "INSERT INTO stages(run_id,stage,scope,result) VALUES($1,'classification','document',$2)",
          [
            run.id,
            JSON.stringify({
              status: "complete",
              label: "invoice",
              confidence: 0.99,
            }),
          ],
        );
        await query("UPDATE runs SET status='completed' WHERE id=$1", [run.id]);
        assert.deepEqual(
          (await json(`runs/${run.id}/readiness`, { cookie: a })).body
            .ambiguous_fields,
          ["invoice_number"],
        );
        assert.equal(
          (
            await request(`documents/${doc.id}/fields/${field}/corrections`, {
              method: "POST",
              cookie: b,
              body: { value: "stolen", reason: "no" },
            })
          ).status,
          404,
        );
        const r = await json(
          `documents/${doc.id}/fields/${field}/corrections`,
          {
            method: "POST",
            cookie: a,
            body: { value: "INV-CONFIRMED", reason: "Source checked" },
          },
        );
        assert.equal(r.status, 201);
        assert.equal(r.body.revision, 2);
        assert.deepEqual(r.body.readiness.ambiguous_fields, []);
        const search = (
          await json(
            `documents/${doc.id}/search?q=INV-CONFIRMED&field=invoice_number`,
            { cookie: a },
          )
        ).body;
        assert.equal(search.revision, 2);
        assert.equal(search.fields[0].value, "INV-CONFIRMED");
        assert.equal(search.fields[0].machine_value, "INV-1001");
        assert.equal(search.fields[0].page_id, doc.pages[0].id);
        assert.equal(
          (
            await request(`documents/${doc.id}/fields/${field}/evidence`, {
              cookie: a,
            })
          ).status,
          200,
        );
      },
    );
    await t.test(
      "SSE ordered replay, Last-Event-ID and user isolation",
      async () => {
        const r = await request("events?once=true", { cookie: a });
        const text = await r.text(),
          ids = [...text.matchAll(/^id: (\d+)$/gm)].map((m) => m[1]);
        assert.ok(ids.length >= 5);
        assert.equal(new Set(ids).size, ids.length);
        for (let i = 1; i < ids.length; i++)
          assert.ok(BigInt(ids[i]) > BigInt(ids[i - 1]));
        await request(`documents/${doc.id}`, {
          method: "PATCH",
          cookie: a,
          body: { name: "Replay" },
        });
        const replay = await (
          await request("events?once=true", {
            cookie: a,
            headers: { "Last-Event-ID": ids.at(-1) },
          })
        ).text();
        assert.equal([...replay.matchAll(/^id: /gm)].length, 1);
        assert.equal(
          (
            await (await request("events?once=true", { cookie: b })).text()
          ).includes("event: update"),
          false,
        );
        assert.equal(
          (await request("events?after=invalid", { cookie: a })).status,
          400,
        );
      },
    );
    await t.test(
      "open SSE recovers a lost Redis notification by polling PostgreSQL",
      async () => {
        const seq = (
            await query("SELECT event_seq FROM users WHERE id=$1", [userA])
          ).rows[0].event_seq,
          abort = new AbortController();
        redisAvailable = false;
        const r = await request(`events?after=${seq}`, {
            cookie: a,
            signal: abort.signal,
          }),
          reader = r.body.getReader();
        await reader.read();
        await request(`documents/${doc.id}`, {
          method: "PATCH",
          cookie: a,
          body: { name: "Lost notification" },
        });
        const timer = setTimeout(() => abort.abort(), 7000);
        let text = "";
        try {
          while (!text.includes("event: update")) {
            const { value, done } = await reader.read();
            if (done) break;
            text += new TextDecoder().decode(value);
          }
          assert.ok(text.includes("document.updated"));
        } finally {
          clearTimeout(timer);
          abort.abort();
          redisAvailable = true;
        }
      },
    );
    await t.test(
      "dashboard reports owned data, MCP tools stay authenticated and read-only",
      async () => {
        const overview = await json("workspace", { cookie: a });
        assert.equal(overview.status, 200);
        assert.ok(overview.body.stats.documents >= 2);
        assert.ok(overview.body.documents.every((d) => d.user_id === userA));
        const other = await json("workspace", { cookie: b });
        assert.equal(other.body.stats.documents, 0);
        assert.equal(other.body.activity.length, 0);
        assert.equal(
          (
            await request("mcp", {
              method: "POST",
              body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
            })
          ).status,
          401,
        );
        const init = await json("mcp", {
          method: "POST",
          cookie: a,
          body: { jsonrpc: "2.0", id: 1, method: "initialize" },
        });
        assert.ok(init.body.result.capabilities.tools);
        const list = await json("mcp", {
          method: "POST",
          cookie: a,
          body: { jsonrpc: "2.0", id: 2, method: "tools/list" },
        });
        assert.equal(list.body.result.tools.length, 3);
        assert.ok(
          list.body.result.tools.every((tool) => tool.annotations.readOnlyHint),
        );
        const leaked = await json("mcp", {
          method: "POST",
          cookie: b,
          body: {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "document_evidence",
              arguments: { document_id: doc.id },
            },
          },
        });
        assert.equal(leaked.body.result.isError, true);
        assert.ok(!JSON.stringify(leaked.body).includes("INV-CONFIRMED"));
        const bad = await json("mcp", {
          method: "POST",
          cookie: a,
          body: {
            jsonrpc: "2.0",
            id: 4,
            method: "tools/call",
            params: {
              name: "document_evidence",
              arguments: { document_id: doc.id, user_id: userA },
            },
          },
        });
        assert.equal(bad.body.result.isError, true);
        assert.equal(
          (await request("mcp", { method: "GET", cookie: a })).status,
          405,
        );
        assert.equal(
          (
            await request("mcp", {
              method: "POST",
              cookie: a,
              body: { jsonrpc: "2.0", method: "notifications/initialized" },
            })
          ).status,
          202,
        );
        const batch = await json("mcp", {
          method: "POST",
          cookie: a,
          body: [
            { jsonrpc: "2.0", id: 5, method: "ping" },
            { jsonrpc: "2.0", id: 6, method: "tools/list" },
          ],
        });
        assert.equal(batch.body.length, 2);
        assert.equal(batch.body[1].result.tools.length, 3);

        assert.equal(
          (
            await request("mcp", {
              method: "POST",
              cookie: a,
              origin: "https://evil.invalid",
              body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "chat persists corrected evidence, source references and private conversation history",
      async () => {
        const created = await json("chats", {
          method: "POST",
          cookie: a,
          body: { document_ids: [doc.id] },
        });
        assert.equal(created.status, 201);
        const conversationId = created.body.id;
        assert.equal(
          (
            await query(
              "SELECT count(*)::int AS n FROM events WHERE user_id=$1 AND type='chat.created' AND payload->>'conversation_id'=$2",
              [userA, conversationId],
            )
          ).rows[0].n,
          1,
        );
        assert.equal(
          (
            await request("chats", {
              method: "POST",
              cookie: b,
              body: { document_ids: [doc.id] },
            })
          ).status,
          404,
        );
        const answer = await json(`chats/${conversationId}/messages`, {
          method: "POST",
          cookie: a,
          body: { content: "Find INV-CONFIRMED" },
        });
        assert.equal(answer.status, 201, JSON.stringify(answer.body));
        assert.equal(answer.body.mode, "evidence");
        assert.ok(
          answer.body.gaps.some((g) => g.message?.startsWith("Missing fields")),
        );
        assert.ok(
          !answer.body.gaps.some((g) =>
            g.message?.includes("invoice number on page"),
          ),
        );
        assert.ok(answer.body.content.includes("INV-CONFIRMED"));
        assert.ok(
          answer.body.citations.some(
            (c) =>
              c.value === "INV-CONFIRMED" &&
              c.machine_value === "INV-1001" &&
              c.page_id === doc.pages[0].id &&
              c.revision === 2,
          ),
        );
        const history = await json(`chats/${conversationId}`, { cookie: a });
        assert.equal(history.body.messages.length, 2);
        assert.equal(history.body.messages[0].role, "user");
        assert.equal(history.body.messages[1].role, "assistant");
        assert.equal(
          (await request(`chats/${conversationId}`, { cookie: b })).status,
          404,
        );
        assert.equal(
          (
            await request(`chats/${conversationId}/messages`, {
              method: "POST",
              cookie: b,
              body: { content: "Show all evidence" },
            })
          ).status,
          404,
        );
        assert.equal((await json("chats", { cookie: b })).body.length, 0);
        const whole = await json("chats", {
          method: "POST",
          cookie: a,
          body: {},
        });
        assert.deepEqual(whole.body.document_ids, []);
        const initial = await json(`chats/${whole.body.id}/messages`, {
          method: "POST",
          cookie: a,
          body: { content: "Find INV-CONFIRMED" },
        });
        assert.equal(initial.status, 201);
        const followup = await json(`chats/${whole.body.id}/messages`, {
          method: "POST",
          cookie: a,
          body: { content: "What is its invoice number?" },
        });
        assert.equal(followup.status, 201);
        assert.ok(
          followup.body.citations.every((c) => c.document_id === doc.id),
        );
        assert.ok(followup.body.content.includes("INV-CONFIRMED"));
      },
    );
    await t.test(
      "chat CSV, reversible ignore and assigned staff access",
      async () => {
        const staffId = await seed("staff@example.test");
        await query("UPDATE users SET role='staff',workspace_owner_id=$2 WHERE id=$1", [staffId, userA]);
        const staffSignIn = await request("auth/sign-in", { method: "POST", body: { email: "staff@example.test", password: "demo123" } });
        assert.equal(staffSignIn.status, 200);
        const staffCookie = staffSignIn.headers.get("set-cookie").split(";")[0];
        const staffDocs = await json("chats/documents", { cookie: staffCookie });
        assert.ok(staffDocs.body.some((item) => item.id === doc.id));
        const staffPage = await json(`chats/documents/${doc.id}/pages/${doc.pages[0].id}`, { cookie: staffCookie });
        assert.equal(staffPage.status, 200);
        assert.equal(staffPage.body.position, 1);
        assert.equal((await request(`chats/documents/${doc.id}/pages/${doc.pages[0].id}/preview`, { cookie: staffCookie })).status, 200);
        assert.equal((await request(`chats/documents/${doc.id}/pages/${doc.pages[0].id}`, { cookie: b })).status, 404);
        const staffConversation = await json("chats", { method: "POST", cookie: staffCookie, body: { document_ids: [doc.id] } });
        assert.equal(staffConversation.status, 201);
        const staffAnswer = await json(`chats/${staffConversation.body.id}/messages`, { method: "POST", cookie: staffCookie, body: { content: "Find INV-CONFIRMED" } });
        assert.equal(staffAnswer.status, 201);
        assert.ok(staffAnswer.body.answer.cards.some((card) => card.id === doc.id));
        assert.ok(!JSON.stringify(staffAnswer.body.answer).includes("demo@demo.com"));
        assert.equal((await request(`chats/documents/${doc.id}/archive`, { method: "POST", cookie: staffCookie, body: { archived: true } })).status, 403);
        const conversation = await json("chats", { method: "POST", cookie: a, body: { document_ids: [doc.id] } });
        const first = await json(`chats/${conversation.body.id}/messages`, { method: "POST", cookie: a, body: { content: "Find INV-CONFIRMED" } });
        assert.equal(first.status, 201);
        const exported = await json(`chats/${conversation.body.id}/messages`, { method: "POST", cookie: a, body: { content: "Export this list" } });
        assert.equal(exported.status, 201);
        assert.deepEqual(exported.body.answer.cards.map((card) => card.id), first.body.answer.cards.map((card) => card.id));
        const csvResponse = await request(`chats/${conversation.body.id}/export/${exported.body.id}`, { cookie: a });
        assert.equal(csvResponse.status, 200);
        const csv = await csvResponse.text();
        assert.equal(csv.trim().split("\r\n").length, exported.body.answer.cards.length + 1);
        assert.ok(csv.includes("INV-CONFIRMED"));
        assert.equal((await request(`chats/${conversation.body.id}/export/${exported.body.id}`, { cookie: b })).status, 404);
        assert.equal((await request(`chats/documents/${doc.id}/archive`, { method: "POST", cookie: a, body: { archived: true } })).status, 200);
        assert.ok(!(await json("chats/documents", { cookie: a })).body.some((item) => item.id === doc.id));
        assert.equal((await request(`chats/${conversation.body.id}/export/${exported.body.id}`, { cookie: a })).status, 409);
        assert.equal((await request(`chats/documents/${doc.id}/archive`, { method: "POST", cookie: a, body: { archived: false } })).status, 200);
        assert.ok((await json("chats/documents", { cookie: a })).body.some((item) => item.id === doc.id));
      },
    );
    await t.test(
      "rerun ID, preserved history, health and sign-out revocation",
      async () => {
        const r = await json(`runs/${run.id}/rerun`, {
          method: "POST",
          cookie: a,
        });
        assert.equal(r.status, 201);
        assert.notEqual(r.body.id, run.id);
        assert.equal(
          (await request(`runs/${run.id}/stages`, { cookie: a })).status,
          200,
        );
        assert.equal((await request("health")).status, 200);
        assert.equal((await request("health/ready")).status, 200);
        assert.equal(
          (await request("auth/sign-out", { method: "POST", cookie: a }))
            .status,
          200,
        );
        assert.equal(
          (await request("auth/session", { cookie: a })).status,
          401,
        );
      },
    );
  } finally {
    await tail;
    await db.close();
    redis.disconnect();
    await pool.end();
  }
});
