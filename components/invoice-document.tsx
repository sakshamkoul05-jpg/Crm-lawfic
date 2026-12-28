import Image from "next/image";
import { fmtDate, titleCase } from "@/components/format";
import { paymentSplit } from "@/lib/permissions";
import { LAWFIC, isPremiumTemplate, type InvoiceTemplate } from "@/lib/invoice-templates";
import { PremiumDocument } from "./crest-document";
import { inr, type Customer, type Invoice } from "@/lib/types";

/**
 * The invoice document itself, in three templates. One data shape, three
 * skins — used by the print view, the public share page and the template
 * gallery previews, so what staff preview is exactly what the client gets.
 *
 * - classic: the previous lawfic.pro bill (InvoiceDoc.tsx on the old admin):
 *   ink header band, bone type, brass labels, hairline rows, mono totals.
 * - modern: bone/glass CRM identity, balance-due hero (Mercury/QuickBooks).
 * - minimal: monochrome, whitespace-led, print-and-file.
 *
 * Company facts render only when known: legal name / GSTIN / CIN / address
 * are still unconfirmed, so they are omitted, never invented.
 */

type DocCustomer = Pick<Customer, "name" | "brand" | "phone" | "email"> | null;

const exact = { printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" } as const;

function StatusPill({ status, dark }: { status: string; dark?: boolean }) {
  const tone =
    status === "paid" ? "#2e7d4f" : status === "void" ? "#b23a2e" : status === "draft" ? "#8a8171" : "#9a6b1f";
  return (
    <span
      style={{
        ...exact,
        display: "inline-block", padding: "2px 10px", borderRadius: 999,
        fontSize: 11.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase",
        color: dark ? "#f3ead2" : tone,
        background: dark ? "rgba(243,234,210,.14)" : `${tone}1a`,
        border: `1px solid ${dark ? "rgba(243,234,210,.35)" : `${tone}55`}`,
      }}
    >
      {titleCase(status)}
    </span>
  );
}

function Lines({ inv, palette }: { inv: Invoice; palette: { head: string; row: string; muted: string; strong: string } }) {
  if (!inv.lines?.length) {
    return <p style={{ color: palette.muted, fontSize: 13, padding: "8px 0" }}>Line detail is summarised in the totals below.</p>;
  }
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
      <thead>
        <tr style={{ color: palette.head, fontSize: 11, letterSpacing: ".06em", textTransform: "uppercase" }}>
          <th style={{ textAlign: "left", padding: "0 12px 10px 0", fontWeight: 600 }}>Description</th>
          <th style={{ textAlign: "right", padding: "0 12px 10px 0", fontWeight: 600 }}>Govt fee</th>
          <th style={{ textAlign: "right", padding: "0 12px 10px 0", fontWeight: 600 }}>Professional</th>
          <th style={{ textAlign: "right", padding: "0 0 10px", fontWeight: 600 }}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {inv.lines.map((l, i) => (
          <tr key={l.id ?? i} style={{ borderTop: `1px solid ${palette.row}` }}>
            <td style={{ padding: "11px 12px 11px 0", color: palette.strong, fontWeight: 500 }}>{l.description}</td>
            <td className="tnum" style={{ padding: "11px 12px 11px 0", textAlign: "right", color: palette.muted }}>{inr(l.govt_fee_paise)}</td>
            <td className="tnum" style={{ padding: "11px 12px 11px 0", textAlign: "right", color: palette.muted }}>{inr(l.professional_fee_paise)}</td>
            <td className="tnum" style={{ padding: "11px 0", textAlign: "right", color: palette.strong, fontWeight: 600 }}>
              {inr(l.govt_fee_paise + l.professional_fee_paise)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Totals({ inv, palette }: { inv: Invoice; palette: { muted: string; strong: string; line: string; accent: string } }) {
  const balance = Math.max(inv.total_paise - inv.amount_paid_paise, 0);
  const row = (label: string, value: string, opts?: { strong?: boolean; note?: string; color?: string }) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "5px 0", borderTop: opts?.strong ? `1px solid ${palette.line}` : undefined }}>
      <dt style={{ color: opts?.strong ? palette.strong : palette.muted, fontSize: opts?.strong ? 15 : 13.5, fontWeight: opts?.strong ? 650 : 400 }}>
        {label}
        {opts?.note ? <span style={{ marginLeft: 8, fontSize: 11.5, color: palette.muted }}>{opts.note}</span> : null}
      </dt>
      <dd className="tnum" style={{ color: opts?.color ?? (opts?.strong ? palette.accent : palette.strong), fontSize: opts?.strong ? 16 : 13.5, fontWeight: opts?.strong ? 700 : 500 }}>
        {value}
      </dd>
    </div>
  );
  return (
    <dl style={{ margin: 0 }}>
      {row("Government fees", inr(inv.govt_total_paise), { note: "at cost" })}
      {row("Professional fees", inr(inv.professional_total_paise))}
      {(inv.discount_amount_paise ?? 0) > 0
        ? row(inv.discount_mode === "percent" && inv.discount_value ? `Discount (${inv.discount_value / 100}%)` : "Discount",
            `− ${inr(inv.discount_amount_paise ?? 0)}`, { color: "#8a5a12" })
        : null}
      {row(`GST @ ${inv.gst_rate_bp / 100}%`, inr(inv.gst_amount_paise), { note: "on professional fee only" })}
      {row("Total", inr(inv.total_paise), { strong: true })}
      {inv.amount_paid_paise > 0 ? row("Paid", inr(inv.amount_paid_paise), { color: "#2e7d4f" }) : null}
      {row("Balance due", inr(balance), { strong: true, color: balance > 0 ? palette.accent : "#2e7d4f" })}
    </dl>
  );
}

function Schedule({ inv, palette }: { inv: Invoice; palette: { muted: string; strong: string; chip: string } }) {
  const split = paymentSplit(inv.total_paise);
  return (
    <div>
      <p className="stat-label" style={{ color: palette.muted }}>Payment schedule · 50 / 25 / 25</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginTop: 8 }}>
        {split.map((amount, i) => (
          <div key={i} style={{ ...exact, background: palette.chip, borderRadius: 9, padding: "9px 6px", textAlign: "center" }}>
            <p style={{ fontSize: 10.5, color: palette.muted, margin: 0 }}>{["Advance 50%", "Midway 25%", "On completion 25%"][i]}</p>
            <p className="tnum" style={{ fontSize: 13.5, fontWeight: 650, color: palette.strong, margin: "2px 0 0" }}>{inr(amount)}</p>
          </div>
        ))}
      </div>
      {inv.notes ? <p style={{ color: palette.muted, fontSize: 12.5, marginTop: 14, whiteSpace: "pre-wrap" }}>{inv.notes}</p> : null}
    </div>
  );
}

const FOOTER_NOTE =
  "Government fees are passed through at cost and shown on their own line. GST, where charged, applies to the professional fee only.";

export function InvoiceDocument({
  inv, customer, template,
}: {
  inv: Invoice; customer: DocCustomer; template: InvoiceTemplate;
}) {
  const isTax = inv.gst_amount_paise > 0;
  const balance = Math.max(inv.total_paise - inv.amount_paid_paise, 0);
  const billedName = customer?.name ?? inv.customer?.name ?? "Customer";
  const contact = [customer?.phone, customer?.email].filter(Boolean).join(" · ");

  if (isPremiumTemplate(template)) {
    return <PremiumDocument inv={inv} customer={customer} template={template} />;
  }

  if (template === "classic") {
    // Previous-domain look: ink band, bone type, brass labels.
    const ink = "#171410", bone = "#f5efe0", ash = "#b8ae97", brass = "#c9a24b", line = "#e7dfca";
    return (
      <article className="print-card" style={{ ...exact, background: "#fffdf6", border: `1px solid ${line}`, borderRadius: 14, overflow: "hidden" }}>
        <header style={{ ...exact, background: ink, color: bone, padding: "26px 32px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 18 }}>
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <Image src={LAWFIC.logoUrl} alt="LAWFIC" width={58} height={58} style={{ borderRadius: 12, objectFit: "cover" }} />
              <div>
                <p style={{ margin: 0, fontSize: 25, letterSpacing: ".14em", fontWeight: 650 }}>{LAWFIC.brand}</p>
                <p style={{ margin: "4px 0 0", fontSize: 12.5, color: ash }}>
                  {LAWFIC.tagline}<br />{LAWFIC.supportEmail} · {LAWFIC.supportPhone}
                </p>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <p style={{ margin: 0, fontSize: 11.5, letterSpacing: ".14em", textTransform: "uppercase", color: brass, fontWeight: 650 }}>
                {isTax ? "Tax invoice" : "Invoice"}
              </p>
              <p className="mono tnum" style={{ margin: "6px 0 8px", fontSize: 19, fontWeight: 600 }}>{inv.number}</p>
              <StatusPill status={inv.status} dark />
            </div>
          </div>
        </header>
        <section style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", padding: "22px 32px", borderBottom: `1px solid ${line}` }}>
          <div>
            <p className="stat-label">Billed to</p>
            <p style={{ margin: "6px 0 0", fontSize: 17, fontWeight: 650, color: ink }}>{billedName}</p>
            {customer?.brand ? <p style={{ margin: "2px 0 0", fontSize: 13, color: "#6f6650" }}>{customer.brand}</p> : null}
            {contact ? <p style={{ margin: "2px 0 0", fontSize: 13, color: "#6f6650" }}>{contact}</p> : null}
          </div>
          <dl style={{ margin: 0, fontSize: 13, display: "grid", gap: 6, alignContent: "start" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><dt style={{ color: "#6f6650" }}>Issued</dt><dd className="tnum" style={{ margin: 0 }}>{fmtDate(inv.created_at)}</dd></div>
            {inv.due_date ? <div style={{ display: "flex", justifyContent: "space-between" }}><dt style={{ color: "#6f6650" }}>Due</dt><dd className="tnum" style={{ margin: 0 }}>{fmtDate(inv.due_date)}</dd></div> : null}
            <div style={{ display: "flex", justifyContent: "space-between" }}><dt style={{ color: "#6f6650" }}>Balance due</dt><dd className="tnum" style={{ margin: 0, fontWeight: 700, color: "#9a6b1f" }}>{inr(balance)}</dd></div>
          </dl>
        </section>
        <section style={{ padding: "22px 32px" }}>
          <Lines inv={inv} palette={{ head: "#8a7a4d", row: line, muted: "#6f6650", strong: ink }} />
          <div style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", marginTop: 22 }}>
            <Schedule inv={inv} palette={{ muted: "#6f6650", strong: ink, chip: "#f4ecd7" }} />
            <Totals inv={inv} palette={{ muted: "#6f6650", strong: ink, line, accent: "#9a6b1f" }} />
          </div>
        </section>
        <footer style={{ borderTop: `1px solid ${line}`, padding: "16px 32px", fontSize: 12, color: "#6f6650", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
          <span>{FOOTER_NOTE}</span>
          <span className="mono">{inv.number} · {LAWFIC.site}</span>
        </footer>
      </article>
    );
  }

  if (template === "modern") {
    const ink = "#1c1913", muted = "#756c58", line = "#e9e1cd", brass = "#9a6b1f";
    return (
      <article className="print-card" style={{ ...exact, background: "linear-gradient(160deg,#fffdf6,#faf3e0)", border: `1px solid ${line}`, borderRadius: 18, overflow: "hidden", boxShadow: "inset 0 1px 0 rgba(255,255,255,.9), 0 18px 44px rgba(120,90,30,.10)" }}>
        <header style={{ padding: "28px 32px 0", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16 }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <Image src={LAWFIC.logoUrl} alt="LAWFIC" width={48} height={48} style={{ borderRadius: 11, objectFit: "cover" }} />
            <div>
              <p style={{ margin: 0, fontWeight: 700, letterSpacing: ".2em", fontSize: 15, color: ink }}>{LAWFIC.brand}</p>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: muted }}>{LAWFIC.supportEmail} · {LAWFIC.supportPhone}</p>
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <p className="stat-label">{isTax ? "Tax invoice" : "Invoice"}</p>
            <p className="mono" style={{ margin: "3px 0 6px", fontWeight: 650, fontSize: 15, color: ink }}>{inv.number}</p>
            <StatusPill status={inv.status} />
          </div>
        </header>
        <section style={{ margin: "22px 32px 0", ...exact, background: "rgba(255,255,255,.66)", border: `1px solid ${line}`, borderRadius: 14, padding: "18px 20px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 14, alignItems: "end" }}>
          <div>
            <p className="stat-label">Balance due</p>
            <p className="tnum" style={{ margin: "4px 0 0", fontSize: 34, fontWeight: 750, letterSpacing: "-.02em", color: ink }}>{inr(balance)}</p>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: muted }}>
              of {inr(inv.total_paise)} total{inv.due_date ? ` · due ${fmtDate(inv.due_date)}` : ""}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <p className="stat-label">Billed to</p>
            <p style={{ margin: "4px 0 0", fontWeight: 650, fontSize: 15, color: ink }}>{billedName}</p>
            {contact ? <p style={{ margin: "2px 0 0", fontSize: 12.5, color: muted }}>{contact}</p> : null}
            <p style={{ margin: "2px 0 0", fontSize: 12.5, color: muted }}>Issued {fmtDate(inv.created_at)}</p>
          </div>
        </section>
        <section style={{ padding: "22px 32px" }}>
          <Lines inv={inv} palette={{ head: "#a08c55", row: line, muted, strong: ink }} />
          <div style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", marginTop: 22 }}>
            <Schedule inv={inv} palette={{ muted, strong: ink, chip: "rgba(201,162,75,.14)" }} />
            <Totals inv={inv} palette={{ muted, strong: ink, line, accent: brass }} />
          </div>
        </section>
        <footer style={{ borderTop: `1px solid ${line}`, padding: "15px 32px", fontSize: 12, color: muted, display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
          <span>Thank you for choosing LAWFIC. {FOOTER_NOTE}</span>
          <span className="mono">{inv.number}</span>
        </footer>
      </article>
    );
  }

  // minimal
  const ink = "#111", muted = "#666", line = "#e5e5e5";
  return (
    <article className="print-card" style={{ background: "#fff", border: `1px solid ${line}`, borderRadius: 6, padding: "40px 44px", color: ink }}>
      <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16 }}>
        <div>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 650, letterSpacing: ".08em" }}>{LAWFIC.brand}</p>
          <p style={{ margin: "6px 0 0", fontSize: 12.5, color: muted, lineHeight: 1.6 }}>
            {LAWFIC.tagline}<br />{LAWFIC.supportEmail} · {LAWFIC.supportPhone}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontSize: 12, letterSpacing: ".16em", textTransform: "uppercase", color: muted }}>{isTax ? "Tax invoice" : "Invoice"}</p>
          <p className="mono" style={{ margin: "6px 0", fontSize: 16, fontWeight: 600 }}>{inv.number}</p>
          <StatusPill status={inv.status} />
        </div>
      </header>
      <section style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", margin: "34px 0 8px" }}>
        <div>
          <p className="stat-label" style={{ color: muted }}>Billed to</p>
          <p style={{ margin: "6px 0 0", fontWeight: 650 }}>{billedName}</p>
          {contact ? <p style={{ margin: "2px 0 0", fontSize: 13, color: muted }}>{contact}</p> : null}
        </div>
        <dl style={{ margin: 0, fontSize: 13, display: "grid", gap: 6, alignContent: "start" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><dt style={{ color: muted }}>Issued</dt><dd className="tnum" style={{ margin: 0 }}>{fmtDate(inv.created_at)}</dd></div>
          {inv.due_date ? <div style={{ display: "flex", justifyContent: "space-between" }}><dt style={{ color: muted }}>Due</dt><dd className="tnum" style={{ margin: 0 }}>{fmtDate(inv.due_date)}</dd></div> : null}
        </dl>
      </section>
      <Lines inv={inv} palette={{ head: muted, row: line, muted, strong: ink }} />
      <div style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", marginTop: 26 }}>
        <Schedule inv={inv} palette={{ muted, strong: ink, chip: "#f5f5f5" }} />
        <Totals inv={inv} palette={{ muted, strong: ink, line, accent: ink }} />
      </div>
      <footer style={{ borderTop: `1px solid ${line}`, marginTop: 34, paddingTop: 14, fontSize: 12, color: muted, display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
        <span>{FOOTER_NOTE}</span>
        <span className="mono">{inv.number}</span>
      </footer>
    </article>
  );
}

/** Sample document for gallery previews when no real invoice exists yet.
 *  Uses Saksham's approved Savitri sample: ₹7,000 − ₹4,000 discount = ₹3,000. */
export function sampleInvoice(template: InvoiceTemplate): Invoice {
  return {
    id: "sample", number: "LAW/DEL/QUT/DEC26_9867", customer_id: "sample", quotation_id: null,
    folder_id: null, created_by: "sample", assigned_to: null, status: "issued",
    approval_status: "approved", approval_comment: null,
    govt_total_paise: 0, professional_total_paise: 700000, gst_rate_bp: 0,
    gst_amount_paise: 0, total_paise: 300000, amount_paid_paise: 0,
    due_date: null, notes: null, template,
    doc_type: "quotation", discount_mode: "flat", discount_value: 400000,
    discount_amount_paise: 400000, contact_person: "Mr. Nausad Ali",
    client_address: "17, Savitri Nagar, Malviya Nagar, New Delhi-110017",
    display_number: "LAW/DEL/QUT/DEC26_9867", doc_date: "2026-12-26",
    payment_percent: 100, payment_note: "On confirmation of the project. Starting for one month.",
    renewal_text: "After the first month, GMB profile SEO and management will be charged at a flat \u20B91,500 per month (excluding GST). The due date for each subsequent bill will be the 21st of every month.",
    include_terms: true, terms_title: null, terms_body: null,
    created_at: "2026-12-26T00:00:00Z", updated_at: "2026-12-26T00:00:00Z",
    lines: [
      {
        description: "SEO & Google Business Profile", govt_fee_paise: 0,
        professional_fee_paise: 700000, qty: 1,
        deliverables: "Keyword research\nOn-page Local SEO\nGoogle Business Profile setup\nWeekly blog posts\nSearch Console setup\nMonthly report\nJustDial profile\nSulekha profile",
      },
    ],
    customer: { id: "sample", name: "Savitri Electricals", brand: null },
  } as Invoice;
}
