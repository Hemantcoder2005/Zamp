"use client";
import { Check, Minus, Clock3, AlertCircle } from "lucide-react";
import { cn } from "../ui/primitives";
export function DocumentChecks({ document: d, compact = false, stages = [] }) {
  const classification =
    d.classification ||
    stages.find((s) => s.stage === "classification")?.result;
  const readable =
    d.readable_pages > 0 ||
    stages.some((s) => s.stage === "page" && s.result.text?.trim());
  const fieldCount =
    d.field_count ??
    stages.find((s) => s.stage === "extraction")?.result.fields?.length ??
    0;
  const checks = [
    { name: "Pages confirmed", short: "Pages", passed: d.page_order_confirmed },
    { name: "Readable evidence", short: "Read", passed: readable },
    {
      name: "Jev classification",
      short: "Jev",
      passed: classification?.status === "complete",
      pending: !!d.current_run_id && classification?.status !== "complete",
    },
    { name: "Fields extracted", short: "Fields", passed: fieldCount > 0 },
    {
      name: "Ready for questions",
      short: "Ready",
      passed: d.readiness?.status === "Ready",
    },
  ];
  return (
    <div
      className={cn("document-checks", compact && "checks-compact")}
      aria-label="Document processing checks"
    >
      {checks.map((c) => (
        <span
          key={c.name}
          className={cn(
            "document-check",
            c.passed && "check-passed",
            c.pending && "check-pending",
          )}
          title={`${c.name}: ${c.passed ? "complete" : c.pending ? "pending" : "not complete"}`}
        >
          <span>
            {c.passed ? (
              <Check size={compact ? 10 : 13} />
            ) : c.pending ? (
              <Clock3 size={compact ? 10 : 13} />
            ) : (
              <Minus size={compact ? 10 : 13} />
            )}
          </span>
          {compact ? c.short : c.name}
        </span>
      ))}
    </div>
  );
}
