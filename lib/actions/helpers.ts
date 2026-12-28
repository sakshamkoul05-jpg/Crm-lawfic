import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getProfile } from "../auth";
import { canSeeSection } from "../permissions";
import { isSupabaseConfigured } from "../supabase/config";
import { createClient } from "../supabase/server";
import type { ActionResult, LineItem, Profile, Section } from "../types";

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

/** First zod issue as "field: message". */
export function zodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid input.";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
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

export const uuidField = z.uuid("must be a valid id");
/** Optional uuid from a form: "" / missing → null. */
export const optUuidField = z
  .union([z.uuid(), z.literal("")])
  .optional()
  .transform((v) => (v ? v : null));

export const optText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

/** Rupees string/number from a form → integer paise. Rejects negatives/NaN. */
export function rupeesToPaise(value: string | number): number | null {
  const cleaned = typeof value === "string" ? value.replace(/[₹,\s]/g, "") : value;
  if (cleaned === "") return 0;
  const rupees = typeof cleaned === "number" ? cleaned : Number(cleaned);
  if (!Number.isFinite(rupees) || rupees < 0) return null;
  return Math.round(rupees * 100);
}

/**
 * If a form sent only the *_paise spelling of a money field, derive the
 * rupee spelling the schemas read. When both are sent they agree (the
 * rupee value wins). Mutates and returns `raw`.
 */
export function moneyFallback(
  raw: Record<string, string>,
  pairs: [rupeeName: string, paiseName: string][],
): Record<string, string> {
  for (const [rupeeName, paiseName] of pairs) {
    if ((raw[rupeeName] === undefined || raw[rupeeName] === "") && raw[paiseName]) {
      const paise = Number(raw[paiseName]);
      if (Number.isFinite(paise)) raw[rupeeName] = String(paise / 100);
    }
  }
  return raw;
}

export const moneyField = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined) return 0;
    const paise = rupeesToPaise(v);
    if (paise === null) {
      ctx.addIssue({ code: "custom", message: "must be a non-negative amount" });
      return z.NEVER;
    }
    return paise;
  });

/** Optional ISO date/datetime from a form: "" / missing → null. */
export const optDateField = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (Number.isNaN(Date.parse(v))) {
      ctx.addIssue({ code: "custom", message: "must be a valid date" });
      return z.NEVER;
    }
    return v;
  });

/**
 * GST rate: accepts gst_rate_bp (basis points, 1800 = 18%) or
 * gst_rate_percent (18). Defaults to 18%.
 */
export function gstRateBp(input: { gst_rate_bp?: string; gst_rate_percent?: string }): number | null {
  if (input.gst_rate_bp) {
    const bp = Number(input.gst_rate_bp);
    return Number.isInteger(bp) && bp >= 0 && bp <= 10000 ? bp : null;
  }
  if (input.gst_rate_percent) {
    const pct = Number(input.gst_rate_percent);
    return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? Math.round(pct * 100) : null;
  }
  return 1800;
}

const lineInputSchema = z.object({
  description: z.string().trim().min(1, "line description is required").max(500),
  service_id: optUuidField,
  // Rupees (form convention) …
  govt_fee: z.union([z.string(), z.number()]).optional(),
  professional_fee: z.union([z.string(), z.number()]).optional(),
  // … or explicit paise, which takes precedence when present.
  govt_fee_paise: z.number().int().min(0).optional(),
  professional_fee_paise: z.number().int().min(0).optional(),
  qty: z.number().positive().max(100000).optional(),
  deliverables: z.string().max(4000).optional().nullable(),
});

/**
 * Parse the "lines" JSON string field into LineItems with integer paise.
 * Returns an error string instead of throwing.
 */
export function parseLines(raw: string | undefined): { lines: LineItem[] } | { error: string } {
  if (!raw) return { error: "lines: at least one line item is required" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "lines: must be valid JSON" };
  }
  const result = z.array(lineInputSchema).min(1, "at least one line item is required").max(100).safeParse(parsed);
  if (!result.success) return { error: zodError(result.error) };

  const lines: LineItem[] = [];
  for (const line of result.data) {
    const govt = line.govt_fee_paise ?? (line.govt_fee !== undefined ? rupeesToPaise(line.govt_fee) : 0);
    const prof =
      line.professional_fee_paise ??
      (line.professional_fee !== undefined ? rupeesToPaise(line.professional_fee) : 0);
    if (govt === null || prof === null) return { error: "lines: amounts must be non-negative" };
    lines.push({
      service_id: line.service_id,
      description: line.description,
      govt_fee_paise: govt,
      professional_fee_paise: prof,
      qty: line.qty ?? 1,
      deliverables: line.deliverables?.trim() ? line.deliverables.trim() : null,
    });
  }
  return { lines };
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
