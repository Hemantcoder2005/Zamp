"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  Search,
  ChevronRight,
  SlidersHorizontal,
  MoreHorizontal,
  FileText,
  MessagesSquare,
  ArrowUpRight,
  Pencil,
} from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { useWorkspace } from "../layout/workspace-provider";
import {
  PageMotion,
  Skeleton,
  SectionHeading,
  EmptyState,
  ErrorText,
  Modal,
  Status,
  FileIcon,
  cn,
} from "../ui/primitives";
import { DocumentChecks } from "../documents/document-checks";
import { UploadButton } from "./upload-button";
import { DocumentTable } from "./document-table";
import { command, documentStatus, formatDate } from "../../lib/client";
export function DriveScreen() {
  const { data, refresh } = useWorkspace(),
    params = useSearchParams(),
    router = useRouter(),
    folderId = params.get("folder") || null;
  const [showAllFolders, setShowAllFolders] = useState(false),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(
      ["ready", "attention", "processing"].includes(params.get("filter"))
        ? params.get("filter")
        : "all",
    ),
    [view, setView] = useState("list"),
    [dialog, setDialog] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  if (!data) return <Skeleton rows={4} />;
  const current = data.folders.find((f) => f.id === folderId),
    folders = data.folders.filter((f) => f.parent_id === folderId),
    base = data.documents.filter((d) => d.folder_id === folderId);
  const documents = base.filter(
    (d) =>
      `${d.name} ${d.vendor || ""} ${d.invoice_number || ""}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (filter === "all" ||
        (filter === "ready" && d.readiness?.status === "Ready") ||
        (filter === "attention" &&
          (!d.page_order_confirmed ||
            ["Blocked", "Partially ready"].includes(d.readiness?.status) ||
            d.status === "failed")) ||
        (filter === "processing" && ["queued", "running"].includes(d.status))),
  );
  const breadcrumbs = [];
  let cursor = current;
  const visited = new Set();
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    breadcrumbs.unshift(cursor);
    cursor = data.folders.find((f) => f.id === cursor.parent_id);
  }
  const openDialog = (value) => {
    setError("");
    setDialog(value);
  };
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      if (dialog.kind === "document")
        await command(`documents/${dialog.item.id}`, "PATCH", {
          name: form.get("name"),
          folder_id: form.get("parent") || null,
        });
      else if (dialog.item)
        await command(`folders/${dialog.item.id}`, "PATCH", {
          name: form.get("name"),
          parent_id: form.get("parent") || null,
        });
      else
        await command("folders", "POST", {
          name: form.get("name"),
          parent_id: folderId,
        });
      setDialog(null);
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageMotion>
      <SectionHeading
        eyebrow="YOUR PRIVATE LIBRARY"
        title="My Drive"
        description="A home for every invoice. A source for every answer."
        action={
          <div className="heading-actions">
            <button onClick={() => openDialog({ kind: "folder" })}>
              <FolderPlus size={17} />
              New folder
            </button>
            <UploadButton folderId={folderId} />
          </div>
        }
      />
      <div className="drive-breadcrumbs">
        <Link href="/drive">My Drive</Link>
        {breadcrumbs.map((f) => (
          <span key={f.id}>
            <ChevronRight size={14} />
            <Link href={`/drive?folder=${f.id}`}>{f.name}</Link>
          </span>
        ))}
        {current && (
          <button
            className="icon-button"
            aria-label="Rename or move this folder"
            onClick={() => openDialog({ kind: "folder", item: current })}
          >
            <Pencil size={14} />
          </button>
        )}
      </div>
      {folderId && !current ? (
        <EmptyState
          title="Folder unavailable"
          description="This folder does not exist in your library."
        />
      ) : (
        <>
          {!!folders.length && (
            <section className="folders-section">
              <div className="section-heading">
                <h2>
                  Folders <span>{folders.length}</span>
                </h2>
                {folders.length > 4 && (
                  <button
                    className="text-link"
                    onClick={() => setShowAllFolders((v) => !v)}
                  >
                    {showAllFolders
                      ? "Show fewer folders"
                      : `Show all ${folders.length} folders`}
                  </button>
                )}
              </div>
              <div className="folder-grid">
                {(showAllFolders ? folders : folders.slice(0, 4)).map(
                  (f, i) => (
                    <article
                      className={cn("folder-card", `folder-color-${i % 3}`)}
                      key={f.id}
                    >
                      <Link href={`/drive?folder=${f.id}`}>
                        <span className="folder-art">
                          <Folder
                            size={35}
                            strokeWidth={1.4}
                            fill="currentColor"
                          />
                        </span>
                        <strong>{f.name}</strong>
                        <small>
                          {
                            data.documents.filter((d) => d.folder_id === f.id)
                              .length
                          }{" "}
                          documents
                        </small>
                      </Link>
                      <button
                        className="icon-button"
                        aria-label={`Rename or move folder ${f.name}`}
                        onClick={() => openDialog({ kind: "folder", item: f })}
                      >
                        <MoreHorizontal size={18} />
                      </button>
                    </article>
                  ),
                )}
              </div>
            </section>
          )}
          <section className="files-section">
            <div className="section-heading">
              <h2>
                {current ? `${current.name} documents` : "All files"}{" "}
                <span>{base.length}</span>
              </h2>
              <p className="muted text-sm">Private, and always yours.</p>
            </div>
            <div className="drive-controls">
              <div className="filter-tabs" aria-label="Filter documents">
                {[
                  ["all", "All files"],
                  ["ready", "Ready"],
                  ["attention", "Needs attention"],
                  ["processing", "Processing"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    className={cn(filter === id && "selected")}
                    onClick={() => setFilter(id)}
                    aria-pressed={filter === id}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="drive-view-controls">
                <label className="search-input">
                  <Search size={16} />
                  <input
                    aria-label="Search documents"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search name, supplier, invoice…"
                  />
                </label>
                <div className="view-toggle">
                  <button
                    className={cn("icon-button", view === "list" && "selected")}
                    aria-label="List view"
                    aria-pressed={view === "list"}
                    onClick={() => setView("list")}
                  >
                    <List size={18} />
                  </button>
                  <button
                    className={cn("icon-button", view === "grid" && "selected")}
                    aria-label="Grid view"
                    aria-pressed={view === "grid"}
                    onClick={() => setView("grid")}
                  >
                    <LayoutGrid size={17} />
                  </button>
                </div>
              </div>
            </div>
            {!documents.length ? (
              <div className="empty-library">
                <EmptyState
                  icon={base.length ? Search : FileText}
                  title={
                    base.length
                      ? "No matching documents"
                      : "Make room for less paperwork."
                  }
                  description={
                    base.length
                      ? "Try another search or change your filter."
                      : "Add your first invoice. We’ll keep the original, read what’s on the page, and make it easy to find again."
                  }
                >
                  {!base.length && (
                    <UploadButton
                      folderId={folderId}
                      label="Upload your first invoice"
                    />
                  )}
                </EmptyState>
                {!base.length && (
                  <p className="file-limits">
                    PDF, PNG or JPG · Up to 20 MB · 40 pages
                  </p>
                )}
              </div>
            ) : view === "list" ? (
              <DocumentTable
                documents={documents}
                onEdit={(item) => openDialog({ kind: "document", item })}
              />
            ) : (
              <div className="document-grid">
                {documents.map((d) => (
                  <article
                    className="document-card"
                    key={d.id}
                    data-document-id={d.id}
                  >
                    <Link
                      className="document-card-preview"
                      href={`/documents/${d.id}`}
                    >
                      {d.first_preview_key ? (
                        <img
                          className="drive-document-preview"
                          src={`/api/documents/${d.id}/pages/${d.first_page_id}/preview`}
                          alt={`First page of ${d.name}`}
                        />
                      ) : (
                        <div className="mini-paper">
                          <div className="mini-paper-brand" />
                          <span className="mini-paper-line long" />
                          <span className="mini-paper-line" />
                          <span className="mini-paper-line short" />
                          <div className="mini-paper-rule" />
                          <span className="mini-paper-line long" />
                          <span className="mini-paper-line" />
                          <span className="mini-paper-total" />
                        </div>
                      )}
                      <span className="preview-file-type">
                        {d.first_file_mime === "application/pdf"
                          ? "PDF"
                          : "Images"}{" "}
                        · {d.page_count} pages
                      </span>
                    </Link>
                    <div className="document-card-info">
                      <div className="document-card-title">
                        <Link href={`/documents/${d.id}`}>{d.name}</Link>
                        <button
                          className="icon-button"
                          aria-label={`Rename or move ${d.name}`}
                          onClick={() =>
                            openDialog({ kind: "document", item: d })
                          }
                        >
                          <MoreHorizontal size={17} />
                        </button>
                      </div>
                      <p>{d.vendor || formatDate(d.created_at)}</p>
                      <Status value={documentStatus(d)} />
                      <DocumentChecks document={d} compact />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <div className="drive-footer">
            <span>{base.length} documents in this folder</span>
            <Link href="/chat">
              <MessagesSquare size={15} />
              Can’t find something? Ask your documents{" "}
              <ArrowUpRight size={14} />
            </Link>
          </div>
        </>
      )}
      <Modal
        open={!!dialog}
        onOpenChange={(open) => !open && setDialog(null)}
        title={
          dialog?.item
            ? `Rename or move ${dialog.kind}`
            : "A little organization."
        }
        description={
          dialog?.item
            ? "Your original files and evidence stay connected when you move them."
            : "Create a folder to keep your invoices together."
        }
      >
        {dialog && (
          <form
            key={dialog.item?.id || "new"}
            className="modal-form"
            onSubmit={save}
          >
            <label>
              {dialog.kind === "document" ? "Document name" : "Folder name"}
              <input
                name="name"
                defaultValue={dialog.item?.name || ""}
                placeholder="e.g. Supplier invoices"
                required
                maxLength={200}
                autoFocus
              />
            </label>
            {dialog.item && (
              <label>
                Location
                <select
                  name="parent"
                  defaultValue={
                    (dialog.kind === "document"
                      ? dialog.item.folder_id
                      : dialog.item.parent_id) || ""
                  }
                >
                  <option value="">My Drive</option>
                  {data.folders
                    .filter((f) => f.id !== dialog.item.id)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <ErrorText error={error} />
            <div className="modal-actions">
              <button type="button" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                {busy
                  ? "Saving…"
                  : dialog.item
                    ? "Save changes"
                    : "Create folder"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </PageMotion>
  );
}
