import { LeadsBoard } from "@/components/leads-board";
import { fetchCustomers, fetchLeads, fetchServices, fetchTeam } from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/permissions";

export const metadata = { title: "Lead Tracking" };

export default async function LeadsPage() {
  const profile = await requireSection("leads");
  const [leads, customers, services, team] = await Promise.all([
    fetchLeads(profile), fetchCustomers(profile), fetchServices(profile),
    isManagerOrAdmin(profile) ? fetchTeam(profile) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title="Lead Tracking"
        sub={isManagerOrAdmin(profile) ? "Every lead, its deadline and payout — edit inline." : "Your assigned leads, deadlines and payout — edit inline."} />
      <LeadsBoard leads={leads} customers={customers} services={services} team={team} profile={profile} />
    </>
  );
}
