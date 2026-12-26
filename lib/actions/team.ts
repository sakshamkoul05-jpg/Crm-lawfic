"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import { canCreateRole, canManagePermissions, canManageTeam } from "../permissions";
import { SITE_URL } from "../supabase/config";
import { createAdminClient, isServiceRoleConfigured } from "../supabase/admin";
import { SECTIONS, type ActionResult, type Profile, type Role } from "../types";
import { fail, fetchRow, formObject, guard, ok, uuidField, zodError } from "./helpers";

const inviteSchema = z.object({
  email: z.email("enter a valid email"),
  full_name: z.string().trim().min(1, "full name is required").max(200),
  role: z.enum(["admin", "manager", "staff"]),
});

/**
 * Invite a team member by email. Admin may invite any role; a manager may
 * invite staff only (canCreateRole). Uses the service-role client — the
 * caller's role is verified first, and the profile row is upserted with
 * the invited role so access is correct the moment they set a password.
 */
export async function inviteUser(
  input: FormData | { email: string; full_name: string; role: Role },
): Promise<ActionResult> {
  const g = await guard("team");
  if (!g.ok) return fail(g.error);
  if (!canManageTeam(g.profile)) return fail("Only a manager or admin can invite team members.");

  const parsed = inviteSchema.safeParse(input instanceof FormData ? formObject(input) : input);
  if (!parsed.success) return fail(zodError(parsed.error));
  const { email, full_name, role } = parsed.data;

  if (!canCreateRole(g.profile, role)) {
    return fail("A manager can only invite staff. Ask an admin to invite managers or admins.");
  }
  if (!isServiceRoleConfigured) {
    return fail(
      "SUPABASE_SERVICE_ROLE_KEY is not configured on the server, so invites cannot be sent. " +
        "Add it in the deployment environment (Supabase Dashboard → Project Settings → API).",
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: SITE_URL ? `${SITE_URL}/reset-password` : undefined,
    data: { full_name },
  });
  if (error || !data.user) {
    return fail(error?.message ?? "Could not send the invite.");
  }

  const { error: profileError } = await admin.from("profiles").upsert(
    {
      id: data.user.id,
      email,
      full_name,
      role,
      is_active: true,
    },
    { onConflict: "id" },
  );
  if (profileError) {
    return fail(
      `Invite sent, but the profile could not be created: ${profileError.message}. ` +
        "An admin must fix this before they can sign in.",
    );
  }

  await writeAudit(g.supabase, g.profile.id, "team.invited", "profile", data.user.id, {
    email,
    full_name,
    role,
  });
  revalidatePath("/team");
  revalidatePath("/permissions");
  return ok(data.user.id);
}

/**
 * Activate/deactivate a team member. Admin: anyone except themselves.
 * Manager: staff only (never managers/admins, never themselves).
 */
export async function setUserActive(
  input: string | FormData,
  active?: boolean,
): Promise<ActionResult> {
  const g = await guard("team");
  if (!g.ok) return fail(g.error);
  if (!canManageTeam(g.profile)) return fail("Only a manager or admin can manage the team.");

  let id: string;
  let nextActive: boolean;
  if (input instanceof FormData) {
    id = String(input.get("id") ?? "");
    const raw = input.get("is_active") ?? input.get("active");
    nextActive = raw === "true" || raw === "1" || raw === "on";
  } else {
    id = input;
    if (typeof active !== "boolean") return fail("active: must be true or false");
    nextActive = active;
  }
  if (!uuidField.safeParse(id).success) return fail("id: must be a valid id");
  if (id === g.profile.id) return fail("You cannot deactivate your own account.");

  const target = await fetchRow<Profile & Record<string, unknown>>(g.supabase, "profiles", id);
  if (!target) return fail("Team member not found.");
  if (g.profile.role === "manager" && target.role !== "staff") {
    return fail("A manager can only activate or deactivate staff.");
  }

  const { error } = await g.supabase
    .from("profiles")
    .update({ is_active: nextActive })
    .eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(
    g.supabase,
    g.profile.id,
    nextActive ? "team.activated" : "team.deactivated",
    "profile",
    id,
    { email: target.email, role: target.role },
  );
  revalidatePath("/team");
  revalidatePath("/permissions");
  return ok(id);
}

const permissionsSchema = z.object({
  sections: z.record(z.string(), z.boolean()).optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
  manager_can_delete: z.boolean().optional(),
  role: z.enum(["admin", "manager", "staff"]).optional(),
});

/**
 * Permission Centre writes — admin only (canManagePermissions), matching
 * the DB trigger that blocks non-admins changing these columns.
 */
export async function updateUserPermissions(
  id: string,
  input: {
    sections?: Partial<Record<string, boolean>>;
    permissions?: Record<string, boolean>;
    manager_can_delete?: boolean;
    role?: Role;
  },
): Promise<ActionResult> {
  const g = await guard("permissions");
  if (!g.ok) return fail(g.error);
  if (!canManagePermissions(g.profile)) {
    return fail("Only an admin can change roles and permissions.");
  }
  if (!uuidField.safeParse(id).success) return fail("id: must be a valid id");

  const parsed = permissionsSchema.safeParse(input);
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  if (d.sections) {
    for (const key of Object.keys(d.sections)) {
      if (!(SECTIONS as readonly string[]).includes(key)) {
        return fail(`sections: unknown section "${key}"`);
      }
    }
  }
  if (id === g.profile.id && d.role && d.role !== g.profile.role) {
    return fail("You cannot change your own role.");
  }

  const target = await fetchRow<Profile & Record<string, unknown>>(g.supabase, "profiles", id);
  if (!target) return fail("Team member not found.");

  const patch: Record<string, unknown> = {};
  if (d.sections !== undefined) patch.sections = d.sections;
  if (d.permissions !== undefined) patch.permissions = d.permissions;
  if (d.manager_can_delete !== undefined) patch.manager_can_delete = d.manager_can_delete;
  if (d.role !== undefined) patch.role = d.role;
  if (Object.keys(patch).length === 0) return ok(id);

  const { error } = await g.supabase.from("profiles").update(patch).eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "team.permissions_updated", "profile", id, {
    email: target.email,
    changed: Object.keys(patch),
    ...(d.role ? { role: d.role } : {}),
    ...(d.manager_can_delete !== undefined
      ? { manager_can_delete: d.manager_can_delete }
      : {}),
  });
  revalidatePath("/permissions");
  revalidatePath("/team");
  return ok(id);
}
