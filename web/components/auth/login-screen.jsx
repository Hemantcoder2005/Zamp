"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
export function LoginScreen() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    router = useRouter(),
    search = useSearchParams();
  return (
    <div className="login-page">
      <section className="login-story">
        <Brand />
        <div className="login-story-copy">
          <span className="login-kicker">
            <Sparkles size={15} /> A little less paperwork.
          </span>
          <h1>
            Your business.
            <br />
            Your documents.
            <br />
            <em>All making sense.</em>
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
                defaultValue="demo@demo.com"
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
