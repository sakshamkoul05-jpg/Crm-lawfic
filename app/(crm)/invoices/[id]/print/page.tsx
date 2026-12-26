import { notFound } from "next/navigation";
import { InvoicePrintTools } from "@/components/invoice-print-tools";
import { fetchCustomer, fetchInvoice } from "@/components/server-data";
import { requireSection } from "@/lib/auth";
import { asTemplate } from "@/lib/invoice-templates";

export const metadata = { title: "Invoice" };

export default async function InvoicePrintPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ template?: string }>;
}) {
  const profile = await requireSection("invoices");
  const { id } = await params;
  const { template } = await searchParams;
  const inv = await fetchInvoice(profile, id);
  if (!inv) notFound();
  const customer = await fetchCustomer(profile, inv.customer_id);

  return (
    <InvoicePrintTools
      invoice={inv}
      customer={customer}
      initialTemplate={asTemplate(template ?? inv.template)}
    />
  );
}
