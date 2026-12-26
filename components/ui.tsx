import { titleCase } from "./format";

/** Server-safe presentational primitives. */

export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-[22px] leading-tight">{title}</h1>
        {sub ? <p className="muted text-[13px] mt-0.5">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="card px-6 py-12 text-center">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full" style={{ background: "var(--surface-2)", color: "var(--brass)" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </div>
      <p className="font-semibold text-[14.5px]">{title}</p>
      {sub ? <p className="muted text-[13px] mt-1 max-w-sm mx-auto">{sub}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

const TONES: Record<string, string> = {
  approved: "ok", paid: "ok", completed: "ok", accepted: "ok", delivered: "ok", filed: "ok", active: "ok",
  submitted: "info", sent: "info", issued: "info", in_progress: "info", contacted: "info", received: "info",
  draft: "", new: "brass", saved: "",
  sent_back: "warn", docs_pending: "warn", part_paid: "warn", unpaid: "warn", pending: "warn", high: "warn",
  rejected: "bad", lost: "bad", declined: "bad", expired: "bad", void: "bad", cancelled: "bad", urgent: "bad", inactive: "bad",
  normal: "", low: "",
};

export function StatusBadge({ value }: { value: string }) {
  const tone = TONES[value] ?? "";
  return <span className={`badge${tone ? ` badge-${tone}` : ""}`}>{titleCase(value)}</span>;
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" | "warn" | "ok" }) {
  return (
    <div className="card px-4 py-3.5 min-w-0">
      <p className="stat-label">{label}</p>
      <p className="tnum text-[20px] font-semibold leading-tight mt-1 truncate" style={tone ? { color: `var(--${tone})` } : undefined}>{value}</p>
      {sub ? <p className="muted text-[12px] mt-0.5 truncate">{sub}</p> : null}
    </div>
  );
}

export function SectionCard({ title, sub, children, action }: { title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
        <div>
          <h2 className="text-[14.5px]">{title}</h2>
          {sub ? <p className="muted text-[12.5px] mt-0.5">{sub}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
