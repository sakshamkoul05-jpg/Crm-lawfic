"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import { getProfile } from "../auth";
import { SITE_URL, isSupabaseConfigured } from "../supabase/config";
import { createClient } from "../supabase/server";
import type { ActionResult } from "../types";
import { fail, formObject, ok, zodError } from "./helpers";

const NOT_CONFIGURED = "Supabase is not configured yet. Complete /setup first.";

const signInSchema = z.object({
  email: z.email("enter a valid email"),
  password: z.string().min(1, "password is required"),
});

export async function signIn(formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured) return fail(NOT_CONFIGURED);
  const parsed = signInSchema.safeParse(formObject(formData));
  if (!parsed.success) return fail(zodError(parsed.error));

  const supabase = await createClient();
  if (!supabase) return fail(NOT_CONFIGURED);

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return fail("Invalid email or password.");

  // A valid auth user with no (or an inactive) profile has no CRM access.
  const profile = await getProfile();
  if (!profile) {
    await supabase.auth.signOut();
    return fail("This account has no CRM access. Ask an admin to invite you.");
  }

  await writeAudit(supabase, profile.id, "auth.sign_in", "profile", profile.id, {});
  revalidatePath("/", "layout");
  return ok(profile.id);
}

export async function signOut(): Promise<ActionResult> {
  if (!isSupabaseConfigured) return ok();
  const supabase = await createClient();
  if (!supabase) return ok();
  const profile = await getProfile();
  if (profile) await writeAudit(supabase, profile.id, "auth.sign_out", "profile", profile.id, {});
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  return ok();
}

const resetRequestSchema = z.object({ email: z.email("enter a valid email") });

export async function requestPasswordReset(formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured) return fail(NOT_CONFIGURED);
  const parsed = resetRequestSchema.safeParse(formObject(formData));
  if (!parsed.success) return fail(zodError(parsed.error));

  const supabase = await createClient();
  if (!supabase) return fail(NOT_CONFIGURED);

  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: SITE_URL ? `${SITE_URL}/reset-password` : undefined,
  });
  // Always succeed: never reveal whether an email has an account.
  return ok();
}

const updatePasswordSchema = z
  .object({
    password: z.string().min(8, "password must be at least 8 characters").max(200),
    confirm_password: z.string().optional(),
  })
  .refine((v) => !v.confirm_password || v.confirm_password === v.password, {
    message: "passwords do not match",
    path: ["confirm_password"],
  });

/** Sets a new password for the current (recovery or signed-in) session. */
export async function updatePassword(formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured) return fail(NOT_CONFIGURED);
  const parsed = updatePasswordSchema.safeParse(formObject(formData));
  if (!parsed.success) return fail(zodError(parsed.error));

  const supabase = await createClient();
  if (!supabase) return fail(NOT_CONFIGURED);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Your reset link has expired. Request a new one.");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(error.message);

  const profile = await getProfile();
  if (profile) {
    await writeAudit(supabase, profile.id, "auth.password_updated", "profile", profile.id, {});
  }
  revalidatePath("/", "layout");
  return ok();
}
