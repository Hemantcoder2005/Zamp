"use client";
import { useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { ArrowUp, ArrowDown, Check, GripVertical, Layers3 } from "lucide-react";
import { command } from "../../lib/client";
import { ErrorText } from "../ui/primitives";
export function PageOrderPanel({ doc, onPage, onChange }) {
  const [order, setOrder] = useState(doc.pages.map((p) => p.id)),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  function move(i, by) {
    setOrder((current) => {
      const next = [...current];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  }
  return (
    <section className="page-order-panel">
      <div className="order-heading">
        <span>
          <Layers3 size={21} />
        </span>
        <div>
          <h2>Confirm the page order</h2>
          <p>
            A quick check before we read your invoice. Select a page to preview
            it.
          </p>
        </div>
      </div>
      <ol>
        {order.map((id, i) => {
          const page = doc.pages.find((p) => p.id === id),
            file = doc.files.find((f) => f.id === page.file_id);
          return (
            <li key={id}>
              <span className="order-number">{i + 1}</span>
              <button className="order-page-name" onClick={() => onPage(id)}>
                {file.name}
                <small>Original page {page.original_page}</small>
              </button>
              <button
                className="icon-button"
                aria-label={`Move page ${i + 1} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={15} />
              </button>
              <button
                className="icon-button"
                aria-label={`Move page ${i + 1} down`}
                disabled={i === order.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={15} />
              </button>
            </li>
          );
        })}
      </ol>
      <ErrorText error={error} />
      <AlertDialog.Root>
        <AlertDialog.Trigger className="primary" disabled={busy}>
          <Check size={16} />
          {busy ? "Confirming…" : "Confirm page order"}
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="modal-backdrop" />
          <AlertDialog.Popup className="modal-panel">
            <AlertDialog.Title className="modal-title">
              Use this page order?
            </AlertDialog.Title>
            <AlertDialog.Description className="muted mt-3">
              Processing will use this order. Once your first inspection starts,
              page order is fixed to keep source references reliable.
            </AlertDialog.Description>
            <div className="modal-actions">
              <AlertDialog.Close>Keep reviewing</AlertDialog.Close>
              <AlertDialog.Close
                className="primary"
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await command(`documents/${doc.id}/order`, "PUT", {
                      page_ids: order,
                    });
                    onChange();
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Confirm
              </AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  );
}
