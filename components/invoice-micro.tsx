"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { LAWFIC } from "@/lib/invoice-templates";
import { inr } from "@/lib/types";

/**
 * Invoice microinteractions (Saksham, 28 Dec 2026): gold top progress bar
 * on page/template load, circular crest loader ring with % during
 * generate/save/share/template switch, Page 1 ↔ T&C flip preview, total
 * count-up, discount pulse (CSS), hover-lift template cards (CSS).
 * All transform/opacity, prefers-reduced-motion respected in globals.css,
 * no hover-only traps on touch.
 */

const reduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Gold progress bar that sweeps on mount / whenever `signal` changes. */
export function GoldProgressBar({ signal }: { signal?: string | number }) {
  const [run, setRun] = useState(0);
  useEffect(() => { setRun((r) => r + 1); }, [signal]);
  return (
    <div aria-hidden className="no-print gold-progress" key={run}>
      <span />
    </div>
  );
}

/** Circular crest loader ring with live % — shown while busy. */
export function CrestLoader({ active, label }: { active: boolean; label: string }) {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    if (!active) { setPct(0); return; }
    if (reduced()) { setPct(100); return; }
    setPct(4);
    const t = setInterval(() => {
      setPct((p) => (p >= 92 ? p : p + Math.max(1, Math.round((92 - p) / 9))));
    }, 110);
    return () => clearInterval(t);
  }, [active]);
  if (!active) return null;
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="no-print crest-loader" role="status" aria-label={label}>
      <div className="crest-loader-card">
        <div style={{ position: "relative", width: 88, height: 88 }}>
          <svg width="88" height="88" viewBox="0 0 88 88" style={{ transform: "rotate(-90deg)" }}>
            <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(184,145,47,.22)" strokeWidth="4" />
            <circle cx="44" cy="44" r={r} fill="none" stroke="#b8912f" strokeWidth="4"
              strokeLinecap="round" strokeDasharray={c}
              strokeDashoffset={c - (c * pct) / 100}
              style={{ transition: "stroke-dashoffset .12s linear" }} />
          </svg>
          <Image src={LAWFIC.logoUrl} alt="" width={52} height={52}
            style={{
              position: "absolute", left: "50%", top: "50%",
              transform: "translate(-50%,-50%)", borderRadius: "50%", objectFit: "cover",
            }} />
        </div>
        <p className="tnum" style={{ margin: "8px 0 0", fontWeight: 700, fontSize: 17 }}>{pct}%</p>
        <p className="muted" style={{ margin: "2px 0 0", fontSize: 12.5 }}>{label}</p>
      </div>
    </div>
  );
}

/** Money total that counts up/down to its new value. */
export function AnimatedMoney({ paise }: { paise: number }) {
  const [shown, setShown] = useState(paise);
  const from = useRef(paise);
  useEffect(() => {
    if (reduced() || from.current === paise) { from.current = paise; setShown(paise); return; }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 450);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(start + (paise - start) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = paise;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = paise; };
  }, [paise]);
  return <span className="tnum">{inr(shown)}</span>;
}

/**
 * Page 1 / Terms flip preview: toggle flips between the two A4 pages with
 * a page-turn animation; "Both" shows the full stacked document (print
 * always prints both — flip classes are screen-only via .no-print hiding
 * in print CSS reset).
 */
export function PageFlipPreview({
  children, hasTerms, signal,
}: {
  children: React.ReactNode; hasTerms: boolean; signal?: string;
}) {
  const [page, setPage] = useState<"both" | 1 | 2>("both");
  const [flip, setFlip] = useState(0);
  useEffect(() => { setFlip((f) => f + 1); }, [signal]);
  const choose = (p: "both" | 1 | 2) => { setPage(p); setFlip((f) => f + 1); };
  return (
    <div>
      <GoldProgressBar signal={`${signal ?? ""}-${flip}`} />
      {hasTerms ? (
        <div className="no-print flex gap-1.5 mb-2" role="tablist" aria-label="Document page">
          {([["both", "Both pages"], [1, "Page 1"], [2, "Terms · Page 2"]] as const).map(([p, label]) => (
            <button key={String(p)} type="button" role="tab" aria-selected={page === p}
              className={`btn btn-sm ${page === p ? "btn-primary" : "btn-ghost"}`}
              onClick={() => choose(p)}>
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <div key={flip} className={`page-flip preview-page-${page}`}>{children}</div>
    </div>
  );
}
