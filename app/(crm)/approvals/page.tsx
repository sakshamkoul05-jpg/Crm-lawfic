import { ApprovalsBoard } from "@/components/approvals-board";
import { fetchApprovals, fetchTeam } from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";

export const metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  const profile = await requireSection("approvals");
  const [items, team] = await Promise.all([fetchApprovals(profile), fetchTeam(profile)]);
  return (
    <>
      <PageHeader title="Approvals"
        sub={items.length ? `${items.length} submitted record${items.length === 1 ? "" : "s"} waiting, oldest first. Submitted work stays locked until you decide.` : "Submitted work lands here, locked, until you decide."} />
      <ApprovalsBoard items={items} team={team} />
    </>
  );
}
