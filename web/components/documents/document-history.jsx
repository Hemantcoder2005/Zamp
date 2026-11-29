"use client";
import { useEffect, useState } from "react";
import { Clock3, ChevronDown } from "lucide-react";
import { api, formatDate } from "../../lib/client";
import { Status, ErrorText } from "../ui/primitives";
export function DocumentHistory({ runs, version }) {
  const [selected, setSelected] = useState(runs[0]?.id || ""),
    [stages, setStages] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    api(`runs/${selected}/stages`)
      .then((s) => !cancelled && setStages(s))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [selected, version]);
  return (
    <div className="document-history">
      <h2>Processing history</h2>
      <p className="muted">
        Every attempt keeps its own settings and source evidence.
      </p>
      {!runs.length ? (
        <p className="history-empty">Your first inspection will appear here.</p>
      ) : (
        <>
          <label>
            Inspect attempt
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatDate(r.created_at)} · {r.id.slice(0, 8)} · {r.status}
                </option>
              ))}
            </select>
          </label>
          <div className="history-attempts">
            {runs.map((r) => (
              <button
                key={r.id}
                className={selected === r.id ? "selected" : ""}
                onClick={() => setSelected(r.id)}
              >
                <Clock3 size={17} />
                <span>
                  {formatDate(r.created_at)}
                  <small>{r.active_stage}</small>
                </span>
                <Status
                  value={
                    r.status === "completed" ? r.readiness?.status : r.status
                  }
                />
              </button>
            ))}
          </div>
          <details className="technical-history">
            <summary>
              Stage details
              <ChevronDown size={14} />
            </summary>
            {stages.map((s) => (
              <details key={s.stage + s.scope}>
                <summary>
                  {s.stage} ·{" "}
                  {s.scope === "document" ? "Document" : "Page evidence"}
                </summary>
                <pre>{JSON.stringify(s.result, null, 2)}</pre>
              </details>
            ))}
          </details>
        </>
      )}
      <ErrorText error={error} />
    </div>
  );
}
