"use client";
import { motion, useReducedMotion } from "motion/react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  FileText,
  Check,
  Clock3,
  AlertCircle,
  Loader2,
  Sparkles,
  Folder,
  ChevronRight,
} from "lucide-react";
import { Dialog } from "@base-ui/react/dialog";
export const cn = (...classes) => twMerge(clsx(classes));
export function ErrorText({ error }) {
  return error ? (
    <p className="action-error" role="alert">
      <AlertCircle size={16} />
      {error}
    </p>
  ) : null;
}
export function Status({ value }) {
  const ready = value === "Ready",
    running =
      ["Queued", "running", "queued", "Processing"].includes(value) ||
      value?.startsWith("Processing"),
    bad = ["Blocked", "Failed", "failed"].includes(value),
    partial = value === "Partially ready";
  const Icon = ready
    ? Check
    : running
      ? Loader2
      : bad || partial
        ? AlertCircle
        : Clock3;
  return (
    <span
      className={cn(
        "status-pill",
        ready && "status-ready",
        running && "status-running",
        bad && "status-blocked",
        partial && "status-partial",
      )}
    >
      <Icon size={13} className={cn(running && value !== "Queued" && "spin")} />
      {value || "Not processed"}
    </span>
  );
}
export function Brand({ compact = false }) {
  return (
    <span className="brand-lockup">
      <span className="brand-mark">
        <Sparkles size={21} strokeWidth={1.8} />
      </span>
      {!compact && (
        <span>
          Zamp<span className="brand-period">.</span>
        </span>
      )}
    </span>
  );
}
export function FileIcon({ small = false, mime }) {
  return (
    <span className={cn("file-avatar", small && "file-avatar-small")}>
      <FileText size={small ? 18 : 24} strokeWidth={1.6} />
      <span>
        {mime === "application/pdf"
          ? "PDF"
          : mime?.startsWith("image/")
            ? "IMG"
            : "DOC"}
      </span>
    </span>
  );
}
export function PageMotion({ children, className = "" }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
export function Skeleton({ rows = 3 }) {
  return (
    <div
      className="loading-block"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row" />
      ))}
    </div>
  );
}
export function EmptyState({
  icon: Icon = Folder,
  title,
  description,
  children,
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={30} strokeWidth={1.4} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Modal({ open, onOpenChange, title, description, children }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <Dialog.Popup className="modal-panel">
          <Dialog.Title className="modal-title">{title}</Dialog.Title>
          {description && (
            <Dialog.Description className="muted mt-2">
              {description}
            </Dialog.Description>
          )}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}
