"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
const cn = (...a) => twMerge(clsx(a));
async function api(path, options = {}) {
  const r = await fetch(`/api/${path}`, {
    ...options,
    headers:
      options.body instanceof FormData
        ? options.headers
        : { "Content-Type": "application/json", ...options.headers },
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed");
  return result;
}
const command = (path, method, body) =>
  api(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
function ErrorText({ error }) {
  return error ? (
    <p className="mt-2 text-sm text-red-700" role="alert">
      {error}
    </p>
  ) : null;
}
function Status({ value }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-md bg-slate-100 px-2 py-1 text-sm font-medium text-slate-700",
        value === "Ready" && "bg-emerald-50 text-emerald-800",
        value === "Blocked" && "bg-red-50 text-red-800",
        value === "Partially ready" && "bg-amber-50 text-amber-900",
      )}
    >
      {value || "Not processed"}
    </span>
  );
}
const date = (x) => (x ? new Date(x).toLocaleString() : "");
function Login({ onLogin }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 p-6">
      <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="eyebrow">INVOICE WORKSPACE</p>
        <h1 className="mt-4 text-3xl font-semibold">
          Your invoices.
          <br />
          Their evidence.
        </h1>
        <p className="mt-3 text-slate-600">
          Sign in to your private document library.
        </p>
        <form
          className="mt-8 space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const f = new FormData(e.currentTarget);
            try {
              onLogin(
                await command("auth/sign-in", "POST", Object.fromEntries(f)),
              );
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="username"
              defaultValue="demo@demo.com"
              required
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <ErrorText error={error} />
          <button className="primary w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-5 text-sm text-slate-500">
          Demo: demo@demo.com · demo123
        </p>
      </section>
    </main>
  );
}
export default function App() {
  const [user, setUser] = useState(undefined),
    [tab, setTab] = useState("My Drive"),
    [folder, setFolder] = useState(null),
    [selected, setSelected] = useState(null),
    [folders, setFolders] = useState([]),
    [documents, setDocuments] = useState([]),
    [runs, setRuns] = useState([]),
    [doc, setDoc] = useState(null),
    [version, setVersion] = useState(0),
    [error, setError] = useState(""),
    [live, setLive] = useState("Connecting"),
    [busy, setBusy] = useState(false);
  const refreshRef = useRef(() => {});
  refreshRef.current = () => setVersion((v) => v + 1);
  useEffect(() => {
    api("auth/session")
      .then(setUser)
      .catch(() => setUser(null));
  }, []);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([
      api("folders"),
      api(`documents?folder_id=${folder || ""}`),
      api("runs"),
    ])
      .then(([f, d, r]) => {
        if (!cancelled) {
          setFolders(f);
          setDocuments(d);
          setRuns(r);
          setError("");
        }
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [user, folder, version]);
  useEffect(() => {
    if (!user || !selected) {
      setDoc(null);
      return;
    }
    let cancelled = false;
    api(`documents/${selected}`)
      .then((d) => {
        if (!cancelled) setDoc(d);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [user, selected, version]);
  useEffect(() => {
    if (!user) return;
    const key = `invoice-event-${user.id}`;
    let timer;
    let seen = BigInt(sessionStorage.getItem(key) || "0");
    const source = new EventSource(`/api/events?after=${seen}`);
    source.onopen = () => setLive("Live");
    source.onerror = () => setLive("Reconnecting");
    source.addEventListener("update", (e) => {
      const seq = BigInt(e.lastEventId);
      if (seq <= seen) return;
      seen = seq;
      sessionStorage.setItem(key, seq.toString());
      clearTimeout(timer);
      timer = setTimeout(() => refreshRef.current(), 80);
    });
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [user?.id]);
  const refresh = () => setVersion((v) => v + 1);
  if (user === undefined)
    return (
      <main className="p-8" aria-busy="true">
        <div className="h-8 w-60 rounded bg-slate-100" />
        <div className="mt-6 h-52 rounded bg-slate-100" />
      </main>
    );
  if (!user) return <Login onLogin={setUser} />;
  async function upload(e) {
    const input = e.currentTarget,
      files = [...input.files];
    if (!files.length) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    if (folder) form.set("folder_id", folder);
    try {
      const d = await api("documents/upload", { method: "POST", body: form });
      setSelected(d.id);
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      input.value = "";
    }
  }
  const currentFolder = folders.find((f) => f.id === folder);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_1fr]">
      <aside className="border-b border-slate-200 bg-slate-50 p-5 md:sticky md:top-0 md:h-dvh md:border-b-0 md:border-r">
        <a href="/" className="text-lg font-semibold">
          Invoice workspace
        </a>
        <p className="mt-1 text-sm text-slate-500">Evidence before decisions</p>
        <nav aria-label="Workspace" className="mt-8 flex gap-2 md:flex-col">
          {["My Drive", "Runs", "Profile"].map((t) => (
            <button
              key={t}
              className={cn(
                "text-left",
                tab === t && "border-blue-200 bg-blue-50 text-blue-800",
              )}
              onClick={() => {
                setTab(t);
                setSelected(null);
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <div className="mt-8 border-t border-slate-200 pt-4 md:absolute md:bottom-6 md:left-5 md:right-5">
          <p className="truncate text-sm font-medium">{user.email}</p>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {live === "Live" ? "Updates connected" : "Updates reconnecting"}
          </p>
          <button
            className="mt-3 w-full"
            onClick={async () => {
              try {
                await command("auth/sign-out", "POST");
                setUser(null);
                setSelected(null);
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 p-5 md:p-10">
        <ErrorText error={error} />
        {tab === "Profile" ? (
          <Profile />
        ) : selected ? (
          doc ? (
            <Document
              key={doc.id}
              doc={doc}
              folders={folders}
              version={version}
              onChange={refresh}
              onBack={() => setSelected(null)}
            />
          ) : (
            <p aria-busy="true">Opening document…</p>
          )
        ) : tab === "Runs" ? (
          <>
            <p className="eyebrow">PROCESSING HISTORY</p>
            <h1 className="mt-2 text-3xl font-semibold">Runs</h1>
            <p className="mt-2 text-slate-600">
              Every attempt keeps its own evidence and settings.
            </p>
            <RunList runs={runs} onOpen={setSelected} />
          </>
        ) : (
          <>
            <header className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow">PRIVATE LIBRARY</p>
                <h1 className="mt-2 text-3xl font-semibold">
                  {currentFolder?.name || "My Drive"}
                </h1>
                <p className="mt-2 text-slate-600">
                  Upload, inspect, and prepare invoices for questions.
                </p>
              </div>
              <label
                className={cn(
                  "primary cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-600",
                  busy && "opacity-50",
                )}
              >
                {busy ? "Uploading…" : "Upload document"}
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  accept="application/pdf,image/png,image/jpeg"
                  disabled={busy}
                  onChange={upload}
                />
              </label>
            </header>
            <div
              className="mt-8 grid gap-3 sm:grid-cols-3"
              aria-label="Folder overview"
            >
              {[
                ["Documents here", documents.length],
                [
                  "In progress",
                  documents.filter((d) =>
                    ["queued", "running"].includes(d.status),
                  ).length,
                ],
                [
                  "Need attention",
                  documents.filter(
                    (d) =>
                      ["Blocked", "Partially ready"].includes(
                        d.readiness?.status,
                      ) || d.status === "failed",
                  ).length,
                ],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <p className="text-sm text-slate-500">{label}</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">
                    {value}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={() => setFolder(null)}>My Drive</button>
              {folder && (
                <>
                  <span className="text-slate-400">/</span>
                  <button
                    onClick={() => setFolder(currentFolder?.parent_id || null)}
                  >
                    Parent folder
                  </button>
                  <span>{currentFolder?.name}</span>
                </>
              )}
              <span className="ml-auto text-sm text-slate-500">
                {documents.length} documents
              </span>
            </div>
            <FolderTools
              folders={folders}
              current={currentFolder}
              parent={folder}
              onChange={refresh}
            />
            <section
              aria-label="Folders"
              className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              {folders
                .filter((f) => f.parent_id === folder)
                .map((f) => (
                  <button
                    key={f.id}
                    className="flex min-h-20 items-center gap-3 bg-slate-50 text-left"
                    onClick={() => setFolder(f.id)}
                  >
                    <span aria-hidden="true" className="text-blue-700">
                      ▰
                    </span>
                    <span className="truncate font-medium">{f.name}</span>
                  </button>
                ))}
            </section>
            <section
              className="mt-8 overflow-x-auto rounded-lg border border-slate-200"
              aria-label="Documents"
            >
              {documents.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Pages</th>
                      <th>Processing</th>
                      <th>Added</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((d) => (
                      <tr key={d.id} data-document-id={d.id}>
                        <td>
                          <button
                            className="border-0 p-0 text-left font-medium text-blue-800"
                            onClick={() => setSelected(d.id)}
                          >
                            {d.name}
                          </button>
                        </td>
                        <td>{d.page_count}</td>
                        <td>
                          <Status
                            value={
                              d.status === "running"
                                ? `Processing · ${d.active_stage}`
                                : d.status === "queued"
                                  ? "Queued"
                                  : d.readiness?.status || d.status
                            }
                          />
                        </td>
                        <td className="text-sm text-slate-500">
                          {date(d.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-10 text-center">
                  <h2 className="font-semibold">This folder is empty</h2>
                  <p className="mt-2 text-slate-500">
                    Use Upload document to add one PDF or an ordered set of
                    images.
                  </p>
                </div>
              )}
            </section>
            <p className="mt-4 text-sm text-slate-500">
              PDF, PNG, or JPEG · up to 20 MB and 40 pages · private to your
              account
            </p>
          </>
        )}
      </main>
    </div>
  );
}
function FolderTools({ folders, current, parent, onChange }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      action = f.get("action");
    setError("");
    setBusy(true);
    try {
      if (action === "create")
        await command("folders", "POST", {
          name: f.get("name"),
          parent_id: parent,
        });
      else
        await command(`folders/${current.id}`, "PATCH", {
          name: f.get("name"),
          parent_id: f.get("parent_id") || null,
        });
      onChange();
      if (action === "create") e.target.reset();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-5 space-y-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
        <input type="hidden" name="action" value="create" />
        <label className="max-w-xs flex-1">
          New folder
          <input
            name="name"
            placeholder="Folder name"
            required
            maxLength={200}
          />
        </label>
        <button disabled={busy}>Create folder</button>
      </form>
      {current && (
        <details>
          <summary className="cursor-pointer text-sm text-slate-600">
            Rename or move this folder
          </summary>
          <form
            key={current.id}
            className="mt-3 flex flex-wrap items-end gap-2"
            onSubmit={submit}
          >
            <input type="hidden" name="action" value="edit" />
            <label>
              Folder name
              <input name="name" defaultValue={current.name} required />
            </label>
            <label>
              Move to
              <select name="parent_id" defaultValue={current.parent_id || ""}>
                <option value="">My Drive</option>
                {folders
                  .filter((f) => f.id !== current.id)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
            </label>
            <button disabled={busy}>Save folder</button>
          </form>
        </details>
      )}
      <ErrorText error={error} />
    </div>
  );
}
function Profile() {
  const [profile, setProfile] = useState(null),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    api("profile")
      .then(setProfile)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="max-w-lg">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1 className="mt-2 text-3xl font-semibold">Profile</h1>
      {profile && (
        <form
          className="mt-8 space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setSaved(false);
            try {
              setProfile(
                await command(
                  "profile",
                  "PATCH",
                  Object.fromEntries(new FormData(e.currentTarget)),
                ),
              );
              setSaved(true);
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          <label>
            Email
            <input value={profile.email} disabled />
          </label>
          <label>
            Name
            <input name="name" defaultValue={profile.name} required />
          </label>
          <label>
            Company
            <input name="company" defaultValue={profile.company} />
          </label>
          <button className="primary">Save profile</button>
          {saved && <p role="status">Profile saved.</p>}
        </form>
      )}
      <ErrorText error={error} />
    </section>
  );
}
function RunList({ runs, onOpen, onRun }) {
  return (
    <div className="mt-6 space-y-3">
      {runs.length ? (
        runs.map((r) => (
          <article
            key={r.id}
            className="rounded-lg border border-slate-200 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                className="border-0 p-0 text-blue-800"
                onClick={() => (onRun ? onRun(r) : onOpen(r.document_id))}
              >
                {r.document_name || `Run ${r.id.slice(0, 8)}`}
              </button>
              <Status
                value={
                  r.status === "completed" ? r.readiness?.status : r.status
                }
              />
            </div>
            <p className="mt-2 text-sm text-slate-500">
              {date(r.created_at)} · {r.active_stage} · {r.id}
            </p>
            {r.error && <p className="mt-2 text-red-700">{r.error}</p>}
          </article>
        ))
      ) : (
        <p className="text-slate-500">Processing attempts will appear here.</p>
      )}
    </div>
  );
}
function Document({ doc, folders, version, onChange, onBack }) {
  const [order, setOrder] = useState(doc.pages.map((p) => p.id)),
    [pageId, setPageId] = useState(doc.pages[0]?.id),
    [fields, setFields] = useState([]),
    [findings, setFindings] = useState([]),
    [stages, setStages] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(null),
    [searchError, setSearchError] = useState(""),
    [historyRun, setHistoryRun] = useState(null),
    [historyStages, setHistoryStages] = useState([]);
  const run = doc.runs[0],
    page = doc.pages.find((p) => p.id === pageId) || doc.pages[0],
    file = doc.files.find((f) => f.id === page?.file_id);
  useEffect(() => {
    if (!doc.current_run_id) {
      setFields([]);
      setFindings([]);
      return;
    }
    let cancelled = false;
    Promise.all([
      api(`documents/${doc.id}/fields`),
      api(`runs/${doc.current_run_id}/pages`),
      api(`runs/${doc.current_run_id}/stages`),
    ])
      .then(([f, p, s]) => {
        if (!cancelled) {
          setFields(f);
          setFindings(p);
          setStages(s);
        }
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [doc.id, doc.current_run_id, version]);
  useEffect(() => {
    const runId = historyRun || doc.current_run_id;
    if (!runId) return;
    let cancelled = false;
    api(`runs/${runId}/stages`)
      .then((s) => {
        if (!cancelled) setHistoryStages(s);
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [historyRun, doc.current_run_id, version]);
  async function act(fn) {
    setError("");
    setBusy(true);
    try {
      await fn();
      onChange();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function move(i, delta) {
    const next = [...order];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    setOrder(next);
  }
  const classification = stages.find(
    (s) => s.stage === "classification",
  )?.result;
  return (
    <>
      <button onClick={onBack}>Back to library</button>
      <header className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">DOCUMENT</p>
          <h1 className="mt-2 break-words text-3xl font-semibold">
            {doc.name}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {doc.pages.length} pages · revision {doc.revision}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Status
            value={
              run?.status === "queued"
                ? "Queued"
                : run?.status === "running"
                  ? `Processing · ${run.active_stage}`
                  : doc.readiness?.status
            }
          />
          {doc.page_order_confirmed && (
            <button
              className="primary"
              disabled={busy || ["queued", "running"].includes(run?.status)}
              onClick={() =>
                act(() => command(`documents/${doc.id}/runs`, "POST"))
              }
            >
              {run ? "Rerun processing" : "Process"}
            </button>
          )}
        </div>
      </header>
      <ErrorText error={error} />
      <details className="mt-5">
        <summary className="cursor-pointer text-sm text-slate-600">
          Rename or move document
        </summary>
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            act(() =>
              command(`documents/${doc.id}`, "PATCH", {
                name: f.get("name"),
                folder_id: f.get("folder_id") || null,
              }),
            );
          }}
        >
          <label>
            Name
            <input name="name" defaultValue={doc.name} required />
          </label>
          <label>
            Folder
            <select name="folder_id" defaultValue={doc.folder_id || ""}>
              <option value="">My Drive</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy}>Save document</button>
        </form>
      </details>
      {!doc.page_order_confirmed && (
        <section className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-5">
          <h2 className="font-semibold">Confirm the page order</h2>
          <p className="mt-1 text-sm text-slate-600">
            Select a page to inspect the original. Use Move up or Move down to
            reorder. Processing uses this order.
          </p>
          <ol className="mt-4 space-y-2">
            {order.map((pageId, i) => {
              const p = doc.pages.find((p) => p.id === pageId),
                f = doc.files.find((f) => f.id === p.file_id);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-2">
                  <button
                    className="mr-auto bg-white"
                    onClick={() => setPageId(p.id)}
                  >
                    Page {i + 1} · {f.name} · original {p.original_page}
                  </button>
                  <button
                    className="bg-white"
                    aria-label={`Move page ${i + 1} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    Move up
                  </button>
                  <button
                    className="bg-white"
                    aria-label={`Move page ${i + 1} down`}
                    disabled={i === order.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    Move down
                  </button>
                </li>
              );
            })}
          </ol>
          <AlertDialog.Root>
            <AlertDialog.Trigger className="primary mt-4" disabled={busy}>
              Confirm page order
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-slate-900/40" />
              <AlertDialog.Popup
                style={{
                  paddingTop: "max(1.5rem, env(safe-area-inset-top))",
                  paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
                }}
                className="fixed left-1/2 top-1/2 z-50 max-h-dvh w-11/12 max-w-md overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-6 shadow-lg"
              >
                <AlertDialog.Title className="text-xl font-semibold">
                  Use this page order?
                </AlertDialog.Title>
                <AlertDialog.Description className="mt-3 text-slate-600">
                  Once processing starts, page order is fixed so all source
                  references remain stable.
                </AlertDialog.Description>
                <div className="mt-6 flex justify-end gap-3">
                  <AlertDialog.Close>Keep reviewing</AlertDialog.Close>
                  <AlertDialog.Close
                    className="primary"
                    onClick={() =>
                      act(() =>
                        command(`documents/${doc.id}/order`, "PUT", {
                          page_ids: order,
                        }),
                      )
                    }
                  >
                    Confirm
                  </AlertDialog.Close>
                </div>
              </AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        </section>
      )}
      {doc.readiness && (
        <section
          className="mt-6 rounded-lg border border-slate-200 p-5"
          aria-label="Readiness"
        >
          <div className="flex flex-wrap justify-between gap-3">
            <h2 className="font-semibold">Query readiness</h2>
            <span className="text-sm text-slate-600">
              {doc.readiness.completeness.present} /{" "}
              {doc.readiness.completeness.expected} required fields
            </span>
          </div>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {doc.readiness.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          {classification && (
            <p className="mt-3 text-sm">
              Document classification:{" "}
              {classification.status === "pending"
                ? "Pending"
                : classification.label}{" "}
              {classification.status !== "pending" &&
                `· ${Math.round(classification.confidence * 100)}%`}
            </p>
          )}
          <p className="mt-3 text-sm text-slate-500">
            Readiness describes usable evidence. It does not authorize payment.
          </p>
        </section>
      )}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <label className="min-w-40">
              Preview page
              <select
                value={page.id}
                onChange={(e) => setPageId(e.target.value)}
              >
                {(doc.page_order_confirmed
                  ? doc.pages
                  : order.map((id) => doc.pages.find((p) => p.id === id))
                ).map((p, i) => (
                  <option key={p.id} value={p.id}>
                    Page {i + 1} · original page {p.original_page}
                  </option>
                ))}
              </select>
            </label>
            <a
              className="text-sm text-blue-800 underline"
              href={`/api/documents/${doc.id}/files/${file.id}#page=${page.original_page}`}
              target="_blank"
              rel="noreferrer"
            >
              Open original
            </a>
          </div>
          {page.preview_key || file.mime !== "application/pdf" ? (
            <img
              className="max-h-[720px] w-full object-contain p-3"
              src={`/api/documents/${doc.id}/pages/${page.id}/preview`}
              alt={`Original document page ${page.position}`}
            />
          ) : (
            <iframe
              key={page.id}
              className="h-[640px] w-full"
              src={`/api/documents/${doc.id}/files/${file.id}#page=${page.original_page}`}
              title={`Original PDF page ${page.original_page}`}
            />
          )}
          <p className="border-t border-slate-200 p-3 text-sm text-slate-500">
            Source: {file.name} · original page {page.original_page}
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Invoice fields</h2>
          <p className="mt-2 text-sm text-slate-600">
            Each reading links to its source. Corrections preserve the machine
            value.
          </p>
          <div className="mt-4 space-y-3">
            {fields.map((f) => (
              <Field
                key={f.id + ":" + f.correction_revision}
                field={f}
                document={doc.id}
                onPage={setPageId}
                onChange={onChange}
              />
            ))}
            {!fields.length && (
              <p className="rounded-lg border border-slate-200 p-6 text-slate-500">
                Fields appear after processing readable content.
              </p>
            )}
          </div>
          <h2 className="mt-8 text-xl font-semibold">Page findings</h2>
          <div className="mt-4 space-y-3">
            {findings.map((f) => (
              <article
                className="rounded-lg border border-slate-200 p-4"
                key={f.page_id}
              >
                <button
                  className="border-0 p-0 font-medium text-blue-800"
                  onClick={() => setPageId(f.page_id)}
                >
                  Page {f.position} · {f.classification}
                </button>
                {f.skipped && (
                  <p className="mt-2 text-sm text-amber-900">Content skipped</p>
                )}
                {f.warnings.map((w, i) => (
                  <p className="mt-2 text-sm text-amber-900" key={i}>
                    {w.message}
                  </p>
                ))}
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer">Readable text</summary>
                  <pre className="mt-2 whitespace-pre-wrap font-sans">
                    {f.text || "No usable text"}
                  </pre>
                </details>
              </article>
            ))}
          </div>
        </section>
      </div>
      <section className="mt-8 rounded-lg border border-slate-200 p-5">
        <h2 className="text-xl font-semibold">Search this revision</h2>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setSearchError("");
            try {
              setQuery(
                await api(
                  `documents/${doc.id}/search?q=${encodeURIComponent(form.get("q"))}&field=${form.get("field")}`,
                ),
              );
            } catch (e) {
              setSearchError(e.message);
            }
          }}
        >
          <label className="min-w-48 flex-1">
            Text or field value
            <input
              name="q"
              required
              placeholder="Invoice number, supplier, amount…"
            />
          </label>
          <label>
            Search in
            <select name="field">
              <option value="">All readable evidence</option>
              {[
                "invoice_number",
                "invoice_date",
                "vendor_name",
                "total_amount",
                "currency",
              ].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <button>Search</button>
        </form>
        <ErrorText error={searchError} />
        {query &&
          query.revision === doc.revision &&
          query.run_id === doc.current_run_id && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-600">
                Revision {query.revision}. {query.disclosure}
              </p>
              {query.gaps.map((g) => (
                <p key={g.page_id} className="text-sm text-amber-900">
                  Page {g.position} has content gaps or quality warnings.
                </p>
              ))}
              {query.fields.map((f) => (
                <p key={f.id}>
                  <button
                    className="text-blue-800"
                    onClick={() => setPageId(f.page_id)}
                  >
                    Page {f.position} · {f.name}: {f.value}
                  </button>
                </p>
              ))}
              {query.matches.map((m) => (
                <article key={m.page_id}>
                  <button
                    className="text-blue-800"
                    onClick={() => setPageId(m.page_id)}
                  >
                    Page {m.position}
                  </button>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{m.text}</p>
                </article>
              ))}
              {!query.fields.length && !query.matches.length && (
                <p>No matches in readable evidence.</p>
              )}
            </div>
          )}
      </section>
      <section className="mt-8">
        <h2 className="text-xl font-semibold">Processing history</h2>
        <RunList runs={doc.runs} onRun={(r) => setHistoryRun(r.id)} />
        <label className="mt-4 max-w-lg">
          Inspect attempt
          <select
            value={historyRun || doc.current_run_id || ""}
            onChange={(e) => setHistoryRun(e.target.value)}
          >
            {doc.runs.map((r) => (
              <option key={r.id} value={r.id}>
                {date(r.created_at)} · {r.id.slice(0, 8)} · {r.status}
              </option>
            ))}
          </select>
        </label>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm">
            Selected attempt stage details
          </summary>
          <div className="mt-3 space-y-2">
            {historyStages.map((s) => (
              <details
                key={s.stage + s.scope}
                className="rounded border border-slate-200 p-3 text-sm"
              >
                <summary className="cursor-pointer">
                  {s.stage} ·{" "}
                  {s.scope === "document"
                    ? "Document"
                    : `Page ${doc.pages.find((p) => s.scope.startsWith(p.id))?.position || ""}`}
                </summary>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(s.result, null, 2)}
                </pre>
              </details>
            ))}
          </div>
        </details>
      </section>
    </>
  );
}
function Field({ field: f, document, onPage, onChange }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <article className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap justify-between gap-3">
        <p className="text-sm capitalize text-slate-500">
          {f.name.replaceAll("_", " ")}
        </p>
        <button
          className="border-0 p-0 text-sm text-blue-800"
          onClick={() => onPage(f.page_id)}
        >
          Page {f.position}
        </button>
      </div>
      <p className="mt-2 break-words text-lg font-medium">{f.value}</p>
      <p className="mt-2 text-sm text-slate-500">
        Machine reading: {f.machine_value} · {Math.round(f.confidence * 100)}%
        confidence
        {f.correction_revision &&
          ` · corrected at revision ${f.correction_revision}`}
      </p>
      {f.confidence < 0.85 && !f.correction_revision && (
        <p className="mt-2 text-sm text-amber-900">
          Needs confirmation against the source.
        </p>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer">Source and correction</summary>
        <img
          className="mt-3 max-h-32 object-contain"
          src={`/api/documents/${document}/fields/${f.id}/evidence`}
          alt={`Source reading for ${f.name.replaceAll("_", " ")}`}
        />
        <form
          className="mt-4 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setBusy(true);
            try {
              await command(
                `documents/${document}/fields/${f.id}/corrections`,
                "POST",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              onChange();
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Confirmed value
            <input
              name="value"
              defaultValue={f.value}
              required
              maxLength={1000}
            />
          </label>
          <label>
            Reason
            <input
              name="reason"
              placeholder="Checked against the original"
              required
              maxLength={1000}
            />
          </label>
          <button disabled={busy}>
            {busy ? "Saving…" : "Save correction"}
          </button>
          <ErrorText error={error} />
        </form>
      </details>
    </article>
  );
}
