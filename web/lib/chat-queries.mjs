import { pool } from "./core.mjs";
import { normalizeSearch } from "./chat-intents.mjs";

const requiredFields = ["vendor_name", "invoice_number", "invoice_date", "total_amount", "currency"];
const fieldNames = { vendor_name: "Seller", invoice_number: "Invoice number", invoice_date: "Date", total_amount: "Total", tax_amount: "Tax", currency: "Currency" };
const stageNames = { queued: "waiting to start", inspection: "reading pages", ocr: "reading a page image", page: "reading pages", classification: "finding details", extraction: "finding details", readiness: "checking details" };

export async function loadChatRows(user, scopeIds = [], db = pool) {
  const args = [user.workspace_owner_id || user.id];
  const scopeSql = scopeIds.length ? " AND d.id=ANY($2::uuid[])" : "";
  if (scopeIds.length) args.push(scopeIds);
  const [fieldResult, pageResult] = await Promise.all([
    db.query(`SELECT d.id,d.name,d.created_at,d.revision,d.page_order_confirmed,d.current_run_id,
      r.status AS process_status,r.active_stage,r.readiness,r.error,
      cls.result AS classification,
      f.id AS field_id,f.name AS field_name,COALESCE(c.value,f.machine_value) AS field_value,
      f.machine_value,f.confidence,f.region,f.page_id,p.position AS page_position,
      c.revision AS correction_revision
      FROM documents d LEFT JOIN runs r ON r.id=d.current_run_id
      LEFT JOIN stages cls ON cls.run_id=d.current_run_id AND cls.stage='classification' AND cls.scope='document'
      LEFT JOIN fields f ON f.run_id=d.current_run_id
      LEFT JOIN LATERAL (SELECT value,revision FROM corrections WHERE field_id=f.id ORDER BY revision DESC LIMIT 1)c ON true
      LEFT JOIN pages p ON p.id=f.page_id
      WHERE d.user_id=$1 AND d.archived_at IS NULL${scopeSql}
      ORDER BY d.created_at DESC,d.id,f.name`, args),
    db.query(`SELECT d.id AS document_id,pf.page_id,p.position,pf.skipped,pf.warnings
      FROM documents d JOIN page_findings pf ON pf.run_id=d.current_run_id
      JOIN pages p ON p.id=pf.page_id WHERE d.user_id=$1 AND d.archived_at IS NULL${scopeSql}
      ORDER BY d.id,p.position`, args),
  ]);
  const documents = new Map();
  for (const record of fieldResult.rows) {
    if (!documents.has(record.id)) documents.set(record.id, {
      id: record.id, name: record.name, createdAt: record.created_at, revision: record.revision,
      pageOrderConfirmed: record.page_order_confirmed, currentRunId: record.current_run_id,
      processStatus: record.process_status, activeStage: record.active_stage, readiness: record.readiness,
      error: record.error, classification: record.classification, fields: {}, pages: [],
    });
    if (record.field_name) documents.get(record.id).fields[record.field_name] = {
      id: record.field_id, name: record.field_name, value: record.field_value,
      machineValue: record.machine_value, confidence: record.confidence, region: record.region,
      pageId: record.page_id, page: record.page_position, edited: !!record.correction_revision,
    };
  }
  for (const page of pageResult.rows) documents.get(page.document_id)?.pages.push({
    id: page.page_id, position: page.position, skipped: page.skipped, warnings: page.warnings || [],
  });
  return [...documents.values()].map((document) => ({ ...document, status: statusOf(document) }));
}

export function statusOf(document) {
  if (["queued", "running"].includes(document.processStatus)) return "processing";
  if (document.processStatus === "failed") return "unreadable";
  if (!document.currentRunId || !document.pageOrderConfirmed) return "not_read";
  const classification = document.classification || {};
  if (classification.status === "complete" && ["purchase_order", "other"].includes(classification.label)) return "non_invoice";
  if (document.readiness?.status === "Blocked") return "unreadable";
  if (document.readiness?.status === "Ready" && classification.label === "invoice") return "looks_good";
  return "needs_check";
}

export function isInvoice(document) {
  if (document.status === "non_invoice") return false;
  if (document.classification?.label === "invoice") return true;
  // The local extractor can identify a likely invoice when the external classifier is unavailable.
  return !!(document.fields.invoice_number?.value && document.fields.vendor_name?.value && document.fields.total_amount?.value);
}

export function reasonFor(document) {
  if (document.status === "non_invoice") return "This file does not look like an invoice.";
  if (document.status === "processing") return `Still reading this file: ${stageNames[document.activeStage] || "checking details"}.`;
  if (document.status === "not_read") return document.pageOrderConfirmed ? "This file has not been read yet." : "Check the page order to start reading this file.";
  const difficultPage = document.pages.find((page) => page.skipped || page.warnings.some((warning) => ["poor_quality", "ocr_failed"].includes(warning.code)));
  if (difficultPage) return `Page ${difficultPage.position} is hard to read. Open it and check the original.`;
  const missing = requiredFields.find((name) => !String(document.fields[name]?.value || "").trim());
  if (missing) return `${fieldNames[missing]} is missing in ${document.name}. Open Review to add it.`;
  if (document.status === "unreadable") return `Reading stopped while ${stageNames[document.activeStage] || "checking"} ${document.name}. Open it and choose Check again.`;
  const uncertain = document.readiness?.ambiguous_fields?.[0];
  if (uncertain) return `${fieldNames[uncertain] || "A detail"} needs your check against the original page.`;
  if (document.classification?.status === "pending") return "The file looks like an invoice, but some details still need your check.";
  return "The details look complete. Please check the original before using them.";
}

export function missingFields(document) {
  const stored = document.readiness?.missing_fields;
  const names = Array.isArray(stored) ? stored : requiredFields.filter((name) => !String(document.fields[name]?.value || "").trim());
  return names.map((name) => ({ name, label: fieldNames[name] || name.replaceAll("_", " ") }));
}

function parseInvoiceDate(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const indian = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  return indian ? `${indian[3]}-${indian[2].padStart(2, "0")}-${indian[1].padStart(2, "0")}` : null;
}

export function dateRange(filters = {}, now = new Date()) {
  if (filters.from && filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.from) && /^\d{4}-\d{2}-\d{2}$/.test(filters.to))
    return { from: filters.from, to: filters.to };
  if (!filters.period) return null;
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [year, month, day] = local.split("-").map(Number);
  const current = new Date(Date.UTC(year, month - 1, day));
  const iso = (date) => date.toISOString().slice(0, 10);
  if (filters.period === "this_week") {
    const monday = new Date(current); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return { from: iso(monday), to: iso(current) };
  }
  if (filters.period === "this_month") return { from: `${year}-${String(month).padStart(2, "0")}-01`, to: iso(current) };
  if (filters.period === "last_month") {
    const first = new Date(Date.UTC(year, month - 2, 1));
    const last = new Date(Date.UTC(year, month - 1, 0));
    return { from: iso(first), to: iso(last) };
  }
  return null;
}

export function filterChatRows(rows, filters = {}, now = new Date()) {
  const range = dateRange(filters, now);
  return rows.filter((document) => {
    if (filters.documentIds?.length && !filters.documentIds.includes(document.id)) return false;
    if (range) {
      const date = parseInvoiceDate(document.fields.invoice_date?.value);
      if (!date || date < range.from || date > range.to) return false;
    }
    if (filters.status === "needs_check" && !["needs_check", "not_read", "unreadable"].includes(document.status)) return false;
    if (filters.status === "looks_good" && document.status !== "looks_good") return false;
    if (filters.status === "unreadable" && document.status !== "unreadable") return false;
    if (filters.status === "missing" && !(filters.missingField ? missingFields(document).some((field) => field.name === filters.missingField) : missingFields(document).length)) return false;
    if (filters.invoiceNumber && !normalizeSearch(document.fields.invoice_number?.value || "").includes(normalizeSearch(filters.invoiceNumber))) return false;
    if (filters.seller && !normalizeSearch(document.fields.vendor_name?.value || "").includes(normalizeSearch(filters.seller))) return false;
    if (filters.amount && numericAmount(document.fields.total_amount?.value) !== numericAmount(filters.amount)) return false;
    if (filters.sort === "total_desc") return true;
    return true;
  }).sort((a, b) => filters.sort === "total_desc" ? numericAmount(b.fields.total_amount?.value) - numericAmount(a.fields.total_amount?.value) : new Date(b.createdAt) - new Date(a.createdAt));
}

export function numericAmount(value) {
  const matched = String(value || "").trim().match(/^(?:₹|\$|Rs\.?|INR|USD|EUR|GBP|AUD|CAD|SGD|AED)?\s*(-?\d[\d,]*(?:\.\d{1,2})?)\s*$/i);
  if (!matched) return NaN;
  const text = matched[1].replaceAll(",", "");
  return /^-?\d+(?:\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

export function formatAmount(value, currency) {
  const amount = numericAmount(value);
  if (!Number.isFinite(amount)) return "Total not found";
  const code = currency || (/₹|INR/i.test(String(value)) ? "INR" : /\$|USD/i.test(String(value)) ? "USD" : "");
  const formatted = new Intl.NumberFormat("en-IN", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
  return code === "INR" ? `Rs ${formatted}` : code ? `${code} ${formatted}` : formatted;
}

export function toChatCard(document) {
  const processing = document.status === "processing";
  const source = processing ? null : document.fields.total_amount || document.fields.invoice_number || document.fields.vendor_name;
  return {
    id: document.id, name: document.name, seller: processing ? "Still reading" : document.fields.vendor_name?.value || "Seller not found",
    number: processing ? "Still reading" : document.fields.invoice_number?.value || "Invoice number not found",
    date: processing ? "Still reading" : document.fields.invoice_date?.value || "Date not found",
    total: processing ? "Still reading" : formatAmount(document.fields.total_amount?.value, document.fields.currency?.value),
    status: document.status, reason: reasonFor(document), missing: missingFields(document),
    edited: !processing && Object.values(document.fields).some((field) => field.edited),
    pageId: source?.pageId || document.pages[0]?.id || null, page: source?.page || document.pages[0]?.position || null,
    region: Array.isArray(source?.region?.bbox) ? source.region.bbox : null,
    progress: processing ? stageNames[document.activeStage] || "checking details" : null,
  };
}

// PostgreSQL performs the monetary addition; JavaScript only formats the returned decimal.
export async function sumStoredTotals(user, documentIds, db = pool) {
  if (!documentIds.length) return [];
  const response = await db.query(`WITH current_values AS (
    SELECT d.id,COALESCE(c.value,f.machine_value) AS total,
      COALESCE(cc.value,cf.machine_value) AS currency
    FROM documents d JOIN runs r ON r.id=d.current_run_id AND r.status='completed'
    JOIN fields f ON f.run_id=r.id AND f.name='total_amount'
    LEFT JOIN LATERAL(SELECT value FROM corrections WHERE field_id=f.id ORDER BY revision DESC LIMIT 1)c ON true
    LEFT JOIN fields cf ON cf.run_id=r.id AND cf.name='currency'
    LEFT JOIN LATERAL(SELECT value FROM corrections WHERE field_id=cf.id ORDER BY revision DESC LIMIT 1)cc ON true
    WHERE d.user_id=$1 AND d.archived_at IS NULL AND d.id=ANY($2::uuid[])
  ),parsed AS (
    SELECT CASE WHEN upper(currency) IN ('INR','USD','EUR','GBP','AUD','CAD','SGD','AED') THEN upper(currency)
      WHEN total LIKE '₹%' OR total ~* '^Rs\\.?' THEN 'INR' WHEN total LIKE '$%' THEN 'USD' ELSE 'UNKNOWN' END AS currency,
      CASE WHEN trim(total) ~* '^(₹|\\$|Rs\\.?|INR|USD|EUR|GBP|AUD|CAD|SGD|AED)?[[:space:]]*-?[0-9][0-9,]*(\\.[0-9]{1,2})?[[:space:]]*$'
        THEN regexp_replace(total,'[^0-9.-]','','g')::numeric ELSE NULL END AS amount
    FROM current_values
  ) SELECT currency,SUM(amount)::text AS total,COUNT(amount)::int AS used_count FROM parsed
    WHERE amount IS NOT NULL GROUP BY currency ORDER BY currency`, [user.workspace_owner_id || user.id, documentIds]);
  return response.rows;
}
