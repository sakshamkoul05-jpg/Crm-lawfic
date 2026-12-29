"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import {
  MIGRATION_0008_HINT, isMissingProfileColumn, parseCustomerProfile,
} from "../customer-profile";
import { canDelete, isManagerOrAdmin } from "../permissions";
import type { ActionResult, Customer } from "../types";
import { fail, fetchRow, formObject, guard, idFrom, ok, optText, optUuidField, uuidField, zodError } from "./helpers";

/**
 * Existing contact fields. The blueprint fields (profile/cover photo,
 * Title/First/Middle/Last, Date Of Birth) are parsed separately by
 * parseCustomerProfile in lib/customer-profile.ts, which also composes
 * `name` so every existing screen keeps reading one full-name field.
 */
const contactSchema = z.object({
  brand: optText(200),
  phone: optText(40),
  whatsapp: optText(40),
  email: z
    .union([z.email(), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null)),
  notes: optText(4000),
  assigned_to: optUuidField,
});

export async function createCustomer(formData: FormData): Promise<ActionResult> {
  const g = await guard("customers");
  if (!g.ok) return fail(g.error);
  const raw = formObject(formData);
  const contact = contactSchema.safeParse(raw);
  if (!contact.success) return fail(zodError(contact.error));
  // Blueprint starred fields are required on Add: Title*, First Name*,
  // Date Of Birth (Age)*.
  const profile = parseCustomerProfile(raw, { requireDob: true });
  if ("error" in profile) return fail(profile.error);

  // Staff cannot assign work to someone else.
  const assignedTo = isManagerOrAdmin(g.profile) ? contact.data.assigned_to : g.profile.id;

  const { data, error } = await g.supabase
    .from("customers")
    .insert({ ...contact.data, ...profile.data, assigned_to: assignedTo, created_by: g.profile.id })
    .select("id")
    .single();
  if (error) return fail(isMissingProfileColumn(error.message) ? MIGRATION_0008_HINT : error.message);

  await writeAudit(g.supabase, g.profile.id, "customer.created", "customer", data.id, {
    name: profile.data.name,
  });
  revalidatePath("/customers");
  revalidatePath("/dashboard");
  return ok(data.id);
}

export async function updateCustomer(formData: FormData): Promise<ActionResult> {
  const g = await guard("customers");
  if (!g.ok) return fail(g.error);
  const raw = formObject(formData);
  const idParsed = uuidField.safeParse(raw.id);
  if (!idParsed.success) return fail("id: must be a valid id");
  const contact = contactSchema.safeParse(raw);
  if (!contact.success) return fail(zodError(contact.error));

  const existing = await fetchRow<Customer & Record<string, unknown>>(
    g.supabase,
    "customers",
    idParsed.data,
  );
  if (!existing) return fail("Customer not found.");
  if (
    !isManagerOrAdmin(g.profile) &&
    existing.created_by !== g.profile.id &&
    existing.assigned_to !== g.profile.id
  ) {
    return fail("You can only edit your own customers.");
  }

  // Backward compatibility: a pre-blueprint customer (no DOB on record)
  // is not blocked from an edit; once a DOB exists it stays required.
  const profile = parseCustomerProfile(raw, {
    requireDob: Boolean(existing.date_of_birth),
  });
  if ("error" in profile) return fail(profile.error);

  const patch = { ...contact.data, ...profile.data };
  if (!isManagerOrAdmin(g.profile)) patch.assigned_to = existing.assigned_to;

  const { error } = await g.supabase.from("customers").update(patch).eq("id", idParsed.data);
  if (error) return fail(isMissingProfileColumn(error.message) ? MIGRATION_0008_HINT : error.message);

  await writeAudit(g.supabase, g.profile.id, "customer.updated", "customer", idParsed.data, {
    name: profile.data.name,
  });
  revalidatePath("/customers");
  return ok(idParsed.data);
}

export async function deleteCustomer(input: string | FormData): Promise<ActionResult> {
  const g = await guard("customers");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "customer")) return fail("Only an admin can delete customers.");
  const id = idFrom(input);
  if (!uuidField.safeParse(id).success) return fail("id: must be a valid id");

  const existing = await fetchRow<Customer & Record<string, unknown>>(g.supabase, "customers", id);
  if (!existing) return fail("Customer not found.");

  const { error } = await g.supabase.from("customers").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "customer.deleted", "customer", id, {
    name: existing.name,
  });
  revalidatePath("/customers");
  revalidatePath("/dashboard");
  return ok(id);
}
