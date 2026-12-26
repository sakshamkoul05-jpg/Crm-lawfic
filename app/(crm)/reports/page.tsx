import {
  fetchInvoices, fetchLeads, fetchOrders, fetchServices, fetchTeam,
} from "@/components/server-data";
import { EmptyState, PageHeader, SectionCard, Stat } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { inr } from "@/lib/types";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const profile = await requireSection("reports");
  const [invoices, leads, orders, services, team] = await Promise.all([
    fetchInvoices(profile), fetchLeads(profile), fetchOrders(profile),
    fetchServices(profile), fetchTeam(profile),
  ]);

  const live = invoices.filter((i) => i.status !== "void" && i.status !== "draft");
  const billed = live.reduce((s, i) => s + i.total_paise, 0);
  const collected = live.reduce((s, i) => s + i.amount_paid_paise, 0);
  const outstanding = Math.max(billed - collected, 0);
  const gst = live.reduce((s, i) => s + i.gst_amount_paise, 0);
  const payoutTotal = leads.reduce((s, l) => s + l.payout_paise, 0);
  const payoutPaid = leads.filter((l) => l.payout_status === "paid").reduce((s, l) => s + l.payout_paise, 0);

  const nameOf = (id: string | null) =>
    team.find((t) => t.id === id)?.full_name ?? (id === profile.id ? profile.full_name : id ? "Former member" : "Unassigned");

  const byStaff = new Map<string, { leads: number; completed: number; payout: number; payoutPaid: number }>();
  for (const l of leads) {
    const key = nameOf(l.assigned_to ?? l.created_by);
    const row = byStaff.get(key) ?? { leads: 0, completed: 0, payout: 0, payoutPaid: 0 };
    row.leads += 1;
    if (l.status === "completed") row.completed += 1;
    row.payout += l.payout_paise;
    if (l.payout_status === "paid") row.payoutPaid += l.payout_paise;
    byStaff.set(key, row);
  }

  const byService = new Map<string, { leads: number; orders: number; orderAmount: number; payout: number }>();
  for (const l of leads) {
    const row = byService.get(l.service_name) ?? { leads: 0, orders: 0, orderAmount: 0, payout: 0 };
    row.leads += 1; row.payout += l.payout_paise;
    byService.set(l.service_name, row);
  }
  for (const o of orders) {
    const row = byService.get(o.service_name) ?? { leads: 0, orders: 0, orderAmount: 0, payout: 0 };
    row.orders += 1; row.orderAmount += o.amount_paise;
    byService.set(o.service_name, row);
  }
  const serviceRows = [...byService.entries()].sort((a, b) => b[1].orderAmount + b[1].payout - (a[1].orderAmount + a[1].payout));
  const staffRows = [...byStaff.entries()].sort((a, b) => b[1].payout - a[1].payout);
  const empty = invoices.length === 0 && leads.length === 0 && orders.length === 0;

  return (
    <>
      <PageHeader title="Reports" sub="Collected vs outstanding, payout by person, and volume by service — from live records only."
        actions={(
          <>
            <a href="/api/export/invoices" className="btn btn-ghost">Invoices CSV</a>
            <a href="/api/export/leads" className="btn btn-ghost">Leads CSV</a>
          </>
        )} />

      {empty ? (
        <EmptyState title="Nothing to report yet"
          sub="Reports are computed from real invoices, leads and orders. Once work exists, collections, outstanding balances and payouts appear here." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Billed" value={inr(billed)} sub={`${live.length} live invoices`} />
            <Stat label="Collected" value={inr(collected)} sub={billed ? `${Math.round((collected / billed) * 100)}% of billed` : undefined} />
            <Stat label="Outstanding" value={inr(outstanding)} tone={outstanding > 0 ? "warn" : "ok"} sub="Billed minus collected" />
            <Stat label="GST collected in bills" value={inr(gst)} sub="On professional fees" />
          </div>
          <div className="grid grid-cols-2 gap-3 mt-3 lg:grid-cols-4">
            <Stat label="Staff payout (total)" value={inr(payoutTotal)} sub={`${leads.length} leads`} />
            <Stat label="Payout paid" value={inr(payoutPaid)} />
            <Stat label="Payout pending" value={inr(payoutTotal - payoutPaid)} tone={payoutTotal - payoutPaid > 0 ? "warn" : undefined} />
            <Stat label="Catalogue services" value={String(services.length)} sub={`${orders.length} orders on record`} />
          </div>

          <div className="grid gap-3 mt-3 lg:grid-cols-2">
            <SectionCard title="Payout by staff" sub="Leads handled and payout earned">
              {staffRows.length === 0 ? <p className="muted px-5 pb-5 text-[13px]">No leads yet.</p> : (
                <div className="sheet-wrap">
                  <table className="sheet" style={{ minWidth: 0 }}>
                    <thead><tr><th>Person</th><th>Leads</th><th>Done</th><th className="text-right">Payout</th><th className="text-right">Paid</th></tr></thead>
                    <tbody>
                      {staffRows.map(([name, r]) => (
                        <tr key={name}>
                          <td className="font-medium">{name}</td>
                          <td className="tnum">{r.leads}</td>
                          <td className="tnum">{r.completed}</td>
                          <td className="tnum text-right font-medium">{inr(r.payout)}</td>
                          <td className="tnum text-right muted">{inr(r.payoutPaid)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>

            <SectionCard title="Volume by service" sub="Leads, orders and order value">
              {serviceRows.length === 0 ? <p className="muted px-5 pb-5 text-[13px]">No leads or orders yet.</p> : (
                <div className="sheet-wrap">
                  <table className="sheet" style={{ minWidth: 0 }}>
                    <thead><tr><th>Service</th><th>Leads</th><th>Orders</th><th className="text-right">Order value</th><th className="text-right">Payout</th></tr></thead>
                    <tbody>
                      {serviceRows.map(([name, r]) => (
                        <tr key={name}>
                          <td className="font-medium">{name}</td>
                          <td className="tnum">{r.leads}</td>
                          <td className="tnum">{r.orders}</td>
                          <td className="tnum text-right font-medium">{r.orderAmount ? inr(r.orderAmount) : "—"}</td>
                          <td className="tnum text-right muted">{r.payout ? inr(r.payout) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>
        </>
      )}
    </>
  );
}
