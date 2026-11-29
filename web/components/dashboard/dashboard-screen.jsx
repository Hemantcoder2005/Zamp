"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  FileText,
  MessagesSquare,
  ArrowUpRight,
  ArrowRight,
  CheckCheck,
  ShieldCheck,
  ScanLine,
  Clock3,
  CheckCircle2,
  TriangleAlert,
  Sparkles,
  FolderOpen,
  Upload,
  CornerDownLeft,
} from "lucide-react";
import { useWorkspace } from "../layout/workspace-provider";
import {
  PageMotion,
  SectionHeading,
  Skeleton,
  EmptyState,
  Status,
  cn,
} from "../ui/primitives";
import { UploadButton } from "../drive/upload-button";
import { DocumentTable } from "../drive/document-table";
import { relativeTime, documentStatus } from "../../lib/client";
const activityNames = {
  "document.uploaded": "Document added",
  "document.order_confirmed": "Pages confirmed",
  "document.updated": "Document updated",
  "run.queued": "Inspection queued",
  "run.started": "Inspection started",
  "run.resumed": "Inspection resumed",
  "run.progress": "Document inspected",
  "run.completed": "Inspection complete",
  "run.failed": "Inspection needs attention",
  "field.corrected": "Field confirmed",
  "folder.created": "Folder created",
  "folder.updated": "Folder updated",
  "chat.updated": "Conversation saved",
  "chat.created": "Conversation started",
  "profile.updated": "Profile updated",
};
export function DashboardScreen() {
  const { user, data } = useWorkspace(),
    router = useRouter(),
    [question, setQuestion] = useState("");
  if (!data) return <Skeleton rows={5} />;
  const { stats } = data,
    attention = data.documents
      .filter(
        (d) =>
          !d.page_order_confirmed ||
          ["Blocked", "Partially ready"].includes(d.readiness?.status) ||
          d.status === "failed",
      )
      .slice(0, 3);
  const metrics = [
    {
      label: "Documents in your library",
      value: stats.documents,
      icon: FileText,
      color: "violet",
      detail: `${stats.folders} folders · ${stats.pages} pages`,
    },
    {
      label: "Ready for questions",
      value: stats.ready,
      icon: CheckCheck,
      color: "blue",
      detail: "Readable, checked evidence",
    },
    {
      label: "Need a little attention",
      value: stats.attention,
      icon: TriangleAlert,
      color: "amber",
      detail: stats.attention
        ? "A quick review can help"
        : "You’re all caught up",
    },
    {
      label: "Jev classifications",
      value: stats.jev_checked,
      icon: ShieldCheck,
      color: "pink",
      detail: `${stats.jev_pending} pending classification`,
    },
  ];
  const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - (6 - i));
      const key = d.toISOString().slice(0, 10);
      return {
        key,
        label: d.toLocaleDateString(undefined, {
          weekday: "short",
          timeZone: "UTC",
        }),
        count: data.uploads.find((v) => v.day === key)?.count || 0,
      };
    }),
    max = Math.max(1, ...days.map((d) => d.count));
  const readyPercent = stats.documents
    ? Math.round((stats.ready / stats.documents) * 100)
    : 0;
  return (
    <PageMotion>
      <SectionHeading
        eyebrow="A CLEARER PICTURE"
        title="Dashboard"
        description={`Welcome back, ${user?.name?.split(" ")[0] || "there"}. Here’s where everything stands.`}
        action={<UploadButton />}
      />
      <section className="dashboard-hero">
        <div className="hero-orb hero-orb-one" />
        <div className="hero-orb hero-orb-two" />
        <div className="hero-copy">
          <span className="hero-label">
            <Sparkles size={14} /> YOUR DOCUMENTS, IN CONVERSATION
          </span>
          <h2>
            Less searching.
            <br />
            More understanding.
          </h2>
          <p>
            Ask about an invoice, find a supplier, or figure out what needs your
            attention. Every answer starts with your documents.
          </p>
          <form
            className="hero-chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              router.push(
                `/chat${question.trim() ? `?q=${encodeURIComponent(question)}` : ""}`,
              );
            }}
          >
            <MessagesSquare size={20} />
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              aria-label="Ask your documents"
              placeholder="Ask anything about your invoices…"
            />
            <button aria-label="Start conversation" type="submit">
              <ArrowUpRight size={19} />
            </button>
          </form>
          <div className="hero-suggestions">
            {[
              "Find a supplier invoice",
              "What needs my attention?",
              "What can you tell me about my library?",
            ].map((q) => (
              <Link href={`/chat?q=${encodeURIComponent(q)}`} key={q}>
                {q}
                <ArrowUpRight size={12} />
              </Link>
            ))}
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-document">
            <div className="hero-doc-top">
              <span className="hero-doc-icon">
                <FileText size={22} />
              </span>
              <span>
                YOUR INVOICE
                <br />
                <small>Every detail, connected</small>
              </span>
              <span className="hero-doc-check">
                <CheckCircle2 size={19} />
              </span>
            </div>
            <div className="hero-doc-lines">
              <i />
              <i />
              <i />
            </div>
            <div className="hero-doc-bottom">
              <span>Source evidence</span>
              <strong>One clear view.</strong>
            </div>
          </div>
          <div className="hero-answer-card">
            <span>
              <Sparkles size={17} />
            </span>
            <div>
              Answers you can trace.<small>Linked to the original page.</small>
            </div>
          </div>
          <div className="hero-floating-chip">
            <ShieldCheck size={14} /> Private to your workspace
          </div>
        </div>
      </section>
      <section className="metric-grid" aria-label="Workspace overview">
        {metrics.map(({ label, value, icon: Icon, color, detail }) => (
          <article className="metric-card" key={label}>
            <div className="metric-top">
              <span>{label}</span>
              <span className={cn("metric-icon", `tint-${color}`)}>
                <Icon size={18} />
              </span>
            </div>
            <strong className="metric-value">{value}</strong>
            <p>{detail}</p>
          </article>
        ))}
      </section>
      <div className="dashboard-middle">
        <section className="panel upload-chart-panel">
          <div className="panel-heading">
            <div>
              <h2>Your library, growing</h2>
              <p>Documents added over the last 7 days</p>
            </div>
            <span className="period-label">Last 7 days</span>
          </div>
          <div
            className="upload-chart"
            role="img"
            aria-label={days
              .map((d) => `${d.label}: ${d.count} documents`)
              .join(", ")}
          >
            <div className="chart-grid">
              <span>{max}</span>
              <i />
              <span>{Math.floor(max / 2)}</span>
              <i />
              <span>0</span>
              <i />
            </div>
            <div className="chart-columns">
              {days.map((d) => (
                <div className="chart-column" key={d.key}>
                  <span className="chart-count">{d.count || ""}</span>
                  <div className="chart-bar-track">
                    <div
                      className="chart-bar"
                      style={{ height: `${(d.count / max) * 100}%` }}
                    />
                  </div>
                  <span className="chart-label">{d.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="chart-footer">
            <span>
              <i />
              Uploaded documents
            </span>
            <strong>{days.reduce((n, d) => n + d.count, 0)} this week</strong>
          </div>
        </section>
        <section className="panel readiness-panel">
          <div className="panel-heading">
            <div>
              <h2>Ready when you are</h2>
              <p>Evidence ready for your questions</p>
            </div>
            <ShieldCheck size={20} />
          </div>
          <div className="readiness-content">
            <div
              className="readiness-ring"
              style={{ "--ready-deg": `${readyPercent * 3.6}deg` }}
              role="img"
              aria-label={`${stats.ready} of ${stats.documents} documents ready`}
            >
              <div>
                <strong>
                  {readyPercent}
                  <span>%</span>
                </strong>
                <small>ready to ask</small>
              </div>
            </div>
            <div className="readiness-legend">
              <span>
                <i className="legend-ready" />
                Ready<strong>{stats.ready}</strong>
              </span>
              <span>
                <i className="legend-review" />
                Needs review<strong>{stats.attention}</strong>
              </span>
              <span>
                <i className="legend-processing" />
                Processing<strong>{stats.processing}</strong>
              </span>
            </div>
          </div>
          <div className="readiness-footnote">
            <ScanLine size={16} />
            <span>
              {stats.readable_pages} readable pages · {stats.skipped_pages} with
              skipped content
            </span>
          </div>
        </section>
      </div>
      <div className="dashboard-bottom">
        <section className="panel recent-documents">
          <div className="panel-heading">
            <div>
              <h2>Recently added</h2>
              <p>Your latest documents, all in one place</p>
            </div>
            <Link className="text-link" href="/drive">
              View all
              <ArrowUpRight size={15} />
            </Link>
          </div>
          {data.documents.length ? (
            <DocumentTable documents={data.documents.slice(0, 4)} compact />
          ) : (
            <EmptyState
              icon={FolderOpen}
              title="Your first invoice belongs here."
              description="Upload an invoice to start building your library."
            >
              <Link className="secondary-link" href="/drive">
                Go to My Drive
                <ArrowUpRight size={15} />
              </Link>
            </EmptyState>
          )}
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <h2>A little activity</h2>
              <p>What’s been happening in your workspace</p>
            </div>
            <Clock3 size={19} />
          </div>
          <div className="timeline">
            {data.activity.length ? (
              data.activity.slice(0, 5).map((a) => (
                <div className="timeline-item" key={a.seq}>
                  <span className="timeline-icon">
                    {a.type === "document.uploaded" ? (
                      <Upload size={15} />
                    ) : a.type === "chat.updated" ? (
                      <MessagesSquare size={15} />
                    ) : (
                      <CheckCircle2 size={15} />
                    )}
                  </span>
                  <div>
                    <strong>
                      {activityNames[a.type] || "Workspace updated"}
                    </strong>
                    {a.document_id ? (
                      <Link href={`/documents/${a.document_id}`}>
                        {a.document_name || "Open document"}
                      </Link>
                    ) : (
                      <small>Your private workspace</small>
                    )}
                    <time>{relativeTime(a.created_at)}</time>
                  </div>
                </div>
              ))
            ) : (
              <p className="activity-empty">
                Your activity will appear here as you add and review documents.
              </p>
            )}
          </div>
        </section>
      </div>
      {attention.length > 0 && (
        <section className="attention-strip">
          <span className="attention-symbol">
            <TriangleAlert size={20} />
          </span>
          <div>
            <strong>A few things could use your eyes.</strong>
            <p>
              {stats.attention} documents need page confirmation, a clearer
              reading, or field review.
            </p>
          </div>
          <Link href="/drive?filter=attention">
            Review documents
            <ArrowUpRight size={16} />
          </Link>
        </section>
      )}
      <p className="dashboard-footer">
        <ShieldCheck size={14} /> Your workspace is private. Readiness describes
        evidence, not payment approval.
      </p>
    </PageMotion>
  );
}
function ChevronIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
