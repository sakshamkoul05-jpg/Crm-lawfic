"use client";

import { useMemo, useState } from "react";
import { canDelete, canEditRecord, isLockedForStaff, isManagerOrAdmin } from "@/lib/permissions";
import { inr, type Customer, type Profile, type Quotation, type Service } from "@/lib/types";
import { quotationActions } from "./actions-client";
import { DocumentFormModal } from "./document-form";
import { fmtDate } from "./format";
import { EmptyState, StatusBadge } from "./ui";
import { ActionButton } from "./ui-client";

export function QuotationsBoard({
  quotations, customers, services, profile,
}: {
  quotations: Quotation[]; customers: Customer[]; services: Service[]; profile: Profile;
}) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Quotation | null>(null);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return quotations.filter((x) => !n || `${x.number} ${x.customer?.name ?? ""} ${x.status}`.toLowerCase().includes(n));
  }, [quotations, q]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search number or customer…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted text-[12.5px] tnum">{rows.length} of {quotations.length}</span>
        <span className="flex-1" />
        <button type="button" className="btn" onClick={() => setAdding(true)} disabled={customers.length === 0}>+ New quotation</button>
      </div>
      {customers.length === 0 ? (
        <p className="field-error mb-3">Add a customer first — quotations are always issued to a customer.</p>
      ) : null}

      {quotations.length === 0 ? (
        <EmptyState title="No quotations yet" sub="Create one with government + professional fees, GST and the 50/25/25 schedule. Numbers are issued automatically (LF/QT/…)."
          action={customers.length ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ New quotation</button> : undefined} />
      ) : rows.length === 0 ? (
        <EmptyState title="No quotations match" sub="Try a different search." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 920 }}>
            <thead><tr><th>Number</th><th>Customer</th><th>Status</th><th>Approval</th><th>Valid until</th><th className="text-right">Total</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {rows.map((x) => {
                const editable = canEditRecord(profile, x);
                const locked = !isManagerOrAdmin(profile) && isLockedForStaff(x.approval_status);
                return (
                  <tr key={x.id} className={locked ? "row-locked" : undefined}>
                    <td className="mono font-semibold whitespace-nowrap">{x.number}{locked ? <span className="ml-1.5" title="Locked after submission">🔒</span> : null}</td>
                    <td>{x.customer?.name ?? customers.find((c) => c.id === x.customer_id)?.name ?? "—"}
                      {x.approval_comment ? <span className="block text-[12px] max-w-[240px] truncate" style={{ color: "var(--warn)" }} title={x.approval_comment}>“{x.approval_comment}”</span> : null}
                    </td>
                    <td><StatusBadge value={x.status} /></td>
                    <td><StatusBadge value={x.approval_status} /></td>
                    <td className="whitespace-nowrap muted">{fmtDate(x.valid_until)}</td>
                    <td className="tnum text-right font-semibold whitespace-nowrap">{inr(x.total_paise)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5 justify-end">
                        {editable ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(x)}>Edit</button> : null}
                        {editable && x.approval_status !== "submitted" && x.approval_status !== "approved" ? (
                          <ActionButton label="Submit" run={() => quotationActions.submit(x.id)} />
                        ) : null}
                        <ActionButton label="Convert to invoice" className="btn btn-ghost btn-sm"
                          run={() => quotationActions.convert(x.id)}
                          confirm={{ title: "Convert to invoice?", body: `${x.number} will become a new invoice with the same lines and totals. The quotation stays on record.` }} />
                        {canDelete(profile, "quotation") ? (
                          <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => quotationActions.delete(x.id)}
                            confirm={{ title: "Delete this quotation?", body: `${x.number} will be permanently deleted.` }} />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {adding ? (
        <DocumentFormModal kind="quotation" title="New quotation" customers={customers} services={services}
          onClose={() => setAdding(false)} action={quotationActions.create} />
      ) : null}
      {editing ? (
        <DocumentFormModal kind="quotation" title={`Edit ${editing.number}`} docId={editing.id}
          customers={customers} services={services} initial={editing}
          onClose={() => setEditing(null)} action={quotationActions.update} />
      ) : null}
    </>
  );
}
