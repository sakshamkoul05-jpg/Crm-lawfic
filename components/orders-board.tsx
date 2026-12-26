"use client";

import { useMemo, useState } from "react";
import { canDelete, canEditRecord, isLockedForStaff, isManagerOrAdmin } from "@/lib/permissions";
import { inr, type Customer, type Order, type Profile, type Service } from "@/lib/types";
import { orderActions, setMoney } from "./actions-client";
import { fmtDate, rupeesInput, titleCase } from "./format";
import { EmptyState, StatusBadge } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

const STATUSES = ["received", "docs_pending", "in_progress", "filed", "delivered", "cancelled"] as const;

export function OrdersBoard({
  orders, customers, services, team, profile,
}: {
  orders: Order[]; customers: Customer[]; services: Service[];
  team: Pick<Profile, "id" | "full_name" | "email">[]; profile: Profile;
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);
  const manager = isManagerOrAdmin(profile);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return orders.filter((o) =>
      (status === "all" || o.status === status) &&
      (!n || `${o.service_name} ${o.customer?.name ?? ""}`.toLowerCase().includes(n)));
  }, [orders, q, status]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 260 }} placeholder="Search service or customer…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
        </select>
        <span className="muted text-[12.5px] tnum">{rows.length} of {orders.length}</span>
        <span className="flex-1" />
        <button type="button" className="btn" onClick={() => setAdding(true)} disabled={customers.length === 0}>+ New order</button>
      </div>
      {customers.length === 0 ? <p className="field-error mb-3">Add a customer first — orders belong to a customer.</p> : null}

      {orders.length === 0 ? (
        <EmptyState title="No orders yet" sub="Orders track delivery work — received, documents pending, filed, delivered — with deadlines and approval."
          action={customers.length ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ New order</button> : undefined} />
      ) : rows.length === 0 ? (
        <EmptyState title="No orders match" sub="Try clearing the search or status filter." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 920 }}>
            <thead><tr><th>Service</th><th>Customer</th><th>Status</th><th>Approval</th><th>Deadline</th><th>Assigned</th><th className="text-right">Amount</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {rows.map((o) => {
                const editable = canEditRecord(profile, o);
                const locked = !manager && isLockedForStaff(o.approval_status);
                const overdue = o.deadline && new Date(o.deadline).getTime() < Date.now() && o.status !== "delivered" && o.status !== "cancelled";
                return (
                  <tr key={o.id} className={locked ? "row-locked" : undefined}>
                    <td className="font-medium">{o.service_name}{locked ? <span className="ml-1.5" title="Locked after submission">🔒</span> : null}
                      {o.approval_comment ? <span className="block text-[12px] max-w-[220px] truncate" style={{ color: "var(--warn)" }} title={o.approval_comment}>“{o.approval_comment}”</span> : null}
                    </td>
                    <td>{o.customer?.name ?? customers.find((c) => c.id === o.customer_id)?.name ?? "—"}</td>
                    <td><StatusBadge value={o.status} /></td>
                    <td><StatusBadge value={o.approval_status} /></td>
                    <td className="whitespace-nowrap" style={overdue ? { color: "var(--bad)", fontWeight: 600 } : undefined}>
                      {fmtDate(o.deadline)}{overdue ? " · overdue" : ""}
                    </td>
                    <td>{team.find((t) => t.id === o.assigned_to)?.full_name ?? (o.assigned_to === profile.id ? profile.full_name : "—")}</td>
                    <td className="tnum text-right font-medium whitespace-nowrap">{o.amount_paise ? inr(o.amount_paise) : "—"}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5 justify-end">
                        {editable ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(o)}>Edit</button> : null}
                        {editable && o.approval_status !== "submitted" && o.approval_status !== "approved" ? (
                          <ActionButton label="Submit" run={() => orderActions.submit(o.id)} />
                        ) : null}
                        {canDelete(profile, "order") ? (
                          <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => orderActions.delete(o.id)}
                            confirm={{ title: "Delete this order?", body: `“${o.service_name}” will be permanently deleted.` }} />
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

      {adding ? <OrderForm title="New order" customers={customers} services={services} team={team} manager={manager} onClose={() => setAdding(false)} action={orderActions.create} /> : null}
      {editing ? <OrderForm title={`Edit — ${editing.service_name}`} order={editing} customers={customers} services={services} team={team} manager={manager} onClose={() => setEditing(null)} action={orderActions.update} /> : null}
    </>
  );
}

function OrderForm({
  title, order, customers, services, team, manager, onClose, action,
}: {
  title: string; order?: Order; customers: Customer[]; services: Service[];
  team: Pick<Profile, "id" | "full_name" | "email">[]; manager: boolean;
  onClose: () => void; action: (fd: FormData) => Promise<import("@/lib/types").ActionResult>;
}) {
  const [serviceId, setServiceId] = useState(order?.service_id ?? "");
  const [serviceName, setServiceName] = useState(order?.service_name ?? "");
  return (
    <Modal title={title} onClose={onClose} wide>
      <ActionForm
        action={(fd) => {
          if (order) fd.set("id", order.id);
          setMoney(fd, ["amount"], "amount_paise", String(fd.get("amount") ?? ""));
          return action(fd);
        }}
        onSuccess={onClose}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Customer *</label>
            <select name="customer_id" required className="select" defaultValue={order?.customer_id ?? ""}>
              <option value="" disabled>Choose customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.brand ? ` · ${c.brand}` : ""}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Service from catalogue</label>
            <select name="service_id" className="select" value={serviceId}
              onChange={(e) => {
                setServiceId(e.target.value);
                const s = services.find((x) => x.id === e.target.value);
                if (s) setServiceName(s.name);
              }}>
              <option value="">Custom / other</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div><label className="label">Service name *</label><input name="service_name" required className="input" value={serviceName} onChange={(e) => setServiceName(e.target.value)} /></div>
          <div>
            <label className="label">Status</label>
            <select name="status" className="select" defaultValue={order?.status ?? "received"}>
              {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
          </div>
          {manager ? (
            <div>
              <label className="label">Assigned to</label>
              <select name="assigned_to" className="select" defaultValue={order?.assigned_to ?? ""}>
                <option value="">Unassigned</option>
                {team.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
              </select>
            </div>
          ) : null}
          <div><label className="label">Deadline</label><input name="deadline" type="datetime-local" className="input" defaultValue={order?.deadline ? order.deadline.slice(0, 16) : ""} /></div>
          <div><label className="label">Amount (₹)</label><input name="amount" type="number" min="0" step="0.01" className="input tnum" defaultValue={order ? rupeesInput(order.amount_paise) : ""} /></div>
          <div className="sm:col-span-2"><label className="label">Notes</label><textarea name="notes" rows={3} className="input" defaultValue={order?.notes ?? ""} /></div>
        </div>
        <SubmitRow label={order ? "Save order" : "Create order"} onCancel={onClose} />
      </ActionForm>
    </Modal>
  );
}
