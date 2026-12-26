import assert from "node:assert/strict";
import { register } from "node:module";
import { describe, test } from "node:test";

/**
 * lib/permissions.ts imports "./types" without an extension (bundler
 * resolution). Node's ESM loader needs the extension, so register a tiny
 * resolve hook that appends ".ts" to extensionless relative imports.
 * Run: node --experimental-strip-types --test tests/permissions.test.ts
 */
const hook = `
export async function resolve(specifier, context, next) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\\.[a-z]+$/i.test(specifier)) {
    try { return await next(specifier + ".ts", context); } catch {}
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);

const {
  canApprove,
  canCreateRole,
  canDelete,
  canEditRecord,
  canManagePermissions,
  canManageTeam,
  canSeeSection,
  canSubmitRecord,
  computeTotals,
  isAdmin,
  isLockedForStaff,
  isManagerOrAdmin,
  paymentSplit,
  staffCanSeeRecord,
  visibleSections,
} = (await import("../lib/permissions.ts" as string)) as typeof import("../lib/permissions");
const { SECTIONS } = (await import("../lib/types.ts" as string)) as typeof import("../lib/types");

type Role = "admin" | "manager" | "staff";

function profile(role: Role, overrides: Record<string, unknown> = {}) {
  return {
    id: `${role}-1`,
    email: `${role}@lawfic.example`,
    full_name: role,
    role,
    is_active: true,
    manager_can_delete: false,
    sections: {},
    permissions: {},
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const admin = profile("admin");
const manager = profile("manager");
const managerDeleter = profile("manager", { manager_can_delete: true });
const staff = profile("staff");
const inactiveAdmin = profile("admin", { is_active: false });
const inactiveManager = profile("manager", { is_active: false, manager_can_delete: true });
const inactiveStaff = profile("staff", { is_active: false });

describe("visibleSections / canSeeSection", () => {
  test("admin sees every section by default", () => {
    assert.deepEqual(visibleSections(admin), [...SECTIONS]);
  });

  test("manager defaults: everything except permissions", () => {
    const sections = visibleSections(manager);
    assert.ok(!sections.includes("permissions"));
    for (const s of SECTIONS.filter((x) => x !== "permissions")) {
      assert.ok(sections.includes(s), `manager should see ${s}`);
    }
  });

  test("staff defaults: core work sections only", () => {
    assert.deepEqual(visibleSections(staff), [
      "dashboard",
      "leads",
      "customers",
      "quotations",
      "invoices",
      "orders",
      "services",
    ]);
    for (const hidden of ["approvals", "team", "reports", "audit", "permissions"] as const) {
      assert.equal(canSeeSection(staff, hidden), false, `staff must not see ${hidden}`);
    }
  });

  test("override false hides a default section", () => {
    const p = profile("staff", { sections: { invoices: false } });
    assert.equal(canSeeSection(p, "invoices"), false);
    assert.equal(canSeeSection(p, "leads"), true);
  });

  test("override true grants a non-default section", () => {
    const p = profile("staff", { sections: { reports: true } });
    assert.equal(canSeeSection(p, "reports"), true);
  });

  test("admin can have a section hidden by override", () => {
    const p = profile("admin", { sections: { audit: false } });
    assert.equal(canSeeSection(p, "audit"), false);
    assert.equal(canSeeSection(p, "permissions"), true);
  });

  test("section order follows SECTIONS regardless of overrides", () => {
    const p = profile("staff", { sections: { permissions: true, dashboard: false } });
    const sections = visibleSections(p);
    assert.equal(sections[sections.length - 1], "permissions");
    assert.ok(!sections.includes("dashboard"));
  });
});

describe("role helpers", () => {
  test("isAdmin / isManagerOrAdmin", () => {
    assert.equal(isAdmin(admin), true);
    assert.equal(isAdmin(manager), false);
    assert.equal(isAdmin(staff), false);
    assert.equal(isManagerOrAdmin(admin), true);
    assert.equal(isManagerOrAdmin(manager), true);
    assert.equal(isManagerOrAdmin(staff), false);
  });

  test("canApprove: manager/admin, active only", () => {
    assert.equal(canApprove(admin), true);
    assert.equal(canApprove(manager), true);
    assert.equal(canApprove(staff), false);
    assert.equal(canApprove(inactiveAdmin), false);
    assert.equal(canApprove(inactiveManager), false);
  });

  test("canManageTeam: manager/admin, active only", () => {
    assert.equal(canManageTeam(admin), true);
    assert.equal(canManageTeam(manager), true);
    assert.equal(canManageTeam(staff), false);
    assert.equal(canManageTeam(inactiveManager), false);
  });

  test("canManagePermissions: admin only, active only", () => {
    assert.equal(canManagePermissions(admin), true);
    assert.equal(canManagePermissions(manager), false);
    assert.equal(canManagePermissions(staff), false);
    assert.equal(canManagePermissions(inactiveAdmin), false);
  });
});

describe("staff lock (isLockedForStaff / canEditRecord / canSubmitRecord)", () => {
  test("draft and sent_back are editable; submitted/approved/rejected lock", () => {
    assert.equal(isLockedForStaff("draft"), false);
    assert.equal(isLockedForStaff("sent_back"), false);
    assert.equal(isLockedForStaff("submitted"), true);
    assert.equal(isLockedForStaff("approved"), true);
    assert.equal(isLockedForStaff("rejected"), true);
  });

  type ApprovalStatus = "draft" | "submitted" | "approved" | "sent_back" | "rejected";
  const own = (approval_status: ApprovalStatus) => ({
    created_by: staff.id,
    assigned_to: null,
    approval_status,
  });

  test("staff edits own draft and sent_back records", () => {
    assert.equal(canEditRecord(staff, own("draft")), true);
    assert.equal(canEditRecord(staff, own("sent_back")), true);
  });

  test("staff cannot edit own submitted/approved/rejected records", () => {
    for (const status of ["submitted", "approved", "rejected"] as const) {
      assert.equal(canEditRecord(staff, own(status)), false, status);
    }
  });

  test("staff edits records assigned to them, not others'", () => {
    const assigned = { created_by: "someone-else", assigned_to: staff.id, approval_status: "draft" as const };
    const others = { created_by: "someone-else", assigned_to: "another", approval_status: "draft" as const };
    const unassigned = { created_by: "someone-else", assigned_to: null, approval_status: "draft" as const };
    assert.equal(canEditRecord(staff, assigned), true);
    assert.equal(canEditRecord(staff, others), false);
    assert.equal(canEditRecord(staff, unassigned), false);
  });

  test("manager/admin edit any record in any state", () => {
    for (const status of ["draft", "submitted", "approved", "sent_back", "rejected"] as const) {
      const record = { created_by: "x", assigned_to: null, approval_status: status };
      assert.equal(canEditRecord(manager, record), true, `manager ${status}`);
      assert.equal(canEditRecord(admin, record), true, `admin ${status}`);
    }
  });

  test("inactive profiles edit nothing", () => {
    assert.equal(canEditRecord(inactiveStaff, own("draft")), false);
    assert.equal(canEditRecord(inactiveAdmin, own("draft")), false);
    assert.equal(canEditRecord(inactiveManager, own("draft")), false);
  });

  test("canSubmitRecord follows edit rights and blocks re-submit", () => {
    assert.equal(canSubmitRecord(staff, own("draft")), true);
    assert.equal(canSubmitRecord(staff, own("sent_back")), true);
    assert.equal(canSubmitRecord(staff, own("submitted")), false);
    assert.equal(canSubmitRecord(staff, own("approved")), false);
    assert.equal(canSubmitRecord(staff, own("rejected")), false);
    // Manager can submit a draft, but not an already-submitted record.
    const record = { created_by: "x", assigned_to: null, approval_status: "draft" as const };
    assert.equal(canSubmitRecord(manager, record), true);
    assert.equal(canSubmitRecord(manager, { ...record, approval_status: "submitted" }), false);
  });

  test("staffCanSeeRecord: own/assigned only; manager/admin see all", () => {
    assert.equal(staffCanSeeRecord(staff, own("approved")), true);
    assert.equal(
      staffCanSeeRecord(staff, { created_by: "x", assigned_to: staff.id, approval_status: "draft" }),
      true,
    );
    assert.equal(
      staffCanSeeRecord(staff, { created_by: "x", assigned_to: null, approval_status: "draft" }),
      false,
    );
    assert.equal(
      staffCanSeeRecord(manager, { created_by: "x", assigned_to: null, approval_status: "draft" }),
      true,
    );
    assert.equal(
      staffCanSeeRecord(admin, { created_by: "x", assigned_to: null, approval_status: "draft" }),
      true,
    );
  });
});

describe("canDelete matrix", () => {
  const entities = [
    "lead",
    "customer",
    "quotation",
    "invoice",
    "folder",
    "file",
    "order",
    "service",
  ] as const;

  test("admin deletes everything", () => {
    for (const entity of entities) assert.equal(canDelete(admin, entity), true, entity);
  });

  test("staff never deletes anything", () => {
    for (const entity of entities) assert.equal(canDelete(staff, entity), false, entity);
  });

  test("manager without the flag deletes nothing", () => {
    for (const entity of entities) assert.equal(canDelete(manager, entity), false, entity);
  });

  test("manager with manager_can_delete deletes quotations/invoices only", () => {
    assert.equal(canDelete(managerDeleter, "quotation"), true);
    assert.equal(canDelete(managerDeleter, "invoice"), true);
    for (const entity of entities.filter((e) => e !== "quotation" && e !== "invoice")) {
      assert.equal(canDelete(managerDeleter, entity), false, entity);
    }
  });

  test("inactive profiles delete nothing, flag or not", () => {
    for (const entity of entities) {
      assert.equal(canDelete(inactiveAdmin, entity), false, entity);
      assert.equal(canDelete(inactiveManager, entity), false, entity);
      assert.equal(canDelete(inactiveStaff, entity), false, entity);
    }
  });
});

describe("canCreateRole", () => {
  test("admin creates any role", () => {
    for (const role of ["admin", "manager", "staff"] as const) {
      assert.equal(canCreateRole(admin, role), true, role);
    }
  });

  test("manager creates staff only", () => {
    assert.equal(canCreateRole(manager, "staff"), true);
    assert.equal(canCreateRole(manager, "manager"), false);
    assert.equal(canCreateRole(manager, "admin"), false);
  });

  test("staff creates nobody; inactive creates nobody", () => {
    for (const role of ["admin", "manager", "staff"] as const) {
      assert.equal(canCreateRole(staff, role), false, role);
      assert.equal(canCreateRole(inactiveAdmin, role), false, role);
      assert.equal(canCreateRole(inactiveManager, role), false, role);
    }
  });
});

describe("computeTotals — GST on professional fee only", () => {
  test("GST applies to professional fee, never government fee", () => {
    // Govt ₹10,000 + professional ₹5,000 at 18% → GST ₹900, total ₹15,900.
    const totals = computeTotals(
      [{ govt_fee_paise: 1_000_000, professional_fee_paise: 500_000 }],
      1800,
    );
    assert.deepEqual(totals, {
      govt_total_paise: 1_000_000,
      professional_total_paise: 500_000,
      gst_amount_paise: 90_000,
      total_paise: 1_590_000,
    });
  });

  test("government-only lines attract no GST", () => {
    const totals = computeTotals(
      [{ govt_fee_paise: 250_000, professional_fee_paise: 0 }],
      1800,
    );
    assert.equal(totals.gst_amount_paise, 0);
    assert.equal(totals.total_paise, 250_000);
  });

  test("sums across lines before applying GST", () => {
    const totals = computeTotals(
      [
        { govt_fee_paise: 100_000, professional_fee_paise: 100_000 },
        { govt_fee_paise: 50_000, professional_fee_paise: 200_000 },
        { govt_fee_paise: 0, professional_fee_paise: 0 },
      ],
      1800,
    );
    assert.equal(totals.govt_total_paise, 150_000);
    assert.equal(totals.professional_total_paise, 300_000);
    assert.equal(totals.gst_amount_paise, 54_000);
    assert.equal(totals.total_paise, 504_000);
  });

  test("zero GST rate and empty lines", () => {
    assert.equal(
      computeTotals([{ govt_fee_paise: 100, professional_fee_paise: 100 }], 0).total_paise,
      200,
    );
    assert.deepEqual(computeTotals([], 1800), {
      govt_total_paise: 0,
      professional_total_paise: 0,
      gst_amount_paise: 0,
      total_paise: 0,
    });
  });

  test("GST rounds to the nearest paise", () => {
    // 18% of 101 paise = 18.18 → 18; 18% of 103 = 18.54 → 19.
    assert.equal(
      computeTotals([{ govt_fee_paise: 0, professional_fee_paise: 101 }], 1800).gst_amount_paise,
      18,
    );
    assert.equal(
      computeTotals([{ govt_fee_paise: 0, professional_fee_paise: 103 }], 1800).gst_amount_paise,
      19,
    );
  });

  test("other GST rates (5%, 28%)", () => {
    const line = [{ govt_fee_paise: 0, professional_fee_paise: 100_000 }];
    assert.equal(computeTotals(line, 500).gst_amount_paise, 5_000);
    assert.equal(computeTotals(line, 2800).gst_amount_paise, 28_000);
  });
});

describe("paymentSplit — 50/25/25 remainder-safe", () => {
  test("even totals split exactly", () => {
    assert.deepEqual(paymentSplit(100_000), [50_000, 25_000, 25_000]);
    assert.deepEqual(paymentSplit(0), [0, 0, 0]);
  });

  test("odd paise never lost or invented", () => {
    for (const total of [1, 2, 3, 101, 999, 123_457, 1_590_001]) {
      const [a, b, c] = paymentSplit(total);
      assert.equal(a + b + c, total, `split of ${total} must sum back`);
      assert.ok(a >= 0 && b >= 0 && c >= 0, `split of ${total} must be non-negative`);
    }
    assert.deepEqual(paymentSplit(101), [51, 25, 25]);
    assert.deepEqual(paymentSplit(3), [2, 1, 0]);
  });

  test("first instalment is ~50%, second/third ~25%", () => {
    const [a, b, c] = paymentSplit(1_000_001);
    assert.ok(Math.abs(a - 500_000) <= 1);
    assert.ok(Math.abs(b - 250_000) <= 1);
    assert.ok(Math.abs(c - 250_000) <= 1);
  });
});
