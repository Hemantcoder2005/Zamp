import { test } from "node:test";
import assert from "node:assert/strict";
import { readiness } from "../lib/readiness.mjs";
const config = {
  fields: { required: ["invoice_number"], confirmation_threshold: 0.85 },
  classification: { invoice_threshold: 0.85 },
  readiness: { block_empty: true, require_invoice_classification: true },
};
const finding = {
  page_id: "p1",
  text: "Invoice number INV1",
  skipped: false,
  warnings: [],
};
const field = {
  id: "f1",
  name: "invoice_number",
  machine_value: "INV1",
  confidence: 0.5,
};
const classification = {
  status: "complete",
  label: "invoice",
  confidence: 0.99,
};
test("confirmation resolves ambiguous evidence without modifying the machine value", () => {
  const before = readiness({
    findings: [finding],
    classification,
    fields: [field],
    corrections: {},
    config,
  });
  assert.equal(before.status, "Partially ready");
  const after = readiness({
    findings: [finding],
    classification,
    fields: [field],
    corrections: { f1: { value: "INV-1" } },
    config,
  });
  assert.equal(after.status, "Ready");
  assert.equal(field.machine_value, "INV1");
  assert.equal(after.payment_approval, false);
});
test("missing OCR content is disclosed even when every required field is present", () => {
  const result = readiness({
    findings: [
      finding,
      { page_id: "p2", text: "", skipped: true, warnings: [] },
    ],
    classification,
    fields: [{ ...field, confidence: 0.99 }],
    corrections: {},
    config,
  });
  assert.equal(result.status, "Partially ready");
  assert.deepEqual(result.affected_pages, ["p2"]);
});
test("readiness blocks empty documents and non-invoices", () => {
  assert.equal(
    readiness({
      findings: [],
      classification: { status: "pending" },
      fields: [],
      corrections: {},
      config,
    }).status,
    "Blocked",
  );
  assert.equal(
    readiness({
      findings: [finding],
      classification: { ...classification, label: "purchase_order" },
      fields: [],
      corrections: {},
      config,
    }).status,
    "Blocked",
  );
});
test("low confidence non-invoice labels remain uncertain for review", () => {
  assert.equal(
    readiness({
      findings: [finding],
      classification: {
        status: "complete",
        label: "purchase_order",
        confidence: 0.4,
      },
      fields: [field],
      corrections: {},
      config,
    }).status,
    "Partially ready",
  );
});
