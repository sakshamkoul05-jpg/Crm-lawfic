import { SECTIONS, type ApprovalStatus, type Profile, type Role, type Section } from "./types";

/**
 * Pure permission rules. These mirror the database RLS policies exactly —
 * the DB is the security boundary; this module exists so server actions and
 * UI make the same decision and so the rules are unit-testable.
 */

const ROLE_DEFAULT_SECTIONS: Record<Role, Section[]> = {
  admin: [...SECTIONS],
  manager: ["dashboard", "leads", "customers", "quotations", "invoices", "orders", "services", "approvals", "team", "reports", "audit"],
  staff: ["dashboard", "leads", "customers", "quotations", "invoices", "orders", "services"],
};

export function visibleSections(profile: Pick<Profile, "role" | "sections">): Section[] {
  const defaults = new Set(ROLE_DEFAULT_SECTIONS[profile.role]);
  return SECTIONS.filter((s) => {
    const override = profile.sections?.[s];
    if (typeof override === "boolean") return override;
    return defaults.has(s);
  });
}

export function canSeeSection(profile: Pick<Profile, "role" | "sections">, section: Section): boolean {
  return visibleSections(profile).includes(section);
}

export const isAdmin = (p: Pick<Profile, "role">) => p.role === "admin";
export const isManagerOrAdmin = (p: Pick<Profile, "role">) => p.role === "admin" || p.role === "manager";

/** Staff work locks once submitted. Only draft / sent_back are editable by staff. */
export function isLockedForStaff(status: ApprovalStatus): boolean {
  return status === "submitted" || status === "approved" || status === "rejected";
}

export interface RecordOwnership {
  created_by: string;
  assigned_to?: string | null;
  approval_status: ApprovalStatus;
}

export function canEditRecord(profile: Profile, record: RecordOwnership): boolean {
  if (!profile.is_active) return false;
  if (profile.role === "admin" || profile.role === "manager") return true;
  const mine = record.created_by === profile.id || record.assigned_to === profile.id;
  return mine && !isLockedForStaff(record.approval_status);
}

export function canSubmitRecord(profile: Profile, record: RecordOwnership): boolean {
  return canEditRecord(profile, record) && record.approval_status !== "submitted";
}

export function canApprove(profile: Profile): boolean {
  return profile.is_active && isManagerOrAdmin(profile);
}

/**
 * Delete rules: staff NEVER delete. Admin deletes everything.
 * Manager deletes quotations/invoices ONLY if admin granted manager_can_delete.
 */
export function canDelete(
  profile: Profile,
  entity: "lead" | "customer" | "quotation" | "invoice" | "folder" | "file" | "order" | "service",
): boolean {
  if (!profile.is_active) return false;
  if (profile.role === "admin") return true;
  if (profile.role === "manager" && profile.manager_can_delete) {
    return entity === "quotation" || entity === "invoice";
  }
  return false;
}

export function canManageTeam(profile: Profile): boolean {
  return profile.is_active && isManagerOrAdmin(profile);
}

/** Manager may manage staff only; only admin creates/promotes managers or admins. */
export function canCreateRole(profile: Profile, targetRole: Role): boolean {
  if (!profile.is_active) return false;
  if (profile.role === "admin") return true;
  if (profile.role === "manager") return targetRole === "staff";
  return false;
}

export function canManagePermissions(profile: Profile): boolean {
  return profile.is_active && profile.role === "admin";
}

export function staffCanSeeRecord(profile: Profile, record: RecordOwnership): boolean {
  if (profile.role !== "staff") return true;
  return record.created_by === profile.id || record.assigned_to === profile.id;
}

/** 50/25/25 split of a total, in paise, remainder-safe. */
export function paymentSplit(totalPaise: number): [number, number, number] {
  const first = Math.round(totalPaise * 0.5);
  const second = Math.round(totalPaise * 0.25);
  return [first, second, totalPaise - first - second];
}

/** GST applies to the professional fee only, never the government fee. */
export function computeTotals(lines: { govt_fee_paise: number; professional_fee_paise: number }[], gstRateBp: number) {
  const govt = lines.reduce((s, l) => s + l.govt_fee_paise, 0);
  const professional = lines.reduce((s, l) => s + l.professional_fee_paise, 0);
  const gst = Math.round((professional * gstRateBp) / 10000);
  return {
    govt_total_paise: govt,
    professional_total_paise: professional,
    gst_amount_paise: gst,
    total_paise: govt + professional + gst,
  };
}
