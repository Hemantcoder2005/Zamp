"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  FileText,
  LockKeyhole,
  Sparkles,
  MessagesSquare,
  ScanLine,
} from "lucide-react";
import { Brand, ErrorText, PageMotion } from "../ui/primitives";
import { command } from "../../lib/client";
export function LoginScreen({ showDemoCredentials = false }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState(showDemoCredentials ? "demo@demo.com" : ""),
    [password, setPassword] = useState(""),
    [headline, setHeadline] = useState({ fixedLength: 0, phrase: 0, thirdLength: 0, phase: "intro" }),
    reducedMotion = useReducedMotion(),
    router = useRouter(),
    search = useSearchParams();
  const firstLineText = "Your business.";
  const secondLineText = "Your documents.";
  const thirdLines = ["All making sense.", "All in one place.", "Answers at hand."];
  const fixedLength = firstLineText.length + secondLineText.length;
  useEffect(() => {
    if (reducedMotion) {
      if (headline.phase !== "static") setHeadline({ fixedLength, phrase: 0, thirdLength: thirdLines[0].length, phase: "static" });
      return;
    }
    if (headline.phase === "static") { setHeadline({ fixedLength: 0, phrase: 0, thirdLength: 0, phase: "intro" }); return; }
    const delay = headline.phase === "hold" ? 1700 : headline.phase === "erase" ? 42 : 55;
    const timer = setTimeout(() => setHeadline((current) => {
      const phraseLength = thirdLines[current.phrase].length;
      if (current.phase === "intro") {
        if (current.fixedLength < fixedLength) return { ...current, fixedLength: current.fixedLength + 1 };
        if (current.thirdLength < phraseLength) return { ...current, thirdLength: current.thirdLength + 1 };
        return { ...current, phase: "hold" };
      }
      if (current.phase === "hold") return { ...current, phase: "erase" };
      if (current.phase === "erase") return current.thirdLength > 0
        ? { ...current, thirdLength: current.thirdLength - 1 }
        : { ...current, phrase: (current.phrase + 1) % thirdLines.length, phase: "write" };
      if (current.phase === "write") return current.thirdLength < phraseLength
        ? { ...current, thirdLength: current.thirdLength + 1 }
        : { ...current, phase: "hold" };
      return current;
    }), delay);
    return () => clearTimeout(timer);
  }, [headline, reducedMotion]);
  const firstLine = firstLineText.slice(0, headline.fixedLength);
  const secondLine = secondLineText.slice(0, Math.max(0, headline.fixedLength - firstLineText.length));
  const thirdLine = thirdLines[headline.phrase].slice(0, headline.thirdLength);
  return (
    <div className="login-page">
      <section className="login-story">
        <Brand />
        <div className="login-story-copy">
          <span className="login-kicker">
            <Sparkles size={15} /> A little less paperwork.
          </span>
          <h1 aria-label="Your business. Your documents. All making sense.">
            <span aria-hidden="true" className={headline.fixedLength < firstLineText.length && !reducedMotion ? "login-typing-line" : ""}>{firstLine}</span>
            <span aria-hidden="true" className={headline.fixedLength >= firstLineText.length && headline.fixedLength < fixedLength && !reducedMotion ? "login-typing-line" : ""}>{secondLine}</span>
            <em aria-hidden="true" className={headline.fixedLength >= fixedLength && !reducedMotion ? "login-typing-line" : ""}>{thirdLine}</em>
          </h1>
          <p>
            Bring your invoices together. Ask a question. Get a clear answer
            with the source right beside it.
          </p>
          <div className="login-benefits">
            <span>
              <Check size={15} /> Private by default
            </span>
            <span>
              <Check size={15} /> Answers with evidence
            </span>
          </div>
        </div>
        <div className="login-preview">
          <div className="login-document-cycle" aria-hidden="true">
            {["Invoice 01", "Invoice 02", "Invoice 03"].map((name) => (
              <span className="login-document-sheet" key={name}>
                <FileText size={22} />
                <strong>{name}</strong>
                <i />
                <i />
              </span>
            ))}
          </div>
          <div className="preview-question">
            <MessagesSquare size={20} />
            <span>Where’s the invoice from my supplier?</span>
          </div>
          <div className="preview-answer">
            <span className="preview-ai">
              <Sparkles size={18} />
            </span>
            <div>
              <span className="preview-answer-label">
                YOUR DOCUMENT ASSISTANT
              </span>
              <p>Find the detail. Go straight to its source.</p>
              <span className="preview-citation">
                <FileText size={14} /> Invoice evidence{" "}
                <span>Page reference</span>
              </span>
            </div>
          </div>
        </div>
        <p className="login-story-foot">
          Built for the business you run, not more work to do.
        </p>
      </section>
      <section className="login-form-section">
        <PageMotion className="login-card">
          <span className="login-lock">
            <LockKeyhole size={23} />
          </span>
          <p className="eyebrow">YOUR WORKSPACE, WAITING</p>
          <h2>Good to see you.</h2>
          <p className="muted">Sign in and pick up where you left off.</p>
          {showDemoCredentials && (
            <div className="login-demo">
              <p className="login-demo-title">Try the demo account</p>
              <dl>
                <div><dt>Email</dt><dd>demo@demo.com</dd></div>
                <div><dt>Password</dt><dd>demo123</dd></div>
              </dl>
              <button
                type="button"
                className="login-demo-fill"
                onClick={() => {
                  setEmail("demo@demo.com");
                  setPassword("demo123");
                  setError("");
                }}
              >
                Use demo credentials
              </button>
            </div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              setBusy(true);
              try {
                await command(
                  "auth/sign-in",
                  "POST",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                const next = search.get("next");
                router.replace(
                  next?.startsWith("/") && !next.startsWith("//")
                    ? next
                    : "/dashboard",
                );
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                placeholder="you@yourbusiness.com"
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                placeholder="Enter your password"
              />
            </label>
            <ErrorText error={error} />
            <button className="primary login-submit" disabled={busy}>
              {busy ? "Signing in…" : "Sign in to workspace"}
              <ArrowUpRight size={17} />
            </button>
          </form>
          <p className="login-private">
            <LockKeyhole size={13} /> Your invoices are only visible to you.
          </p>
        </PageMotion>
      </section>
    </div>
  );
}
