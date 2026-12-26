import { QuotationsBoard } from "@/components/quotations-board";
import { fetchCustomers, fetchQuotations, fetchServices } from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";

export const metadata = { title: "Quotations" };

export default async function QuotationsPage() {
  const profile = await requireSection("quotations");
  const [quotations, customers, services] = await Promise.all([
    fetchQuotations(profile), fetchCustomers(profile), fetchServices(profile),
  ]);
  return (
    <>
      <PageHeader title="Quotations" sub="LF/QT numbering, GST on professional fees, 50/25/25 schedule." />
      <QuotationsBoard quotations={quotations} customers={customers} services={services} profile={profile} />
    </>
  );
}
