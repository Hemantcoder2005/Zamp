"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Plus,
  Search,
  MessagesSquare,
  Sparkles,
  ArrowUp,
  FileText,
  ChevronDown,
  Check,
  Paperclip,
  Library,
  ShieldCheck,
  ArrowUpRight,
  Loader2,
  AlertTriangle,
  X,
  CornerDownLeft,
  Clock3,
} from "lucide-react";
import { useWorkspace } from "../layout/workspace-provider";
import { api, command, relativeTime } from "../../lib/client";
import { ErrorText, Modal, cn, EmptyState, PageMotion } from "../ui/primitives";
const suggestions = [
  {
    icon: Search,
    title: "Find an invoice",
    description: "Search by supplier, number, or a detail",
    question: "Find an invoice from ",
  },
  {
    icon: AlertTriangle,
    title: "What needs my attention?",
    description: "See missing fields or unread content",
    question: "Which invoices need my attention?",
  },
  {
    icon: FileText,
    title: "Understand an invoice",
    description: "See the details with their source",
    question: "Summarize my latest invoice",
  },
  {
    icon: Library,
    title: "Explore my library",
    description: "Get a picture of what’s here",
    question: "What can you tell me about my library?",
  },
];
export function ChatScreen() {
  const { id } = useParams(),
    params = useSearchParams(),
    router = useRouter(),
    { data, user, version, refresh } = useWorkspace();
  const [conversations, setConversations] = useState([]),
    [messages, setMessages] = useState([]),
    [conversation, setConversation] = useState(null),
    [draft, setDraft] = useState(params.get("q") || ""),
    [scope, setScope] = useState(
      params.get("document") ? [params.get("document")] : [],
    ),
    [scopeOpen, setScopeOpen] = useState(false),
    [historyOpen, setHistoryOpen] = useState(false),
    [scopeQuery, setScopeQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [historyQuery, setHistoryQuery] = useState(""),
    [loading, setLoading] = useState(!!id);
  const textarea = useRef(),
    bottom = useRef(),
    sending = useRef(false),
    mounted = useRef(true),
    reduced = useReducedMotion();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    api("chats")
      .then((c) => !cancelled && setConversations(c))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [version]);
  useEffect(() => {
    if (!id) {
      if (!sending.current) {
        setMessages([]);
        setConversation(null);
      }
      return;
    }
    if (sending.current) return;
    let cancelled = false;
    if (conversation?.id !== id) setLoading(true);
    api(`chats/${id}`)
      .then((c) => {
        if (!cancelled && !sending.current) {
          if (mounted.current) setConversation(c);
          setScope(c.document_ids);
          setMessages(c.messages);
          setError("");
        }
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, version]);
  useEffect(() => {
    bottom.current?.scrollIntoView({
      behavior: reduced ? "instant" : "smooth",
      block: "end",
    });
  }, [messages.length, busy, reduced]);
  async function send(e) {
    e?.preventDefault();
    const question = draft.trim();
    if (!question || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setDraft("");
    setMessages((m) => [
      ...m,
      { id: `local-${Date.now()}`, role: "user", content: question },
    ]);
    try {
      let chatId = id;
      if (!chatId) {
        const c = await command("chats", "POST", { document_ids: scope });
        chatId = c.id;
        if (mounted.current) setConversation(c);
      }
      const response = await command(`chats/${chatId}/messages`, "POST", {
        content: question,
      });
      if (!mounted.current) {
        refresh();
        return;
      }
      setMessages((m) => [...m, response]);
      refresh();
      if (!id) router.replace(`/chat/${chatId}`);
    } catch (e) {
      if (!mounted.current) return;
      setError(e.message);
      setDraft(question);
      setMessages((m) => (m.at(-1)?.role === "user" ? m.slice(0, -1) : m));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const scopeDocs = data?.documents.filter((d) => scope.includes(d.id)) || [],
    scopeLabel =
      scope.length === 1
        ? scopeDocs[0]?.name || "Selected invoice"
        : scope.length
          ? `${scope.length} selected invoices`
          : "Whole library";
  const scopedDocuments =
    data?.documents.filter((d) =>
      `${d.name} ${d.vendor || ""}`
        .toLowerCase()
        .includes(scopeQuery.toLowerCase()),
    ) || [];
  return (
    <div className="chat-workspace">
      <aside className="chat-history-sidebar">
        <Link href="/chat" className="new-conversation">
          <Plus size={17} />
          New conversation
        </Link>
        <label className="chat-history-search">
          <Search size={14} />
          <input
            aria-label="Search conversations"
            placeholder="Search conversations"
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
          />
        </label>
        <p className="nav-caption">YOUR CONVERSATIONS</p>
        <nav aria-label="Conversation history" className="conversation-list">
          {conversations
            .filter((c) =>
              c.title.toLowerCase().includes(historyQuery.toLowerCase()),
            )
            .map((c) => (
              <Link
                href={`/chat/${c.id}`}
                key={c.id}
                className={cn(id === c.id && "active")}
              >
                <MessagesSquare size={15} />
                <span>{c.title}</span>
              </Link>
            ))}
          {!conversations.length && (
            <p className="history-placeholder">
              A good question is a good start. Your conversations will appear
              here.
            </p>
          )}
        </nav>
        <div className="chat-history-footer">
          <ShieldCheck size={16} />
          <p>
            Only your documents.
            <br />
            <span>Always linked to evidence.</span>
          </p>
        </div>
      </aside>
      <section className="chat-main">
        <header className="chat-topline">
          <div>
            <span className="chat-title-icon">
              <Sparkles size={18} />
            </span>
            <strong>
              <span className="chat-desktop-title">Document assistant</span>
              <span className="chat-mobile-title">Chat</span>
            </strong>
            <span className="beta-badge">WITH SOURCES</span>
          </div>
          <button
            disabled={busy || !!id}
            onClick={() => setScopeOpen(true)}
            className="scope-selector"
            aria-label="Select document scope"
          >
            <Library size={15} />
            <span>{scopeLabel}</span>
            {!id && <ChevronDown size={14} />}
          </button>
          <button
            className="icon-button chat-mobile-history"
            aria-label="Conversation history"
            onClick={() => setHistoryOpen(true)}
          >
            <MessagesSquare size={18} />
          </button>
        </header>
        <div
          className={cn("chat-scroll", !messages.length && "chat-scroll-empty")}
        >
          {!messages.length && !loading ? (
            <PageMotion className="chat-welcome">
              <span className="chat-welcome-mark">
                <Sparkles size={32} strokeWidth={1.5} />
              </span>
              <p className="eyebrow">YOUR KNOWLEDGE. ONE CONVERSATION.</p>
              <h1>
                What would you like
                <br />
                to <span>find out?</span>
              </h1>
              <p className="chat-welcome-description">
                Ask your documents a question.
                <br />
                We’ll bring the answer and its source together.
              </p>
              <div className="chat-suggestion-grid">
                {suggestions.map(
                  ({ icon: Icon, title, description, question }) => (
                    <button
                      key={title}
                      className="chat-suggestion"
                      onClick={() => {
                        setDraft(question);
                        textarea.current?.focus();
                      }}
                    >
                      <span>
                        <Icon size={19} />
                        <ArrowUpRight size={14} />
                      </span>
                      <strong>{title}</strong>
                      <small>{description}</small>
                    </button>
                  ),
                )}
              </div>
              <p className="chat-library-note">
                <Library size={14} />
                {data?.stats.documents || 0} documents in your private library{" "}
                {scope.length > 0 && `· ${scope.length} selected`}
              </p>
            </PageMotion>
          ) : loading ? (
            <div className="chat-loading">
              <Loader2 size={22} className="spin" />
              Opening your conversation…
            </div>
          ) : (
            <div className="messages" aria-live="polite">
              {messages.map((message) => (
                <ChatMessage key={message.id} message={message} user={user} />
              ))}
              {busy && (
                <div className="chat-message assistant-message">
                  <span className="assistant-avatar">
                    <Sparkles size={18} />
                  </span>
                  <div className="thinking-message">
                    <span>Looking through your evidence</span>
                    <span className="thinking-dots">
                      <i />
                      <i />
                      <i />
                    </span>
                    <small>Checking readable text and source references.</small>
                  </div>
                </div>
              )}
              <div ref={bottom} />
            </div>
          )}
        </div>
        <div className="chat-composer-area">
          <ErrorText error={error} />
          {scope.length > 0 && (
            <div className="scope-chips">
              {scopeDocs.map((d) => (
                <span key={d.id}>
                  <FileText size={13} />
                  {d.name}
                  {!id && (
                    <button
                      className="icon-button"
                      aria-label={`Remove ${d.name} from scope`}
                      onClick={() =>
                        setScope((s) => s.filter((x) => x !== d.id))
                      }
                    >
                      <X size={12} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          <form className="chat-composer" onSubmit={send}>
            <label className="sr-only" htmlFor="chat-question">
              Ask a question about your documents
            </label>
            <textarea
              id="chat-question"
              ref={textarea}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                scope.length
                  ? "Ask about these documents…"
                  : "Ask anything about your documents…"
              }
              maxLength={4000}
              rows={2}
              disabled={loading}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  if (!busy) e.currentTarget.form.requestSubmit();
                }
              }}
            />
            <div className="composer-toolbar">
              <button
                type="button"
                className="composer-source-button"
                disabled={busy || !!id}
                onClick={() => setScopeOpen(true)}
              >
                <Paperclip size={17} />
                <span>
                  {scope.length ? "Selected documents" : "All documents"}
                </span>
              </button>
              <span className="composer-key-hint">
                Enter to send · Shift + Enter for a new line
              </span>
              <button
                type="submit"
                className="send-button"
                aria-label="Send message"
                disabled={!draft.trim() || busy || loading}
              >
                {busy ? (
                  <Loader2 size={18} className="spin" />
                ) : (
                  <ArrowUp size={20} />
                )}
              </button>
            </div>
          </form>
          <p className="composer-disclaimer">
            <ShieldCheck size={12} />
            Answers use your readable evidence. Check the sources for important
            details.
          </p>
        </div>
      </section>
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Your conversations"
        description="Pick up where you left off, with the sources right beside you."
      >
        <nav
          className="conversation-list mobile-conversation-list"
          aria-label="Saved conversations"
        >
          {conversations.map((c) => (
            <Link
              key={c.id}
              href={`/chat/${c.id}`}
              onClick={() => setHistoryOpen(false)}
            >
              <MessagesSquare size={16} />
              <span>{c.title}</span>
            </Link>
          ))}
          {!conversations.length && (
            <p className="history-placeholder">
              Your first conversation will appear here.
            </p>
          )}
        </nav>
        <div className="modal-actions">
          <button onClick={() => setHistoryOpen(false)}>Close</button>
          <Link
            href="/chat"
            className="primary"
            onClick={() => setHistoryOpen(false)}
          >
            New conversation
          </Link>
        </div>
      </Modal>
      <Modal
        open={scopeOpen}
        onOpenChange={setScopeOpen}
        title="Where should we look?"
        description="Search your whole library, or focus on specific invoices. Scope is fixed once a conversation starts."
      >
        <div className="scope-modal">
          <button
            className={cn("whole-library-option", !scope.length && "selected")}
            onClick={() => setScope([])}
          >
            <Library size={20} />
            <span>
              <strong>My whole library</strong>
              <small>Find information across all your documents</small>
            </span>
            {!scope.length && <Check size={18} />}
          </button>
          <label className="search-input">
            <Search size={16} />
            <input
              aria-label="Find documents to add"
              value={scopeQuery}
              onChange={(e) => setScopeQuery(e.target.value)}
              placeholder="Find a document…"
            />
          </label>
          <div className="scope-documents">
            {scopedDocuments.map((d) => (
              <label key={d.id}>
                <input
                  type="checkbox"
                  checked={scope.includes(d.id)}
                  disabled={!scope.includes(d.id) && scope.length >= 20}
                  onChange={(e) =>
                    setScope((s) =>
                      e.target.checked
                        ? [...s, d.id]
                        : s.filter((x) => x !== d.id),
                    )
                  }
                />
                <FileText size={18} />
                <span>
                  {d.name}
                  <small>{d.vendor || `${d.page_count} pages`}</small>
                </span>
              </label>
            ))}
            {!scopedDocuments.length && (
              <p className="muted">
                No matching documents. Add an invoice in My Drive.
              </p>
            )}
          </div>
          <div className="modal-actions">
            <button className="primary" onClick={() => setScopeOpen(false)}>
              Use {scope.length ? `${scope.length} documents` : "whole library"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
function ChatMessage({ message, user }) {
  const assistant = message.role === "assistant";
  const citations = (message.citations || []).filter(
    (c, i, all) =>
      all.findIndex(
        (other) =>
          other.document_id === c.document_id &&
          other.page_id === c.page_id &&
          other.revision === c.revision,
      ) === i,
  );
  return (
    <div
      className={cn(
        "chat-message",
        assistant ? "assistant-message" : "user-message",
      )}
    >
      <span className={assistant ? "assistant-avatar" : "user-avatar"}>
        {assistant ? <Sparkles size={18} /> : user?.name?.[0] || "Y"}
      </span>
      <div className="message-content">
        <div className="message-author">
          {assistant ? "Zamp" : user?.name || "You"}
          {assistant && message.mode === "evidence" && (
            <span>Evidence search</span>
          )}
          {assistant && message.mode === "model" && (
            <span>AI · with sources</span>
          )}
        </div>
        <div className="message-text">{message.content}</div>
        {assistant && message.citations?.length > 0 && (
          <div className="answer-sources">
            <p>
              <FileText size={13} />
              Sources · {citations.length}
            </p>
            <div>
              {citations.map((c, i) => (
                <Link
                  key={`${c.id}-${i}`}
                  href={`/documents/${c.document_id}?page=${c.page_id}`}
                  className="source-card"
                >
                  <span className="source-index">{i + 1}</span>
                  <span>
                    <strong>{c.document_name}</strong>
                    <small>
                      Page {c.page} · revision {c.revision}
                      {c.corrected ? " · human confirmed" : ""}
                    </small>
                  </span>
                  <ArrowUpRight size={14} />
                </Link>
              ))}
            </div>
          </div>
        )}
        {assistant && message.gaps?.length > 0 && (
          <div className="message-gap">
            <AlertTriangle size={15} />
            <span>
              {message.gaps.length} document or page warnings. Unread content
              may change the answer.{" "}
              {message.gaps
                .slice(0, 2)
                .map(
                  (g) =>
                    g.message ||
                    `${g.name}, page ${g.position}: incomplete or uncertain content`,
                )
                .join(" ")}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
