import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { answerQuestion } from "../lib/chat-answer.mjs";
import { numericAmount } from "../lib/chat-queries.mjs";

const root = resolve(import.meta.dirname, "../..");
const db = new PGlite();
const ownerId = randomUUID(), staffId = randomUUID();
const owner = { id: ownerId, role: "owner", workspace_owner_id: null };
const staff = { id: staffId, role: "staff", workspace_owner_id: ownerId };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ids = {};

async function addDocument(label, fields, { status = "completed", readiness = "Ready", classification = "invoice", text = "Invoice details" } = {}) {
  const documentId = randomUUID(), fileId = randomUUID(), pageId = randomUUID(), runId = randomUUID();
  ids[label] = documentId;
  await db.query("INSERT INTO documents(id,user_id,name,page_order_confirmed) VALUES($1,$2,$3,true)", [documentId, ownerId, `${label}.pdf`]);
  await db.query("INSERT INTO files(id,document_id,object_key,name,mime,bytes,sha256) VALUES($1,$2,$3,$4,'application/pdf',10,'test')", [fileId, documentId, `${label}-${fileId}`, `${label}.pdf`]);
  await db.query("INSERT INTO pages(id,document_id,file_id,original_page,position) VALUES($1,$2,$3,1,1)", [pageId, documentId, fileId]);
  const missing = ["vendor_name", "invoice_number", "invoice_date", "total_amount", "currency"].filter((name) => !fields[name]);
  await db.query("INSERT INTO runs(id,document_id,user_id,status,config,config_version,models,readiness) VALUES($1,$2,$3,$4,'{}','v1','{}',$5)",
    [runId, documentId, ownerId, status, JSON.stringify({ status: readiness, missing_fields: missing, ambiguous_fields: [] })]);
  await db.query("UPDATE documents SET current_run_id=$2 WHERE id=$1", [documentId, runId]);
  await db.query("INSERT INTO stages(run_id,stage,scope,result) VALUES($1,'classification','document',$2)", [runId, JSON.stringify({ status: "complete", label: classification, confidence: 0.99 })]);
  await db.query("INSERT INTO page_findings(run_id,page_id,classification,text,regions,warnings,skipped) VALUES($1,$2,'native',$3,'[]','[]',false)", [runId, pageId, text]);
  for (const [name, value] of Object.entries(fields)) await db.query("INSERT INTO fields(id,run_id,page_id,name,machine_value,confidence,region) VALUES($1,$2,$3,$4,$5,0.99,$6)",
    [randomUUID(), runId, pageId, name, value, JSON.stringify({ bbox: [1, 2, 40, 20] })]);
  return documentId;
}

test("the 13 chat answers use current stored rows without changing the database", async () => {
  try {
    assert.ok(Number.isNaN(numericAmount("abc123")));
    assert.equal(numericAmount("-1,250.50"), -1250.5);
    for (const name of ["001_workspace.sql", "002_document_chat.sql", "003_chat_workspace_roles.sql"])
      await db.exec(readFileSync(resolve(root, "db/migrations", name), "utf8"));
    await db.query("INSERT INTO users(id,email,password_hash,name) VALUES($1,'owner@test.local','hash','Owner')", [ownerId]);
    await db.query("INSERT INTO users(id,email,password_hash,name,role,workspace_owner_id) VALUES($1,'staff@test.local','hash','Staff','staff',$2)", [staffId, ownerId]);
    const base = { vendor_name: "Sharma Traders", invoice_number: "INV-1001", invoice_date: today, total_amount: "Rs 50,000", currency: "INR", tax_amount: "500" };
    await addDocument("sharma-a", base, { text: "Sharma Traders invoice page one" });
    await addDocument("sharma-b", base);
    await addDocument("gupta", { vendor_name: "Gupta Stores", invoice_number: "INV-2002", invoice_date: today, total_amount: "68,000", currency: "INR" });
    await addDocument("jain", { vendor_name: "Jain", invoice_number: "INV-3003", invoice_date: today, currency: "INR" }, { readiness: "Partial" });
    await addDocument("resume", {}, { classification: "other", readiness: "Blocked" });
    await addDocument("reading", { vendor_name: "Secret", invoice_number: "INV-9999", invoice_date: today, total_amount: "999999", currency: "INR" }, { status: "running" });
    await addDocument("failed-a", { vendor_name: "A", invoice_number: "INV-4004" }, { status: "failed", readiness: "Blocked" });
    await addDocument("failed-b", { vendor_name: "B", invoice_number: "INV-5005", total_amount: "20" }, { status: "failed", readiness: "Blocked" });
    const before = (await db.query("SELECT (SELECT count(*) FROM documents) AS documents,(SELECT count(*) FROM fields) AS fields,(SELECT count(*) FROM corrections) AS corrections")).rows[0];
    const cases = [
      ["FindInvoice", "Sharma ji ka invoice dikhao", [], {}],
      ["ListByStatus", "Which invoices need my check?", [], {}],
      ["ListByDate", "Invoices this month", [], {}],
      ["TotalsSummary", "Total of all invoices this month", [], {}],
      ["FieldLookup", "What is the total of this invoice?", [ids.gupta], {}],
      ["MissingFields", "What is missing?", [ids.jain], {}],
      ["Compare", "Compare these two invoices", [], { lastResultIds: [ids.gupta, ids.jain] }],
      ["DuplicateCheck", "Any duplicate invoices?", [], {}],
      ["PageQuestion", "What is written on page 1?", [ids["sharma-a"]], {}],
      ["TopSellers", "Top sellers this month", [], {}],
      ["ExportList", "Export this list", [], { lastResultIds: [ids.gupta, ids.jain] }],
      ["HowTo", "How do I upload?", [], {}],
      ["NotFound", "Which spaceship paid this invoice?", [], {}],
    ];
    for (const [intent, question, scope, context] of cases) {
      const answer = await answerQuestion(owner, question, scope, context, db);
      assert.equal(answer.intent, intent, `${question}: ${answer.intent}`);
      assert.equal(answer.version, 2);
      assert.equal(answer.chips.length, 3);
    }
    const total = await answerQuestion(owner, "Total of all invoices this month", [], {}, db);
    assert.equal(total.totals[0].total, "168000");
    assert.equal(total.totals[0].used_count, 3);
    assert.equal(total.cards.length, 3);
    const duplicates = await answerQuestion(owner, "Any duplicate invoices?", [], {}, db);
    assert.equal(duplicates.duplicatePairs.length, 1);
    assert.deepEqual(new Set(duplicates.duplicatePairs[0].ids), new Set([ids["sharma-a"], ids["sharma-b"]]));
    const narrowed = await answerQuestion(owner, "Only this month", [], { previousIntent: "FindInvoice", previousFilters: { seller: "sharma" }, lastResultIds: [ids["sharma-a"], ids["sharma-b"]] }, db);
    assert.deepEqual(new Set(narrowed.resultIds), new Set([ids["sharma-a"], ids["sharma-b"]]));
    const reading = await answerQuestion(owner, "What is the total of this invoice?", [ids.reading], {}, db);
    assert.match(reading.headline, /Still reading/);
    assert.equal(reading.cards[0].status, "processing");
    assert.ok(!JSON.stringify(reading).includes("999999"), "partial amount must not reach the answer");
    const fails = await answerQuestion(owner, "Which invoices need my check?", [], {}, db);
    assert.notEqual(fails.cards.find((card) => card.id === ids["failed-a"]).reason, fails.cards.find((card) => card.id === ids["failed-b"]).reason);
    const hindi = await answerQuestion(owner, "शर्मा का इनवॉइस दिखाओ", [], {}, db);
    assert.equal(hindi.cards.length, 2);
    const staffAnswer = await answerQuestion(staff, "Sharma ji ka invoice dikhao", [], {}, db);
    assert.equal(staffAnswer.cards.length, 2);
    const after = (await db.query("SELECT (SELECT count(*) FROM documents) AS documents,(SELECT count(*) FROM fields) AS fields,(SELECT count(*) FROM corrections) AS corrections")).rows[0];
    assert.deepEqual(after, before);
  } finally { await db.close(); }
});
