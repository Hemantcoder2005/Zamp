export function readiness({
  findings,
  classification,
  fields,
  corrections,
  config,
}) {
  const usable = findings.some((p) => p.text.trim());
  const missing = config.fields.required.filter(
    (name) =>
      !fields.some(
        (f) =>
          f.name === name &&
          (corrections[f.id]?.value ?? f.machine_value).trim(),
      ),
  );
  const ambiguous = fields
    .filter(
      (f) =>
        f.confidence < config.fields.confirmation_threshold &&
        !corrections[f.id],
    )
    .map((f) => f.name);
  const gaps = findings
    .filter(
      (p) => p.skipped || p.warnings?.some((w) => w.code === "poor_quality"),
    )
    .map((p) => p.page_id);
  const reasons = [];
  let status = "Ready";
  if (!usable && config.readiness.block_empty) {
    status = "Blocked";
    reasons.push("No usable content. Upload a clearer original and rerun.");
  }
  if (
    (classification?.label === "purchase_order" ||
      classification?.label === "other") &&
    classification.confidence >= config.classification.invoice_threshold
  ) {
    status = "Blocked";
    reasons.push(
      "This document is not an invoice. Upload the supplier invoice.",
    );
  }
  if (
    config.readiness.require_invoice_classification &&
    (!classification ||
      classification.status === "pending" ||
      classification.label === "unknown" ||
      classification.confidence < config.classification.invoice_threshold)
  )
    reasons.push(
      "Classification pending or uncertain. Configure Jev and rerun.",
    );
  if (missing.length && config.readiness.partial_on_missing_fields !== false)
    reasons.push(
      `Missing fields: ${missing.join(", ")}. Review the source or upload a complete invoice.`,
    );
  if (ambiguous.length)
    reasons.push(`Confirm uncertain fields: ${ambiguous.join(", ")}.`);
  if (gaps.length && config.readiness.partial_on_skipped_content !== false)
    reasons.push(
      "Some content is unread or poor quality. Inspect affected pages and upload a clearer original.",
    );
  if (status !== "Blocked" && reasons.length) status = "Partially ready";
  return {
    status,
    missing_fields: missing,
    ambiguous_fields: ambiguous,
    affected_pages: gaps,
    reasons,
    completeness: {
      present: config.fields.required.length - missing.length,
      expected: config.fields.required.length,
    },
    payment_approval: false,
  };
}
