"use client";

import { useMemo, useState } from "react";
import { canDelete, isAdmin } from "@/lib/permissions";
import { inr, type Profile, type Service } from "@/lib/types";
import { serviceActions, setMoney } from "./actions-client";
import { rupeesInput } from "./format";
import { EmptyState, StatusBadge } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

export function ServicesBoard({ services, profile }: { services: Service[]; profile: Profile }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const admin = isAdmin(profile);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return services.filter((s) => !n || `${s.name} ${s.category}`.toLowerCase().includes(n));
  }, [services, q]);
  const categories = [...new Set(services.map((s) => s.category))];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search services…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted text-[12.5px] tnum">{rows.length} of {services.length}</span>
        <span className="flex-1" />
        {admin ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add service</button> : null}
      </div>
      {!admin ? <p className="muted text-[12.5px] mb-3">The catalogue is read-only for your role. Fees here prefill quotations, invoices and leads.</p> : null}

      {services.length === 0 ? (
        <EmptyState title="No services in the catalogue yet"
          sub={admin ? "Add services with their government and professional fees — they will prefill every quotation and invoice." : "Ask an admin to add services with their fees."}
          action={admin ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add service</button> : undefined} />
      ) : rows.length === 0 ? (
        <EmptyState title="No services match" sub="Try a different search." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 860 }}>
            <thead><tr><th>Service</th><th>Category</th><th className="text-right">Govt fee</th><th className="text-right">Professional</th><th>Turnaround</th><th>Status</th>{admin ? <th aria-label="Actions" /> : null}</tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className={s.is_active ? undefined : "row-locked"}>
                  <td className="font-medium">{s.name}</td>
                  <td className="muted">{s.category}</td>
                  <td className="tnum text-right">{inr(s.govt_fee_paise)}</td>
                  <td className="tnum text-right font-medium">{inr(s.professional_fee_paise)}</td>
                  <td className="muted whitespace-nowrap">{s.turnaround ?? "—"}</td>
                  <td><StatusBadge value={s.is_active ? "active" : "inactive"} /></td>
                  {admin ? (
                    <td>
                      <div className="flex gap-1.5 justify-end">
                        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(s)}>Edit</button>
                        {canDelete(profile, "service") ? (
                          <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => serviceActions.delete(s.id)}
                            confirm={{ title: "Delete this service?", body: `“${s.name}” will be removed from the catalogue. Existing documents keep their lines.` }} />
                        ) : null}
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding ? <ServiceForm title="Add service" categories={categories} onClose={() => setAdding(false)} /> : null}
      {editing ? <ServiceForm title={`Edit — ${editing.name}`} service={editing} categories={categories} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function ServiceForm({
  title, service, categories, onClose,
}: {
  title: string; service?: Service; categories: string[]; onClose: () => void;
}) {
  return (
    <Modal title={title} sub="Fees in rupees. GST is added on the professional fee at document level." onClose={onClose}>
      <ActionForm
        action={(fd) => {
          if (service) fd.set("id", service.id);
          setMoney(fd, ["govt_fee"], "govt_fee_paise", String(fd.get("govt_fee") ?? ""));
          setMoney(fd, ["professional_fee"], "professional_fee_paise", String(fd.get("professional_fee") ?? ""));
          fd.set("is_active", fd.get("is_active") === "on" ? "true" : "false");
          return serviceActions.upsert(fd);
        }}
        onSuccess={onClose}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Service name *</label>
            <input name="name" required className="input" defaultValue={service?.name ?? ""} placeholder="e.g. Private Limited incorporation" /></div>
          <div><label className="label">Category *</label>
            <input name="category" required className="input" list="service-categories" defaultValue={service?.category ?? ""} placeholder="e.g. Registration" />
            <datalist id="service-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div><label className="label">Turnaround</label>
            <input name="turnaround" className="input" defaultValue={service?.turnaround ?? ""} placeholder="e.g. 7–10 working days" /></div>
          <div><label className="label">Government fee (₹)</label>
            <input name="govt_fee" type="number" min="0" step="0.01" className="input tnum" defaultValue={service ? rupeesInput(service.govt_fee_paise) : ""} /></div>
          <div><label className="label">Professional fee (₹)</label>
            <input name="professional_fee" type="number" min="0" step="0.01" className="input tnum" defaultValue={service ? rupeesInput(service.professional_fee_paise) : ""} /></div>
          <div><label className="label">Sort order</label>
            <input name="sort_order" type="number" step="1" className="input tnum" defaultValue={service?.sort_order ?? 0} /></div>
          <label className="flex items-center gap-2.5 self-end pb-2 text-[13.5px] font-medium">
            <input name="is_active" type="checkbox" defaultChecked={service?.is_active ?? true} className="h-4 w-4" style={{ accentColor: "var(--brass)" }} />
            Active in catalogue
          </label>
        </div>
        <SubmitRow label={service ? "Save service" : "Add service"} onCancel={onClose} />
      </ActionForm>
    </Modal>
  );
}
