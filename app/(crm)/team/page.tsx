import { fetchTeam } from "@/components/server-data";
import { TeamBoard } from "@/components/team-board";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const profile = await requireSection("team");
  const team = await fetchTeam(profile);
  return (
    <>
      <PageHeader title="Team" sub="Invite people, set roles, switch access off the moment someone leaves." />
      <TeamBoard team={team} profile={profile} />
    </>
  );
}
