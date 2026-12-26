import { isManagerOrAdmin } from "./permissions";
import { isSupabaseConfigured } from "./supabase/config";
import { createClient } from "./supabase/server";
import type {
  AuditEntry,
  CrmFile,
  Customer,
  Folder,
  Invoice,
  Lead,
  Order,
  Profile,
  Quotation,
  Service,
} from "./types";

/**
 * Read layer. Callers section-check first (requireSection); RLS filters
 * rows to what the signed-in user may see. When Supabase is unconfigured
 * every function returns an empty/zeroed shape — never fake data.
 */

type QueryResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;

async function rows<T>(query: QueryResult): Promise<T[]> {
  const { data, error } = await query;
  if (error) {
    console.error("[queries]", error.message);
    return [];
  }
  return (data ?? []) as T[];
}

async function single<T>(query: QueryResult): Promise<T | null> {
  const { data, error } = await query;
  if (error) {
    console.error("[queries]", error.message);
    return null;
  }
  return (data as T | null) ?? null;
}

const sanitiseSearch = (q: string) => q.replace(/[,()%_\\]/g, " ").trim();

// ------------------------------------------------------------------ lists

export interface LeadFilters {
  status?: string;
  approval_status?: string;
  assigned_to?: string;
  search?: string;
  limit?: number;
}

export async function listLeads(_profile: Profile, filters: LeadFilters = {}): Promise<Lead[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase.from("leads").select("*").order("created_at", { ascending: false });
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.approval_status) query = query.eq("approval_status", filters.approval_status);
  if (filters.assigned_to) query = query.eq("assigned_to", filters.assigned_to);
  const q = filters.search ? sanitiseSearch(filters.search) : "";
  if (q) query = query.or(`client_name.ilike.%${q}%,service_name.ilike.%${q}%`);
  return rows<Lead>(query.limit(filters.limit ?? 500));
}

export async function getLead(_profile: Profile, id: string): Promise<Lead | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  if (!supabase) return null;
  return single<Lead>(supabase.from("leads").select("*").eq("id", id).maybeSingle());
}

export async function listCustomers(
  _profile: Profile,
  filters: { search?: string; limit?: number } = {},
): Promise<Customer[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase.from("customers").select("*").order("name", { ascending: true });
  const q = filters.search ? sanitiseSearch(filters.search) : "";
  if (q) query = query.or(`name.ilike.%${q}%,brand.ilike.%${q}%`);
  return rows<Customer>(query.limit(filters.limit ?? 500));
}

export async function getCustomer(_profile: Profile, id: string): Promise<Customer | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  if (!supabase) return null;
  return single<Customer>(
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
  );
}

const QUOTATION_SELECT =
  "*, customer:customers(id,name,brand), lines:quotation_lines(id,service_id,description,govt_fee_paise,professional_fee_paise,sort_order)";
const INVOICE_SELECT =
  "*, customer:customers(id,name,brand), lines:invoice_lines(id,service_id,description,govt_fee_paise,professional_fee_paise,sort_order)";

function sortLines<T extends { lines?: unknown[] }>(records: T[]): T[] {
  for (const record of records) {
    const lines = record.lines as { sort_order?: number }[] | undefined;
    lines?.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }
  return records;
}

export async function listQuotations(
  _profile: Profile,
  filters: { status?: string; approval_status?: string; limit?: number } = {},
): Promise<Quotation[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase
    .from("quotations")
    .select(QUOTATION_SELECT)
    .order("created_at", { ascending: false });
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.approval_status) query = query.eq("approval_status", filters.approval_status);
  return sortLines(await rows<Quotation>(query.limit(filters.limit ?? 500)));
}

export async function getQuotation(_profile: Profile, id: string): Promise<Quotation | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  if (!supabase) return null;
  const quotation = await single<Quotation>(
    supabase.from("quotations").select(QUOTATION_SELECT).eq("id", id).maybeSingle(),
  );
  return quotation ? sortLines([quotation])[0] : null;
}

export async function listInvoices(
  _profile: Profile,
  filters: { status?: string; approval_status?: string; folder_id?: string; limit?: number } = {},
): Promise<Invoice[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase
    .from("invoices")
    .select(INVOICE_SELECT)
    .order("created_at", { ascending: false });
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.approval_status) query = query.eq("approval_status", filters.approval_status);
  if (filters.folder_id) query = query.eq("folder_id", filters.folder_id);
  return sortLines(await rows<Invoice>(query.limit(filters.limit ?? 500)));
}

export async function getInvoice(_profile: Profile, id: string): Promise<Invoice | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  if (!supabase) return null;
  const invoice = await single<Invoice>(
    supabase.from("invoices").select(INVOICE_SELECT).eq("id", id).maybeSingle(),
  );
  return invoice ? sortLines([invoice])[0] : null;
}

export async function listFolders(_profile: Profile): Promise<Folder[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  const ordered = await rows<Folder>(
    supabase.from("folders").select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .limit(1000),
  );
  if (ordered.length > 0) return ordered;
  // Pre-migration 0004 (no sort_order column) or genuinely empty: name order.
  return rows<Folder>(
    supabase.from("folders").select("*").order("name", { ascending: true }).limit(1000),
  );
}

export async function listFiles(
  _profile: Profile,
  filters: { folder_id?: string; invoice_id?: string; limit?: number } = {},
): Promise<CrmFile[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase.from("files").select("*").order("created_at", { ascending: false });
  if (filters.folder_id) query = query.eq("folder_id", filters.folder_id);
  if (filters.invoice_id) query = query.eq("invoice_id", filters.invoice_id);
  return rows<CrmFile>(query.limit(filters.limit ?? 1000));
}

export async function listOrders(
  _profile: Profile,
  filters: { status?: string; approval_status?: string; limit?: number } = {},
): Promise<Order[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase
    .from("orders")
    .select("*, customer:customers(id,name,brand)")
    .order("created_at", { ascending: false });
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.approval_status) query = query.eq("approval_status", filters.approval_status);
  return rows<Order>(query.limit(filters.limit ?? 500));
}

export async function listServices(
  _profile: Profile,
  filters: { includeInactive?: boolean } = {},
): Promise<Service[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  let query = supabase
    .from("services")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (!filters.includeInactive) query = query.eq("is_active", true);
  return rows<Service>(query.limit(1000));
}

/** RLS decides visibility: admin all, manager staff+own, staff own only. */
export async function listTeam(_profile: Profile): Promise<Profile[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  const team = await rows<Profile>(
    supabase.from("profiles").select("*").order("full_name", { ascending: true }).limit(500),
  );
  for (const member of team) {
    member.sections = member.sections ?? {};
    member.permissions = member.permissions ?? {};
  }
  return team;
}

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

/** Everything currently submitted for approval, oldest first. */
export async function listApprovals(_profile: Profile): Promise<ApprovalItem[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];

  const [leads, quotations, invoices, orders] = await Promise.all([
    rows<Lead>(
      supabase
        .from("leads")
        .select("id,client_name,service_name,quote_amount_paise,created_by,created_at,submitted_at")
        .eq("approval_status", "submitted")
        .limit(200),
    ),
    rows<Quotation>(
      supabase
        .from("quotations")
        .select("id,number,total_paise,created_by,created_at, customer:customers(name)")
        .eq("approval_status", "submitted")
        .limit(200),
    ),
    rows<Invoice>(
      supabase
        .from("invoices")
        .select("id,number,total_paise,created_by,created_at, customer:customers(name)")
        .eq("approval_status", "submitted")
        .limit(200),
    ),
    rows<Order>(
      supabase
        .from("orders")
        .select("id,service_name,amount_paise,created_by,created_at, customer:customers(name)")
        .eq("approval_status", "submitted")
        .limit(200),
    ),
  ]);

  const items: ApprovalItem[] = [
    ...leads.map((lead) => ({
      entity: "lead" as const,
      id: lead.id,
      title: lead.client_name,
      detail: lead.service_name,
      amountPaise: lead.quote_amount_paise,
      created_by: lead.created_by,
      created_at: lead.submitted_at ?? lead.created_at,
      href: "/leads",
    })),
    ...quotations.map((q) => ({
      entity: "quotation" as const,
      id: q.id,
      title: q.number,
      detail: q.customer?.name ?? "Quotation",
      amountPaise: q.total_paise,
      created_by: q.created_by,
      created_at: q.created_at,
      href: "/quotations",
    })),
    ...invoices.map((inv) => ({
      entity: "invoice" as const,
      id: inv.id,
      title: inv.number,
      detail: inv.customer?.name ?? "Invoice",
      amountPaise: inv.total_paise,
      created_by: inv.created_by,
      created_at: inv.created_at,
      href: "/invoices",
    })),
    ...orders.map((order) => ({
      entity: "order" as const,
      id: order.id,
      title: order.service_name,
      detail: order.customer?.name ?? "Order",
      amountPaise: order.amount_paise,
      created_by: order.created_by,
      created_at: order.created_at,
      href: "/orders",
    })),
  ];
  return items.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function listAudit(_profile: Profile, limit = 100): Promise<AuditEntry[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  return rows<AuditEntry>(
    supabase
      .from("audit_log")
      .select("*, actor:profiles(id,full_name,email,role)")
      .order("created_at", { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 500)),
  );
}

export interface CustomerHistory {
  customer: Customer | null;
  leads: Lead[];
  quotations: Quotation[];
  invoices: Invoice[];
  orders: Order[];
}

/** Spec signature: getCustomerHistory(id). RLS scopes every row returned. */
export async function getCustomerHistory(customerId: string): Promise<CustomerHistory> {
  const empty: CustomerHistory = {
    customer: null,
    leads: [],
    quotations: [],
    invoices: [],
    orders: [],
  };
  if (!isSupabaseConfigured) return empty;
  const supabase = await createClient();
  if (!supabase) return empty;

  const [customer, leads, quotations, invoices, orders] = await Promise.all([
    single<Customer>(
      supabase.from("customers").select("*").eq("id", customerId).maybeSingle(),
    ),
    rows<Lead>(
      supabase
        .from("leads")
        .select("*")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
    ),
    rows<Quotation>(
      supabase
        .from("quotations")
        .select(QUOTATION_SELECT)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
    ),
    rows<Invoice>(
      supabase
        .from("invoices")
        .select(INVOICE_SELECT)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
    ),
    rows<Order>(
      supabase
        .from("orders")
        .select("*, customer:customers(id,name,brand)")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
    ),
  ]);

  return {
    customer,
    leads,
    quotations: sortLines(quotations),
    invoices: sortLines(invoices),
    orders,
  };
}

// -------------------------------------------------------------- dashboard

export interface NeedsAttentionItem {
  kind: "overdue_lead" | "approval" | "unpaid_invoice" | "due_today";
  id: string;
  title: string;
  detail: string;
  href: string;
  severity: "high" | "normal";
}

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
  needsAttention: NeedsAttentionItem[];
  trend: { label: string; valuePaise: number }[];
  workloadByStaff: {
    name: string;
    pending: number;
    overdue: number;
    completed: number;
    payoutPaise: number;
  }[];
  statusCounts: { label: string; count: number }[];
}

const LEAD_STATUS_LABELS: [Lead["status"], string][] = [
  ["new", "New"],
  ["contacted", "Contacted"],
  ["docs_pending", "Docs pending"],
  ["in_progress", "In progress"],
  ["completed", "Completed"],
  ["lost", "Lost"],
];

function trendMonths(now: Date): { key: string; label: string }[] {
  const months: { key: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleString("en-IN", { month: "short" }),
    });
  }
  return months;
}

function zeroDashboard(now = new Date()): DashboardData {
  return {
    northStarPaise: 0,
    northStarLabel: "Collected this month",
    collectedPaise: 0,
    outstandingPaise: 0,
    pendingApprovals: 0,
    overdueLeads: 0,
    dueToday: 0,
    expectedPayoutPaise: 0,
    approvedPayoutPaise: 0,
    needsAttention: [],
    trend: trendMonths(now).map((m) => ({ label: m.label, valuePaise: 0 })),
    workloadByStaff: [],
    statusCounts: LEAD_STATUS_LABELS.map(([, label]) => ({ label, count: 0 })),
  };
}

const datePart = (value: string | null) => (value ? value.slice(0, 10) : null);
const isOpenLead = (lead: Lead) => lead.status !== "completed" && lead.status !== "lost";

/**
 * Dashboard aggregates computed from real, RLS-visible rows only.
 * Note: "collected this month" and the 6-month trend approximate the
 * payment month with invoices.updated_at for paid/part_paid invoices —
 * there is no payments table, so amount_paid is attributed to the month
 * the invoice last changed.
 */
export async function getDashboard(profile: Profile): Promise<DashboardData> {
  const now = new Date();
  if (!isSupabaseConfigured) return zeroDashboard(now);
  const supabase = await createClient();
  if (!supabase) return zeroDashboard(now);

  const [leads, invoices, approvals, team] = await Promise.all([
    rows<Lead>(
      supabase
        .from("leads")
        .select(
          "id,client_name,service_name,status,deadline,created_at,assigned_to,created_by,payout_status,payout_paise",
        )
        .limit(2000),
    ),
    rows<Invoice>(
      supabase
        .from("invoices")
        .select("id,number,status,total_paise,amount_paid_paise,due_date,updated_at")
        .limit(2000),
    ),
    listApprovals(profile),
    // Dashboard only needs names for the workload list — not full profiles.
    isManagerOrAdmin(profile)
      ? rows<Pick<Profile, "id" | "full_name" | "email">>(
          supabase.from("profiles").select("id,full_name,email").limit(500),
        )
      : Promise.resolve([] as Pick<Profile, "id" | "full_name" | "email">[]),
  ]);

  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  const thisMonthKey = today.slice(0, 7);

  const overdue = leads.filter((l) => isOpenLead(l) && datePart(l.deadline) !== null && datePart(l.deadline)! < today);
  const dueTodayLeads = leads.filter((l) => isOpenLead(l) && datePart(l.deadline) === today);

  const liveInvoices = invoices.filter((inv) => inv.status !== "void");
  const collectedPaise = liveInvoices.reduce((sum, inv) => sum + inv.amount_paid_paise, 0);
  const outstandingPaise = invoices
    .filter((inv) => inv.status === "issued" || inv.status === "part_paid")
    .reduce((sum, inv) => sum + Math.max(inv.total_paise - inv.amount_paid_paise, 0), 0);
  const unpaidPastDue = invoices.filter(
    (inv) =>
      (inv.status === "issued" || inv.status === "part_paid") &&
      inv.amount_paid_paise < inv.total_paise &&
      datePart(inv.due_date) !== null &&
      datePart(inv.due_date)! < today,
  );

  const collectedInMonth = (monthKey: string) =>
    invoices
      .filter(
        (inv) =>
          (inv.status === "paid" || inv.status === "part_paid") &&
          inv.updated_at.slice(0, 7) === monthKey,
      )
      .reduce((sum, inv) => sum + inv.amount_paid_paise, 0);

  // Needs attention, ranked: overdue leads → approvals (manager/admin) →
  // unpaid invoices past due → due today. Oldest/most-overdue first.
  const ranked: (NeedsAttentionItem & { sortKey: string })[] = [
    ...overdue
      .slice()
      .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""))
      .map((lead) => ({
        kind: "overdue_lead" as const,
        id: lead.id,
        title: lead.client_name,
        detail: `${lead.service_name} · deadline ${datePart(lead.deadline)}`,
        href: "/leads",
        severity: "high" as const,
        sortKey: `0-${lead.deadline ?? ""}`,
      })),
    ...(isManagerOrAdmin(profile)
      ? approvals.map((item) => ({
          kind: "approval" as const,
          id: item.id,
          title: item.title,
          detail: `${item.entity} awaiting approval · ${item.detail}`,
          href: "/approvals",
          severity: "high" as const,
          sortKey: `1-${item.created_at}`,
        }))
      : []),
    ...unpaidPastDue
      .slice()
      .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))
      .map((inv) => ({
        kind: "unpaid_invoice" as const,
        id: inv.id,
        title: inv.number,
        detail: `Unpaid past due ${datePart(inv.due_date)}`,
        href: "/invoices",
        severity: "high" as const,
        sortKey: `2-${inv.due_date ?? ""}`,
      })),
    ...dueTodayLeads.map((lead) => ({
      kind: "due_today" as const,
      id: lead.id,
      title: lead.client_name,
      detail: `${lead.service_name} · due today`,
      href: "/leads",
      severity: "normal" as const,
      sortKey: `3-${lead.created_at}`,
    })),
  ];
  const attention: NeedsAttentionItem[] = ranked
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .slice(0, 12)
    .map(({ sortKey: _sortKey, ...item }) => item);

  // Workload per staff member (manager/admin only).
  const workloadByStaff: DashboardData["workloadByStaff"] = [];
  if (isManagerOrAdmin(profile)) {
    const names = new Map(team.map((member) => [member.id, member.full_name || member.email]));
    const byOwner = new Map<string, DashboardData["workloadByStaff"][number]>();
    for (const lead of leads) {
      const owner = lead.assigned_to ?? lead.created_by;
      const entry =
        byOwner.get(owner) ??
        { name: names.get(owner) ?? "Unknown", pending: 0, overdue: 0, completed: 0, payoutPaise: 0 };
      if (lead.status === "completed") entry.completed += 1;
      else if (isOpenLead(lead)) entry.pending += 1;
      if (isOpenLead(lead) && datePart(lead.deadline) !== null && datePart(lead.deadline)! < today) {
        entry.overdue += 1;
      }
      if (lead.payout_status === "approved" || lead.payout_status === "paid") {
        entry.payoutPaise += lead.payout_paise;
      }
      byOwner.set(owner, entry);
    }
    workloadByStaff.push(
      ...[...byOwner.values()].sort((a, b) => b.pending - a.pending || b.overdue - a.overdue),
    );
  }

  return {
    northStarPaise: collectedInMonth(thisMonthKey),
    northStarLabel: "Collected this month",
    collectedPaise,
    outstandingPaise,
    pendingApprovals: approvals.length,
    overdueLeads: overdue.length,
    dueToday: dueTodayLeads.length,
    expectedPayoutPaise: leads
      .filter((l) => l.payout_status === "pending")
      .reduce((sum, l) => sum + l.payout_paise, 0),
    approvedPayoutPaise: leads
      .filter((l) => l.payout_status === "approved")
      .reduce((sum, l) => sum + l.payout_paise, 0),
    needsAttention: attention,
    trend: trendMonths(now).map((m) => ({ label: m.label, valuePaise: collectedInMonth(m.key) })),
    workloadByStaff,
    statusCounts: LEAD_STATUS_LABELS.map(([status, label]) => ({
      label,
      count: leads.filter((l) => l.status === status).length,
    })),
  };
}

// -------------------------------------------------------------- palette

export interface PaletteRecordRow {
  label: string;
  sub: string;
  href: string;
  kind: string;
}

/**
 * ⌘K palette recents. Deliberately tiny: only the columns the palette
 * renders, hard-limited per entity. The layout runs on every page, so
 * this must never grow into full list fetches. RLS scopes every row;
 * callers pass only the sections the user may see.
 */
export async function listPaletteRecords(
  sections: readonly string[],
): Promise<PaletteRecordRow[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = await createClient();
  if (!supabase) return [];
  const has = (s: string) => sections.includes(s);
  const none = Promise.resolve([] as never[]);

  const [leads, customers, quotations, invoices, orders] = await Promise.all([
    has("leads")
      ? rows<Pick<Lead, "client_name" | "service_name">>(
          supabase
            .from("leads")
            .select("client_name,service_name")
            .order("created_at", { ascending: false })
            .limit(10),
        )
      : none,
    has("customers")
      ? rows<Pick<Customer, "id" | "name" | "brand" | "email" | "phone">>(
          supabase
            .from("customers")
            .select("id,name,brand,email,phone")
            .order("name", { ascending: true })
            .limit(10),
        )
      : none,
    has("quotations")
      ? rows<Pick<Quotation, "number"> & { customer: { name: string } | null }>(
          supabase
            .from("quotations")
            .select("number, customer:customers(name)")
            .order("created_at", { ascending: false })
            .limit(8),
        )
      : none,
    has("invoices")
      ? rows<Pick<Invoice, "id" | "number"> & { customer: { name: string } | null }>(
          supabase
            .from("invoices")
            .select("id,number, customer:customers(name)")
            .order("created_at", { ascending: false })
            .limit(8),
        )
      : none,
    has("orders")
      ? rows<Pick<Order, "service_name"> & { customer: { name: string } | null }>(
          supabase
            .from("orders")
            .select("service_name, customer:customers(name)")
            .order("created_at", { ascending: false })
            .limit(8),
        )
      : none,
  ]);

  return [
    ...leads.map((l) => ({ label: l.client_name, sub: l.service_name, href: "/leads", kind: "lead" })),
    ...customers.map((c) => ({
      label: c.name,
      sub: c.brand ?? c.email ?? c.phone ?? "Customer",
      href: `/customers?customer=${c.id}`,
      kind: "customer",
    })),
    ...quotations.map((q) => ({
      label: q.number,
      sub: q.customer?.name ?? "Quotation",
      href: "/quotations",
      kind: "quotation",
    })),
    ...invoices.map((i) => ({
      label: i.number,
      sub: i.customer?.name ?? "Invoice",
      href: `/invoices/${i.id}/print`,
      kind: "invoice",
    })),
    ...orders.map((o) => ({
      label: o.service_name,
      sub: o.customer?.name ?? "Order",
      href: "/orders",
      kind: "order",
    })),
  ];
}
