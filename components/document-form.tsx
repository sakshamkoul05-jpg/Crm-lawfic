"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { paymentSplit } from "@/lib/permissions";
import { asTemplate, INVOICE_TEMPLATES, TEMPLATE_META, type InvoiceTemplate } from "@/lib/invoice-templates";
import {
  DEFAULT_TERMS_BODY, DEFAULT_TERMS_TITLE, amountInWords, computeCrestTotals,
} from "@/lib/invoice-crest";
import { inr, type ActionResult, type Customer, type Folder, type Invoice, type LineItem, type Service } from "@/lib/types";
import { InvoiceDocument } from "./invoice-document";
import { AnimatedMoney, CrestLoader, PageFlipPreview } from "./invoice-micro";
import { isPremiumTemplate } from "@/lib/invoice-templates";
import { invoiceActions } from "./actions-client";
import { rupeesInput, titleCase } from "./format";
import { Modal } from "./ui-client";

interface DraftLine {
  service_id: string; description: string; govt: string; professional: string;
  qty: string; deliverables: string;
}

const toDraft = (l: LineItem): DraftLine => ({
  service_id: l.service_id ?? "", description: l.description,
  govt: rupeesInput(l.govt_fee_paise), professional: rupeesInput(l.professional_fee_paise),
  qty: String(l.qty ?? 1), deliverables: l.deliverables ?? "",
});
const blankLine = (): DraftLine => ({ service_id: "", description: "", govt: "", professional: "", qty: "1", deliverables: "" });
const paise = (v: string) => Math.round((Number(v) || 0) * 100);

export interface DocumentInitial {
  customer_id: string; status: string; gst_rate_bp: number; notes: string | null;
  valid_until?: string | null; due_date?: string | null; folder_id?: string | null;
  amount_paid_paise?: number; lines?: LineItem[]; template?: string;
  number?: string; doc_type?: string; discount_mode?: string; discount_value?: number;
  contact_person?: string | null; client_address?: string | null;
  display_number?: string | null; doc_date?: string | null;
  payment_percent?: number; payment_note?: string | null; renewal_text?: string | null;
  include_terms?: boolean; terms_title?: string | null; terms_body?: string | null;
}

/**
 * Live invoice/quotation editor: form left, real-time document preview
 * right — every keystroke re-renders the exact document the client gets
 * (LAWFIC Crest by default). Mobile gets Edit / Preview tabs. Existing
 * invoices autosave (debounced) as you type; new ones keep a local draft
 * and save on Generate. Explicit Save always available.
 */
export function DocumentFormModal({
  kind, title, docId, customers, services, folders, initial, onClose, action, isAdmin,
}: {
  kind: "quotation" | "invoice";
  title: string;
  docId?: string;
  customers: Customer[]; services: Service[]; folders?: Folder[];
  initial?: DocumentInitial;
  onClose: () => void;
  action: (fd: FormData) => Promise<ActionResult>;
  isAdmin?: boolean;
}) {
  const isInvoice = kind === "invoice";
  const [lines, setLines] = useState<DraftLine[]>(
    initial?.lines?.length ? initial.lines.map(toDraft) : [blankLine()],
  );
  const [gstPercent, setGstPercent] = useState(String((initial?.gst_rate_bp ?? 0) / 100));
  const [template, setTemplate] = useState<InvoiceTemplate>(asTemplate(initial?.template));
  const [customerId, setCustomerId] = useState(initial?.customer_id ?? "");
  const [status, setStatus] = useState(initial?.status ?? "draft");
  const [dateField, setDateField] = useState(
    (kind === "quotation" ? initial?.valid_until : initial?.due_date)?.slice(0, 10) ?? "",
  );
  const [folderId, setFolderId] = useState(initial?.folder_id ?? "");
  const [amountPaid, setAmountPaid] = useState(
    initial?.amount_paid_paise ? rupeesInput(initial.amount_paid_paise) : "",
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  // Crest fields
  const [docType, setDocType] = useState<"quotation" | "invoice">(
    initial?.doc_type === "quotation" ? "quotation" : "invoice",
  );
  const [discountMode, setDiscountMode] = useState<"flat" | "percent">(
    initial?.discount_mode === "percent" ? "percent" : "flat",
  );
  const [discountValue, setDiscountValue] = useState(
    initial?.discount_value
      ? String(initial.discount_mode === "percent" ? initial.discount_value / 100 : initial.discount_value / 100)
      : "",
  );
  const [contactPerson, setContactPerson] = useState(initial?.contact_person ?? "");
  const [clientAddress, setClientAddress] = useState(initial?.client_address ?? "");
  const [displayNumber, setDisplayNumber] = useState(initial?.display_number ?? "");
  const [docDate, setDocDate] = useState(initial?.doc_date?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [paymentPercent, setPaymentPercent] = useState(String(initial?.payment_percent ?? 100));
  const [paymentNote, setPaymentNote] = useState(initial?.payment_note ?? "On confirmation of the project");
  const [renewalText, setRenewalText] = useState(initial?.renewal_text ?? "");
  const [includeTerms, setIncludeTerms] = useState(initial?.include_terms !== false);
  const [termsTitle, setTermsTitle] = useState(initial?.terms_title ?? DEFAULT_TERMS_TITLE);
  const [termsBody, setTermsBody] = useState(initial?.terms_body ?? DEFAULT_TERMS_BODY);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [templateSwitching, setTemplateSwitching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<string>(docId ? "Autosave on" : "Draft kept on this device");
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false);
  const savingRef = useRef(false);

  // Admin default T&C for new documents (falls back to seeded text).
  useEffect(() => {
    if (!isInvoice || docId || initial?.terms_body) return;
    let live = true;
    invoiceActions.getDefaultTerms().then((t) => {
      if (!live) return;
      if (t.title) setTermsTitle(t.title);
      if (t.body) setTermsBody(t.body);
    }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = useMemo(() => computeCrestTotals(
    lines.map((l) => ({ govt_fee_paise: paise(l.govt), professional_fee_paise: paise(l.professional) })),
    Math.round((Number(gstPercent) || 0) * 100),
    {
      mode: discountMode,
      value: discountMode === "percent"
        ? Math.round((Number(discountValue) || 0) * 100)
        : paise(discountValue),
    },
  ), [lines, gstPercent, discountMode, discountValue]);
  const split = paymentSplit(totals.total_paise);
  const customer = customers.find((c) => c.id === customerId) ?? null;

  const previewInvoice = useMemo<Invoice>(() => ({
    id: docId ?? "draft",
    number: displayNumber.trim() || initial?.number || (docType === "quotation" ? "LAW/DEL/QUT/…" : "LF/INV/…"),
    customer_id: customerId, quotation_id: null, folder_id: folderId || null,
    created_by: "", assigned_to: null,
    status: (status === "void" ? "void" : "issued") as Invoice["status"],
    approval_status: "draft", approval_comment: null,
    govt_total_paise: totals.govt_total_paise,
    professional_total_paise: totals.professional_total_paise,
    gst_rate_bp: Math.round((Number(gstPercent) || 0) * 100),
    gst_amount_paise: totals.gst_amount_paise,
    total_paise: totals.total_paise,
    amount_paid_paise: paise(amountPaid),
    due_date: dateField || null, notes: notes || null, template,
    doc_type: docType, discount_mode: totals.discount_mode,
    discount_value: totals.discount_value, discount_amount_paise: totals.discount_amount_paise,
    contact_person: contactPerson || null, client_address: clientAddress || null,
    display_number: displayNumber || null, doc_date: docDate || null,
    payment_percent: Math.min(100, Math.max(0, Number(paymentPercent) || 0)),
    payment_note: paymentNote || null, renewal_text: renewalText || null,
    include_terms: includeTerms, terms_title: termsTitle, terms_body: termsBody,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    lines: lines.filter((l) => l.description.trim()).map((l) => ({
      description: l.description, govt_fee_paise: paise(l.govt),
      professional_fee_paise: paise(l.professional),
      qty: Number(l.qty) || 1, deliverables: l.deliverables || null,
    })),
    customer: customer ? { id: customer.id, name: customer.name, brand: customer.brand } : null,
  }), [docId, displayNumber, initial?.number, docType, customerId, folderId, status, totals,
    gstPercent, amountPaid, dateField, notes, template, contactPerson, clientAddress, docDate,
    paymentPercent, paymentNote, renewalText, includeTerms, termsTitle, termsBody, lines, customer]);

  function buildFormData(): FormData {
    const fd = new FormData();
    if (docId) fd.set("id", docId);
    fd.set("customer_id", customerId);
    fd.set("status", status);
    if (kind === "quotation") fd.set("valid_until", dateField);
    else fd.set("due_date", dateField);
    fd.set("notes", notes);
    fd.set("gst_rate_percent", gstPercent || "0");
    fd.set("gst_rate_bp", String(Math.round((Number(gstPercent) || 0) * 100)));
    fd.set("lines", JSON.stringify(lines
      .filter((l) => l.description.trim())
      .map((l) => ({
        service_id: l.service_id || null,
        description: l.description.trim(),
        govt_fee_paise: paise(l.govt),
        professional_fee_paise: paise(l.professional),
        qty: Number(l.qty) || 1,
        deliverables: l.deliverables.trim() || null,
      }))));
    if (isInvoice) {
      fd.set("folder_id", folderId);
      fd.set("amount_paid", amountPaid || "0");
      fd.set("template", template);
      fd.set("doc_type", docType);
      fd.set("discount_mode", discountMode);
      fd.set("discount_value", discountValue || "0");
      fd.set("contact_person", contactPerson);
      fd.set("client_address", clientAddress);
      fd.set("display_number", displayNumber);
      fd.set("doc_date", docDate);
      fd.set("payment_percent", paymentPercent || "100");
      fd.set("payment_note", paymentNote);
      fd.set("renewal_text", renewalText);
      fd.set("include_terms", includeTerms ? "true" : "false");
      fd.set("terms_title", termsTitle);
      fd.set("terms_body", termsBody);
    }
    return fd;
  }

  async function save(closeAfter: boolean) {
    if (savingRef.current) return;
    if (!customerId) { setError("Choose a customer first."); return; }
    if (!lines.some((l) => l.description.trim())) { setError("Add at least one line item."); return; }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await action(buildFormData());
      if (!result.ok) {
        setError(result.error);
        setSaveState("Not saved");
      } else {
        dirty.current = false;
        setSaveState(`Saved ${new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`);
        if (closeAfter) onClose();
      }
    } catch {
      setError("Save failed — check your connection and try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // Debounced autosave for existing invoices; local draft for new ones.
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => {
      if (docId && isInvoice) void save(false);
      else {
        try {
          localStorage.setItem("lawfic-invoice-draft", JSON.stringify({ lines, customerId, docType, discountMode, discountValue, termsBody }));
          setSaveState("Draft saved on this device");
        } catch { /* storage unavailable */ }
      }
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, customerId, status, gstPercent, discountMode, discountValue, contactPerson,
    clientAddress, displayNumber, docDate, paymentPercent, paymentNote, renewalText,
    includeTerms, termsTitle, termsBody, notes, template, docType]);

  const touch = () => { dirty.current = true; };
  const setLine = (i: number, patch: Partial<DraftLine>) => {
    touch();
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };
  const statuses = kind === "quotation"
    ? ["draft", "sent", "accepted", "declined", "expired"]
    : ["draft", "saved", "issued", "part_paid", "paid", "void"];

  const field = (label: string, node: React.ReactNode) => (
    <div><label className="label">{label}</label>{node}</div>
  );
  const text = (
    value: string, set: (v: string) => void, placeholder = "", type = "text",
  ) => (
    <input type={type} className="input" value={value} placeholder={placeholder}
      onChange={(e) => { touch(); set(e.target.value); }} />
  );

  const editor = (
    <div className="space-y-5">
      {isInvoice ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {field("Document type", (
            <select className="select" value={docType} onChange={(e) => { touch(); setDocType(e.target.value as "quotation" | "invoice"); }}>
              <option value="quotation">Quotation</option>
              <option value="invoice">Invoice</option>
            </select>
          ))}
          {field("Template", (
            <select className="select" value={template} onChange={(e) => { touch(); setTemplate(asTemplate(e.target.value)); setTemplateSwitching(true); setTimeout(() => setTemplateSwitching(false), 650); }}>
              {INVOICE_TEMPLATES.map((t) => <option key={t} value={t}>{TEMPLATE_META[t].name}</option>)}
            </select>
          ))}
          {field("Document date", text(docDate, setDocDate, "", "date"))}
          {field("Document number (blank = auto)", text(displayNumber, setDisplayNumber, "LAW/DEL/QUT/DEC26_9867"))}
          {field("Contact person", text(contactPerson, setContactPerson, "Mr. Nausad Ali"))}
          {field("Status", (
            <select className="select" value={status} onChange={(e) => { touch(); setStatus(e.target.value); }}>
              {statuses.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
          ))}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        {field("Customer *", (
          <select required className="select" value={customerId}
            onChange={(e) => { touch(); setCustomerId(e.target.value); }}>
            <option value="" disabled>Choose customer</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.brand ? ` · ${c.brand}` : ""}</option>)}
          </select>
        ))}
        {!isInvoice ? field("Status", (
          <select className="select" value={status} onChange={(e) => { touch(); setStatus(e.target.value); }}>
            {statuses.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
        )) : null}
        {field(kind === "quotation" ? "Valid until" : "Due date", text(dateField, setDateField, "", "date"))}
        {isInvoice && folders ? field("Folder", (
          <select className="select" value={folderId} onChange={(e) => { touch(); setFolderId(e.target.value); }}>
            <option value="">No folder</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        )) : null}
        {isInvoice ? field("Amount paid so far (₹)", text(amountPaid, setAmountPaid, "0", "number")) : null}
        {field("GST on professional fee % (0 = Excluding GST)", text(gstPercent, setGstPercent, "0", "number"))}
      </div>

      {isInvoice ? field("Client address (shown on document)", (
        <textarea rows={2} className="input" value={clientAddress}
          placeholder="17, Savitri Nagar, Malviya Nagar, New Delhi-110017"
          onChange={(e) => { touch(); setClientAddress(e.target.value); }} />
      )) : null}

      {/* Line editor */}
      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-[13.5px]">Particulars — services</h3>
          <span className="muted text-[12px]">Deliverables: one per line, shown as ◆ bullets.</span>
        </div>
        <div className="mt-2 space-y-3">
          {lines.map((line, i) => (
            <div key={i} className="card px-3.5 py-3" style={{ background: "rgba(255,253,248,.65)" }}>
              <div className="grid gap-2 sm:grid-cols-[150px_1fr_64px_110px_120px_32px] items-end">
                <div>
                  {i === 0 ? <label className="label">Service</label> : null}
                  <select className="select" value={line.service_id} aria-label="Service"
                    onChange={(e) => {
                      const s = services.find((x) => x.id === e.target.value);
                      setLine(i, s
                        ? { service_id: s.id, description: s.name, govt: rupeesInput(s.govt_fee_paise), professional: rupeesInput(s.professional_fee_paise) }
                        : { service_id: "" });
                    }}>
                    <option value="">Custom line</option>
                    {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  {i === 0 ? <label className="label">Service name *</label> : null}
                  <input className="input" placeholder="SEO & Google Business Profile" value={line.description}
                    onChange={(e) => setLine(i, { description: e.target.value })} />
                </div>
                <div>
                  {i === 0 ? <label className="label">Qty</label> : null}
                  <input type="number" min="0" step="any" className="input tnum" value={line.qty}
                    onChange={(e) => setLine(i, { qty: e.target.value })} />
                </div>
                <div>
                  {i === 0 ? <label className="label">Govt fee (₹)</label> : null}
                  <input type="number" min="0" step="0.01" className="input tnum" value={line.govt}
                    onChange={(e) => setLine(i, { govt: e.target.value })} />
                </div>
                <div>
                  {i === 0 ? <label className="label">Rate / Professional (₹)</label> : null}
                  <input type="number" min="0" step="0.01" className="input tnum" value={line.professional}
                    onChange={(e) => setLine(i, { professional: e.target.value })} />
                </div>
                <button type="button" className="btn btn-quiet btn-sm" aria-label="Remove line" disabled={lines.length === 1}
                  onClick={() => { touch(); setLines((p) => p.filter((_, idx) => idx !== i)); }}>✕</button>
              </div>
              <textarea rows={3} className="input mt-2" value={line.deliverables}
                placeholder={"Deliverables, one per line:\nKeyword research\nOn-page Local SEO\nGoogle Business Profile setup"}
                onChange={(e) => setLine(i, { deliverables: e.target.value })} />
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm mt-3"
          onClick={() => { touch(); setLines((p) => [...p, blankLine()]); }}>
          + Add service
        </button>
      </div>

      {/* Discount + totals */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card px-4 py-3.5" style={{ background: "rgba(255,253,248,.65)" }}>
          <p className="stat-label">Discount on whole service</p>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <select className="select" value={discountMode} aria-label="Discount type"
              onChange={(e) => { touch(); setDiscountMode(e.target.value as "flat" | "percent"); }}>
              <option value="flat">Flat amount (₹)</option>
              <option value="percent">Percent (%)</option>
            </select>
            <input type="number" min="0" step="any" className="input tnum" value={discountValue}
              placeholder={discountMode === "percent" ? "10" : "4000"}
              onChange={(e) => { touch(); setDiscountValue(e.target.value); }} />
          </div>
          <p className="muted text-[12px] mt-2">
            {totals.discount_amount_paise > 0
              ? `Saves ${inr(totals.discount_amount_paise)} — capped at the subtotal, GST adjusts automatically.`
              : "Applies to the full subtotal. GST is charged only on what the client actually pays."}
          </p>
          <p className="stat-label mt-4">Payment schedule · 50 / 25 / 25</p>
          <div className="grid grid-cols-3 gap-2 mt-2 text-center">
            {split.map((amount, i) => (
              <div key={i} className="rounded-[8px] py-2" style={{ background: "var(--surface-2)" }}>
                <p className="text-[11px] muted">{["Advance 50%", "Midway 25%", "On completion 25%"][i]}</p>
                <p className="tnum font-semibold text-[13.5px]">{inr(amount)}</p>
              </div>
            ))}
          </div>
        </div>
        <dl className="card px-4 py-3.5 space-y-1.5 text-[13px]" style={{ background: "rgba(255,253,248,.65)" }}>
          <div className="flex justify-between"><dt className="muted">Sub total</dt><dd className="tnum">{inr(totals.subtotal_paise)}</dd></div>
          {totals.discount_amount_paise > 0 ? (
            <div className="flex justify-between discount-pulse" key={totals.discount_amount_paise} style={{ color: "#8a5a12", borderRadius: 6 }}>
              <dt>Discount{discountMode === "percent" ? ` (${discountValue || 0}%)` : ""}</dt>
              <dd className="tnum">− {inr(totals.discount_amount_paise)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between"><dt className="muted">GST ({gstPercent || 0}% on professional)</dt><dd className="tnum">{inr(totals.gst_amount_paise)}</dd></div>
          <div className="flex justify-between pt-1.5 font-semibold text-[15px]" style={{ borderTop: "1px solid var(--line)" }}>
            <dt>Total</dt><dd><AnimatedMoney paise={totals.total_paise} /></dd>
          </div>
          <p className="muted text-[12px] italic">{amountInWords(totals.total_paise)}</p>
        </dl>
      </div>

      {isInvoice ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("Payment terms — advance %", text(paymentPercent, setPaymentPercent, "100", "number"))}
            {field("Payment note", text(paymentNote, setPaymentNote, "On confirmation of the project"))}
          </div>
          {field("Renewal text (dashed gold box — blank hides it)", (
            <textarea rows={3} className="input" value={renewalText}
              placeholder="After the first month, GMB profile SEO and management will be charged at a flat ₹1,500 per month (excluding GST). The due date for each subsequent bill will be the 21st of every month."
              onChange={(e) => { touch(); setRenewalText(e.target.value); }} />
          ))}

          {/* Page 2 terms */}
          <div className="card px-4 py-3.5" style={{ background: "rgba(255,253,248,.65)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13.5px]">Page 2 — Terms &amp; Conditions</h3>
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={includeTerms}
                  onChange={(e) => { touch(); setIncludeTerms(e.target.checked); }} />
                Include page 2
              </label>
            </div>
            {includeTerms ? (
              <div className="mt-3 space-y-3">
                {field("Terms title", text(termsTitle, setTermsTitle))}
                {field("Terms text — ## for headings, - for bullets", (
                  <textarea rows={12} className="input" value={termsBody}
                    onChange={(e) => { touch(); setTermsBody(e.target.value); }} />
                ))}
                {isAdmin ? (
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={async () => {
                      const r = await invoiceActions.saveDefaultTerms(termsTitle, termsBody);
                      setSaveState(r.ok ? "Saved as default T&C for all new documents" : r.error);
                    }}>
                    Save as default T&amp;C (admin)
                  </button>
                ) : (
                  <p className="muted text-[12px]">Edits here apply to this document only. An admin can save the default for everyone.</p>
                )}
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {field("Notes", (
        <textarea rows={2} className="input" value={notes}
          onChange={(e) => { touch(); setNotes(e.target.value); }} />
      ))}
    </div>
  );

  const preview = (
    <div className="scroll-thin" style={{ maxHeight: "calc(100vh - 240px)", overflowY: "auto", borderRadius: 12 }}>
      <PageFlipPreview hasTerms={isPremiumTemplate(template) && includeTerms} signal={template}>
        <InvoiceDocument inv={previewInvoice} customer={customer} template={template} />
      </PageFlipPreview>
    </div>
  );

  return (
    <Modal
      title={title}
      sub={isInvoice
        ? "Live editor — preview updates as you type. 10 templates: Crest + 6 premium designs, each with Terms page 2."
        : "GST applies to the professional fee only — never the government fee."}
      onClose={onClose} xl={isInvoice} wide={!isInvoice}
    >
      <CrestLoader active={saving || templateSwitching}
        label={saving ? (docId ? "Saving document…" : "Generating invoice…") : `Applying ${TEMPLATE_META[template].name}…`} />
      {isInvoice ? (
        <div className="flex gap-2 mb-4 lg:hidden" role="tablist" aria-label="Editor view">
          {(["edit", "preview"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t}
              className={`btn btn-sm ${tab === t ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setTab(t)}>
              {t === "edit" ? "✎ Edit" : "◉ Preview"}
            </button>
          ))}
        </div>
      ) : null}

      {isInvoice ? (
        <div className="grid gap-5 lg:grid-cols-2 items-start">
          <div className={tab === "preview" ? "hidden lg:block" : ""}>{editor}</div>
          <div className={tab === "edit" ? "hidden lg:block" : ""} style={{ position: "sticky", top: 0 }}>
            <p className="stat-label mb-2">Live preview — {TEMPLATE_META[template].name}{includeTerms ? " · 2 pages" : ""}</p>
            {preview}
          </div>
        </div>
      ) : editor}

      {error ? <p className="text-[13px] mt-4" style={{ color: "#b23a2e" }} role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
        <span className="muted text-[12.5px]">{saving ? "Saving…" : saveState}</span>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          {docId ? (
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => void save(false)}>
              Save now
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save(true)}>
            {saving ? "Saving…" : docId ? `Save ${kind}` : isInvoice ? "Generate invoice" : `Create ${kind}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
