"use client";
import { useState } from "react";
import {
  Check,
  MapPin,
  ChevronDown,
  PencilLine,
  AlertCircle,
} from "lucide-react";
import { ErrorText, EmptyState } from "../ui/primitives";
import { command } from "../../lib/client";
export function FieldReview({ field: f, documentId, onPage, onChange }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <article className="field-card" id={`field-${f.name}`} tabIndex={-1}>
      <div className="field-label">
        <span>{f.name.replaceAll("_", " ")}</span>
        <button className="source-link" onClick={() => onPage(f.page_id)}>
          <MapPin size={12} />
          Page {f.position}
        </button>
      </div>
      <div className="field-value">
        <strong>{f.value}</strong>
        {f.correction_revision && (
          <span className="confirmed-label">
            <Check size={12} />
            Confirmed
          </span>
        )}
      </div>
      <p className="field-confidence">
        {Math.round(f.confidence * 100)}% reading confidence
        {f.confidence < 0.85 && !f.correction_revision && (
          <span> · Needs your review</span>
        )}
      </p>
      <details className="field-evidence">
        <summary>
          Source & correction
          <ChevronDown size={14} />
        </summary>
        <div className="field-evidence-content">
          <img
            src={`/api/documents/${documentId}/fields/${f.id}/evidence`}
            alt={`Source reading for ${f.name.replaceAll("_", " ")}`}
          />
          <p>
            Original machine reading: <strong>{f.machine_value}</strong>
          </p>
          {f.correction_revision && (
            <p>
              Confirmed at revision {f.correction_revision}.{" "}
              {f.correction_reason}
            </p>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              setBusy(true);
              try {
                await command(
                  `documents/${documentId}/fields/${f.id}/corrections`,
                  "POST",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                onChange();
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Confirmed value
              <input
                name="value"
                defaultValue={f.value}
                required
                maxLength={1000}
              />
            </label>
            <label>
              Reason
              <input
                name="reason"
                required
                maxLength={1000}
                placeholder="Checked against the original"
              />
            </label>
            <ErrorText error={error} />
            <button disabled={busy} className="primary">
              <PencilLine size={14} />
              {busy ? "Saving…" : "Save correction"}
            </button>
          </form>
        </div>
      </details>
    </article>
  );
}
