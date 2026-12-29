export type Role = "admin" | "manager" | "staff";
export type ApprovalStatus = "draft" | "submitted" | "approved" | "sent_back" | "rejected";

export const SECTIONS = [
  "dashboard",
  "leads",
  "customers",
  "quotations",
  "invoices",
  "orders",
  "services",
  "approvals",
  "team",
  "reports",
  "audit",
  "permissions",
] as const;
export type Section = (typeof SECTIONS)[number];

export const SECTION_LABELS: Record<Section, string> = {
  dashboard: "Dashboard",
  leads: "Lead Tracking",
  customers: "Customers",
  quotations: "Quotations",
  invoices: "Invoices",
  orders: "Orders",
  services: "Services",
  approvals: "Approvals",
  team: "Team",
  reports: "Reports",
  audit: "Audit Log",
  permissions: "Permission Centre",
};

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  /** Admin-granted: manager may delete quotations/invoices. Default false. */
  manager_can_delete: boolean;
  /** Section visibility. Empty object = role defaults. */
  sections: Partial<Record<Section, boolean>>;
  /** Action permissions. Empty object = role defaults. */
  permissions: Record<string, boolean>;
  created_at: string;
}

export interface Customer {
  id: string;
  /** Composed full name (Title First Middle Last) — every screen reads this. */
  name: string;
  /** Blueprint name parts + DOB + profile/cover (migration 0008); absent before it runs. */
  title?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  date_of_birth?: string | null;
  profile_kind?: "upload" | "system" | "solid" | "avatar" | null;
  profile_value?: string | null;
  cover_kind?: "upload" | "system" | "solid" | "avatar" | null;
  cover_value?: string | null;
  brand: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  created_by: string;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

export type LeadStatus =
  | "new" | "contacted" | "docs_pending" | "in_progress"
  | "completed" | "lost";
export type PaymentStatus = "unpaid" | "part_paid" | "paid";
export type Priority = "low" | "normal" | "high" | "urgent";

export interface Lead {
  id: string;
  client_name: string;
  phone: string | null;
  whatsapp: string | null;
  customer_id: string | null;
  service_id: string | null;
  service_name: string;
  source: string | null;
  status: LeadStatus;
  priority: Priority;
  assigned_to: string | null;
  created_by: string;
  deadline: string | null;
  follow_up_at: string | null;
  quote_amount_paise: number;
  payment_status: PaymentStatus;
  payout_paise: number;
  payout_status: "pending" | "approved" | "paid";
  notes: string | null;
  approval_status: ApprovalStatus;
  approval_comment: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  name: string;
  category: string;
  govt_fee_paise: number;
  professional_fee_paise: number;
  turnaround: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface LineItem {
  id?: string;
  service_id?: string | null;
  description: string;
  govt_fee_paise: number;
  professional_fee_paise: number;
  /** Crest template (migration 0005); absent before it runs. */
  qty?: number;
  deliverables?: string | null;
  sort_order?: number;
}

export interface Quotation {
  id: string;
  number: string;
  customer_id: string;
  created_by: string;
  assigned_to: string | null;
  status: "draft" | "sent" | "accepted" | "declined" | "expired";
  approval_status: ApprovalStatus;
  approval_comment: string | null;
  govt_total_paise: number;
  professional_total_paise: number;
  gst_rate_bp: number;
  gst_amount_paise: number;
  total_paise: number;
  valid_until: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  lines?: LineItem[];
  customer?: Pick<Customer, "id" | "name" | "brand"> | null;
}

export interface Invoice {
  id: string;
  number: string;
  customer_id: string;
  quotation_id: string | null;
  folder_id: string | null;
  created_by: string;
  assigned_to: string | null;
  status: "draft" | "saved" | "issued" | "part_paid" | "paid" | "void";
  approval_status: ApprovalStatus;
  approval_comment: string | null;
  govt_total_paise: number;
  professional_total_paise: number;
  gst_rate_bp: number;
  gst_amount_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  due_date: string | null;
  notes: string | null;
  /** Invoice template (migration 0004/0005); absent before it runs. */
  template?: "crest" | "royal-ink" | "ivory-arch" | "emerald-seal" | "minimal-crest" | "sapphire-court" | "champagne-monogram";
  /** Crest document fields (migration 0005); absent before it runs. */
  doc_type?: "quotation" | "invoice";
  discount_mode?: "flat" | "percent";
  discount_value?: number;
  discount_amount_paise?: number;
  contact_person?: string | null;
  client_address?: string | null;
  display_number?: string | null;
  doc_date?: string | null;
  payment_percent?: number;
  payment_note?: string | null;
  renewal_text?: string | null;
  include_terms?: boolean;
  terms_title?: string | null;
  terms_body?: string | null;
  created_at: string;
  updated_at: string;
  lines?: LineItem[];
  customer?: Pick<Customer, "id" | "name" | "brand"> & Partial<Pick<Customer, "phone" | "email">> | null;
}

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  customer_id: string | null;
  created_by: string;
  /** Manual sibling order (migration 0004); absent before it runs. */
  sort_order?: number;
  created_at: string;
}

export interface InvoiceShareLink {
  id: string;
  invoice_id: string;
  template: "crest" | "royal-ink" | "ivory-arch" | "emerald-seal" | "minimal-crest" | "sapphire-court" | "champagne-monogram";
  created_by: string;
  expires_at: string;
  revoked_at: string | null;
  last_viewed_at: string | null;
  view_count: number;
  created_at: string;
}

export interface CrmFile {
  id: string;
  folder_id: string | null;
  invoice_id: string | null;
  name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_by: string;
  created_at: string;
}

export interface Order {
  id: string;
  customer_id: string;
  service_id: string | null;
  service_name: string;
  status: "received" | "docs_pending" | "in_progress" | "filed" | "delivered" | "cancelled";
  approval_status: ApprovalStatus;
  approval_comment: string | null;
  assigned_to: string | null;
  created_by: string;
  deadline: string | null;
  amount_paise: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, "id" | "name" | "brand"> | null;
}

export interface AuditEntry {
  id: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
  actor?: Pick<Profile, "id" | "full_name" | "email" | "role"> | null;
}

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

export const inr = (paise: number) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: paise % 100 ? 2 : 0 });
