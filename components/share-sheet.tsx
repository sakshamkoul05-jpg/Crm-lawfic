"use client";

import { useEffect, useState, useTransition } from "react";
import {
  emailShareUrl, shareMessage, shareState, whatsappShareUrl,
  type InvoiceTemplate, type ShareSummary,
} from "@/lib/invoice-templates";
import type { Invoice, InvoiceShareLink } from "@/lib/types";
import { invoiceActions } from "./actions-client";
import { fmtDate } from "./format";
import { Modal } from "./ui-client";
import { CrestLoader } from "./invoice-micro";

/**
 * Stripe-grade share sheet: one secure hosted link (random token, expiry,
 * revoke, view count) plus WhatsApp / email / copy / PDF / native share.
 * Before migration 0004 runs, link creation fails gracefully and the
 * channels fall back to the authenticated print link with a clear note.
 */
export function ShareSheet({
  invoice, customerName, customerPhone, customerEmail, template, onClose,
}: {
  invoice: Invoice;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  template: InvoiceTemplate;
  onClose: () => void;
}) {
  const [links, setLinks] = useState<InvoiceShareLink[]>([]);
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const authUrl = `${origin}/invoices/${invoice.id}/print?template=${template}`;
  const activeUrl = freshUrl ?? authUrl;
  const summary: ShareSummary = {
    number: invoice.number, customerName,
    totalPaise: invoice.total_paise, paidPaise: invoice.amount_paid_paise,
    status: invoice.status, dueDate: invoice.due_date, url: activeUrl,
  };

  const refresh = () =>
    start(async () => {
      const r = await invoiceActions.listShareLinks(invoice.id);
      if (r.ok) setLinks(r.links ?? []);
    });
  useEffect(refresh, [invoice.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = () =>
    start(async () => {
      setError(null);
      const r = await invoiceActions.createShareLink(invoice.id, template);
      if (r.ok && r.url) { setFreshUrl(r.url); refresh(); }
      else setError(r.ok ? "Link created but URL missing — try again." : r.error);
    });

  const revoke = (id: string) =>
    start(async () => {
      const r = await invoiceActions.revokeShareLink(id);
      if (r.ok) { if (links.find((l) => l.id === id)) setFreshUrl(null); refresh(); }
      else setError(r.error);
    });

  const copy = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); }
    catch { setError("Copy failed — select and copy manually."); }
  };

  const nativeShare = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: `LAWFIC invoice ${invoice.number}`, text: shareMessage(summary), url: activeUrl }); }
      catch { /* user cancelled */ }
    }
  };

  const btn = "btn btn-ghost justify-start w-full";
  return (
    <>
      <CrestLoader active={pending} label="Creating secure share link…" />
      <Modal title={`Share ${invoice.number}`} sub="Secure link the client opens without login — expires automatically, revoke anytime." onClose={onClose}>
      {error ? <p className="field-error mb-3">{error}</p> : null}

      <div className="card px-4 py-3.5 mb-3" style={{ background: "rgba(255,253,248,.7)" }}>
        <p className="stat-label">Secure client link</p>
        {freshUrl ? (
          <>
            <p className="mono text-[12.5px] break-all mt-1.5">{freshUrl}</p>
            <div className="flex gap-2 mt-2.5">
              <button type="button" className="btn btn-sm" onClick={() => copy("link", freshUrl)}>
                {copied === "link" ? "Copied ✓" : "Copy link"}
              </button>
              <a className="btn btn-ghost btn-sm" href={freshUrl} target="_blank" rel="noreferrer">Open as client</a>
            </div>
          </>
        ) : (
          <button type="button" className="btn btn-sm mt-2" onClick={create} disabled={pending}>
            {pending ? "Creating…" : "Create secure link"}
          </button>
        )}
        {links.length > 0 ? (
          <ul className="divide-hair mt-3">
            {links.map((l) => {
              const state = shareState(l);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-2 py-2 text-[12.5px]">
                  <span className="badge">{state}</span>
                  <span className="muted">
                    {l.template} · expires {fmtDate(l.expires_at)} · {l.view_count} view{l.view_count === 1 ? "" : "s"}
                    {l.last_viewed_at ? ` · last ${fmtDate(l.last_viewed_at)}` : ""}
                  </span>
                  <span className="flex-1" />
                  {state === "active" ? (
                    <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => revoke(l.id)}>
                      Revoke
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {!freshUrl ? (
          <p className="faint text-[12px] mt-2">
            Until a secure link is created, WhatsApp/email below carry the staff print link (client would need a login).
          </p>
        ) : null}
      </div>

      <div className="grid gap-2">
        <a className={btn} href={whatsappShareUrl(summary, customerPhone)} target="_blank" rel="noreferrer">
          💬 WhatsApp{customerPhone ? ` to ${customerPhone}` : ""}
        </a>
        <a className={btn} href={emailShareUrl(summary, customerEmail)}>
          ✉️ Email{customerEmail ? ` to ${customerEmail}` : ""}
        </a>
        <button type="button" className={btn} onClick={() => copy("summary", shareMessage(summary))}>
          {copied === "summary" ? "Copied ✓" : "📋 Copy message + link"}
        </button>
        <a className={btn} href={`/invoices/${invoice.id}/print?template=${template}`} target="_blank" rel="noreferrer">
          🖨️ Print / save PDF ({template})
        </a>
        {typeof navigator !== "undefined" && "share" in navigator ? (
          <button type="button" className={btn} onClick={nativeShare}>↗ More sharing options…</button>
        ) : null}
      </div>
    </Modal>
    </>
  );
}