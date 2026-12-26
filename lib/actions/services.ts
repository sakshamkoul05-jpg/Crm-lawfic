"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import { canDelete, isAdmin } from "../permissions";
import type { ActionResult, Service } from "../types";
import {
  fail,
  fetchRow,
  formObject,
  guard,
  idFrom,
  moneyFallback,
  moneyField,
  ok,
  optText,
  uuidField,
  zodError,
} from "./helpers";

const serviceSchema = z.object({
  name: z.string().trim().min(1, "service name is required").max(200),
  category: z.string().trim().min(1, "category is required").max(120),
  govt_fee: moneyField,
  professional_fee: moneyField,
  turnaround: optText(120),
  is_active: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0", "on", ""])])
    .optional()
    .transform((v) => v === undefined || v === true || v === "true" || v === "1" || v === "on"),
  sort_order: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      const n = typeof v === "string" ? Number(v) : v;
      return Number.isFinite(n) ? Math.trunc(n as number) : 0;
    }),
});

/** Create or update a catalogue service. Admin only (RLS write policy). */
export async function upsertService(formData: FormData): Promise<ActionResult> {
  const g = await guard("services");
  if (!g.ok) return fail(g.error);
  if (!isAdmin(g.profile)) return fail("Only an admin can manage services.");

  const raw = moneyFallback(formObject(formData), [
    ["govt_fee", "govt_fee_paise"],
    ["professional_fee", "professional_fee_paise"],
  ]);
  const parsed = serviceSchema.safeParse(raw);
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const row = {
    name: d.name,
    category: d.category,
    govt_fee_paise: d.govt_fee,
    professional_fee_paise: d.professional_fee,
    turnaround: d.turnaround,
    is_active: d.is_active,
    sort_order: d.sort_order,
  };

  if (raw.id) {
    if (!uuidField.safeParse(raw.id).success) return fail("id: must be a valid id");
    const existing = await fetchRow<Service & Record<string, unknown>>(
      g.supabase,
      "services",
      raw.id,
    );
    if (!existing) return fail("Service not found.");
    const { error } = await g.supabase.from("services").update(row).eq("id", raw.id);
    if (error) return fail(error.message);
    await writeAudit(g.supabase, g.profile.id, "service.updated", "service", raw.id, {
      name: d.name,
    });
    revalidatePath("/services");
    return ok(raw.id);
  }

  const { data, error } = await g.supabase.from("services").insert(row).select("id").single();
  if (error) return fail(error.message);
  await writeAudit(g.supabase, g.profile.id, "service.created", "service", data.id, {
    name: d.name,
  });
  revalidatePath("/services");
  return ok(data.id);
}

export async function deleteService(input: string | FormData): Promise<ActionResult> {
  const g = await guard("services");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "service")) return fail("Only an admin can delete services.");
  const id = idFrom(input);
  const existing = await fetchRow<Service & Record<string, unknown>>(g.supabase, "services", id);
  if (!existing) return fail("Service not found.");

  const { error } = await g.supabase.from("services").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "service.deleted", "service", id, {
    name: existing.name,
  });
  revalidatePath("/services");
  return ok(id);
}
