import { workspace } from "./workspace.mjs";
import { mcp } from "./mcp.mjs";
import { createConversation, ownedConversation, sendMessage, listChatDocuments, listIgnoredChatDocuments, archiveFromChat, exportChatResult } from "./chat.mjs";
import { Readable } from "node:stream";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import {
  pool,
  redis,
  s3,
  bucket,
  id,
  hash,
  passwordHash,
  verifyPassword,
  tx,
  event,
  wake,
  fail,
  str,
  uuid,
  session,
  csrf,
  ownedDoc,
  ownedFolder,
  config,
  jsonBody,
  boundedBody,
  dispatch,
} from "./core.mjs";
import { readiness } from "./readiness.mjs";
import { eventStream } from "./events.mjs";
const exec = promisify(execFile);
const ok = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const cookie = (token, age) =>
  `session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.SESSION_SECURE === "false" ? "" : "; Secure"}`;
async function fieldsFor(doc) {
  return (
    await pool.query(
      `SELECT f.*,p.position,p.original_page,COALESCE(c.value,f.machine_value) AS value,c.revision AS correction_revision,c.reason AS correction_reason FROM fields f JOIN pages p ON p.id=f.page_id LEFT JOIN LATERAL (SELECT * FROM corrections WHERE field_id=f.id ORDER BY revision DESC LIMIT 1) c ON true WHERE f.run_id=$1 ORDER BY f.name`,
      [doc.current_run_id],
    )
  ).rows;
}
async function viewReadiness(c, doc) {
  const {
    rows: [run],
  } = await c.query("SELECT * FROM runs WHERE id=$1", [doc.current_run_id]);
  if (!run || run.status !== "completed") return null;
  const { rows: findings } = await c.query(
    "SELECT * FROM page_findings WHERE run_id=$1",
    [run.id],
  );
  const { rows: fields } = await c.query(
    "SELECT * FROM fields WHERE run_id=$1",
    [run.id],
  );
  const { rows: corrections } = await c.query(
    "SELECT DISTINCT ON(field_id) * FROM corrections WHERE document_id=$1 ORDER BY field_id,revision DESC",
    [doc.id],
  );
  const {
    rows: [stage],
  } = await c.query(
    "SELECT result FROM stages WHERE run_id=$1 AND stage='classification' AND scope='document'",
    [run.id],
  );
  return readiness({
    findings,
    classification: stage?.result,
    fields,
    corrections: Object.fromEntries(corrections.map((x) => [x.field_id, x])),
    config: run.config,
  });
}
async function startRun(user, document) {
  const result = await tx(async (c) => {
    const d = await ownedDoc(c, user.id, document, true);
    if (!d.page_order_confirmed)
      fail(409, "Confirm page order before processing");
    const existing = await c.query(
      "SELECT id FROM runs WHERE document_id=$1 AND status IN ('queued','running')",
      [document],
    );
    if (existing.rowCount) fail(409, "This document already has an active run");
    const cfg = config(),
      run = id();
    await c.query(
      "INSERT INTO runs(id,document_id,user_id,status,config,config_version,models) VALUES($1,$2,$3,'queued',$4,$5,$6)",
      [
        run,
        document,
        user.id,
        cfg,
        `${cfg.version}:${cfg.digest}`,
        {
          ocr: cfg.ocr.model,
          jev: cfg.classification.model || "unconfigured",
          extractor: "evidence-extractor-v1",
        },
      ],
    );
    await c.query("INSERT INTO dispatch_outbox(run_id) VALUES($1)", [run]);
    await c.query("UPDATE documents SET current_run_id=$2 WHERE id=$1", [
      document,
      run,
    ]);
    await event(c, user.id, "run.queued", document, run, { status: "queued" });
    return { id: run, document_id: document, status: "queued" };
  });
  void wake(user.id);
  void dispatch().catch(() => {});
  return ok(result, 201);
}
async function upload(req, user) {
  const cfg = config(),
    body = await boundedBody(req, cfg.upload.max_bytes + 1024 * 1024);
  const form = await new Request(req.url, {
    method: "POST",
    headers: { "content-type": req.headers.get("content-type") || "" },
    body,
  }).formData();
  const incoming = form.getAll("files");
  if (
    !incoming.length ||
    incoming.length > cfg.upload.max_files ||
    incoming.some((f) => typeof f === "string")
  )
    fail(400, "Choose one PDF or ordered PNG/JPEG images");
  const folder = form.get("folder_id") || null;
  await ownedFolder(pool, user.id, folder);
  const docId = id(),
    fileRows = [],
    pageRows = [],
    stored = [];
  let total = 0;
  const temp = await mkdtemp(join(tmpdir(), "invoice-"));
  try {
    for (let index = 0; index < incoming.length; index++) {
      const f = incoming[index],
        data = Buffer.from(await f.arrayBuffer());
      total += data.length;
      if (total > cfg.upload.max_bytes)
        fail(413, "Files exceed the upload size limit");
      const mime =
        data.subarray(0, 5).toString() === "%PDF-"
          ? "application/pdf"
          : data[0] === 0x89 && data.subarray(1, 4).toString() === "PNG"
            ? "image/png"
            : data[0] === 0xff && data[1] === 0xd8
              ? "image/jpeg"
              : null;
      if (!mime || (mime === "application/pdf" && incoming.length !== 1))
        fail(400, "Upload one PDF or ordered PNG/JPEG images");
      const fileId = id(),
        path = join(temp, String(index));
      await writeFile(path, data);
      let pages;
      try {
        const { stdout } = await exec(
          process.env.PYTHON_BIN || "python3",
          [
            "../worker/upload_inspect.py",
            path,
            mime,
            String(cfg.upload.max_pages),
            String(cfg.upload.max_image_pixels),
          ],
          { timeout: 15000, maxBuffer: 65536 },
        );
        pages = JSON.parse(stdout);
      } catch {
        fail(400, "Invalid, encrypted, or oversized document");
      }
      if (pageRows.length + pages.length > cfg.upload.max_pages)
        fail(413, "Too many pages");
      const key = `${user.id}/${docId}/originals/${fileId}`;
      await s3.putObject(bucket, key, data, data.length, {
        "Content-Type": mime,
      });
      stored.push(key);
      fileRows.push({
        id: fileId,
        name: f.name.slice(0, 200),
        object_key: key,
        mime,
        bytes: data.length,
        sha256: hash(data),
      });
      pages.forEach((page, n) =>
        pageRows.push({
          id: id(),
          file_id: fileId,
          original_page: n + 1,
          position: pageRows.length + 1,
          ...page,
        }),
      );
    }
    await tx(async (c) => {
      await c.query(
        "INSERT INTO documents(id,user_id,folder_id,name) VALUES($1,$2,$3,$4)",
        [
          docId,
          user.id,
          folder,
          str(form.get("name") || incoming[0].name, "Name"),
        ],
      );
      for (const f of fileRows)
        await c.query(
          "INSERT INTO files(id,document_id,object_key,name,mime,bytes,sha256) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [f.id, docId, f.object_key, f.name, f.mime, f.bytes, f.sha256],
        );
      for (const p of pageRows)
        await c.query(
          "INSERT INTO pages(id,document_id,file_id,original_page,position,width,height) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            p.id,
            docId,
            p.file_id,
            p.original_page,
            p.position,
            p.width,
            p.height,
          ],
        );
      await event(c, user.id, "document.uploaded", docId, null, {
        pages: pageRows.length,
      });
    });
    void wake(user.id);
    return ok({ id: docId, page_order_confirmed: false, pages: pageRows }, 201);
  } catch (e) {
    for (const key of stored)
      await s3.removeObject(bucket, key).catch(() => {});
    throw e;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
export async function api(req) {
  try {
    const url = new URL(req.url),
      p = url.pathname
        .replace(/^\/api\/?/, "")
        .split("/")
        .filter(Boolean),
      method = req.method;
    if (!["GET", "HEAD"].includes(method)) csrf(req);
    if (p.join("/") === "health" && method === "GET")
      return ok({ status: "available" });
    if (p.join("/") === "health/ready" && method === "GET") {
      try {
        await Promise.all([
          pool.query("SELECT 1 FROM schema_migrations LIMIT 1"),
          redis.ping(),
          s3.bucketExists(bucket).then((x) => {
            if (!x) throw Error();
          }),
        ]);
        return ok({ status: "ready" });
      } catch {
        return ok({ status: "not_ready" }, 503);
      }
    }
    if (p.join("/") === "auth/sign-in" && method === "POST") {
      const b = await jsonBody(req),
        email = str(b.email, "Email").toLowerCase(),
        password = str(b.password, "Password", 256),
        key = hash(email);
      const attempt = await pool.query(
        `INSERT INTO login_attempts(key,attempts) VALUES($1,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE login_attempts.attempts+1 END,window_start=CASE WHEN login_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE login_attempts.window_start END RETURNING attempts`,
        [key],
      );
      if (attempt.rows[0].attempts > 20)
        fail(429, "Too many attempts. Try again in 15 minutes.");
      const {
        rows: [u],
      } = await pool.query("SELECT * FROM users WHERE email=$1", [email]);
      const valid = verifyPassword(
        password,
        u?.password_hash ||
          passwordHash("invalid-password", "00000000000000000000000000000000"),
      );
      if (!u || !valid) fail(401, "Email or password is incorrect");
      const token = randomBytes(32).toString("hex");
      await pool.query(
        "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",
        [hash(token), u.id],
      );
      await pool.query("DELETE FROM login_attempts WHERE key=$1", [key]);
      return ok({ id: u.id, email: u.email, name: u.name }, 200, {
        "Set-Cookie": cookie(token, 604800),
      });
    }
    const user = await session(req);
    if (p.join("/") === "workspace" && method === "GET")
      return ok(await workspace(user));
    if (p.join("/") === "mcp" && ["GET", "POST"].includes(method))
      return await mcp(req, user);
    if (p[0] === "chats") {
      if (p.length === 2 && p[1] === "documents" && method === "GET")
        return ok(await listChatDocuments(user));
      if (p.length === 2 && p[1] === "ignored" && method === "GET")
        return ok(await listIgnoredChatDocuments(user));
      if (p.length === 4 && p[1] === "documents" && p[3] === "archive" && method === "POST")
        return ok(await archiveFromChat(user, p[2], (await jsonBody(req)).archived));
      if (p[1] === "documents" && p[3] === "pages" && [5, 6].includes(p.length) && method === "GET") {
        const document = await ownedDoc(pool, user.workspace_owner_id || user.id, p[2]);
        if (document.archived_at && user.role === "staff") fail(404, "Page not found");
        const { rows: [page] } = await pool.query(
          "SELECT p.id,p.position,p.original_page,p.width,p.height,p.preview_key,f.object_key,f.mime FROM pages p JOIN files f ON f.id=p.file_id WHERE p.id=$1 AND p.document_id=$2",
          [uuid(p[4]), document.id]);
        if (!page) fail(404, "Page not found");
        if (p.length === 6 && p[5] === "preview")
          return await objectResponse(page.preview_key || page.object_key, page.preview_key ? "image/png" : page.mime);
        const { rows: [run] } = await pool.query("SELECT status FROM runs WHERE id=$1", [document.current_run_id]);
        const { rows: [finding] } = run?.status === "completed" ? await pool.query(
          "SELECT text,skipped FROM page_findings WHERE run_id=$1 AND page_id=$2", [document.current_run_id, page.id]) : { rows: [] };
        return ok({ id: page.id, position: page.position, width: page.width, height: page.height,
          text: finding?.skipped ? "This page could not be read." : finding?.text || "No readable text is available yet.",
          preview_url: `/api/chats/documents/${document.id}/pages/${page.id}/preview`,
          mime: page.preview_key ? "image/png" : page.mime, original_page: page.original_page });
      }
      if (p.length === 1 && method === "GET")
        return ok(
          (
            await pool.query(
              "SELECT id,title,document_ids,created_at,updated_at FROM conversations WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 100",
              [user.id],
            )
          ).rows,
        );
      if (p.length === 1 && method === "POST")
        return ok(await createConversation(user, await jsonBody(req)), 201);
      if (p.length >= 2) {
        const conversation = await ownedConversation(user, p[1]);
        if (p.length === 4 && p[2] === "export" && method === "GET")
          return await exportChatResult(user, conversation.id, p[3]);
        if (p.length === 2 && method === "GET")
          return ok({
            ...conversation,
            messages: (
              await pool.query(
                "SELECT id,role,content,citations,gaps,mode,created_at FROM chat_messages WHERE conversation_id=$1 AND user_id=$2 ORDER BY ordinal",
                [conversation.id, user.id],
              )
            ).rows,
          });
        if (p.length === 3 && p[2] === "messages" && method === "POST")
          return ok(
            await sendMessage(user, conversation.id, await jsonBody(req)),
            201,
          );
      }
    }

    if (p.join("/") === "auth/sign-out" && method === "POST") {
      await pool.query("DELETE FROM sessions WHERE token_hash=$1", [
        user.tokenHash,
      ]);
      return ok({ signed_out: true }, 200, { "Set-Cookie": cookie("", 0) });
    }
    if (p.join("/") === "auth/session" && method === "GET")
      return ok({ id: user.id, email: user.email, name: user.name, role: user.role });
    if (p[0] === "profile" && p.length === 1) {
      if (method === "GET")
        return ok({
          id: user.id,
          email: user.email,
          name: user.name,
          company: user.company,
        });
      if (method === "PATCH") {
        const b = await jsonBody(req);
        const name = str(b.name, "Name"),
          company =
            typeof b.company === "string" ? b.company.trim().slice(0, 200) : "";
        await tx(async (c) => {
          await c.query("UPDATE users SET name=$2,company=$3 WHERE id=$1", [
            user.id,
            name,
            company,
          ]);
          await event(c, user.id, "profile.updated", null, null, {
            name,
            company,
          });
        });
        void wake(user.id);
        return ok({ name, company, email: user.email });
      }
    }
    if (p[0] === "events" && p.length === 1 && method === "GET")
      return eventStream(req, user);
    if (p[0] === "folders") {
      if (p.length === 1 && method === "GET")
        return ok(
          (
            await pool.query(
              "SELECT * FROM folders WHERE user_id=$1 ORDER BY name",
              [user.id],
            )
          ).rows,
        );
      if (p.length === 1 && method === "POST") {
        const b = await jsonBody(req),
          folder = id();
        await tx(async (c) => {
          await ownedFolder(c, user.id, b.parent_id);
          await c.query(
            "INSERT INTO folders(id,user_id,parent_id,name) VALUES($1,$2,$3,$4)",
            [folder, user.id, b.parent_id || null, str(b.name, "Name")],
          );
          await event(c, user.id, "folder.created", null, null, {
            folder_id: folder,
          });
        });
        void wake(user.id);
        return ok({ id: folder }, 201);
      }
      if (p.length === 2 && method === "PATCH") {
        const b = await jsonBody(req);
        await tx(async (c) => {
          await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
            user.id,
          ]);
          const f = await ownedFolder(c, user.id, p[1]);
          const parent =
            b.parent_id === undefined ? f.parent_id : b.parent_id || null;
          await ownedFolder(c, user.id, parent);
          if (parent) {
            const cycle = await c.query(
              "WITH RECURSIVE descendants AS (SELECT id FROM folders WHERE id=$1 AND user_id=$2 UNION ALL SELECT f.id FROM folders f JOIN descendants d ON f.parent_id=d.id WHERE f.user_id=$2) SELECT 1 FROM descendants WHERE id=$3",
              [f.id, user.id, parent],
            );
            if (cycle.rowCount)
              fail(409, "A folder cannot move into itself or a descendant");
          }
          await c.query("UPDATE folders SET name=$2,parent_id=$3 WHERE id=$1", [
            f.id,
            b.name === undefined ? f.name : str(b.name, "Name"),
            parent,
          ]);
          await event(c, user.id, "folder.updated", null, null, {
            folder_id: f.id,
          });
        });
        void wake(user.id);
        return ok({ updated: true });
      }
    }
    if (p[0] === "documents") {
      if (p.length === 1 && method === "GET") {
        const folder = url.searchParams.get("folder_id");
        if (folder) await ownedFolder(pool, user.id, folder);
        return ok(
          (
            await pool.query(
              `SELECT d.*,r.status,r.active_stage,r.readiness,(SELECT count(*)::int FROM pages WHERE document_id=d.id) AS page_count FROM documents d LEFT JOIN runs r ON r.id=d.current_run_id WHERE d.user_id=$1 AND ($2::boolean OR d.folder_id IS NOT DISTINCT FROM $3::uuid) ORDER BY d.created_at DESC`,
              [user.id, url.searchParams.get("all") === "true", folder || null],
            )
          ).rows,
        );
      }
      if (p[1] === "upload" && p.length === 2 && method === "POST")
        return await upload(req, user);
      if (p.length >= 2) {
        const d = await ownedDoc(pool, user.id, p[1]);
        if (p.length === 2 && method === "GET") {
          const [files, pages, runs] = await Promise.all([
            pool.query(
              "SELECT id,name,mime,bytes FROM files WHERE document_id=$1",
              [d.id],
            ),
            pool.query(
              "SELECT * FROM pages WHERE document_id=$1 ORDER BY position",
              [d.id],
            ),
            pool.query(
              "SELECT id,status,active_stage,readiness,created_at,finished_at,error FROM runs WHERE document_id=$1 ORDER BY created_at DESC",
              [d.id],
            ),
          ]);
          return ok({
            ...d,
            files: files.rows,
            pages: pages.rows,
            runs: runs.rows,
            readiness: await viewReadiness(pool, d),
          });
        }
        if (p.length === 2 && method === "PATCH") {
          const b = await jsonBody(req);
          await tx(async (c) => {
            const current = await ownedDoc(c, user.id, d.id, true);
            const folder =
              b.folder_id === undefined
                ? current.folder_id
                : b.folder_id || null;
            await ownedFolder(c, user.id, folder);
            await c.query(
              "UPDATE documents SET name=$2,folder_id=$3 WHERE id=$1",
              [
                d.id,
                b.name === undefined ? current.name : str(b.name, "Name"),
                folder,
              ],
            );
            await event(c, user.id, "document.updated", d.id);
          });
          void wake(user.id);
          return ok({ updated: true });
        }
        if (p[2] === "order" && p.length === 3 && method === "PUT") {
          const b = await jsonBody(req);
          await tx(async (c) => {
            await ownedDoc(c, user.id, d.id, true);
            if (
              (await c.query("SELECT 1 FROM runs WHERE document_id=$1", [d.id]))
                .rowCount
            )
              fail(
                409,
                "Page order is immutable after the first run. Upload a new document to change it.",
              );
            const { rows } = await c.query(
              "SELECT id FROM pages WHERE document_id=$1",
              [d.id],
            );
            if (
              !Array.isArray(b.page_ids) ||
              b.page_ids.length !== rows.length ||
              new Set(b.page_ids).size !== rows.length ||
              rows.some((r) => !b.page_ids.includes(r.id))
            )
              fail(400, "Provide every page ID exactly once");
            for (let i = 0; i < b.page_ids.length; i++)
              await c.query("UPDATE pages SET position=$2 WHERE id=$1", [
                b.page_ids[i],
                i + 1,
              ]);
            await c.query(
              "UPDATE documents SET page_order_confirmed=true WHERE id=$1",
              [d.id],
            );
            await event(c, user.id, "document.order_confirmed", d.id);
          });
          void wake(user.id);
          return ok({ confirmed: true });
        }
        if (p[2] === "files" && p.length === 4 && method === "GET") {
          const {
            rows: [f],
          } = await pool.query(
            "SELECT * FROM files WHERE id=$1 AND document_id=$2",
            [uuid(p[3]), d.id],
          );
          if (!f) fail(404, "File not found");
          return await objectResponse(f.object_key, f.mime);
        }
        if (
          p[2] === "pages" &&
          p[4] === "preview" &&
          p.length === 5 &&
          method === "GET"
        ) {
          const {
            rows: [page],
          } = await pool.query(
            "SELECT p.*,f.object_key,f.mime FROM pages p JOIN files f ON f.id=p.file_id WHERE p.id=$1 AND p.document_id=$2",
            [uuid(p[3]), d.id],
          );
          if (!page) fail(404, "Page not found");
          if (!page.preview_key && page.mime === "application/pdf")
            fail(
              409,
              "Preview appears after inspection; open the original PDF now",
            );
          return await objectResponse(
            page.preview_key || page.object_key,
            page.preview_key ? "image/png" : page.mime,
          );
        }
        if (p[2] === "runs" && p.length === 3) {
          if (method === "POST") return await startRun(user, d.id);
          if (method === "GET")
            return ok(
              (
                await pool.query(
                  "SELECT * FROM runs WHERE document_id=$1 ORDER BY created_at DESC",
                  [d.id],
                )
              ).rows,
            );
        }
        if (p[2] === "fields" && p.length === 3 && method === "GET")
          return ok(await fieldsFor(d));
        if (
          p[2] === "fields" &&
          p[4] === "evidence" &&
          p.length === 5 &&
          method === "GET"
        ) {
          const {
            rows: [f],
          } = await pool.query(
            "SELECT f.* FROM fields f JOIN runs r ON r.id=f.run_id WHERE f.id=$1 AND r.document_id=$2",
            [uuid(p[3]), d.id],
          );
          if (!f?.crop_key) fail(404, "Evidence crop not found");
          return await objectResponse(f.crop_key, "image/png");
        }
        if (
          p[2] === "fields" &&
          p[4] === "corrections" &&
          p.length === 5 &&
          method === "POST"
        ) {
          const b = await jsonBody(req);
          const result = await tx(async (c) => {
            const doc = await ownedDoc(c, user.id, d.id, true);
            const {
              rows: [r],
            } = await c.query("SELECT status FROM runs WHERE id=$1", [
              doc.current_run_id,
            ]);
            if (r?.status !== "completed")
              fail(409, "Wait for the current run to finish");
            const {
              rows: [f],
            } = await c.query(
              "SELECT * FROM fields WHERE id=$1 AND run_id=$2",
              [uuid(p[3]), doc.current_run_id],
            );
            if (!f) fail(404, "Current field not found");
            const revision = doc.revision + 1;
            await c.query(
              "INSERT INTO corrections(id,document_id,field_id,user_id,revision,value,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
              [
                id(),
                doc.id,
                f.id,
                user.id,
                revision,
                str(b.value, "Value", 1000),
                str(b.reason, "Reason", 1000),
              ],
            );
            await c.query("UPDATE documents SET revision=$2 WHERE id=$1", [
              doc.id,
              revision,
            ]);
            const ready = await viewReadiness(c, doc);
            await c.query("UPDATE runs SET readiness=$2 WHERE id=$1", [
              doc.current_run_id,
              ready,
            ]);
            await event(
              c,
              user.id,
              "field.corrected",
              d.id,
              doc.current_run_id,
              { field_id: f.id, revision, readiness: ready },
            );
            return { revision, readiness: ready };
          });
          void wake(user.id);
          return ok(result, 201);
        }
        if (p[2] === "search" && p.length === 3 && method === "GET") {
          const q = str(url.searchParams.get("q"), "Search query", 200),
            field = url.searchParams.get("field");
          const fields = (await fieldsFor(d)).filter(
            (f) =>
              (!field || f.name === field) &&
              f.value.toLowerCase().includes(q.toLowerCase()),
          );
          const { rows: pages } = await pool.query(
            `SELECT pf.*,p.position,p.original_page FROM page_findings pf JOIN pages p ON p.id=pf.page_id WHERE pf.run_id=$1 ORDER BY p.position`,
            [d.current_run_id],
          );
          const matches = field
            ? []
            : pages
                .filter((p) => p.text.toLowerCase().includes(q.toLowerCase()))
                .map((p) => ({
                  page_id: p.page_id,
                  position: p.position,
                  original_page: p.original_page,
                  text: p.text,
                  regions: p.regions,
                }));
          return ok({
            revision: d.revision,
            run_id: d.current_run_id,
            fields,
            matches,
            gaps: pages
              .filter((p) => p.skipped || p.warnings.length)
              .map((p) => ({
                page_id: p.page_id,
                position: p.position,
                warnings: p.warnings,
              })),
            disclosure: pages.some((p) => p.skipped)
              ? "Results cover readable content only. Unread content may change the answer."
              : d.current_run_id
                ? "Results reference the current processing attempt."
                : "This document has not been processed.",
          });
        }
      }
    }
    if (p[0] === "runs") {
      if (p.length === 1 && method === "GET")
        return ok(
          (
            await pool.query(
              "SELECT r.*,d.name AS document_name FROM runs r JOIN documents d ON d.id=r.document_id WHERE r.user_id=$1 ORDER BY r.created_at DESC LIMIT 200",
              [user.id],
            )
          ).rows,
        );
      if (p.length >= 2) {
        const {
          rows: [run],
        } = await pool.query("SELECT * FROM runs WHERE id=$1 AND user_id=$2", [
          uuid(p[1]),
          user.id,
        ]);
        if (!run) fail(404, "Run not found");
        if (p.length === 2 && method === "GET") return ok(run);
        if (p.length === 3 && p[2] === "rerun" && method === "POST")
          return await startRun(user, run.document_id);
        if (p.length === 3 && p[2] === "stages" && method === "GET")
          return ok(
            (
              await pool.query(
                "SELECT * FROM stages WHERE run_id=$1 ORDER BY created_at",
                [run.id],
              )
            ).rows,
          );
        if (p.length === 3 && p[2] === "pages" && method === "GET")
          return ok(
            (
              await pool.query(
                "SELECT f.*,p.position,p.original_page FROM page_findings f JOIN pages p ON p.id=f.page_id WHERE run_id=$1 ORDER BY p.position",
                [run.id],
              )
            ).rows,
          );
        if (p.length === 3 && p[2] === "readiness" && method === "GET") {
          const d = await ownedDoc(pool, user.id, run.document_id);
          return ok(
            d.current_run_id === run.id
              ? await viewReadiness(pool, d)
              : run.readiness,
          );
        }
      }
    }
    fail(404, "Endpoint not found");
  } catch (e) {
    if (!e.status) console.error("API failure", e.code || e.name);
    return ok(
      {
        error: e.status
          ? e.message
          : "The request could not be completed. Please try again.",
      },
      e.status || 500,
    );
  }
}
async function objectResponse(key, mime) {
  const stream = await s3.getObject(bucket, key);
  return new Response(Readable.toWeb(stream), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
