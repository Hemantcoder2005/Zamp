"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, Loader2 } from "lucide-react";
import { api } from "../../lib/client";
import { useWorkspace } from "../layout/workspace-provider";
import { ErrorText, cn } from "../ui/primitives";
export function UploadButton({
  folderId = null,
  label = "Upload document",
  className = "",
  onFilesReady,
}) {
  const input = useRef(),
    router = useRouter(),
    { refresh } = useWorkspace(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function upload(files) {
    if (!files.length) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      for (const f of files) form.append("files", f);
      if (folderId) form.set("folder_id", folderId);
      const doc = await api("documents/upload", { method: "POST", body: form });
      refresh();
      router.push(`/documents/${doc.id}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="upload-control">
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept="application/pdf,image/png,image/jpeg"
        aria-label="Choose invoice files"
        onChange={(e) => upload([...e.target.files])}
      />
      <button
        className={cn("primary", className)}
        disabled={busy}
        onClick={() => input.current.click()}
      >
        {busy ? <Loader2 size={17} className="spin" /> : <Upload size={17} />}
        <span>{busy ? "Uploading…" : label}</span>
      </button>
      <ErrorText error={error} />
    </div>
  );
}
