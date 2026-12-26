"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { canDelete, isManagerOrAdmin } from "@/lib/permissions";
import type { Customer, Profile } from "@/lib/types";
import { customerActions } from "./actions-client";
import { fmtDate } from "./format";
import { EmptyState } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

export function CustomersBoard({
  customers, team, profile, selectedId,
}: {
  customers: Customer[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
  profile: Profile; selectedId?: string;
}) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const manager = isManagerOrAdmin(profile);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return customers.filter((c) => !n || `${c.name} ${c.brand ?? ""} ${c.phone ?? ""} ${c.email ?? ""}`.toLowerCase().includes(n));
  }, [customers, q]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search name, brand, phone, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted text-[12.5px] tnum">{rows.length} of {customers.length}</span>
        <span className="flex-1" />
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add customer</button>
      </div>

      {customers.length === 0 ? (
        <EmptyState title="No customers yet" sub="Customers link leads, quotations, invoices and orders together. Add the first one."
          action={<button type="button" className="btn" onClick={() => setAdding(true)}>+ Add customer</button>} />
      ) : rows.length === 0 ? (
        <EmptyState title="No customers match" sub="Try a different search." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 860 }}>
            <thead><tr><th>Customer</th><th>Contact</th><th>Assigned</th><th>Since</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} style={c.id === selectedId ? { background: "rgba(165,121,46,.08)" } : undefined}>
                  <td>
                    <Link href={`/customers?customer=${c.id}`} className="font-medium hover:underline underline-offset-4">{c.name}</Link>
                    {c.brand ? <span className="block text-[12px] muted">{c.brand}</span> : null}
                    {c.notes ? <span className="block text-[12px] muted max-w-[300px] truncate" title={c.notes}>{c.notes}</span> : null}
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="block tnum">{c.phone ?? "—"}</span>
                    <span className="block text-[12px] muted">{c.whatsapp ? `WhatsApp ${c.whatsapp}` : c.email ?? ""}</span>
                  </td>
                  <td>{team.find((t) => t.id === c.assigned_to)?.full_name ?? (c.assigned_to === profile.id ? profile.full_name : "—")}</td>
                  <td className="whitespace-nowrap muted">{fmtDate(c.created_at)}</td>
                  <td>
                    <div className="flex gap-1.5 justify-end">
                      <Link href={`/customers?customer=${c.id}`} className="btn btn-quiet btn-sm">History</Link>
                      <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(c)}>Edit</button>
                      {canDelete(profile, "customer") ? (
                        <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => customerActions.delete(c.id)}
                          confirm={{ title: "Delete this customer?", body: `“${c.name}” will be permanently deleted. Linked records may block this.` }} />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding ? <CustomerForm title="Add customer" team={team} manager={manager} onClose={() => setAdding(false)} action={customerActions.create} /> : null}
      {editing ? <CustomerForm title={`Edit — ${editing.name}`} customer={editing} team={team} manager={manager} onClose={() => setEditing(null)} action={customerActions.update} /> : null}
    </>
  );
}

function CustomerForm({
  title, customer, team, manager, onClose, action,
}: {
  title: string; customer?: Customer; team: Pick<Profile, "id" | "full_name" | "email">[];
  manager: boolean; onClose: () => void;
  action: (fd: FormData) => Promise<import("@/lib/types").ActionResult>;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <ActionForm action={(fd) => { if (customer) fd.set("id", customer.id); return action(fd); }} onSuccess={onClose}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Name *</label><input name="name" required className="input" defaultValue={customer?.name ?? ""} /></div>
          <div><label className="label">Brand / company</label><input name="brand" className="input" defaultValue={customer?.brand ?? ""} /></div>
          <div><label className="label">Phone</label><input name="phone" className="input" defaultValue={customer?.phone ?? ""} /></div>
          <div><label className="label">WhatsApp</label><input name="whatsapp" className="input" defaultValue={customer?.whatsapp ?? ""} /></div>
          <div><label className="label">Email</label><input name="email" type="email" className="input" defaultValue={customer?.email ?? ""} /></div>
          {manager ? (
            <div>
              <label className="label">Assigned to</label>
              <select name="assigned_to" className="select" defaultValue={customer?.assigned_to ?? ""}>
                <option value="">Unassigned</option>
                {team.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
              </select>
            </div>
          ) : null}
          <div className="sm:col-span-2"><label className="label">Notes</label><textarea name="notes" rows={3} className="input" defaultValue={customer?.notes ?? ""} /></div>
        </div>
        <SubmitRow label={customer ? "Save customer" : "Add customer"} onCancel={onClose} />
      </ActionForm>
    </Modal>
  );
}
