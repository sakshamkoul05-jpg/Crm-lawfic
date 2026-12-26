"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { canDelete, canEditRecord, isLockedForStaff, isManagerOrAdmin } from "@/lib/permissions";
import { inr, type Customer, type Lead, type Profile, type Service } from "@/lib/types";
import { fdFrom, leadActions, setMoney } from "./actions-client";
import { fmtDate, rupeesInput, timeLeft, titleCase } from "./format";
import { EmptyState, StatusBadge } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

const STATUSES = ["new", "contacted", "docs_pending", "in_progress", "completed", "lost"] as const;
const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
const PAYMENTS = ["unpaid", "part_paid", "paid"] as const;

function leadFd(lead: Lead, patch: Partial<Record<string, string>> = {}): FormData {
  const fd = fdFrom({
    id: lead.id, client_name: lead.client_name, phone: lead.phone, whatsapp: lead.whatsapp,
    customer_id: lead.customer_id, service_id: lead.service_id, service_name: lead.service_name,
    source: lead.source, status: lead.status, priority: lead.priority,
    assigned_to: lead.assigned_to,
    deadline: lead.deadline ? lead.deadline.slice(0, 16) : "",
    follow_up_at: lead.follow_up_at ? lead.follow_up_at.slice(0, 16) : "",
    payment_status: lead.payment_status, payout_status: lead.payout_status, notes: lead.notes,
    ...patch,
  });
  setMoney(fd, ["quote_amount"], "quote_amount_paise", patch.quote_amount ?? rupeesInput(lead.quote_amount_paise));
  setMoney(fd, ["payout", "payout_amount"], "payout_paise", patch.payout ?? rupeesInput(lead.payout_paise));
  return fd;
}

function DeadlineCell({ lead }: { lead: Lead }) {
  const [now, setNow] = useState(() => Date.now());
  // Live tick, local to this cell so the sheet doesn't re-render. Seconds
  // only display inside the last hour, so tick 1s then and 60s otherwise;
  // done/no-deadline rows never tick. Keeps big sheets cheap on phones.
  const doneEarly = lead.status === "completed" || lead.status === "lost";
  useEffect(() => {
    if (!lead.deadline || doneEarly) return;
    const ms = Math.abs(new Date(lead.deadline).getTime() - Date.now()) < 3600_000 ? 1000 : 60_000;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [lead.deadline, doneEarly]);
  if (!lead.deadline) return <span className="faint">—</span>;
  const done = lead.status === "completed" || lead.status === "lost";
  const tl = timeLeft(lead.deadline, now);
  return (
    <span className="whitespace-nowrap">
      <span className="block text-[12.5px]">{fmtDate(lead.deadline)}</span>
      {!done ? (
        <span className="tnum block text-[11.5px] font-medium"
          style={{ color: tl.tone === "bad" ? "var(--bad)" : tl.tone === "warn" ? "var(--warn)" : "var(--muted)" }}>
          {tl.label}
        </span>
      ) : null}
    </span>
  );
}

export function LeadsBoard({
  leads, customers, services, team, profile,
}: {
  leads: Lead[]; customers: Customer[]; services: Service[];
  team: Pick<Profile, "id" | "full_name" | "email" | "role">[]; profile: Profile;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [sort, setSort] = useState("deadline");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [rowError, setRowError] = useState<{ id: string; error: string } | null>(null);
  const [, start] = useTransition();
  const manager = isManagerOrAdmin(profile);
  const teamName = (id: string | null) => team.find((t) => t.id === id)?.full_name ?? (id === profile.id ? profile.full_name : "—");

  const mine = leads.filter((l) => l.assigned_to === profile.id || l.created_by === profile.id);
  const statsBase = manager ? leads : mine;
  const pending = statsBase.filter((l) => l.status !== "completed" && l.status !== "lost");
  const overdue = pending.filter((l) => l.deadline && new Date(l.deadline).getTime() < Date.now());
  const payoutPending = statsBase.filter((l) => l.payout_status !== "paid").reduce((s, l) => s + l.payout_paise, 0);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = leads.filter((l) =>
      (status === "all" || l.status === status) &&
      (priority === "all" || l.priority === priority) &&
      (!needle || `${l.client_name} ${l.service_name} ${l.phone ?? ""} ${l.source ?? ""}`.toLowerCase().includes(needle)));
    const prioRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
    return [...filtered].sort((a, b) => {
      if (sort === "payout") return b.payout_paise - a.payout_paise;
      if (sort === "newest") return b.created_at.localeCompare(a.created_at);
      if (sort === "priority") return prioRank[a.priority] - prioRank[b.priority];
      const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
      const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      return da - db;
    });
  }, [leads, q, status, priority, sort]);

  const inlineEdit = (lead: Lead, patch: Partial<Record<string, string>>) =>
    start(async () => {
      setRowError(null);
      const r = await leadActions.update(leadFd(lead, patch));
      if (r.ok) router.refresh(); else setRowError({ id: lead.id, error: r.error });
    });

  return (
    <>
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[
          { label: manager ? "Pending leads" : "My pending", value: String(pending.length) },
          { label: "Overdue", value: String(overdue.length), tone: overdue.length ? "var(--bad)" : undefined },
          { label: manager ? "Payout outstanding" : "My payout due", value: inr(payoutPending) },
        ].map((s) => (
          <div key={s.label} className="card px-4 py-3">
            <p className="stat-label">{s.label}</p>
            <p className="tnum text-[19px] font-semibold mt-0.5" style={s.tone ? { color: s.tone } : undefined}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 260 }} placeholder="Search client, service, phone…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
        </select>
        <select className="select" style={{ width: 140 }} value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority">
          <option value="all">All priorities</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
        </select>
        <select className="select" style={{ width: 160 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort leads">
          <option value="deadline">Sort: deadline</option>
          <option value="priority">Sort: priority</option>
          <option value="payout">Sort: payout</option>
          <option value="newest">Sort: newest</option>
        </select>
        <span className="muted text-[12.5px] tnum">{rows.length} of {leads.length}</span>
        <span className="flex-1" />
        <a href="/api/export/leads" className="btn btn-ghost">Export CSV</a>
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add lead</button>
      </div>

      {leads.length === 0 ? (
        <EmptyState title="No leads yet" sub="Add the first lead and it will appear in this sheet with its deadline countdown and payout."
          action={<button type="button" className="btn" onClick={() => setAdding(true)}>+ Add lead</button>} />
      ) : rows.length === 0 ? (
        <EmptyState title="No leads match" sub="Try clearing the search or filters." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 1080 }}>
            <thead>
              <tr>
                <th>Client</th><th>Service</th><th>Status</th><th>Priority</th><th>Deadline</th>
                <th>Quote</th><th>Payment</th><th>Payout</th><th>Approval</th>
                {manager ? <th>Assigned</th> : null}<th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => {
                const editable = canEditRecord(profile, lead);
                const locked = !manager && isLockedForStaff(lead.approval_status);
                return (
                  <tr key={lead.id} className={locked ? "row-locked" : undefined}>
                    <td>
                      <span className="block font-medium whitespace-nowrap">
                        {lead.client_name}
                        {locked ? <span title="Locked — submitted work cannot be edited" className="ml-1.5" aria-label="Locked">🔒</span> : null}
                      </span>
                      <span className="block text-[12px] muted whitespace-nowrap">{lead.phone ?? lead.whatsapp ?? lead.source ?? ""}</span>
                      {lead.approval_comment ? <span className="block text-[12px] max-w-[220px] truncate" style={{ color: "var(--warn)" }} title={lead.approval_comment}>“{lead.approval_comment}”</span> : null}
                      {rowError?.id === lead.id ? <span className="block text-[12px]" style={{ color: "var(--bad)" }}>{rowError.error}</span> : null}
                    </td>
                    <td className="whitespace-nowrap">{lead.service_name}</td>
                    <td>
                      {editable ? (
                        <select className="select input-sm" style={{ width: 132 }} value={lead.status} aria-label="Lead status"
                          onChange={(e) => inlineEdit(lead, { status: e.target.value })}>
                          {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                        </select>
                      ) : <StatusBadge value={lead.status} />}
                    </td>
                    <td>
                      {editable ? (
                        <select className="select input-sm" style={{ width: 96 }} value={lead.priority} aria-label="Priority"
                          onChange={(e) => inlineEdit(lead, { priority: e.target.value })}>
                          {PRIORITIES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
                        </select>
                      ) : <StatusBadge value={lead.priority} />}
                    </td>
                    <td><DeadlineCell lead={lead} /></td>
                    <td className="tnum whitespace-nowrap">{lead.quote_amount_paise ? inr(lead.quote_amount_paise) : "—"}</td>
                    <td>
                      {editable ? (
                        <select className="select input-sm" style={{ width: 104 }} value={lead.payment_status} aria-label="Payment status"
                          onChange={(e) => inlineEdit(lead, { payment_status: e.target.value })}>
                          {PAYMENTS.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
                        </select>
                      ) : <StatusBadge value={lead.payment_status} />}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="tnum font-medium">{lead.payout_paise ? inr(lead.payout_paise) : "—"}</span>
                      <span className="block"><StatusBadge value={lead.payout_status} /></span>
                    </td>
                    <td><StatusBadge value={lead.approval_status} /></td>
                    {manager ? (
                      <td>
                        <select className="select input-sm" style={{ width: 140 }} value={lead.assigned_to ?? ""} aria-label="Assign to"
                          onChange={(e) => start(async () => {
                            const r = await leadActions.assign(lead.id, e.target.value || null);
                            if (r.ok) router.refresh(); else setRowError({ id: lead.id, error: r.error });
                          })}>
                          <option value="">Unassigned</option>
                          {team.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
                        </select>
                        <span className="sr-only">{teamName(lead.assigned_to)}</span>
                      </td>
                    ) : null}
                    <td>
                      <div className="flex flex-wrap gap-1.5 justify-end">
                        {editable ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(lead)}>Edit</button> : null}
                        {editable && lead.approval_status !== "submitted" && lead.approval_status !== "approved" ? (
                          <ActionButton label="Submit" run={() => leadActions.submit(lead.id)} />
                        ) : null}
                        {editable && lead.status !== "completed" ? (
                          <ActionButton label="Complete" className="btn btn-ghost btn-sm" run={() => leadActions.complete(lead.id)} />
                        ) : null}
                        {canDelete(profile, "lead") ? (
                          <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => leadActions.delete(lead.id)}
                            confirm={{ title: "Delete this lead?", body: `“${lead.client_name}” will be permanently deleted. This cannot be undone.` }} />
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
      <p className="muted text-[12px] mt-3">
        Submitted leads lock for staff until a manager approves or sends them back.
        {manager ? "" : " You only see leads assigned to or created by you."}
      </p>

      {adding ? (
        <LeadFormModal title="Add lead" customers={customers} services={services} team={team} manager={manager}
          onClose={() => setAdding(false)} action={leadActions.create} />
      ) : null}
      {editing ? (
        <LeadFormModal title={`Edit — ${editing.client_name}`} lead={editing} customers={customers} services={services} team={team} manager={manager}
          onClose={() => setEditing(null)} action={leadActions.update} />
      ) : null}
    </>
  );
}

function LeadFormModal({
  title, lead, customers, services, team, manager, onClose, action,
}: {
  title: string; lead?: Lead; customers: Customer[]; services: Service[];
  team: Pick<Profile, "id" | "full_name" | "email">[]; manager: boolean;
  onClose: () => void; action: (fd: FormData) => Promise<import("@/lib/types").ActionResult>;
}) {
  const [serviceId, setServiceId] = useState(lead?.service_id ?? "");
  const [serviceName, setServiceName] = useState(lead?.service_name ?? "");
  return (
    <Modal title={title} sub="Money in rupees. Deadline drives the countdown and overdue flags." onClose={onClose} wide>
      <ActionForm
        action={(fd) => {
          if (lead) fd.set("id", lead.id);
          setMoney(fd, ["quote_amount"], "quote_amount_paise", String(fd.get("quote_amount") ?? ""));
          setMoney(fd, ["payout", "payout_amount"], "payout_paise", String(fd.get("payout") ?? ""));
          return action(fd);
        }}
        onSuccess={onClose}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Client name *</label><input name="client_name" required className="input" defaultValue={lead?.client_name ?? ""} /></div>
          <div>
            <label className="label">Customer (optional)</label>
            <select name="customer_id" className="select" defaultValue={lead?.customer_id ?? ""}>
              <option value="">Not linked</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.brand ? ` · ${c.brand}` : ""}</option>)}
            </select>
          </div>
          <div><label className="label">Phone</label><input name="phone" className="input" defaultValue={lead?.phone ?? ""} /></div>
          <div><label className="label">WhatsApp</label><input name="whatsapp" className="input" defaultValue={lead?.whatsapp ?? ""} /></div>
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
          <div><label className="label">Source</label><input name="source" className="input" placeholder="Referral, walk-in, website…" defaultValue={lead?.source ?? ""} /></div>
          <div>
            <label className="label">Status</label>
            <select name="status" className="select" defaultValue={lead?.status ?? "new"}>
              {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Priority</label>
            <select name="priority" className="select" defaultValue={lead?.priority ?? "normal"}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
            </select>
          </div>
          {manager ? (
            <div>
              <label className="label">Assigned to</label>
              <select name="assigned_to" className="select" defaultValue={lead?.assigned_to ?? ""}>
                <option value="">Unassigned</option>
                {team.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
              </select>
            </div>
          ) : null}
          <div><label className="label">Deadline</label><input name="deadline" type="datetime-local" className="input" defaultValue={lead?.deadline ? lead.deadline.slice(0, 16) : ""} /></div>
          <div><label className="label">Follow up at</label><input name="follow_up_at" type="datetime-local" className="input" defaultValue={lead?.follow_up_at ? lead.follow_up_at.slice(0, 16) : ""} /></div>
          <div><label className="label">Quote amount (₹)</label><input name="quote_amount" type="number" min="0" step="0.01" className="input tnum" defaultValue={lead ? rupeesInput(lead.quote_amount_paise) : ""} /></div>
          <div>
            <label className="label">Payment status</label>
            <select name="payment_status" className="select" defaultValue={lead?.payment_status ?? "unpaid"}>
              {PAYMENTS.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
            </select>
          </div>
          <div><label className="label">Staff payout (₹)</label><input name="payout" type="number" min="0" step="0.01" className="input tnum" defaultValue={lead ? rupeesInput(lead.payout_paise) : ""} /></div>
          {manager ? (
            <div>
              <label className="label">Payout status</label>
              <select name="payout_status" className="select" defaultValue={lead?.payout_status ?? "pending"}>
                {["pending", "approved", "paid"].map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
              </select>
            </div>
          ) : null}
          <div className="sm:col-span-2"><label className="label">Notes</label><textarea name="notes" rows={3} className="input" defaultValue={lead?.notes ?? ""} /></div>
        </div>
        <SubmitRow label={lead ? "Save lead" : "Add lead"} onCancel={onClose} />
      </ActionForm>
    </Modal>
  );
}
