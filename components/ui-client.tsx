"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/types";

/** Glass modal shell. */
export function Modal({
  title, sub, onClose, children, wide, xl,
}: {
  title: string; sub?: string; onClose: () => void; children: React.ReactNode; wide?: boolean; xl?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel glass" style={{ maxWidth: xl ? 1320 : wide ? 860 : 560 }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-[17px]">{title}</h2>
            {sub ? <p className="muted text-[13px] mt-0.5">{sub}</p> : null}
          </div>
          <button type="button" className="btn btn-quiet btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Destructive-action confirm dialog (glass). */
export function ConfirmDialog({
  title, body, confirmLabel = "Delete", onCancel, onConfirm,
}: {
  title: string; body: string; confirmLabel?: string;
  onCancel: () => void; onConfirm: () => Promise<ActionResult>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="muted text-[13.5px]">{body}</p>
      {error ? <p className="field-error mt-3">{error}</p> : null}
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={pending}>Cancel</button>
        <button
          type="button" className="btn" style={{ background: "var(--bad)", borderColor: "var(--bad)" }} disabled={pending}
          onClick={() => start(async () => {
            const r = await onConfirm();
            if (r.ok) { onCancel(); router.refresh(); } else setError(r.error);
          })}
        >
          {pending ? "Working…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** Small action button that runs a server action and surfaces its error inline. */
export function ActionButton({
  label, pendingLabel = "Working…", className = "btn btn-ghost btn-sm", run, confirm,
}: {
  label: string; pendingLabel?: string; className?: string;
  run: () => Promise<ActionResult>; confirm?: { title: string; body: string };
}) {
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const go = () => start(async () => {
    setError(null);
    const r = await run();
    if (r.ok) router.refresh(); else setError(r.error);
  });
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className={className} disabled={pending} onClick={() => (confirm ? setAsking(true) : go())}>
        {pending ? pendingLabel : label}
      </button>
      {error ? <span className="text-[12px]" style={{ color: "var(--bad)" }}>{error}</span> : null}
      {asking && confirm ? (
        <ConfirmDialog title={confirm.title} body={confirm.body} confirmLabel={label}
          onCancel={() => setAsking(false)} onConfirm={run} />
      ) : null}
    </span>
  );
}

/**
 * Form wired to a server action returning ActionResult.
 * Shows the error inline; on success closes (optional) and refreshes.
 */
export function ActionForm({
  action, onSuccess, children, className,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  onSuccess?: (r: { ok: true; id?: string }) => void;
  children: React.ReactNode; className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          setError(null);
          const r = await action(fd);
          if (r.ok) { onSuccess?.(r); router.refresh(); } else setError(r.error);
        });
      }}
    >
      {error ? <p className="field-error mb-3">{error}</p> : null}
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}

export function SubmitRow({ label, onCancel }: { label: string; onCancel?: () => void }) {
  return (
    <div className="flex justify-end gap-2 mt-5">
      {onCancel ? <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button> : null}
      <button type="submit" className="btn">{label}</button>
    </div>
  );
}
