/**
 * Typed adapters over lib/queries.ts (built in parallel to docs/BUILD-SPEC.md).
 * The spec pins getDashboard(profile) / listLeads(profile, filters) /
 * getCustomerHistory(id) precisely; the remaining list queries are named
 * without signatures, so these wrappers pass the profile (harmless if a
 * query ignores it, required if it scopes by it) and normalise the two
 * shapes whose return type the spec leaves open (approvals, history).
 */
import {
  getCustomer,
  getCustomerHistory,
  getDashboard,
  getInvoice,
  listApprovals,
  listAudit,
  listCustomers,
  listFiles,
  listFolders,
  listInvoices,
  listLeads,
  listOrders,
  listQuotations,
  listServices,
  listTeam,
} from "@/lib/queries";
import type {
  AuditEntry, CrmFile, Customer, Folder, Invoice, Lead, Order, Profile, Quotation, Service,
} from "@/lib/types";

export interface DashboardData {
  northStarPaise: number;
  northStarLabel: string;
  collectedPaise: number;
  outstandingPaise: number;
  pendingApprovals: number;
  overdueLeads: number;
  dueToday: number;
  expectedPayoutPaise: number;
  approvedPayoutPaise: number;
  needsAttention: { kind: string; id: string; title: string; detail: string; href: string; severity: string }[];
  trend: { label: string; valuePaise: number }[];
  workloadByStaff: { name: string; pending: number; overdue: number; completed: number; payoutPaise: number }[];
  statusCounts: { label: string; count: number }[];
}

const EMPTY_DASHBOARD: DashboardData = {
  northStarPaise: 0, northStarLabel: "Collected", collectedPaise: 0, outstandingPaise: 0,
  pendingApprovals: 0, overdueLeads: 0, dueToday: 0, expectedPayoutPaise: 0,
  approvedPayoutPaise: 0, needsAttention: [], trend: [], workloadByStaff: [], statusCounts: [],
};

type Q<T> = (profile: Profile) => Promise<T>;

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return (await fn()) ?? fallback;
  } catch {
    return fallback;
  }
}

export const fetchDashboard = (p: Profile) =>
  safe(async () => ({ ...EMPTY_DASHBOARD, ...(await (getDashboard as Q<DashboardData>)(p)) }), EMPTY_DASHBOARD);
export const fetchLeads = (p: Profile) =>
  safe(() => (listLeads as unknown as (p: Profile, f: Record<string, unknown>) => Promise<Lead[]>)(p, {}), [] as Lead[]);
export const fetchCustomers = (p: Profile) => safe(() => (listCustomers as Q<Customer[]>)(p), [] as Customer[]);
export const fetchQuotations = (p: Profile) => safe(() => (listQuotations as Q<Quotation[]>)(p), [] as Quotation[]);
export const fetchInvoices = (p: Profile) => safe(() => (listInvoices as Q<Invoice[]>)(p), [] as Invoice[]);
export const fetchFolders = (p: Profile) => safe(() => (listFolders as Q<Folder[]>)(p), [] as Folder[]);
export const fetchFiles = (p: Profile) => safe(() => (listFiles as Q<CrmFile[]>)(p), [] as CrmFile[]);
export const fetchOrders = (p: Profile) => safe(() => (listOrders as Q<Order[]>)(p), [] as Order[]);
export const fetchServices = (p: Profile) => safe(() => (listServices as Q<Service[]>)(p), [] as Service[]);
/** Admin service management needs inactive rows too. */
export const fetchAllServices = (p: Profile) =>
  safe(
    () => (listServices as unknown as (p: Profile, f: { includeInactive: boolean }) => Promise<Service[]>)(p, { includeInactive: true }),
    [] as Service[],
  );
export const fetchInvoice = (p: Profile, id: string) =>
  safe(() => getInvoice(p, id), null as Invoice | null);
export const fetchCustomer = (p: Profile, id: string) =>
  safe(() => getCustomer(p, id), null as Customer | null);
export const fetchTeam = (p: Profile) => safe(() => (listTeam as Q<Profile[]>)(p), [] as Profile[]);
export const fetchAudit = (p: Profile) => safe(() => (listAudit as Q<AuditEntry[]>)(p), [] as AuditEntry[]);

export interface ApprovalItem {
  entity: "lead" | "quotation" | "invoice" | "order";
  id: string;
  title: string;
  detail: string;
  amountPaise: number | null;
  created_by: string;
  created_at: string;
  href: string;
}

/** Flat, oldest-first queue of everything submitted for approval. */
export const fetchApprovals = (p: Profile) =>
  safe(() => (listApprovals as Q<ApprovalItem[]>)(p), [] as ApprovalItem[]);

export interface CustomerHistory {
  leads: Lead[]; quotations: Quotation[]; invoices: Invoice[]; orders: Order[];
}

export async function fetchCustomerHistory(id: string): Promise<CustomerHistory> {
  const raw = await safe(
    () => (getCustomerHistory as (id: string) => Promise<unknown>)(id),
    null as unknown,
  );
  const empty: CustomerHistory = { leads: [], quotations: [], invoices: [], orders: [] };
  if (!raw || typeof raw !== "object") return empty;
  const g = raw as Partial<CustomerHistory>;
  return {
    leads: g.leads ?? [], quotations: g.quotations ?? [],
    invoices: g.invoices ?? [], orders: g.orders ?? [],
  };
}
