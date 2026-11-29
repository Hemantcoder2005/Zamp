import { pool, ownedDoc, uuid, fail, str } from "./core.mjs";
import { workspace } from "./workspace.mjs";

export const tools = [
  {
    name: "workspace_overview",
    description:
      "Read the authenticated owner’s library counts, readiness and recent processing activity.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "find_documents",
    description:
      "Find owned documents by invoice name, supplier, invoice number or readiness. Never searches another owner’s library.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 200 },
        status: {
          type: "string",
          enum: ["all", "ready", "attention", "processing"],
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "document_evidence",
    description:
      "Read current readable page text and corrected fields with original-page references and unread-content warnings for one owned document.",
    inputSchema: {
      type: "object",
      properties: {
        document_id: { type: "string", format: "uuid" },
        query: { type: "string", maxLength: 200 },
      },
      required: ["document_id"],
      additionalProperties: false,
    },
  },
].map((t) => ({
  ...t,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
}));
export async function documentEvidence(user, documentId, query = "") {
  const d = await ownedDoc(pool, user.id, uuid(documentId));
  const [fields, pages, run] = await Promise.all([
    pool.query(
      `SELECT f.id,f.name,COALESCE(c.value,f.machine_value) AS value,f.machine_value,f.confidence,f.region,f.page_id,p.position,p.original_page,c.revision AS correction_revision FROM fields f JOIN pages p ON p.id=f.page_id LEFT JOIN LATERAL(SELECT value,revision FROM corrections WHERE field_id=f.id ORDER BY revision DESC LIMIT 1)c ON true WHERE f.run_id=$1 ORDER BY f.name`,
      [d.current_run_id],
    ),
    pool.query(
      "SELECT f.page_id,f.text,f.regions,f.warnings,f.skipped,p.position,p.original_page FROM page_findings f JOIN pages p ON p.id=f.page_id WHERE f.run_id=$1 ORDER BY p.position",
      [d.current_run_id],
    ),
    pool.query("SELECT status,readiness FROM runs WHERE id=$1", [
      d.current_run_id,
    ]),
  ]);
  const q = query.toLowerCase();
  return {
    document: {
      id: d.id,
      name: d.name,
      revision: d.revision,
      run_id: d.current_run_id,
      status: run.rows[0]?.status || "unprocessed",
      readiness: run.rows[0]?.readiness || null,
    },
    fields: fields.rows.filter(
      (f) => !q || `${f.name} ${f.value}`.toLowerCase().includes(q),
    ),
    pages: pages.rows
      .filter((p) => p.text.trim() && (!q || p.text.toLowerCase().includes(q)))
      .slice(0, 12)
      .map((p) => ({
        ...p,
        text: p.text.slice(0, 6000),
        regions: p.regions.slice(0, 80),
      })),
    gaps: pages.rows
      .filter((p) => p.skipped || p.warnings.length)
      .map((p) => ({
        document_id: d.id,
        name: d.name,
        page_id: p.page_id,
        position: p.position,
        skipped: p.skipped,
        warnings: p.warnings,
      })),
    disclosure: !d.current_run_id
      ? "This document has not been processed."
      : run.rows[0]?.status !== "completed"
        ? "This attempt is not complete; current evidence can be incomplete."
        : "Evidence reflects this document revision. Unread content is disclosed separately.",
  };
}
export async function callDocumentTool(user, name, args = {}) {
  if (!args || typeof args !== "object" || Array.isArray(args))
    fail(400, "Tool arguments must be an object");
  const definition = tools.find((t) => t.name === name);
  if (!definition) fail(400, "Unknown document tool");
  if (
    Object.keys(args).some(
      (k) => !Object.hasOwn(definition.inputSchema.properties, k),
    )
  )
    fail(400, "Unknown tool argument");
  if (
    args.query !== undefined &&
    (typeof args.query !== "string" || args.query.length > 200)
  )
    fail(400, "Search query must be at most 200 characters");
  if (name === "workspace_overview") {
    const w = await workspace(user);
    return {
      stats: w.stats,
      recent_documents: w.documents.slice(0, 12),
      active_runs: w.runs.filter((r) =>
        ["queued", "running"].includes(r.status),
      ),
    };
  }
  if (name === "find_documents") {
    if (
      args.status &&
      !["all", "ready", "attention", "processing"].includes(args.status)
    )
      fail(400, "Invalid status");
    const w = await workspace(user),
      q = (args.query || "").toLowerCase();
    return {
      documents: w.documents
        .filter(
          (d) =>
            (!q ||
              `${d.name} ${d.vendor || ""} ${d.invoice_number || ""}`
                .toLowerCase()
                .includes(q)) &&
            (!args.status ||
              args.status === "all" ||
              (args.status === "ready" && d.readiness?.status === "Ready") ||
              (args.status === "processing" &&
                ["queued", "running"].includes(d.status)) ||
              (args.status === "attention" &&
                (!d.page_order_confirmed ||
                  ["Blocked", "Partially ready"].includes(
                    d.readiness?.status,
                  ) ||
                  d.status === "failed"))),
        )
        .slice(0, 50),
      total_owned: w.stats.documents,
    };
  }
  return documentEvidence(user, args.document_id, args.query);
}
