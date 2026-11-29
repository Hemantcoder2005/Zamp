"use client";
import { ExternalLink, Maximize2, FileSearch } from "lucide-react";
export function SourcePreview({ doc, pageId, onPage }) {
  const page = doc.pages.find((p) => p.id === pageId) || doc.pages[0],
    file = doc.files.find((f) => f.id === page.file_id);
  return (
    <section className="source-preview panel" id="source-preview">
      <div className="source-preview-toolbar">
        <label>
          <span className="sr-only">Preview page</span>
          <select
            value={page.id}
            aria-label="Preview page"
            onChange={(e) => onPage(e.target.value)}
          >
            {doc.pages.map((p) => (
              <option key={p.id} value={p.id}>
                Page {p.position} of {doc.pages.length}
              </option>
            ))}
          </select>
        </label>
        <span>Original document</span>
        <a
          className="icon-button"
          href={`/api/documents/${doc.id}/files/${file.id}#page=${page.original_page}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Open original"
        >
          <ExternalLink size={16} />
        </a>
      </div>
      <div className="source-canvas">
        {page.preview_key || file.mime !== "application/pdf" ? (
          <img
            src={`/api/documents/${doc.id}/pages/${page.id}/preview`}
            alt={`Original document page ${page.position}`}
          />
        ) : (
          <iframe
            key={page.id}
            src={`/api/documents/${doc.id}/files/${file.id}#page=${page.original_page}`}
            title={`Original PDF page ${page.original_page}`}
          />
        )}
      </div>
      <div className="source-caption">
        <FileSearch size={15} />
        <span>
          {file.name} · original page {page.original_page}
        </span>
        <a
          href={`/api/documents/${doc.id}/files/${file.id}`}
          target="_blank"
          rel="noreferrer"
        >
          Open original
        </a>
      </div>
    </section>
  );
}
