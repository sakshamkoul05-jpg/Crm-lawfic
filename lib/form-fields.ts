import { z } from "zod";
import type { LineItem } from "./types";

/**
 * Pure form/JSON field schemas + line parsing. Split from
 * lib/actions/helpers.ts (which pulls Next/Supabase) so these are
 * unit-testable in plain Node. Optional fields accept null as well as
 * "" / missing: the document form's lines JSON sends null for
 * service_id/deliverables on custom lines (29 Dec 2026 bug:
 * "0.service_id: Invalid input" blocked invoice generation).
 */

/** First zod issue as "field: message". */
export function zodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid input.";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

export const uuidField = z.uuid("must be a valid id");
/** Optional uuid: "" / missing / null (JSON lines send null) → null. */
export const optUuidField = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

export const optText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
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
  .nullish()
  .transform((v, ctx) => {
    if (v === undefined || v === null) return 0;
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
  .nullish()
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
  govt_fee: z.union([z.string(), z.number()]).nullish(),
  professional_fee: z.union([z.string(), z.number()]).nullish(),
  // … or explicit paise, which takes precedence when present.
  govt_fee_paise: z.number().int().min(0).nullish(),
  professional_fee_paise: z.number().int().min(0).nullish(),
  qty: z.number().positive().max(100000).nullish(),
  deliverables: z.string().max(4000).nullish(),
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
    const govt = line.govt_fee_paise ?? (line.govt_fee != null ? rupeesToPaise(line.govt_fee) : 0);
    const prof =
      line.professional_fee_paise ??
      (line.professional_fee != null ? rupeesToPaise(line.professional_fee) : 0);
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

