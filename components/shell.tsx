"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { SECTION_LABELS, type Profile, type Section } from "@/lib/types";
import { authActions } from "./actions-client";
import { initials } from "./format";

export interface PaletteRecord { label: string; sub: string; href: string; kind: string }

const GROUPS: { label: string; sections: Section[] }[] = [
  { label: "Work", sections: ["dashboard", "leads", "customers", "orders"] },
  { label: "Billing", sections: ["quotations", "invoices", "services"] },
  { label: "Manage", sections: ["approvals", "team", "reports", "audit", "permissions"] },
];

const ICONS: Record<Section, React.ReactNode> = {
  dashboard: <path d="M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z" />,
  leads: <path d="M4 6h16M4 12h16M4 18h10" />,
  customers: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 20c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 5.4a3.2 3.2 0 0 1 0 5.9M17.8 15.3c1.5.7 2.4 2.2 2.7 4.2" /></>,
  quotations: <path d="M7 3h7l4 4v14H7V3Zm7 0v4h4M10 12h5M10 16h5" />,
  invoices: <path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21V3Zm3 6h6M9 12h6" />,
  orders: <path d="M4 7l8-4 8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4M12 11v10" />,
  services: <path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4L12 3Zm7 11 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" />,
  approvals: <path d="M5 12.5 10 17.5 19 6.5" />,
  team: <><circle cx="8" cy="8" r="3" /><circle cx="16.5" cy="9.5" r="2.4" /><path d="M3 20c.5-3 2.5-4.6 5-4.6s4.5 1.6 5 4.6M15.4 15.7c2.3-.2 4.3 1.3 4.8 4" /></>,
  reports: <path d="M4 20V10M10 20V4M16 20v-8M21 20H3" />,
  audit: <path d="M6 3h12v18H6V3Zm3 5h6M9 12h6M9 16h4" />,
  permissions: <path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3Zm-2.5 9 2 2 3.5-4" />,
};

function Icon({ section }: { section: Section }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
      {ICONS[section]}
    </svg>
  );
}

export function Shell({
  profile, sections, records, children,
}: {
  profile: Pick<Profile, "full_name" | "email" | "role">;
  sections: Section[]; records: PaletteRecord[]; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const visible = useMemo(() => new Set(sections), [sections]);
  const current = sections.find((s) => pathname === `/${s}` || pathname.startsWith(`/${s}/`));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault(); setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const signOut = async () => {
    try { await authActions.signOut(); } catch { /* redirect throws through */ }
    router.push("/login"); router.refresh();
  };

  const nav = (
    <nav className="px-3 pb-4">
      {GROUPS.map((g) => {
        const items = g.sections.filter((s) => visible.has(s));
        if (!items.length) return null;
        return (
          <div key={g.label}>
            <p className="nav-group-label">{g.label}</p>
            {items.map((s) => (
              <Link key={s} href={`/${s}`} onClick={() => setMenuOpen(false)}
                className={`nav-item${current === s ? " active" : ""}`}>
                <Icon section={s} />{SECTION_LABELS[s]}
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid" style={{ gridTemplateColumns: "232px 1fr" }}>
      {/* Sidebar */}
      <aside className="no-print hidden lg:flex flex-col sticky top-0 h-screen overflow-y-auto scroll-thin"
        style={{ background: "#f1ecdf", borderRight: "1px solid var(--line)" }}>
        <Link href="/dashboard" className="flex items-center gap-2.5 px-5 pt-5 pb-2">
          <Image src="https://lawfic.pro/lawfic-logo.png" alt="LAWFIC" width={34} height={34} className="rounded-[8px] object-cover" priority />
          <span className="leading-tight">
            <span className="block font-semibold tracking-[0.14em] text-[13px]">LAWFIC</span>
            <span className="block text-[11px] muted tracking-wide">CRM</span>
          </span>
        </Link>
        <div className="flex-1">{nav}</div>
        <div className="px-4 py-4" style={{ borderTop: "1px solid var(--line)" }}>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11.5px] font-semibold"
              style={{ background: "var(--ink)", color: "var(--bone)" }}>{initials(profile.full_name || profile.email)}</span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold">{profile.full_name || profile.email}</span>
              <span className="block truncate text-[11.5px] muted capitalize">{profile.role} · {profile.email}</span>
            </span>
            <button type="button" onClick={signOut} className="btn btn-quiet btn-sm" title="Sign out" aria-label="Sign out">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h11" /></svg>
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex flex-col min-h-screen">
        {/* Frosted topbar */}
        <header className="no-print sticky top-0 z-40"
          style={{ background: "rgba(246,243,236,.78)", backdropFilter: "blur(16px) saturate(1.4)", WebkitBackdropFilter: "blur(16px) saturate(1.4)", borderBottom: "1px solid var(--line)" }}>
          <div className="mx-auto flex h-[52px] max-w-[1280px] items-center gap-3 px-4 sm:px-6">
            <Link href="/dashboard" className="flex items-center gap-2 lg:hidden">
              <Image src="https://lawfic.pro/lawfic-logo.png" alt="LAWFIC" width={28} height={28} className="rounded-[7px] object-cover" />
              <span className="font-semibold tracking-[0.14em] text-[12.5px]">LAWFIC</span>
            </Link>
            <span className="hidden lg:block text-[13px] muted">{current ? SECTION_LABELS[current] : ""}</span>
            <div className="flex-1" />
            <button type="button" onClick={() => setPaletteOpen(true)}
              className="flex h-[32px] items-center gap-2 rounded-[8px] px-2.5 text-[13px] muted transition hover:bg-black/5"
              style={{ border: "1px solid var(--line-strong)", background: "rgba(255,253,248,.6)" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <span className="hidden sm:inline">Search…</span><kbd>⌘K</kbd>
            </button>
            <span className="hidden sm:flex items-center gap-2">
              <span className="text-[13px] font-medium">{profile.full_name}</span>
              <span className="badge badge-plain capitalize">{profile.role}</span>
            </span>
            <button type="button" onClick={signOut} className="btn btn-quiet btn-sm lg:hidden">Sign out</button>
          </div>
        </header>

        <main className="print-area mx-auto w-full max-w-[1280px] flex-1 px-4 sm:px-6 py-6 pb-24 lg:pb-10">{children}</main>
      </div>

      {/* Mobile bottom nav */}
      <div className="no-print fixed bottom-0 inset-x-0 z-40 lg:hidden"
        style={{ background: "rgba(255,253,248,.86)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", borderTop: "1px solid var(--line)" }}>
        <div className="flex items-stretch justify-around px-1 py-1.5">
          {sections.slice(0, 4).map((s) => (
            <Link key={s} href={`/${s}`} className="flex flex-col items-center gap-0.5 rounded-[8px] px-2.5 py-1 text-[10.5px] font-medium"
              style={{ color: current === s ? "var(--brass)" : "var(--muted)" }}>
              <Icon section={s} />{SECTION_LABELS[s].split(" ")[0]}
            </Link>
          ))}
          <button type="button" onClick={() => setMenuOpen(true)} className="flex flex-col items-center gap-0.5 rounded-[8px] px-2.5 py-1 text-[10.5px] font-medium" style={{ color: "var(--muted)" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            More
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div className="overlay lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setMenuOpen(false)}>
          <div className="modal-panel glass" style={{ maxWidth: 420 }}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[16px]">All sections</h2>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => setMenuOpen(false)} aria-label="Close">✕</button>
            </div>
            {nav}
            <button type="button" onClick={signOut} className="btn btn-ghost w-full mt-2">Sign out</button>
          </div>
        </div>
      ) : null}

      {paletteOpen ? (
        <CommandPalette sections={sections} records={records} onClose={() => setPaletteOpen(false)} />
      ) : null}
    </div>
  );
}

function CommandPalette({ sections, records, onClose }: { sections: Section[]; records: PaletteRecord[]; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const sectionItems = sections.map((s) => ({ label: SECTION_LABELS[s], sub: "Section", href: `/${s}`, kind: "section" }));
    const all = [...sectionItems, ...records];
    if (!needle) return all.slice(0, 12);
    return all.filter((i) => `${i.label} ${i.sub} ${i.kind}`.toLowerCase().includes(needle)).slice(0, 12);
  }, [q, sections, records]);

  const go = (href: string) => { onClose(); router.push(href); };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel glass" style={{ maxWidth: 560, padding: 10 }} role="dialog" aria-modal="true" aria-label="Search">
        <div className="flex items-center gap-2 px-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="muted"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input ref={inputRef} value={q} placeholder="Search sections, leads, customers, invoices…"
            className="w-full bg-transparent outline-none text-[15px] py-2.5 placeholder:text-[var(--faint)]"
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((v) => Math.min(v + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((v) => Math.max(v - 1, 0)); }
              if (e.key === "Enter" && items[sel]) go(items[sel].href);
            }} />
          <kbd>esc</kbd>
        </div>
        <div className="mt-1 max-h-[46vh] overflow-y-auto scroll-thin" style={{ borderTop: "1px solid var(--line)" }}>
          {items.length === 0 ? <p className="muted text-[13px] px-3 py-6 text-center">No matches for “{q}”.</p> : null}
          {items.map((i, idx) => (
            <div key={`${i.href}-${i.label}-${idx}`} className={`palette-item${idx === sel ? " sel" : ""}`}
              onMouseEnter={() => setSel(idx)} onClick={() => go(i.href)}>
              <span className="badge badge-plain capitalize flex-none">{i.kind}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">{i.label}</span>
                <span className="block truncate text-[12px] muted">{i.sub}</span>
              </span>
              <span className="faint text-[12px]">↵</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
