import pg from "pg";
import Redis from "ioredis";
import { Client } from "minio";
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { readFileSync } from "node:fs";
import YAML from "yaml";

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 5000,
});
export const redis = new Redis(
  process.env.REDIS_URL || "redis://127.0.0.1:6379",
  {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (n) => Math.min(500 * n, 10000),
  },
);
redis.on("error", () => {});
export const s3 = new Client({
  endPoint: process.env.S3_ENDPOINT || "localhost",
  port: Number(process.env.S3_PORT || 9000),
  useSSL: process.env.S3_USE_SSL === "true",
  accessKey: process.env.MINIO_ROOT_USER || "",
  secretKey: process.env.MINIO_ROOT_PASSWORD || "",
});
export const bucket = process.env.MINIO_BUCKET || "invoices";
export const id = () => randomUUID();
export const hash = (x) => createHash("sha256").update(x).digest("hex");
export function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password, encoded) {
  const [salt, hex] = encoded.split(":");
  const a = Buffer.from(hex, "hex"),
    b = scryptSync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function event(
  c,
  user,
  type,
  document = null,
  run = null,
  payload = {},
) {
  const {
    rows: [u],
  } = await c.query(
    "UPDATE users SET event_seq=event_seq+1 WHERE id=$1 RETURNING event_seq",
    [user],
  );
  await c.query(
    "INSERT INTO events(user_id,seq,type,document_id,run_id,payload) VALUES($1,$2,$3,$4,$5,$6)",
    [user, u.event_seq, type, document, run, payload],
  );
  return u.event_seq;
}
export async function wake(user) {
  try {
    await redis.publish(`events:${user}`, "1");
  } catch {
    /* DB polling guarantees recovery. */
  }
}
export function fail(status, message) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
export function str(value, name, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    fail(400, `${name} is required (maximum ${max} characters)`);
  return value.trim();
}
export function uuid(value) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value || "",
    )
  )
    fail(400, "Invalid ID");
  return value;
}
export async function session(req) {
  const token = req.headers
    .get("cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("session="))
    ?.slice(8);
  if (!token) fail(401, "Sign in to continue");
  const {
    rows: [u],
  } = await pool.query(
    "SELECT u.id,u.email,u.name,u.company,u.role,u.workspace_owner_id,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",
    [hash(token)],
  );
  if (!u) fail(401, "Your session has expired");
  return { ...u, tokenHash: hash(token) };
}
export function csrf(req) {
  const origin = req.headers.get("origin");
  if (origin && origin !== process.env.APP_ORIGIN)
    fail(403, "Request origin is not allowed");
  if (req.headers.get("sec-fetch-site") === "cross-site")
    fail(403, "Cross-site request rejected");
}
export async function ownedDoc(c, user, doc, lock = false) {
  const {
    rows: [d],
  } = await c.query(
    `SELECT * FROM documents WHERE id=$1 AND user_id=$2${lock ? " FOR UPDATE" : ""}`,
    [uuid(doc), user],
  );
  if (!d) fail(404, "Document not found");
  return d;
}
export async function ownedFolder(c, user, folder) {
  if (!folder) return null;
  const {
    rows: [f],
  } = await c.query("SELECT * FROM folders WHERE id=$1 AND user_id=$2", [
    uuid(folder),
    user,
  ]);
  if (!f) fail(404, "Folder not found");
  return f;
}
export function config() {
  const parsed = YAML.parse(
    readFileSync(
      process.env.PIPELINE_CONFIG || "../config/pipeline.yaml",
      "utf8",
    ),
  );
  const resolve = (value) =>
    typeof value === "string"
      ? value.replace(/\$\{([A-Z_]+)\}/g, (_, k) => process.env[k] || "")
      : Array.isArray(value)
        ? value.map(resolve)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value).map(([k, v]) => [k, resolve(v)]),
            )
          : value;
  const c = resolve(parsed);
  if (c.ocr.quality_retry_limit !== 1)
    throw new Error("This pipeline requires exactly one quality retry");
  if (!c.fields.required.every((f) => c.fields.expected.includes(f)))
    throw new Error("Required fields must be expected fields");
  c.digest = hash(JSON.stringify(c));
  return c;
}
export async function jsonBody(req) {
  const text = await boundedBody(req, 65536);
  try {
    return JSON.parse(text.toString());
  } catch {
    fail(400, "Invalid JSON");
  }
}
export async function boundedBody(req, max) {
  if (Number(req.headers.get("content-length")) > max)
    fail(413, "Upload exceeds the size limit");
  const chunks = [];
  let size = 0;
  for await (const chunk of req.body || []) {
    size += chunk.length;
    if (size > max) fail(413, "Upload exceeds the size limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function dispatch() {
  await tx(async (c) => {
    const { rows } = await c.query(
      `SELECT o.run_id FROM dispatch_outbox o JOIN runs r ON r.id=o.run_id WHERE r.status IN ('queued','running') AND (o.last_sent_at IS NULL OR o.last_sent_at<now()-interval '60 seconds') ORDER BY r.created_at FOR UPDATE OF o SKIP LOCKED LIMIT 20`,
    );
    for (const row of rows) {
      await redis.xadd("invoice:runs", "*", "run_id", row.run_id);
      await c.query(
        "UPDATE dispatch_outbox SET delivered_at=COALESCE(delivered_at,now()),last_sent_at=now() WHERE run_id=$1",
        [row.run_id],
      );
    }
  });
}
