import { Shell, type PaletteRecord } from "@/components/shell";
import {
  fetchCustomers, fetchInvoices, fetchLeads, fetchOrders, fetchQuotations,
} from "@/components/server-data";
import { requireProfile } from "@/lib/auth";
import { visibleSections } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const sections = visibleSections(profile);

  // Recent records for the ⌘K palette (RLS-filtered by the queries).
  const [leads, customers, quotations, invoices, orders] = await Promise.all([
    sections.includes("leads") ? fetchLeads(profile) : Promise.resolve([]),
    sections.includes("customers") ? fetchCustomers(profile) : Promise.resolve([]),
    sections.includes("quotations") ? fetchQuotations(profile) : Promise.resolve([]),
    sections.includes("invoices") ? fetchInvoices(profile) : Promise.resolve([]),
    sections.includes("orders") ? fetchOrders(profile) : Promise.resolve([]),
  ]);
  const records: PaletteRecord[] = [
    ...leads.slice(0, 10).map((l) => ({ label: l.client_name, sub: l.service_name, href: "/leads", kind: "lead" })),
    ...customers.slice(0, 10).map((c) => ({ label: c.name, sub: c.brand ?? c.email ?? c.phone ?? "Customer", href: `/customers?customer=${c.id}`, kind: "customer" })),
    ...quotations.slice(0, 8).map((q) => ({ label: q.number, sub: q.customer?.name ?? "Quotation", href: "/quotations", kind: "quotation" })),
    ...invoices.slice(0, 8).map((i) => ({ label: i.number, sub: i.customer?.name ?? "Invoice", href: `/invoices/${i.id}/print`, kind: "invoice" })),
    ...orders.slice(0, 8).map((o) => ({ label: o.service_name, sub: o.customer?.name ?? "Order", href: "/orders", kind: "order" })),
  ];

  return (
    <Shell
      profile={{ full_name: profile.full_name, email: profile.email, role: profile.role }}
      sections={sections}
      records={records}
    >
      {children}
    </Shell>
  );
}
