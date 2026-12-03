"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, ChevronDown, Download, FileText, History, Loader2, Mic, MicOff, RotateCcw, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { useWorkspace } from "../layout/workspace-provider";
import { api, command } from "../../lib/client";

const copy = {
  en: { title: "Ask about invoices", sub: "Answers come from your invoices and show the page.", this: "This invoice", all: "All invoices", new: "New conversation", history: "Conversations", ignored: "Ignored files", today: "Today", week: "This week", older: "Older", placeholder: "Ask about your invoices…", send: "Send question", stop: "Stop", retry: "Try again", listening: "Listening…", voice: "Speak your question", source: "View page", review: "Fix this field", again: "Check again", ignore: "Ignore this file", undo: "Undo ignore", edited: "Edited by you", more: "Show more", less: "Show less", download: "Download CSV", noHistory: "Your conversations will appear here.", check: "This is for checking. It does not approve payment.", processing: "Still reading this file", noVoice: "Voice input is unavailable in this browser.", error: "Could not answer. Please try again.", nonInvoice: "This file does not look like an invoice", compare: "Differences", choose: "Choose an invoice" },
  hi: { title: "इनवॉइस के बारे में पूछें", sub: "जवाब आपके इनवॉइस से आते हैं और पेज दिखाते हैं।", this: "यह इनवॉइस", all: "सभी इनवॉइस", new: "नई बातचीत", history: "बातचीत", ignored: "अनदेखी फ़ाइलें", today: "आज", week: "इस हफ्ते", older: "पुरानी", placeholder: "इनवॉइस नंबर या विक्रेता लिखें, या ऊपर सवाल चुनें", send: "सवाल भेजें", stop: "रोकें", retry: "फिर कोशिश करें", listening: "सुन रहे हैं…", voice: "बोलकर पूछें", source: "पेज देखें", review: "यह जानकारी ठीक करें", again: "फिर जाँचें", ignore: "इस फ़ाइल को अनदेखा करें", undo: "वापस लाएँ", edited: "आपने बदला", more: "और दिखाएँ", less: "कम दिखाएँ", download: "CSV डाउनलोड करें", noHistory: "आपकी बातचीत यहाँ दिखेगी।", check: "यह जाँच के लिए है। इससे भुगतान मंज़ूर नहीं होता।", processing: "इस फ़ाइल को अभी पढ़ रहे हैं", noVoice: "इस ब्राउज़र में आवाज़ से पूछना उपलब्ध नहीं है।", error: "जवाब नहीं मिला। फिर कोशिश करें।", nonInvoice: "यह फ़ाइल इनवॉइस जैसी नहीं लगती", compare: "अंतर", choose: "इनवॉइस चुनें" },
  hinglish: { title: "Invoice ke baare mein poocho", sub: "Jawab aapke invoices se aate hain aur page dikhate hain.", this: "Ye invoice", all: "Sab invoices", new: "Nayi baat", history: "Baatein", ignored: "Ignore ki files", today: "Aaj", week: "Is hafte", older: "Purani", placeholder: "Invoice number ya seller likho, ya upar sawal chuno", send: "Sawal bhejo", stop: "Roko", retry: "Phir koshish karo", listening: "Sun rahe hain…", voice: "Bolkar poocho", source: "Page dekho", review: "Ye detail theek karo", again: "Phir check karo", ignore: "Is file ko ignore karo", undo: "Wapas lao", edited: "Aapne badla", more: "Aur dikhao", less: "Kam dikhao", download: "CSV download karo", noHistory: "Aapki baatein yahan dikhenge.", check: "Ye checking ke liye hai. Isse payment approve nahi hota.", processing: "Is file ko abhi padh rahe hain", noVoice: "Is browser me voice input nahi hai.", error: "Jawab nahi mila. Phir koshish karo.", nonInvoice: "Ye file invoice nahi lagti", compare: "Farak", choose: "Invoice chuno" },
};
const starters = [
  { icon: Search, text: { en: "Which invoices need my check?", hi: "किन इनवॉइस की जाँच चाहिए?", hinglish: "Kaunse invoice check karne hain?" } },
  { icon: FileText, text: { en: "Who is the seller?", hi: "विक्रेता कौन है?", hinglish: "Seller kaun hai?" }, all: { en: "Top sellers this month", hi: "इस महीने के बड़े विक्रेता", hinglish: "Is mahine top sellers" } },
  { icon: FileText, text: { en: "What is the total of this invoice?", hi: "इस इनवॉइस की कुल राशि क्या है?", hinglish: "Is invoice ka total kya hai?" }, all: { en: "Total of all invoices this month", hi: "इस महीने के सभी इनवॉइस की कुल राशि", hinglish: "Is mahine ka total batao" } },
  { icon: History, text: { en: "Invoices from this month", hi: "इस महीने के इनवॉइस", hinglish: "Is mahine ke invoice" } },
  { icon: Search, text: { en: "Invoices with a missing total", hi: "किन इनवॉइस में कुल राशि नहीं है?", hinglish: "Kaunse invoice me total missing hai?" } },
  { icon: Search, text: { en: "Find invoice number ___", hi: "इनवॉइस नंबर ___ ढूँढें", hinglish: "Invoice number ___ dhoondo" }, draft: true },
];
const statusLabels = { needs_check: "Needs your check", looks_good: "Looks good", unreadable: "Could not read", not_read: "Not read yet", processing: "Still reading", non_invoice: "Other files" };
const parsed = (message) => {
  if (message.answer?.version === 2) return message.answer;
  try { const answer = JSON.parse(message.content); return answer?.version === 2 ? answer : null; } catch { return null; }
};
const dayGroup = (value) => {
  const days = (Date.now() - new Date(value).getTime()) / 86400000;
  return days < 1 && new Date(value).toDateString() === new Date().toDateString() ? "today" : days < 7 ? "week" : "older";
};

export function ChatScreen() {
  const { id } = useParams();
  const params = useSearchParams();
  const router = useRouter();
  const { user, version, refresh } = useWorkspace();
  const openId = params.get("document");
  const [language, setLanguage] = useState("en");
  const words = copy[language];
  const [scope, setScope] = useState(openId ? [openId] : []);
  const [documents, setDocuments] = useState([]);
  const [ignoredDocs, setIgnoredDocs] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState(params.get("q") || "");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState("");
  const [lastFailed, setLastFailed] = useState("");
  const [showMore, setShowMore] = useState({});
  const [mobileHistory, setMobileHistory] = useState(false);
  const [listening, setListening] = useState(false);
  const [ignored, setIgnored] = useState(null);
  const [source, setSource] = useState(null);
  const request = useRef(null);
  const voice = useRef(null);
  const bottom = useRef(null);
  const input = useRef(null);
  const mounted = useRef(true);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => { setScope(openId ? [openId] : []); }, [openId]);
  useEffect(() => {
    let active = true;
    Promise.all([api("chats"), api("chats/documents"), api("chats/ignored")]).then(([history, docs, ignoredFiles]) => {
      if (active) { setConversations(history); setDocuments(docs); setIgnoredDocs(ignoredFiles); }
    }).catch((cause) => active && setError(cause.message));
    return () => { active = false; };
  }, [version]);
  useEffect(() => {
    if (!id) { setMessages([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    api(`chats/${id}`).then((chat) => {
      if (active) { setMessages(chat.messages); setScope(chat.document_ids); setError(""); }
    }).catch((cause) => active && setError(cause.message)).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [id]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);

  async function sendQuestion(raw) {
    const question = String(raw ?? draft).trim();
    if (!question || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(""); setLastFailed(""); setDraft("");
    const local = { id: `local-${Date.now()}`, role: "user", content: question };
    setMessages((current) => [...current, local]);
    try {
      let chatId = id;
      if (!chatId) {
        const created = await api("chats", { method: "POST", body: JSON.stringify({ document_ids: scope, initial_question: question }), signal: controller.signal });
        chatId = created.id;
        if (!mounted.current) return;
        if (created.reused) { router.replace(`/chat/${chatId}`); return; }
      }
      const answer = await api(`chats/${chatId}/messages`, { method: "POST", body: JSON.stringify({ content: question }), signal: controller.signal });
      if (!mounted.current) return;
      setMessages((current) => [...current, answer]);
      refresh();
      if (!id) router.replace(`/chat/${chatId}`);
    } catch (cause) {
      if (!mounted.current) return;
      setMessages((current) => current.filter((message) => message.id !== local.id));
      if (cause.name !== "AbortError") { setError(cause.message || words.error); setLastFailed(question); setDraft(question); }
    } finally { request.current = null; if (mounted.current) setBusy(false); }
  }

  function stop() { request.current?.abort(); setBusy(false); }
  function startVoice() {
    if (listening) { voice.current?.stop(); setListening(false); return; }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setError(words.noVoice); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = language === "en" ? "en-IN" : "hi-IN";
    recognition.interimResults = false;
    recognition.onresult = (event) => { const heard = event.results[0]?.[0]?.transcript; if (heard) { setDraft(heard); sendQuestion(heard); } };
    recognition.onerror = () => { setListening(false); setError(words.error); };
    recognition.onend = () => setListening(false);
    voice.current = recognition; setListening(true); recognition.start();
  }
  async function ignoreFile(documentId, archived) {
    try {
      await command(`chats/documents/${documentId}/archive`, "POST", { archived });
      setIgnored(archived ? documentId : null);
      refresh();
    } catch (cause) { setError(cause.message); }
  }
  async function download(chatId, messageId) {
    try {
      const response = await fetch(`/api/chats/${chatId}/export/${messageId}`);
      if (!response.ok) { const body = await response.json(); throw Error(body.error || words.error); }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = "invoice-chat-results.csv"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(cause.message); }
  }
  async function openSource(card) {
    if (!card.pageId) { setError(words.error); return; }
    setSource({ card, loading: true });
    try {
      const detail = await api(`chats/documents/${card.id}/pages/${card.pageId}`);
      setSource({ card, detail });
    } catch (cause) { setSource({ card, error: cause.message }); }
  }
  const currentInvoice = scope.length === 1 ? documents.find((document) => document.id === scope[0]) : null;
  const history = ["today", "week", "older"].map((group) => ({ group, items: conversations.filter((chat) => dayGroup(chat.updated_at) === group) }));
  return <div className="chat-workspace">
    {mobileHistory && <button type="button" className="chat-history-backdrop" aria-label="Close conversations" onClick={() => setMobileHistory(false)} />}
    <aside className={`chat-history-sidebar ${mobileHistory ? "open" : ""}`} aria-label={words.history}>
      <div className="chat-history-head"><strong>{words.history}</strong><button type="button" className="chat-close-history" onClick={() => setMobileHistory(false)} aria-label="Close"><X /></button></div>
      <Link className="new-conversation" href="/chat" onClick={() => setMobileHistory(false)}><Sparkles size={18} />{words.new}</Link>
      <nav className="conversation-list" aria-label={words.history}>
        {history.map(({ group, items }) => items.length ? <div key={group} className="conversation-group"><h2>{words[group]}</h2>{items.map((chat) => <Link key={chat.id} href={`/chat/${chat.id}`} className={id === chat.id ? "active" : ""} onClick={() => setMobileHistory(false)}>{chat.title}</Link>)}</div> : null)}
        {!conversations.length && <p>{words.noHistory}</p>}
      </nav>
      {ignoredDocs.length > 0 && <div className="chat-ignored-list"><h2>{words.ignored}</h2>{ignoredDocs.map((item) => <div key={item.id}><span>{item.name}</span><button type="button" onClick={() => ignoreFile(item.id, false)}>{words.undo}</button></div>)}</div>}
    </aside>
    <section className="chat-main">
      <header className="chat-topline">
        <div><span className="chat-title-icon"><Sparkles size={22} /></span><div><h1>{words.title}</h1><p>{words.sub}</p></div></div>
        <div className="chat-top-actions"><select aria-label="Language" value={language} onChange={(event) => setLanguage(event.target.value)}><option value="en">English</option><option value="hi">हिन्दी</option><option value="hinglish">Hinglish</option></select><button type="button" className="chat-mobile-history" onClick={() => setMobileHistory(true)} aria-label={words.history}><History size={20} /></button></div>
      </header>
      <div className="chat-scope" role="group" aria-label="Invoice scope">
        <button type="button" className={scope.length === 1 ? "selected" : ""} disabled={!currentInvoice && !openId} onClick={() => { if (id) router.push(`/chat?document=${scope[0] || openId}`); else if (openId) setScope([openId]); }}>{words.this}{currentInvoice ? ` · ${currentInvoice.name}` : ""}</button>
        <button type="button" className={!scope.length ? "selected" : ""} onClick={() => { if (id) router.push("/chat"); else setScope([]); }}>{words.all}</button>
      </div>
      <div className="chat-scroll">
        {!messages.length && !loading && <div className="chat-welcome"><h2>{words.title}</h2><p>{words.sub}</p><div className="chat-starter-grid">{starters.map(({ icon: Icon, text, all, draft: fill }) => {
          const label = (!scope.length && all ? all : text)[language];
          return <button type="button" key={text.en} onClick={() => { if (fill) { setDraft(language === "hi" ? "इनवॉइस नंबर " : "Find invoice number "); input.current?.focus(); } else sendQuestion(label); }}><Icon size={22} /><span>{label}</span><ArrowUp size={18} /></button>;
        })}</div></div>}
        {loading && <div className="chat-loading"><Loader2 className="spin" />Opening…</div>}
        {!!messages.length && <div className="messages" aria-live="polite">{messages.map((message) => <ChatMessage key={message.id} message={message} user={user} words={words} language={language} expanded={!!showMore[message.id]} onExpand={() => setShowMore((current) => ({ ...current, [message.id]: !current[message.id] }))} onQuestion={sendQuestion} onIgnore={ignoreFile} onSource={openSource} onDownload={() => download(id, message.id)} />)}
          {busy && <div className="chat-wait"><Loader2 className="spin" />{words.processing}<button type="button" onClick={stop}>{words.stop}</button></div>}
          <div ref={bottom} /></div>}
      </div>
      <div className="chat-composer-area">
        {ignored && <div className="chat-undo">{words.nonInvoice}<button type="button" onClick={() => ignoreFile(ignored, false)}>{words.undo}</button></div>}
        {error && <div role="alert" className="chat-error">{error}{lastFailed && <button type="button" onClick={() => sendQuestion(lastFailed)}><RotateCcw size={16} />{words.retry}</button>}</div>}
        <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); sendQuestion(); }}>
          <label className="sr-only" htmlFor="chat-question">{words.title}</label><textarea id="chat-question" ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={words.placeholder} rows={1} maxLength={4000} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); sendQuestion(); } }} />
          <div className="chat-composer-actions"><button type="button" onClick={startVoice} aria-label={listening ? words.stop : words.voice}>{listening ? <MicOff /> : <Mic />}</button><button type="submit" className="chat-send" disabled={!draft.trim() || busy} aria-label={words.send}><ArrowUp /></button></div>
        </form><p className="composer-disclaimer"><ShieldCheck size={18} />{words.check}</p>
      </div>
    </section>
    {source && <div className="chat-source-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSource(null); }}><section className="chat-source-dialog" role="dialog" aria-modal="true" aria-label={words.source}><header><strong>{source.card.name} · {words.source} {source.detail?.position || source.card.page}</strong><button type="button" onClick={() => setSource(null)} aria-label="Close"><X /></button></header>{source.loading ? <p><Loader2 className="spin" /> Opening page…</p> : source.error ? <p role="alert">{source.error}</p> : <><div className="chat-source-image">{source.detail.mime === "application/pdf" ? <iframe title={source.card.name} src={`${source.detail.preview_url}#page=${source.detail.original_page}`} /> : <div className="chat-source-image-wrap"><img src={source.detail.preview_url} alt={`Page ${source.detail.position} of ${source.card.name}`} />{source.card.region && source.detail.width && source.detail.height && <span className="chat-source-highlight" style={{ left: `${source.card.region[0] / source.detail.width * 100}%`, top: `${source.card.region[1] / source.detail.height * 100}%`, width: `${(source.card.region[2] - source.card.region[0]) / source.detail.width * 100}%`, height: `${(source.card.region[3] - source.card.region[1]) / source.detail.height * 100}%` }} />}</div>}</div><p className="chat-source-text">{source.detail.text}</p>{user?.role !== "staff" && <Link href={`/documents/${source.card.id}?page=${source.card.pageId}`} onClick={() => setSource(null)}>{words.review}</Link>}</>}</section></div>}
  </div>;
}

function ChatMessage({ message, user, words, language, expanded, onExpand, onQuestion, onIgnore, onSource, onDownload }) {
  if (message.role === "user") return <div className="chat-question"><span>{user?.name || "You"}</span><p>{message.content}</p></div>;
  const answer = parsed(message);
  if (!answer) return <div className="chat-answer"><p className="chat-answer-headline">{message.content}</p></div>;
  const cards = expanded ? answer.cards : answer.cards?.slice(0, 5);
  const groups = answer.groups || [];
  return <article className="chat-answer"><h2 className="chat-answer-headline">{answer.headline}</h2>
    {answer.steps && <ol className="chat-help-steps">{answer.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
    {answer.action && <Link href={answer.action.href} className="chat-action-link">{answer.action.label}</Link>}
    {groups.map((group) => <section className="chat-result-group" key={group.status}><h3>{statusLabels[group.status] || group.label} ({group.count})</h3><div className="chat-card-list">{cards?.filter((card) => card.status === group.status).map((card) => <InvoiceCard key={card.id} card={card} words={words} staff={user?.role === "staff"} onIgnore={onIgnore} onSource={onSource} />)}</div></section>)}
    {answer.cards?.length > 5 && <button type="button" className="chat-more" onClick={onExpand}>{expanded ? words.less : `${words.more} (${answer.cards.length - 5})`} <ChevronDown size={18} /></button>}
    {answer.choose?.length > 0 && <div className="chat-choices"><strong>{words.choose}</strong>{answer.choose.map((item) => <button type="button" key={item.id} onClick={() => onQuestion(`Find invoice number ${item.label.split(" · ").at(-1)}`)}>{item.label}</button>)}</div>}
    {answer.comparison && <div className="chat-comparison"><h3>{words.compare}</h3>{answer.comparison.map((row) => <div key={row.field} className={row.different ? "different" : ""}><strong>{row.label}</strong><span>{row.first}</span><span>{row.second}</span></div>)}</div>}
    {answer.duplicatePairs?.map((pair, index) => <p className="chat-duplicate" key={index}>⚠ May be a duplicate: {pair.reason}. Please check both invoices.</p>)}
    {answer.sellers?.length > 0 && <div className="chat-sellers">{answer.sellers.map((seller, index) => <p key={`${seller.seller}-${seller.currency}`}>{index + 1}. {seller.seller} · {seller.currency} {Number(seller.total).toLocaleString("en-IN")} · {seller.count} invoices</p>)}</div>}
    {answer.pageText && <p className="chat-page-text">{answer.pageText}</p>}
    {answer.exportable && <button type="button" className="chat-download" onClick={onDownload}><Download size={18} />{words.download}</button>}
    <div className="chat-followups">{answer.chips?.slice(0, 3).map((chip) => <button type="button" key={chip} onClick={() => onQuestion(chip)}>{chip}</button>)}</div>
  </article>;
}

function InvoiceCard({ card, words, staff, onIgnore, onSource }) {
  const source = `/documents/${card.id}${card.pageId ? `?page=${card.pageId}` : ""}`;
  return <article className={`chat-invoice-card status-${card.status}`}><div className="chat-card-top"><strong>{card.seller}</strong><span>{card.status === "looks_good" ? <Check size={16} /> : card.status === "unreadable" || card.status === "non_invoice" ? "!" : "•"}{statusLabels[card.status] || card.status}</span></div>
    {card.status === "non_invoice" ? <p>{words.nonInvoice}</p> : <div className="chat-card-fields"><span>{card.number}</span><span>{card.date}</span><strong>{card.total}</strong></div>}
    <p className="chat-card-reason">{card.reason}</p>{card.edited && <p className="chat-edited">{words.edited}</p>}{card.progress && <p className="chat-progress">{words.processing}: {card.progress}</p>}
    <div className="chat-card-actions"><button type="button" onClick={() => onSource(card)}>{card.page ? `${words.source} ${card.page}` : words.source}</button>{!staff && card.missing?.length > 0 && <Link href={`/documents/${card.id}?${card.pageId ? `page=${card.pageId}&` : ""}field=${card.missing[0].name}`}>{words.review}</Link>}{!staff && card.status === "unreadable" && <Link href={source}>{words.again}</Link>}{card.status === "non_invoice" && <>{!staff && <Link href={source}>{words.again}</Link>}{!staff && <button type="button" onClick={() => onIgnore(card.id, true)}>{words.ignore}</button>}</>}</div>
  </article>;
}
