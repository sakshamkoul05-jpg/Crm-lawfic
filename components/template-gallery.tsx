"use client";

import { useState } from "react";
import {
  INVOICE_TEMPLATES, TEMPLATE_META, type InvoiceTemplate,
} from "@/lib/invoice-templates";
import type { Customer, Invoice } from "@/lib/types";
import { InvoiceDocument, sampleInvoice } from "./invoice-document";
import { CrestLoader, GoldProgressBar, PageFlipPreview } from "./invoice-micro";
import { isPremiumTemplate } from "@/lib/invoice-templates";

/**
 * Zoho-style template gallery: real scaled previews of the actual document
 * (not stock thumbnails), tap to preview large, one clearly marked choice.
 * Used in Generate invoice, Edit, and the print view switcher.
 */
export function TemplateGallery({
  value, onChange, invoice, customer, compact,
}: {
  value: InvoiceTemplate;
  onChange: (t: InvoiceTemplate) => void;
  /** Real invoice to preview with; falls back to a labelled sample. */
  invoice?: Invoice | null;
  customer?: Pick<Customer, "name" | "brand" | "phone" | "email"> | null;
  compact?: boolean;
}) {
  const [preview, setPreview] = useState<InvoiceTemplate>(value);
  const [switching, setSwitching] = useState(false);
  const docFor = (t: InvoiceTemplate) => invoice ?? sampleInvoice(t);
  const custFor = customer ?? { name: "Savitri Electricals", brand: null, phone: "9625831090", email: "naushadshaikh71429@gmail.com" };

  return (
    <div>
      <GoldProgressBar signal={preview} />
      <CrestLoader active={switching} label={`Applying ${TEMPLATE_META[preview].name}…`} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" role="radiogroup" aria-label="Invoice template">
        {INVOICE_TEMPLATES.map((t) => {
          const selected = value === t;
          return (
            <button
              key={t} type="button" role="radio" aria-checked={selected}
              onClick={() => { setPreview(t); setSwitching(true); onChange(t); setTimeout(() => setSwitching(false), 650); }}
              onMouseEnter={() => setPreview(t)}
              className="card template-card text-left overflow-hidden"
              style={{
                padding: 0, cursor: "pointer",
                outline: selected ? "2px solid var(--brass)" : "1px solid transparent",
                outlineOffset: 2,
              }}
            >
              {/* Scaled live preview of the real document */}
              <div aria-hidden style={{ height: compact ? 118 : 148, overflow: "hidden", position: "relative", background: "#f7f2e4" }}>
                <div style={{ transform: "scale(.34)", transformOrigin: "top left", width: 820, pointerEvents: "none" }}>
                  <InvoiceDocument inv={docFor(t)} customer={custFor} template={t} />
                </div>
                {selected ? (
                  <span className="badge" style={{ position: "absolute", top: 8, right: 8, background: "var(--brass)", color: "#fff" }}>
                    Selected
                  </span>
                ) : null}
              </div>
              <div className="px-3.5 py-2.5">
                <p className="font-semibold text-[13.5px]">{TEMPLATE_META[t].name}</p>
                <p className="muted text-[12px] leading-snug">{TEMPLATE_META[t].tagline}</p>
                <p className="faint text-[11.5px] mt-0.5">{TEMPLATE_META[t].bestFor}</p>
              </div>
            </button>
          );
        })}
      </div>

      {!compact ? (
        <div className="mt-4">
          <p className="stat-label mb-2">
            Preview — {TEMPLATE_META[preview].name}{invoice ? "" : " (sample data)"}
          </p>
          <div style={{ maxHeight: 460, overflowY: "auto", borderRadius: 14 }} className="scroll-thin">
            <PageFlipPreview hasTerms={isPremiumTemplate(preview)} signal={preview}>
              <InvoiceDocument inv={docFor(preview)} customer={custFor} template={preview} />
            </PageFlipPreview>
          </div>
        </div>
      ) : null}
    </div>
  );
}
