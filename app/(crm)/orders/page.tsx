import { OrdersBoard } from "@/components/orders-board";
import { fetchCustomers, fetchOrders, fetchServices, fetchTeam } from "@/components/server-data";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/permissions";

export const metadata = { title: "Orders" };

export default async function OrdersPage() {
  const profile = await requireSection("orders");
  const [orders, customers, services, team] = await Promise.all([
    fetchOrders(profile), fetchCustomers(profile), fetchServices(profile),
    isManagerOrAdmin(profile) ? fetchTeam(profile) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title="Orders" sub="Delivery work from received to delivered, with deadlines and approval." />
      <OrdersBoard orders={orders} customers={customers} services={services} team={team} profile={profile} />
    </>
  );
}
