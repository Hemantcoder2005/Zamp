import { pool, s3, bucket, passwordHash, id, tx } from "../lib/core.mjs";
import { readdirSync, readFileSync } from "node:fs";
try {
  await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(8512026)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
    );
    for (const name of readdirSync("../db/migrations")
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      if (
        !(
          await c.query("SELECT 1 FROM schema_migrations WHERE name=$1", [name])
        ).rowCount
      ) {
        await c.query(readFileSync(`../db/migrations/${name}`, "utf8"));
        await c.query("INSERT INTO schema_migrations(name) VALUES($1)", [name]);
      }
    }
  });
  let storageReady = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      if (!(await s3.bucketExists(bucket))) await s3.makeBucket(bucket);
      await s3.setBucketPolicy(bucket, "");
      storageReady = true;
      break;
    } catch (error) {
      if (attempt === 29) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (!storageReady) throw new Error("Private storage did not become ready");
  // Explicitly remove any anonymous bucket policy, including on an existing bucket.
  const email = process.env.DEMO_EMAIL || "demo@demo.com",
    password = process.env.DEMO_PASSWORD || "demo123";
  await pool.query(
    "INSERT INTO users(id,email,password_hash,name) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING",
    [id(), email.toLowerCase(), passwordHash(password), "Demo reviewer"],
  );
  console.log(
    "Migrations applied, private bucket initialized, demo identity created. Existing passwords preserved.",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
