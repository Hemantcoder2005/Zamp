"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Tabs } from "@base-ui/react/tabs";
import {
  ChevronRight,
  MessagesSquare,
  Play,
  RotateCcw,
  Loader2,
  MoreHorizontal,
  AlertCircle,
  CheckCheck,
  FileText,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";
import { useWorkspace } from "../layout/workspace-provider";
import {
  PageMotion,
  Status,
  Skeleton,
  ErrorText,
  EmptyState,
  Modal,
  cn,
} from "../ui/primitives";
import { api, command, documentStatus, formatDate } from "../../lib/client";
import { DocumentChecks } from "./document-checks";
import { SourcePreview } from "./source-preview";
import { PageOrderPanel } from "./page-order-panel";
import { FieldReview } from "./field-review";
import { DocumentHistory } from "./document-history";
export function DocumentScreen() {
  const { id } = useParams(),
    params = useSearchParams(),
    router = useRouter(),
    { data, version, refresh } = useWorkspace();
  const [doc, setDoc] = useState(null),
    [fields, setFields] = useState([]),
    [findings, setFindings] = useState([]),
    [stages, setStages] = useState([]),
    [pageId, setPageId] = useState(params.get("page")),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [edit, setEdit] = useState(false),
    [editError, setEditError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api(`documents/${id}`)
      .then(async (d) => {
        const [f, p, s] = d.current_run_id
          ? await Promise.all([
              api(`documents/${id}/fields`),
              api(`runs/${d.current_run_id}/pages`),
              api(`runs/${d.current_run_id}/stages`),
            ])
          : [[], [], []];
        if (!cancelled) {
          setDoc(d);
          setFields(f);
          setFindings(p);
          setStages(s);
          setError("");
        }
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, version]);
  useEffect(() => {
    if (params.get("page")) setPageId(params.get("page"));
  }, [params]);
  useEffect(() => {
    const field = params.get("field");
    if (!field || !fields.length) return;
    const timer = setTimeout(() => {
      const target = document.getElementById(`field-${field}`);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [fields, params]);
  if (!doc || doc.id !== id)
    return error ? (
      <EmptyState title="We couldn’t open this document" description={error}>
        <Link className="primary" href="/drive">
          Back to My Drive
        </Link>
      </EmptyState>
    ) : (
      <Skeleton rows={4} />
    );
  const latest = doc.runs[0],
    active = ["queued", "running"].includes(latest?.status),
    meta = data?.documents.find((d) => d.id === id) || doc,
    classification = stages.find((s) => s.stage === "classification")?.result;
  async function process() {
    setError("");
    setBusy(true);
    try {
      await command(`documents/${id}/runs`, "POST");
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageMotion>
      <div className="document-breadcrumb">
        <Link href="/drive">
          <ArrowLeft size={14} />
          My Drive
        </Link>
        <ChevronRight size={14} />
        <span>{doc.name}</span>
      </div>
      <header className="document-heading">
        <div>
          <p className="eyebrow">DOCUMENT REVIEW</p>
          <h1>{doc.name}</h1>
          <p>
            {doc.pages.length} pages <span>·</span> Added{" "}
            {formatDate(doc.created_at)} <span>·</span> Revision {doc.revision}
          </p>
        </div>
        <div className="heading-actions">
          <button
            className="icon-button"
            aria-label="Rename or move document"
            onClick={() => {
              setEditError("");
              setEdit(true);
            }}
          >
            <MoreHorizontal size={20} />
          </button>
          <Link className="secondary-link" href={`/chat?document=${id}`}>
            <MessagesSquare size={16} />
            Ask this document
          </Link>
          {doc.page_order_confirmed && (
            <button
              className="primary"
              disabled={busy || active}
              onClick={process}
            >
              {active ? (
                <Loader2 size={16} className="spin" />
              ) : latest ? (
                <RotateCcw size={16} />
              ) : (
                <Play size={16} />
              )}
              <span>
                {active
                  ? latest.status === "queued"
                    ? "Queued"
                    : `Processing · ${latest.active_stage}`
                  : latest
                    ? "Rerun processing"
                    : "Process"}
              </span>
            </button>
          )}
        </div>
      </header>
      <ErrorText error={error} />
      <DocumentChecks
        document={{ ...meta, readiness: doc.readiness }}
        stages={stages}
      />
      {!doc.page_order_confirmed && (
        <PageOrderPanel
          key={doc.id}
          doc={doc}
          onPage={setPageId}
          onChange={refresh}
        />
      )}
      {doc.readiness && (
        <section
          className={cn(
            "readiness-banner",
            doc.readiness.status === "Ready" && "banner-ready",
          )}
        >
          <span className="readiness-banner-icon">
            {doc.readiness.status === "Ready" ? (
              <CheckCheck size={21} />
            ) : (
              <AlertCircle size={21} />
            )}
          </span>
          <div>
            <div className="readiness-banner-title">
              <strong>
                {doc.readiness.status === "Ready"
                  ? "Ready for your questions"
                  : doc.readiness.status === "Blocked"
                    ? "This document needs another look"
                    : "Some details need your attention"}
              </strong>
              <Status value={doc.readiness.status} />
            </div>
            <p>
              {doc.readiness.completeness.present} of{" "}
              {doc.readiness.completeness.expected} required fields found.{" "}
              {classification?.status === "pending"
                ? "Jev classification is pending. Extracted evidence is preserved."
                : classification?.label
                  ? `Jev classified this as ${classification.label.replace("_", " ")}.`
                  : ""}
            </p>
            {doc.readiness.reasons.length > 0 && (
              <details>
                <summary>What can I do next?</summary>
                <ul>
                  {doc.readiness.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </section>
      )}
      <div className="document-review-layout">
        <SourcePreview doc={doc} pageId={pageId} onPage={setPageId} />
        <section className="review-panel panel">
          <Tabs.Root defaultValue="fields">
            <Tabs.List className="review-tabs">
              <Tabs.Tab value="fields">
                Invoice fields <span>{fields.length}</span>
              </Tabs.Tab>
              <Tabs.Tab value="pages">Page findings</Tabs.Tab>
              <Tabs.Tab value="history">History</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="fields" className="review-tab-content">
              <div className="review-section-heading">
                <h2>The details that matter</h2>
                <p>Read beside the source. Confirm anything uncertain.</p>
              </div>
              {fields.length ? (
                fields.map((f) => (
                  <FieldReview
                    key={`${f.id}:${f.correction_revision}`}
                    field={f}
                    documentId={id}
                    onPage={setPageId}
                    onChange={refresh}
                  />
                ))
              ) : (
                <EmptyState
                  icon={FileText}
                  title={
                    active
                      ? "Reading your document…"
                      : "The details will go here."
                  }
                  description="Process a readable invoice to extract fields linked to their original page."
                />
              )}
            </Tabs.Panel>
            <Tabs.Panel value="pages" className="review-tab-content">
              <div className="review-section-heading">
                <h2>What we could read</h2>
                <p>Unread regions stay visible. Other evidence is preserved.</p>
              </div>
              {findings.length ? (
                findings.map((f) => (
                  <article className="page-finding-card" key={f.page_id}>
                    <div>
                      <button
                        className="text-link"
                        onClick={() => setPageId(f.page_id)}
                      >
                        Page {f.position} · {f.classification}
                      </button>
                      <span className="page-type-label">
                        {f.skipped
                          ? "Content skipped"
                          : f.text.trim()
                            ? "Readable"
                            : "No readable text"}
                      </span>
                    </div>
                    {f.warnings.map((w, i) => (
                      <p key={i} className="finding-warning">
                        <AlertCircle size={14} />
                        {w.message}
                      </p>
                    ))}
                    <details>
                      <summary>Readable text</summary>
                      <pre>{f.text || "No usable text was extracted."}</pre>
                    </details>
                  </article>
                ))
              ) : (
                <p className="muted">Page findings appear during inspection.</p>
              )}
            </Tabs.Panel>
            <Tabs.Panel value="history" className="review-tab-content">
              <DocumentHistory
                key={doc.current_run_id || "none"}
                runs={doc.runs}
                version={version}
              />
            </Tabs.Panel>
          </Tabs.Root>
        </section>
      </div>
      <p className="document-disclaimer">
        <ShieldCheck size={14} /> Your original is preserved. Readiness is about
        evidence, not permission to pay.
      </p>
      <Modal
        open={edit}
        onOpenChange={setEdit}
        title="Keep your library organized."
        description="Rename or move this document. Its evidence stays connected."
      >
        <form
          className="modal-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setEditError("");
            const f = new FormData(e.currentTarget);
            try {
              await command(`documents/${id}`, "PATCH", {
                name: f.get("name"),
                folder_id: f.get("folder_id") || null,
              });
              setEdit(false);
              refresh();
            } catch (e) {
              setEditError(e.message);
            }
          }}
        >
          <label>
            Document name
            <input
              name="name"
              defaultValue={doc.name}
              required
              maxLength={200}
            />
          </label>
          <label>
            Folder
            <select name="folder_id" defaultValue={doc.folder_id || ""}>
              <option value="">My Drive</option>
              {data?.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <ErrorText error={editError} />
          <div className="modal-actions">
            <button type="button" onClick={() => setEdit(false)}>
              Cancel
            </button>
            <button className="primary">Save document</button>
          </div>
        </form>
      </Modal>
    </PageMotion>
  );
}
