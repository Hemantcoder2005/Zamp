"use client";
import Link from "next/link";
import { Menu } from "@base-ui/react/menu";
import {
  MoreHorizontal,
  ArrowUpRight,
  MessagesSquare,
  Pencil,
  FolderInput,
} from "lucide-react";
import { FileIcon, Status } from "../ui/primitives";
import { DocumentChecks } from "../documents/document-checks";
import { documentStatus, formatDate } from "../../lib/client";
export function DocumentTable({ documents, onEdit, compact = false }) {
  return (
    <div className="document-table-wrap">
      <table className="document-table">
        <thead>
          <tr>
            <th>Document name</th>
            <th>Status</th>
            <th>{compact ? "Added" : "Processing checks"}</th>
            {!compact && <th>Added</th>}
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((d) => (
            <tr key={d.id} data-document-id={d.id}>
              <td>
                <Link href={`/documents/${d.id}`} className="document-name">
                  <FileIcon small mime={d.first_file_mime} />
                  <span>
                    <strong>{d.name}</strong>
                    <small>
                      {d.vendor ||
                        `${d.page_count} page${d.page_count === 1 ? "" : "s"}`}
                      {d.invoice_number && ` · ${d.invoice_number}`}
                    </small>
                  </span>
                </Link>
              </td>
              <td>
                <Status value={documentStatus(d)} />
              </td>
              <td>
                {compact ? (
                  <span className="table-date">{formatDate(d.created_at)}</span>
                ) : (
                  <DocumentChecks document={d} compact />
                )}
              </td>
              {!compact && (
                <td className="table-date">{formatDate(d.created_at)}</td>
              )}
              <td>
                {onEdit ? (
                  <Menu.Root>
                    <Menu.Trigger
                      className="icon-button"
                      aria-label={`Actions for ${d.name}`}
                    >
                      <MoreHorizontal size={19} />
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Positioner
                        sideOffset={6}
                        align="end"
                        className="z-50"
                      >
                        <Menu.Popup className="menu-popup">
                          <Menu.Item
                            className="menu-item"
                            render={<Link href={`/documents/${d.id}`} />}
                          >
                            <ArrowUpRight size={15} />
                            Open document
                          </Menu.Item>
                          <Menu.Item
                            className="menu-item"
                            render={<Link href={`/chat?document=${d.id}`} />}
                          >
                            <MessagesSquare size={15} />
                            Ask about this invoice
                          </Menu.Item>
                          <Menu.Item
                            className="menu-item"
                            onClick={() => onEdit(d)}
                          >
                            <Pencil size={15} />
                            Rename or move
                          </Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.Root>
                ) : (
                  <Link
                    className="icon-button"
                    href={`/documents/${d.id}`}
                    aria-label={`Open ${d.name}`}
                  >
                    <ArrowUpRight size={17} />
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
