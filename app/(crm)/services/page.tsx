import { ServicesBoard } from "@/components/services-board";
import { fetchAllServices, fetchServices } from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";

export const metadata = { title: "Services" };

export default async function ServicesPage() {
  const profile = await requireSection("services");
  const services = isAdmin(profile) ? await fetchAllServices(profile) : await fetchServices(profile);
  return (
    <>
      <PageHeader title="Services" sub="The fee catalogue behind quotations, invoices, leads and orders." />
      <ServicesBoard services={services} profile={profile} />
    </>
  );
}
