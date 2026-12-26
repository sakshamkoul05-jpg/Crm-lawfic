"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import { canDelete, canEditRecord, canSubmitRecord, isManagerOrAdmin } from "../permissions";
import type { ActionResult, Lead } from "../types";
import {
  fail,
  fetchRow,
  formObject,
  guard,
  idFrom,
  moneyFallback,
  moneyField,
  ok,
  optDateField,
  optText,
  optUuidField,
  uuidField,
  zodError,
} from "./helpers";

const leadSchema = z.object({
  client_name: z.string().trim().min(1, "client name is required").max(200),
  phone: optText(40),
  whatsapp: optText(40),
  customer_id: optUuidField,
  service_id: optUuidField,
  service_name: z.string().trim().min(1, "service is required").max(200),
  source: optText(120),
  status: z
    .enum(["new", "contacted", "docs_pending", "in_progress", "completed", "lost"])
    .default("new"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  assigned_to: optUuidField,
  deadline: optDateField,
  follow_up_at: optDateField,
  quote_amount: moneyField,
  payment_status: z.enum(["unpaid", "part_paid", "paid"]).default("unpaid"),
  payout: moneyField,
  payout_status: z.enum(["pending", "approved", "paid"]).default("pending"),
  notes: optText(4000),
});

type LeadRow = Lead & Record<string, unknown>;

function revalidateLeads() {
  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath("/approvals");
}

export async function createLead(formData: FormData): Promise<ActionResult> {
  const g = await guard("leads");
  if (!g.ok) return fail(g.error);
  const parsed = leadSchema.safeParse(
    moneyFallback(formObject(formData), [
      ["quote_amount", "quote_amount_paise"],
      ["payout", "payout_paise"],
    ]),
  );
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;
  const privileged = isManagerOrAdmin(g.profile);

  const { data, error } = await g.supabase
    .from("leads")
    .insert({
      client_name: d.client_name,
      phone: d.phone,
      whatsapp: d.whatsapp,
      customer_id: d.customer_id,
      service_id: d.service_id,
      service_name: d.service_name,
      source: d.source,
      status: d.status,
      priority: d.priority,
      // Staff leads are always their own; payout approval is manager/admin only.
      assigned_to: privileged ? d.assigned_to : g.profile.id,
      created_by: g.profile.id,
      deadline: d.deadline,
      follow_up_at: d.follow_up_at,
      quote_amount_paise: d.quote_amount,
      payment_status: d.payment_status,
      payout_paise: d.payout,
      payout_status: privileged ? d.payout_status : "pending",
      notes: d.notes,
      approval_status: "draft",
      completed_at: d.status === "completed" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "lead.created", "lead", data.id, {
    client_name: d.client_name,
    service_name: d.service_name,
  });
  revalidateLeads();
  return ok(data.id);
}

export async function updateLead(formData: FormData): Promise<ActionResult> {
  const g = await guard("leads");
  if (!g.ok) return fail(g.error);
  const raw = moneyFallback(formObject(formData), [
    ["quote_amount", "quote_amount_paise"],
    ["payout", "payout_paise"],
  ]);
  if (!uuidField.safeParse(raw.id).success) return fail("id: must be a valid id");
  const parsed = leadSchema.safeParse(raw);
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const existing = await fetchRow<LeadRow>(g.supabase, "leads", raw.id);
  if (!existing) return fail("Lead not found.");
  if (!canEditRecord(g.profile, existing)) {
    return fail("This lead is locked or is not yours to edit.");
  }
  const privileged = isManagerOrAdmin(g.profile);

  const { error } = await g.supabase
    .from("leads")
    .update({
      client_name: d.client_name,
      phone: d.phone,
      whatsapp: d.whatsapp,
      customer_id: d.customer_id,
      service_id: d.service_id,
      service_name: d.service_name,
      source: d.source,
      status: d.status,
      priority: d.priority,
      assigned_to: privileged ? d.assigned_to : existing.assigned_to,
      deadline: d.deadline,
      follow_up_at: d.follow_up_at,
      quote_amount_paise: d.quote_amount,
      payment_status: d.payment_status,
      payout_paise: d.payout,
      // Staff can never approve/pay their own payout.
      payout_status: privileged ? d.payout_status : existing.payout_status,
      notes: d.notes,
      completed_at:
        d.status === "completed"
          ? (existing.completed_at ?? new Date().toISOString())
          : null,
    })
    .eq("id", raw.id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "lead.updated", "lead", raw.id, {
    client_name: d.client_name,
    status: d.status,
  });
  revalidateLeads();
  return ok(raw.id);
}

export async function submitLead(input: string | FormData): Promise<ActionResult> {
  const g = await guard("leads");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  const existing = await fetchRow<LeadRow>(g.supabase, "leads", id);
  if (!existing) return fail("Lead not found.");
  if (!canSubmitRecord(g.profile, existing)) {
    return fail("This lead cannot be submitted in its current state.");
  }

  const { error } = await g.supabase
    .from("leads")
    .update({
      approval_status: "submitted",
      approval_comment: null,
      submitted_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "lead.submitted", "lead", id, {
    client_name: existing.client_name,
  });
  revalidateLeads();
  return ok(id);
}

export async function completeLead(input: string | FormData): Promise<ActionResult> {
  const g = await guard("leads");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  const existing = await fetchRow<LeadRow>(g.supabase, "leads", id);
  if (!existing) return fail("Lead not found.");
  if (!canEditRecord(g.profile, existing)) {
    return fail("This lead is locked or is not yours to edit.");
  }
  if (existing.status === "completed") return ok(id);

  const { error } = await g.supabase
    .from("leads")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "lead.completed", "lead", id, {
    client_name: existing.client_name,
  });
  revalidateLeads();
  return ok(id);
}

/** Manager/admin only: (re)assign a lead. assignedTo may be null to unassign. */
export async function assignLead(
  input: string | FormData,
  assignedTo?: string | null,
): Promise<ActionResult> {
  const g = await guard("leads");
  if (!g.ok) return fail(g.error);
  if (!isManagerOrAdmin(g.profile)) return fail("Only a manager or admin can assign leads.");

  const id = idFrom(input);
  let assignee: string | null;
  if (input instanceof FormData) {
    const rawAssignee = input.get("assigned_to");
    assignee = typeof rawAssignee === "string" && rawAssignee ? rawAssignee : null;
  } else {
    assignee = assignedTo ?? null;
  }
  if (assignee !== null && !uuidField.safeParse(assignee).success) {
    return fail("assigned_to: must be a valid id");
  }

  const existing = await fetchRow<LeadRow>(g.supabase, "leads", id);
  if (!existing) return fail("Lead not found.");

  const { error } = await g.supabase.from("leads").update({ assigned_to: assignee }).eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "lead.assigned", "lead", id, {
    client_name: existing.client_name,
    assigned_to: assignee,
  });
  revalidateLeads();
  return ok(id);
}

export async function deleteLead(input: string | FormData): Promise<ActionResult> {
  const g = await guard("leads");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "lead")) return fail("Only an admin can delete leads.");
  const id = idFrom(input);
  const existing = await fetchRow<LeadRow>(g.supabase, "leads", id);
  if (!existing) return fail("Lead not found.");

  const { error } = await g.supabase.from("leads").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "lead.deleted", "lead", id, {
    client_name: existing.client_name,
  });
  revalidateLeads();
  return ok(id);
}
