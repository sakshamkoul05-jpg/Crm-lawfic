"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { asTemplate, type InvoiceTemplate } from "@/lib/invoice-templates";
import type { Customer, Invoice } from "@/lib/types";
import { invoiceActions } from "./actions-client";
import { InvoiceDocument } from "./invoice-document";
import { ShareSheet } from "./share-sheet";
import { TemplateGallery } from "./template-gallery";
import { CrestLoader, PageFlipPreview } from "./invoice-micro";
import { isPremiumTemplate } from "@/lib/invoice-templates";
import { fitPrintPages } from "./print-fit";

/**
 * Print view chrome: template gallery switcher (persists the choice),
 * share sheet, print/PDF. The document below is the exact client artefact.
 */
export function InvoicePrintTools({
  invoice, customer, initialTemplate,
}: {
  invoice: Invoice;
  customer: Pick<Customer, "name" | "brand" | "phone" | "email" | "whatsapp"> | null;
  initialTemplate: InvoiceTemplate;
}) {
  const router = useRouter();
  const [template, setTemplate] = useState<InvoiceTemplate>(initialTemplate);
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const customerName = customer?.name ?? invoice.customer?.name ?? "Customer";

  const choose = (t: InvoiceTemplate) => {
    setTemplate(t);
    setNote(null);
    start(async () => {
      const r = await invoiceActions.setTemplate(invoice.id, t);
      if (!r.ok) setNote(`Previewing ${t} — saving this choice needs migration 0006 (run 0004–0006 in order).`);
      else router.refresh();
    });
  };

  return (
    <div className="mx-auto max-w-[860px]">
      <div className="no-print flex flex-wrap items-center gap-2 mb-4">
        <Link href="/invoices" className="btn btn-ghost btn-sm">← All invoices</Link>
        <span className="flex-1" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSharing(true)}>
          ↗ Share
        </button>
        <button type="button" className="btn btn-sm" onClick={() => { fitPrintPages(); window.print(); }}>
          Print / save PDF
        </button>
      </div>

      <section className="no-print card px-4 py-4 mb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="text-[14.5px]">Template</h2>
          <p className="muted text-[12.5px]">Tap a template — the document below updates live and the choice is saved.</p>
        </div>
        <TemplateGallery
          value={template} onChange={choose} invoice={invoice}
          customer={customer} compact
        />
        {note ? <p className="faint text-[12px] mt-2">{note}</p> : null}
      </section>

      <CrestLoader active={pending} label="Applying template…" />
      <PageFlipPreview hasTerms={isPremiumTemplate(template) && invoice.include_terms !== false} signal={template}>
        <InvoiceDocument inv={invoice} customer={customer} template={template} />
      </PageFlipPreview>

      {sharing ? (
        <ShareSheet
          invoice={invoice} customerName={customerName}
          customerPhone={customer?.whatsapp ?? customer?.phone ?? null}
          customerEmail={customer?.email ?? null}
          template={asTemplate(template)}
          onClose={() => setSharing(false)}
        />
      ) : null}
    </div>
  );
}
