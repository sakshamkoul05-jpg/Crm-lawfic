import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtDate, titleCase } from "@/components/format";
import { PrintButton } from "@/components/print-button";
import { fetchCustomers, fetchInvoices } from "@/components/server-data";
import { StatusBadge } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { paymentSplit } from "@/lib/permissions";
import { inr } from "@/lib/types";

export const metadata = { title: "Invoice" };

export default async function InvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await requireSection("invoices");
  const { id } = await params;
  const [invoices, customers] = await Promise.all([fetchInvoices(profile), fetchCustomers(profile)]);
  const inv = invoices.find((i) => i.id === id);
  if (!inv) notFound();
  const customer = customers.find((c) => c.id === inv.customer_id);
  const split = paymentSplit(inv.total_paise);
  const balance = inv.total_paise - inv.amount_paid_paise;

  return (
    <div className="mx-auto max-w-[820px]">
      <div className="no-print flex items-center justify-between mb-4">
        <Link href="/invoices" className="btn btn-ghost btn-sm">← All invoices</Link>
        <PrintButton />
      </div>

      <article className="card print-card px-6 py-7 sm:px-10 sm:py-9" style={{ background: "#fff" }}>
        <header className="flex flex-wrap items-start justify-between gap-4 pb-6" style={{ borderBottom: "2px solid var(--ink)" }}>
          <div className="flex items-center gap-3">
            <Image src="https://lawfic.pro/lawfic-logo.png" alt="LAWFIC" width={56} height={56} className="rounded-[12px] object-cover" />
            <div>
              <p className="font-semibold tracking-[0.24em] text-[16px]">LAWFIC</p>
              <p className="muted text-[12px]">Business registration & compliance services</p>
            </div>
          </div>
          <div className="text-right">
            <p className="stat-label">Tax invoice</p>
            <p className="mono font-semibold text-[16px] mt-0.5">{inv.number}</p>
            <p className="muted text-[12.5px] mt-1">Issued {fmtDate(inv.created_at)}{inv.due_date ? ` · Due ${fmtDate(inv.due_date)}` : ""}</p>
            <span className="inline-block mt-2"><StatusBadge value={inv.status} /></span>
          </div>
        </header>

        <section className="py-5">
          <p className="stat-label">Billed to</p>
          <p className="font-semibold text-[15px] mt-1">{customer?.name ?? inv.customer?.name ?? "Customer"}</p>
          {customer?.brand ? <p className="muted text-[13px]">{customer.brand}</p> : null}
          <p className="muted text-[13px]">{[customer?.phone, customer?.email].filter(Boolean).join(" · ")}</p>
        </section>

        {inv.lines && inv.lines.length > 0 ? (
          <table className="sheet" style={{ minWidth: 0 }}>
            <thead>
              <tr><th>Description</th><th className="text-right">Govt fee</th><th className="text-right">Professional</th><th className="text-right">Line total</th></tr>
            </thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={l.id ?? i}>
                  <td className="font-medium">{l.description}</td>
                  <td className="tnum text-right">{inr(l.govt_fee_paise)}</td>
                  <td className="tnum text-right">{inr(l.professional_fee_paise)}</td>
                  <td className="tnum text-right font-medium">{inr(l.govt_fee_paise + l.professional_fee_paise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted text-[13px] py-2">Line detail is summarised in the totals below.</p>
        )}

        <div className="grid gap-6 sm:grid-cols-2 mt-6">
          <div>
            <p className="stat-label">Payment schedule · 50 / 25 / 25</p>
            <dl className="mt-2 space-y-1.5 text-[13px]">
              {split.map((amount, i) => (
                <div key={i} className="flex justify-between">
                  <dt className="muted">{["Advance (50%)", "Midway (25%)", "On completion (25%)"][i]}</dt>
                  <dd className="tnum font-medium">{inr(amount)}</dd>
                </div>
              ))}
            </dl>
            {inv.notes ? <p className="muted text-[12.5px] mt-4 whitespace-pre-wrap">{inv.notes}</p> : null}
          </div>
          <dl className="space-y-1.5 text-[13.5px]">
            <div className="flex justify-between"><dt className="muted">Government fees</dt><dd className="tnum">{inr(inv.govt_total_paise)}</dd></div>
            <div className="flex justify-between"><dt className="muted">Professional fees</dt><dd className="tnum">{inr(inv.professional_total_paise)}</dd></div>
            <div className="flex justify-between"><dt className="muted">GST ({inv.gst_rate_bp / 100}% on professional)</dt><dd className="tnum">{inr(inv.gst_amount_paise)}</dd></div>
            <div className="flex justify-between pt-2 font-semibold text-[16px]" style={{ borderTop: "1px solid var(--line-strong)" }}>
              <dt>Total</dt><dd className="tnum">{inr(inv.total_paise)}</dd>
            </div>
            <div className="flex justify-between"><dt className="muted">Paid</dt><dd className="tnum" style={{ color: "var(--ok)" }}>{inr(inv.amount_paid_paise)}</dd></div>
            <div className="flex justify-between font-semibold">
              <dt>Balance due</dt>
              <dd className="tnum" style={{ color: balance > 0 ? "var(--warn)" : "var(--ok)" }}>{inr(Math.max(balance, 0))}</dd>
            </div>
            <p className="muted text-[12px] pt-1">Approval: {titleCase(inv.approval_status)}</p>
          </dl>
        </div>

        <footer className="mt-8 pt-4 flex flex-wrap justify-between gap-2 text-[12px] muted" style={{ borderTop: "1px solid var(--line)" }}>
          <span>Thank you for choosing LAWFIC.</span>
          <span className="mono">{inv.number}</span>
        </footer>
      </article>
    </div>
  );
}
