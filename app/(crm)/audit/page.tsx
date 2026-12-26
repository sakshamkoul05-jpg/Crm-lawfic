import { fmtDateTime, titleCase } from "@/components/format";
import { fetchAudit } from "@/components/server-data";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";

export const metadata = { title: "Audit Log" };

function detailSummary(detail: Record<string, unknown>): string {
  const parts = Object.entries(detail ?? {})
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .slice(0, 4)
    .map(([k, v]) => `${titleCase(k)}: ${String(v)}`);
  return parts.join(" · ");
}

export default async function AuditPage() {
  const profile = await requireSection("audit");
  const entries = await fetchAudit(profile);
  return (
    <>
      <PageHeader title="Audit Log"
        sub="Every create, edit, submission, approval, deletion and sign-in — append-only, nobody can edit this." />
      {entries.length === 0 ? (
        <EmptyState title="No activity recorded yet"
          sub="As the team signs in and works, each action is written here with who did it and when." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 860 }}>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Detail</th></tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap muted tnum">{fmtDateTime(e.created_at)}</td>
                  <td>
                    <span className="block font-medium">{e.actor?.full_name ?? "System / former member"}</span>
                    {e.actor ? <span className="block text-[12px] muted capitalize">{e.actor.role} · {e.actor.email}</span> : null}
                  </td>
                  <td><span className="badge badge-plain">{titleCase(e.action.replace(/\./g, " "))}</span></td>
                  <td className="whitespace-nowrap">
                    <span className="capitalize">{e.entity}</span>
                    {e.entity_id ? <span className="mono muted block text-[11px]">{e.entity_id.slice(0, 8)}…</span> : null}
                  </td>
                  <td className="muted max-w-[340px] truncate" title={JSON.stringify(e.detail)}>
                    {detailSummary(e.detail) || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
