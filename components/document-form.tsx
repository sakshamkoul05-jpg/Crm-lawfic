"use client";

import { useMemo, useState } from "react";
import { computeTotals, paymentSplit } from "@/lib/permissions";
import { asTemplate, type InvoiceTemplate } from "@/lib/invoice-templates";
import { inr, type ActionResult, type Customer, type Folder, type Invoice, type LineItem, type Service } from "@/lib/types";
import { TemplateGallery } from "./template-gallery";
import { setMoney } from "./actions-client";
import { rupeesInput, titleCase } from "./format";
import { ActionForm, Modal, SubmitRow } from "./ui-client";

interface DraftLine {
  service_id: string; description: string; govt: string; professional: string;
}

const toDraft = (l: LineItem): DraftLine => ({
  service_id: l.service_id ?? "", description: l.description,
  govt: rupeesInput(l.govt_fee_paise), professional: rupeesInput(l.professional_fee_paise),
});

/**
 * Create/edit form for quotations and invoices: service picker + custom
 * lines, government vs professional fees, GST on the professional fee
 * only, live totals and the 50/25/25 payment split preview.
 */
export function DocumentFormModal({
  kind, title, docId, customers, services, folders, initial, onClose, action,
}: {
  kind: "quotation" | "invoice";
  title: string;
  docId?: string;
  customers: Customer[]; services: Service[]; folders?: Folder[];
  initial?: {
    customer_id: string; status: string; gst_rate_bp: number; notes: string | null;
    valid_until?: string | null; due_date?: string | null; folder_id?: string | null;
    amount_paid_paise?: number; lines?: LineItem[]; template?: string;
  };
  onClose: () => void;
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  const [lines, setLines] = useState<DraftLine[]>(
    initial?.lines?.length ? initial.lines.map(toDraft) : [{ service_id: "", description: "", govt: "", professional: "" }],
  );
  const [gstPercent, setGstPercent] = useState(String((initial?.gst_rate_bp ?? 1800) / 100));
  const [template, setTemplate] = useState<InvoiceTemplate>(asTemplate(initial?.template));
  const [customerId, setCustomerId] = useState(initial?.customer_id ?? "");

  const totals = useMemo(() => {
    const parsed = lines.map((l) => ({
      govt_fee_paise: Math.round((Number(l.govt) || 0) * 100),
      professional_fee_paise: Math.round((Number(l.professional) || 0) * 100),
    }));
    return computeTotals(parsed, Math.round((Number(gstPercent) || 0) * 100));
  }, [lines, gstPercent]);
  const split = paymentSplit(totals.total_paise);

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const statuses = kind === "quotation"
    ? ["draft", "sent", "accepted", "declined", "expired"]
    : ["draft", "saved", "issued", "part_paid", "paid", "void"];

  return (
    <Modal title={title} sub="GST applies to the professional fee only — never the government fee." onClose={onClose} wide>
      <ActionForm
        action={(fd) => {
          if (docId) fd.set("id", docId);
          fd.set("lines", JSON.stringify(lines
            .filter((l) => l.description.trim())
            .map((l) => ({
              service_id: l.service_id || null,
              description: l.description.trim(),
              govt_fee: l.govt || "0",
              professional_fee: l.professional || "0",
              govt_fee_paise: Math.round((Number(l.govt) || 0) * 100),
              professional_fee_paise: Math.round((Number(l.professional) || 0) * 100),
            }))));
          fd.set("gst_rate_percent", gstPercent || "0");
          fd.set("gst_rate_bp", String(Math.round((Number(gstPercent) || 0) * 100)));
          if (kind === "invoice") {
            setMoney(fd, ["amount_paid"], "amount_paid_paise", String(fd.get("amount_paid") ?? ""));
            fd.set("template", template);
          }
          return action(fd);
        }}
        onSuccess={onClose}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">Customer *</label>
            <select name="customer_id" required className="select" value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}>
              <option value="" disabled>Choose customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.brand ? ` · ${c.brand}` : ""}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select name="status" className="select" defaultValue={initial?.status ?? "draft"}>
              {statuses.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
          </div>
          {kind === "quotation" ? (
            <div><label className="label">Valid until</label>
              <input name="valid_until" type="date" className="input" defaultValue={initial?.valid_until?.slice(0, 10) ?? ""} /></div>
          ) : (
            <div><label className="label">Due date</label>
              <input name="due_date" type="date" className="input" defaultValue={initial?.due_date?.slice(0, 10) ?? ""} /></div>
          )}
          {kind === "invoice" && folders ? (
            <div>
              <label className="label">Folder</label>
              <select name="folder_id" className="select" defaultValue={initial?.folder_id ?? ""}>
                <option value="">No folder</option>
                {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
          ) : null}
          {kind === "invoice" ? (
            <div><label className="label">Amount paid so far (₹)</label>
              <input name="amount_paid" type="number" min="0" step="0.01" className="input tnum"
                defaultValue={initial?.amount_paid_paise ? rupeesInput(initial.amount_paid_paise) : ""} /></div>
          ) : null}
          <div><label className="label">GST on professional fee (%)</label>
            <input type="number" min="0" max="100" step="0.01" className="input tnum" value={gstPercent}
              onChange={(e) => setGstPercent(e.target.value)} /></div>
        </div>

        {/* Line editor */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-[13.5px]">Line items</h3>
            <span className="muted text-[12px]">Pick a service to prefill its fees, or type a custom line.</span>
          </div>
          <div className="mt-2 space-y-2">
            {lines.map((line, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[170px_1fr_120px_130px_32px] items-end">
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
                  {i === 0 ? <label className="label">Description *</label> : null}
                  <input className="input" placeholder="e.g. GST registration" value={line.description}
                    onChange={(e) => setLine(i, { description: e.target.value })} />
                </div>
                <div>
                  {i === 0 ? <label className="label">Govt fee (₹)</label> : null}
                  <input type="number" min="0" step="0.01" className="input tnum" value={line.govt}
                    onChange={(e) => setLine(i, { govt: e.target.value })} />
                </div>
                <div>
                  {i === 0 ? <label className="label">Professional (₹)</label> : null}
                  <input type="number" min="0" step="0.01" className="input tnum" value={line.professional}
                    onChange={(e) => setLine(i, { professional: e.target.value })} />
                </div>
                <button type="button" className="btn btn-quiet btn-sm" aria-label="Remove line" disabled={lines.length === 1}
                  onClick={() => setLines((p) => p.filter((_, idx) => idx !== i))}>✕</button>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-ghost btn-sm mt-3"
            onClick={() => setLines((p) => [...p, { service_id: "", description: "", govt: "", professional: "" }])}>
            + Add line
          </button>
        </div>

        {/* Live totals + 50/25/25 */}
        <div className="grid gap-3 sm:grid-cols-2 mt-5">
          <dl className="card px-4 py-3.5 space-y-1.5 text-[13px]" style={{ background: "rgba(255,253,248,.65)" }}>
            <div className="flex justify-between"><dt className="muted">Government fees</dt><dd className="tnum">{inr(totals.govt_total_paise)}</dd></div>
            <div className="flex justify-between"><dt className="muted">Professional fees</dt><dd className="tnum">{inr(totals.professional_total_paise)}</dd></div>
            <div className="flex justify-between"><dt className="muted">GST ({gstPercent || 0}% on professional)</dt><dd className="tnum">{inr(totals.gst_amount_paise)}</dd></div>
            <div className="flex justify-between pt-1.5 font-semibold text-[14.5px]" style={{ borderTop: "1px solid var(--line)" }}>
              <dt>Total</dt><dd className="tnum">{inr(totals.total_paise)}</dd>
            </div>
          </dl>
          <div className="card px-4 py-3.5" style={{ background: "rgba(255,253,248,.65)" }}>
            <p className="stat-label">Payment schedule · 50 / 25 / 25</p>
            <div className="grid grid-cols-3 gap-2 mt-2 text-center">
              {split.map((amount, i) => (
                <div key={i} className="rounded-[8px] py-2" style={{ background: "var(--surface-2)" }}>
                  <p className="text-[11px] muted">{["Advance 50%", "Midway 25%", "On completion 25%"][i]}</p>
                  <p className="tnum font-semibold text-[13.5px]">{inr(amount)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {kind === "invoice" ? (
          <div className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h3 className="text-[13.5px]">Invoice template</h3>
              <span className="muted text-[12px]">Live preview with your lines above — Classic is the previous lawfic.pro bill.</span>
            </div>
            <TemplateGallery
              value={template} onChange={setTemplate}
              invoice={{
                id: docId ?? "draft", number: docId ? "LF/INV/…" : "LF/INV/2027/…",
                customer_id: customerId, quotation_id: null, folder_id: null,
                created_by: "", assigned_to: null, status: "issued",
                approval_status: "draft", approval_comment: null,
                ...totals, gst_rate_bp: Math.round((Number(gstPercent) || 0) * 100),
                amount_paid_paise: initial?.amount_paid_paise ?? 0,
                due_date: initial?.due_date ?? null, notes: initial?.notes ?? null,
                template, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
                lines: lines.filter((l) => l.description.trim()).map((l) => ({
                  description: l.description,
                  govt_fee_paise: Math.round((Number(l.govt) || 0) * 100),
                  professional_fee_paise: Math.round((Number(l.professional) || 0) * 100),
                })),
              } as Invoice}
              customer={customers.find((c) => c.id === customerId) ?? null}
            />
          </div>
        ) : null}

        <div className="mt-4"><label className="label">Notes</label>
          <textarea name="notes" rows={2} className="input" defaultValue={initial?.notes ?? ""} /></div>
        <SubmitRow label={docId ? `Save ${kind}` : kind === "invoice" ? "Generate invoice" : `Create ${kind}`} onCancel={onClose} />
      </ActionForm>
    </Modal>
  );
}
