"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import {
  LayoutDashboard,
  FolderOpen,
  MessagesSquare,
  Settings2,
  Activity,
  Loader2,
  ArrowUpRight,
  ChevronDown,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  Search,
  PanelLeftClose,
} from "lucide-react";
import { Brand, ErrorText, cn, Skeleton } from "../ui/primitives";
import { useWorkspace } from "./workspace-provider";
import { command, relativeTime } from "../../lib/client";
const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/drive", label: "My Drive", icon: FolderOpen },
  { href: "/chat", label: "Document chat", icon: MessagesSquare },
];
export function AppShell({ children }) {
  const { user, data, live, error } = useWorkspace(),
    path = usePathname(),
    router = useRouter();
  const active =
      data?.runs.filter((r) => ["queued", "running"].includes(r.status)) || [],
    recent = data?.runs.slice(0, 4) || [];
  const running = active.filter((r) => r.status === "running");
  const page = path.startsWith("/documents")
    ? "Document review"
    : path.startsWith("/chat")
      ? "Ask your documents"
      : path.startsWith("/profile")
        ? "Profile"
        : path.startsWith("/drive")
          ? "My Drive"
          : "Dashboard";
  return (
    <div className={cn("app-shell", path.startsWith("/chat") && "chat-shell")}>
      <aside className="sidebar">
        <Link
          href="/dashboard"
          className="sidebar-brand"
          aria-label="Zamp dashboard"
        >
          <Brand />
        </Link>
        <div className="workspace-switcher">
          <span className="workspace-avatar">{(user?.name || "My")[0]}</span>
          <span>
            <strong>My workspace</strong>
            <small>Private document library</small>
          </span>
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="primary-nav" aria-label="Workspace">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn("nav-link", path.startsWith(href) && "active")}
            >
              <Icon size={19} strokeWidth={1.7} />
              <span>{label}</span>
              {href === "/drive" && !!data?.stats.documents && (
                <span className="nav-count">{data.stats.documents}</span>
              )}
              {href === "/chat" && <span className="ai-label">AI</span>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-help">
          <span className="sidebar-help-icon">
            <MessagesSquare size={20} />
          </span>
          <h3>A question about an invoice?</h3>
          <p>Find the answer, and the page it came from.</p>
          <Link href="/chat">
            Start a conversation <ArrowUpRight size={15} />
          </Link>
        </div>
        <div className="sidebar-bottom">
          <Link
            href="/profile"
            className={cn("nav-link", path === "/profile" && "active")}
          >
            <Settings2 size={18} />
            Settings & profile
          </Link>
          <div className="account-card">
            <Link href="/profile" className="account-identity">
              <span className="account-avatar">
                {(user?.name || "D")
                  .split(" ")
                  .map((x) => x[0])
                  .slice(0, 2)
                  .join("")}
              </span>
              <span>
                <strong>{user?.name || "Loading…"}</strong>
                <small>{user?.email || "Your private workspace"}</small>
              </span>
            </Link>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={async () => {
                try {
                  await command("auth/sign-out", "POST");
                  router.replace("/login");
                } catch {
                  router.refresh();
                }
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="topbar">
          <div className="topbar-breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{page}</strong>
          </div>
          <div className="topbar-actions">
            <span className="privacy-label">
              <ShieldCheck size={14} /> Private workspace
            </span>
            <span
              className={cn(
                "connection-label",
                live !== "connected" && "connection-retry",
              )}
            >
              <i />
              {live === "connected" ? "Live updates" : "Reconnecting"}
            </span>
            <Popover.Root>
              <Popover.Trigger
                className={cn(
                  "activity-trigger",
                  running.length > 0 && "is-working",
                )}
                aria-label={
                  active.length
                    ? `${active.length} documents queued or processing`
                    : "Processing activity"
                }
              >
                {running.length ? (
                  <Loader2 size={19} className="spin" />
                ) : (
                  <Activity size={19} />
                )}
                <span className="activity-label">
                  {running.length
                    ? `${running.length} processing`
                    : active.length
                      ? `${active.length} queued`
                      : "Activity"}
                </span>
                {active.length > 0 && (
                  <span className="activity-count">{active.length}</span>
                )}
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner
                  sideOffset={12}
                  align="end"
                  className="z-50"
                >
                  <Popover.Popup className="activity-popover">
                    <Popover.Title>Processing activity</Popover.Title>
                    <p className="muted text-sm">
                      {active.length
                        ? "Your documents are being inspected."
                        : "No documents are processing right now."}
                    </p>
                    <div className="activity-list">
                      {(active.length ? active : recent).map((r) => (
                        <Link href={`/documents/${r.document_id}`} key={r.id}>
                          <span className="activity-symbol">
                            {["queued", "running"].includes(r.status) ? (
                              <Loader2
                                size={17}
                                className={cn(r.status === "running" && "spin")}
                              />
                            ) : (
                              <CheckCircle2 size={17} />
                            )}
                          </span>
                          <span>
                            <strong>{r.document_name}</strong>
                            <small>
                              {r.status === "running"
                                ? r.active_stage
                                : r.status}{" "}
                              · {relativeTime(r.created_at)}
                            </small>
                          </span>
                          <ArrowUpRight size={15} />
                        </Link>
                      ))}
                      {!recent.length && (
                        <p className="activity-empty">
                          Upload a document in My Drive to get started.
                        </p>
                      )}
                    </div>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
            <Link
              href="/profile"
              className="topbar-avatar"
              aria-label="Open profile"
            >
              {(user?.name || "D")[0]}
            </Link>
          </div>
        </header>
        <main
          id="main-content"
          className={cn(
            "page-content",
            path.startsWith("/chat") && "chat-page-content",
          )}
        >
          <ErrorText error={error} />
          {!user ? <Skeleton rows={4} /> : children}
        </main>
      </div>
    </div>
  );
}
