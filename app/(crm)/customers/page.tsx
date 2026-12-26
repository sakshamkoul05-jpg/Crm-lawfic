import Link from "next/link";
import { CustomersBoard } from "@/components/customers-board";
import { fmtDate } from "@/components/format";
import { fetchCustomerHistory, fetchCustomers, fetchTeam } from "@/components/server-data";
import { PageHeader, SectionCard, StatusBadge } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/permissions";
import { inr } from "@/lib/types";

export const metadata = { title: "Customers" };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string }>;
}) {
  const profile = await requireSection("customers");
  const { customer: selectedId } = await searchParams;
  const [customers, team] = await Promise.all([
    fetchCustomers(profile),
    isManagerOrAdmin(profile) ? fetchTeam(profile) : Promise.resolve([]),
  ]);
  const selected = customers.find((c) => c.id === selectedId);
  const history = selected ? await fetchCustomerHistory(selected.id) : null;

  return (
    <>
      <PageHeader title="Customers" sub="One record per client — history pulls their leads, quotes, invoices and orders together." />
      <CustomersBoard customers={customers} team={team} profile={profile} selectedId={selectedId} />

      {selected && history ? (
        <div className="mt-4">
          <SectionCard
            title={`${selected.name}${selected.brand ? ` · ${selected.brand}` : ""} — history`}
            sub={[selected.phone, selected.email].filter(Boolean).join(" · ") || undefined}
            action={<Link href="/customers" className="btn btn-quiet btn-sm">Close ✕</Link>}
          >
            <div className="grid gap-0 lg:grid-cols-2">
              <HistoryBlock title="Leads" empty="No leads for this customer yet."
                rows={history.leads.map((l) => ({ key: l.id, main: l.service_name, sub: fmtDate(l.created_at), badge: l.status, amount: l.quote_amount_paise }))} />
              <HistoryBlock title="Orders" empty="No orders yet."
                rows={history.orders.map((o) => ({ key: o.id, main: o.service_name, sub: o.deadline ? `Due ${fmtDate(o.deadline)}` : fmtDate(o.created_at), badge: o.status, amount: o.amount_paise }))} />
              <HistoryBlock title="Quotations" empty="No quotations yet."
                rows={history.quotations.map((q) => ({ key: q.id, main: q.number, sub: fmtDate(q.created_at), badge: q.approval_status, amount: q.total_paise, mono: true }))} />
              <HistoryBlock title="Invoices" empty="No invoices yet."
                rows={history.invoices.map((i) => ({ key: i.id, main: i.number, sub: `${fmtDate(i.created_at)} · paid ${inr(i.amount_paid_paise)}`, badge: i.status, amount: i.total_paise, mono: true, href: `/invoices/${i.id}/print` }))} />
            </div>
          </SectionCard>
        </div>
      ) : null}
    </>
  );
}

function HistoryBlock({
  title, empty, rows,
}: {
  title: string; empty: string;
  rows: { key: string; main: string; sub: string; badge: string; amount: number; mono?: boolean; href?: string }[];
}) {
  return (
    <div className="px-5 py-4" style={{ borderTop: "1px solid var(--line)" }}>
      <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] faint">{title}</h3>
      {rows.length === 0 ? <p className="muted text-[13px] mt-2">{empty}</p> : (
        <ul className="divide-hair mt-1">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                {r.href ? (
                  <Link href={r.href} className={`block truncate font-medium hover:underline underline-offset-4 ${r.mono ? "mono" : ""}`}>{r.main}</Link>
                ) : (
                  <span className={`block truncate font-medium ${r.mono ? "mono" : ""}`}>{r.main}</span>
                )}
                <span className="block text-[12px] muted">{r.sub}</span>
              </span>
              <StatusBadge value={r.badge} />
              <span className="tnum font-medium whitespace-nowrap">{r.amount ? inr(r.amount) : "—"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
