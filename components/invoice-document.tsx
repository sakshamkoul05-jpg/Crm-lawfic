import { asTemplate, type InvoiceTemplate } from "@/lib/invoice-templates";
import { PremiumDocument } from "./crest-document";
import type { Customer, Invoice } from "@/lib/types";

/**
 * The invoice document itself — seven premium crest-family templates
 * (Crest default, Royal Ink, Ivory Arch, Emerald Seal, Minimal Crest,
 * Sapphire Court, Champagne Monogram). One data shape, seven skins — used
 * by the live editor preview, print view, public share page and template
 * gallery, so what staff preview is exactly what the client gets.
 *
 * The legacy classic/modern/minimal templates were removed 28 Dec 2026;
 * documents still stored with those values fall back to Crest via
 * asTemplate() — no crash, no data loss.
 */

type DocCustomer = Pick<Customer, "name" | "brand" | "phone" | "email"> | null;

export function InvoiceDocument({
  inv, customer, template,
}: {
  inv: Invoice; customer: DocCustomer; template: InvoiceTemplate;
}) {
  return <PremiumDocument inv={inv} customer={customer} template={asTemplate(template)} />;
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
