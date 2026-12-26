import { PermissionsBoard } from "@/components/permissions-board";
import { fetchTeam } from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";

export const metadata = { title: "Permission Centre" };

export default async function PermissionsPage() {
  const profile = await requireSection("permissions");
  const team = await fetchTeam(profile);
  return (
    <>
      <PageHeader title="Permission Centre"
        sub="Per-person section visibility, roles, and the manager delete grant. Enforced in the database, not just hidden in the UI." />
      <PermissionsBoard team={team} profile={profile} />
    </>
  );
}
