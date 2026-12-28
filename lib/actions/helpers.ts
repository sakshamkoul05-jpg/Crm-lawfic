import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getProfile } from "../auth";
import { canSeeSection } from "../permissions";
import { isSupabaseConfigured } from "../supabase/config";
import { createClient } from "../supabase/server";
import type { ActionResult, LineItem, Profile, Section } from "../types";
export {
  gstRateBp, moneyFallback, moneyField, optDateField, optText,
  optUuidField, parseLines, rupeesToPaise, uuidField, zodError,
} from "../form-fields";

/**
 * Shared server-action plumbing. Deliberately NOT a "use server" file:
 * these are internal utilities imported by the action modules, and a
 * "use server" file may only export async functions.
 *
 * Every action follows the same shape: guard(section) → zod-validate →
 * re-check role/ownership/state via lib/permissions → mutate → audit →
 * revalidatePath → return ActionResult. Client-supplied ids, roles and
 * amounts are never trusted; totals are recomputed server-side.
 */

export const fail = (error: string): ActionResult => ({ ok: false, error });
export const ok = (id?: string): ActionResult => (id ? { ok: true, id } : { ok: true });

export type Guard =
  | { ok: true; profile: Profile; supabase: SupabaseClient }
  | { ok: false; error: string };

/** Auth + section gate shared by every CRM action. */
export async function guard(section: Section): Promise<Guard> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: "Supabase is not configured yet. Complete /setup first." };
  }
  const profile = await getProfile();
  if (!profile) return { ok: false, error: "You are not signed in, or your account has no access." };
  if (!canSeeSection(profile, section)) {
    return { ok: false, error: "You do not have access to this section." };
  }
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Supabase is not configured yet. Complete /setup first." };
  return { ok: true, profile, supabase };
}


/** String entries of a FormData as a plain object (files excluded). */
export function formObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

/** Accept an id passed directly or inside FormData (field `id` by default). */
export function idFrom(input: string | FormData, field = "id"): string {
  if (typeof input === "string") return input;
  const value = input.get(field);
  return typeof value === "string" ? value : "";
}

/** Fetch one row by id (RLS-filtered); null when missing/invisible. */
export async function fetchRow<T extends Record<string, unknown>>(
  supabase: SupabaseClient,
  table: string,
  id: string,
): Promise<T | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await supabase.from(table).select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data as T;
}

/**
 * Verify every line's service_id exists before creating a document, so a
 * bad id fails cleanly instead of orphaning a parent row whose rollback
 * delete staff RLS would refuse. (Staff only see active services, so a
 * line referencing an inactive service is rejected for them.)
 */
export async function validateLineServices(
  supabase: SupabaseClient,
  lines: LineItem[],
): Promise<string | null> {
  const ids = [...new Set(lines.map((l) => l.service_id).filter(Boolean))] as string[];
  if (ids.length === 0) return null;
  const { data, error } = await supabase.from("services").select("id").in("id", ids);
  if (error) return error.message;
  if ((data ?? []).length !== ids.length) return "lines: unknown service selected";
  return null;
}

/** Insert line rows for a quotation/invoice parent. */
export async function insertLines(
  supabase: SupabaseClient,
  table: "quotation_lines" | "invoice_lines",
  parentKey: "quotation_id" | "invoice_id",
  parentId: string,
  lines: LineItem[],
): Promise<string | null> {
  const rows = lines.map((line, i) => ({
    [parentKey]: parentId,
    service_id: line.service_id ?? null,
    description: line.description,
    govt_fee_paise: line.govt_fee_paise,
    professional_fee_paise: line.professional_fee_paise,
    sort_order: i,
    ...(table === "invoice_lines"
      ? { qty: line.qty ?? 1, deliverables: line.deliverables ?? null }
      : {}),
  }));
  let { error } = await supabase.from(table).insert(rows);
  if (error && /qty|deliverables/.test(error.message)) {
    // Migration 0005 not run yet — insert without the crest columns.
    const stripped = rows.map(({ qty: _q, deliverables: _d, ...rest }) => rest);
    ({ error } = await supabase.from(table).insert(stripped));
  }
  return error ? error.message : null;
}
