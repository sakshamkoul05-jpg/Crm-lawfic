import Link from "next/link";
import { fetchDashboard } from "@/components/server-data";
import { EmptyState, PageHeader, SectionCard, Stat } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/permissions";
import { inr } from "@/lib/types";

export const metadata = { title: "Dashboard" };

function Sparkline({ trend }: { trend: { label: string; valuePaise: number }[] }) {
  const w = 560, h = 120, pad = 8;
  if (trend.length < 2) {
    return (
      <div className="flex h-[120px] items-center justify-center">
        <p className="muted text-[13px]">Collections trend will appear once invoices are paid.</p>
      </div>
    );
  }
  const max = Math.max(...trend.map((t) => t.valuePaise), 1);
  const pts = trend.map((t, i) => [
    pad + (i * (w - pad * 2)) / (trend.length - 1),
    h - pad - (t.valuePaise / max) * (h - pad * 2),
  ] as const);
  const line = pts.map((p) => p.join(",")).join(" ");
  const area = `${pad},${h - pad} ${line} ${w - pad},${h - pad}`;
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Collections trend">
        <polygon points={area} fill="rgba(165,121,46,.12)" />
        <polyline points={line} fill="none" stroke="var(--brass)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 3.5 : 2} fill="var(--surface)" stroke="var(--brass)" strokeWidth="1.6">
            <title>{trend[i].label}: {inr(trend[i].valuePaise)}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="flex justify-between text-[11.5px] faint px-0.5">
        <span>{trend[0].label}</span><span>{trend[trend.length - 1].label}</span>
      </figcaption>
    </figure>
  );
}

const SEVERITY_COLOR: Record<string, string> = {
  critical: "var(--bad)", high: "var(--bad)", overdue: "var(--bad)",
  medium: "var(--warn)", warning: "var(--warn)", low: "var(--brass)", info: "var(--info)",
};

export default async function DashboardPage() {
  const profile = await requireSection("dashboard");
  const d = await fetchDashboard(profile);
  const manager = isManagerOrAdmin(profile);
  const firstName = (profile.full_name || "").split(/\s+/)[0];
  const maxStatus = Math.max(...d.statusCounts.map((s) => s.count), 1);
  const nothingYet =
    d.collectedPaise === 0 && d.outstandingPaise === 0 &&
    d.needsAttention.length === 0 && d.statusCounts.every((s) => s.count === 0);

  return (
    <>
      <PageHeader
        title={firstName ? `Good day, ${firstName}` : "Dashboard"}
        sub={manager ? "Collections, approvals and team workload at a glance." : "Your work, deadlines and payout at a glance."}
      />

      {/* North star + trend */}
      <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
        <section className="card px-5 py-5 flex flex-col justify-between" style={{ background: "linear-gradient(150deg, #211c14, #171410)", color: "#f3ecdc", borderColor: "#2c2619" }}>
          <div>
            <p className="stat-label" style={{ color: "rgba(232,220,192,.55)" }}>{d.northStarLabel || "Collected"}</p>
            <p className="tnum mt-2 text-[38px] font-semibold leading-none tracking-[-0.03em]">{inr(d.northStarPaise)}</p>
            <p className="mt-2 text-[12.5px]" style={{ color: "rgba(243,236,220,.6)" }}>
              {inr(d.outstandingPaise)} outstanding · {d.pendingApprovals} awaiting approval
            </p>
          </div>
          <div className="mt-6 flex gap-2">
            <Link href="/invoices" className="btn btn-brass btn-sm">Invoices</Link>
            <Link href="/reports" className="btn btn-sm" style={{ background: "transparent", borderColor: "rgba(243,236,220,.3)", color: "#f3ecdc" }}>Reports</Link>
          </div>
        </section>
        <SectionCard title="Collections trend" sub="Paid amounts over time">
          <div className="px-4 sm:px-5 pb-4"><Sparkline trend={d.trend} /></div>
        </SectionCard>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 mt-3 lg:grid-cols-4">
        <Stat label="Collected" value={inr(d.collectedPaise)} sub="All time, paid invoices" />
        <Stat label="Outstanding" value={inr(d.outstandingPaise)} sub="Issued, not yet paid" tone={d.outstandingPaise > 0 ? "warn" : undefined} />
        <Stat label="Overdue leads" value={String(d.overdueLeads)} sub={`${d.dueToday} due today`} tone={d.overdueLeads > 0 ? "bad" : undefined} />
        <Stat label={manager ? "Payout expected" : "Your expected payout"} value={inr(d.expectedPayoutPaise)} sub={`${inr(d.approvedPayoutPaise)} approved`} />
      </div>

      {nothingYet ? (
        <div className="mt-4">
          <EmptyState
            title="Nothing here yet — and that's accurate"
            sub="No leads, invoices or collections exist in the CRM yet. Add your first lead or customer and this dashboard starts telling the truth."
            action={<Link href="/leads" className="btn">Add a lead</Link>}
          />
        </div>
      ) : (
        <div className="grid gap-3 mt-3 lg:grid-cols-[1.4fr_1fr]">
          {/* Needs attention */}
          <SectionCard title="Needs attention" sub="Ranked by urgency"
            action={d.pendingApprovals > 0 ? <Link href="/approvals" className="btn btn-ghost btn-sm">{d.pendingApprovals} approvals</Link> : undefined}>
            {d.needsAttention.length === 0 ? (
              <p className="muted px-5 pb-5 text-[13px]">All clear. Nothing overdue, nothing waiting.</p>
            ) : (
              <ul className="divide-hair">
                {d.needsAttention.map((n) => (
                  <li key={`${n.kind}-${n.id}`}>
                    <Link href={n.href} className="flex items-center gap-3 px-5 py-3 transition hover:bg-[rgba(241,236,223,.55)]">
                      <span className="h-2 w-2 flex-none rounded-full" style={{ background: SEVERITY_COLOR[n.severity] ?? "var(--brass)" }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{n.title}</span>
                        <span className="block truncate text-[12.5px] muted">{n.detail}</span>
                      </span>
                      <span className="badge badge-plain capitalize flex-none">{n.kind}</span>
                      <span className="faint flex-none">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {/* Status bars */}
          <SectionCard title="Lead pipeline" sub="By status">
            <div className="px-5 pb-5 space-y-3">
              {d.statusCounts.length === 0 ? <p className="muted text-[13px]">No leads yet.</p> : null}
              {d.statusCounts.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-[12.5px] mb-1">
                    <span className="muted">{s.label}</span>
                    <span className="tnum font-semibold">{s.count}</span>
                  </div>
                  <div className="bar-track"><div className="bar-fill" style={{ width: `${(s.count / maxStatus) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      )}

      {/* Workload (manager/admin) */}
      {manager && d.workloadByStaff.length > 0 ? (
        <div className="mt-3">
          <SectionCard title="Team workload" sub="Pending, overdue and payout by person">
            <div className="sheet-wrap">
              <table className="sheet">
                <thead><tr><th>Person</th><th>Pending</th><th>Overdue</th><th>Completed</th><th className="text-right">Payout</th></tr></thead>
                <tbody>
                  {d.workloadByStaff.map((w) => (
                    <tr key={w.name}>
                      <td className="font-medium">{w.name}</td>
                      <td className="tnum">{w.pending}</td>
                      <td className="tnum" style={w.overdue > 0 ? { color: "var(--bad)", fontWeight: 600 } : undefined}>{w.overdue}</td>
                      <td className="tnum">{w.completed}</td>
                      <td className="tnum text-right font-medium">{inr(w.payoutPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      ) : null}
    </>
  );
}
