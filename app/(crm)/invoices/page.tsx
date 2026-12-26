import { InvoicesBoard } from "@/components/invoices-board";
import {
  fetchCustomers, fetchFiles, fetchFolders, fetchInvoices, fetchServices,
} from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";

export const metadata = { title: "Invoices" };

export default async function InvoicesPage() {
  const profile = await requireSection("invoices");
  const [invoices, folders, files, customers, services] = await Promise.all([
    fetchInvoices(profile), fetchFolders(profile), fetchFiles(profile),
    fetchCustomers(profile), fetchServices(profile),
  ]);
  return (
    <>
      <PageHeader title="Invoices" sub="LF/INV numbering, folders for bills and documents, printable copies." />
      <InvoicesBoard invoices={invoices} folders={folders} files={files}
        customers={customers} services={services} profile={profile} />
    </>
  );
}
