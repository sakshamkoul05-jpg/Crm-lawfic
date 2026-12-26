"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import { canDelete, canEditRecord, canSubmitRecord, isManagerOrAdmin } from "../permissions";
import type { ActionResult, Order } from "../types";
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

const orderSchema = z.object({
  customer_id: uuidField,
  service_id: optUuidField,
  service_name: z.string().trim().min(1, "service is required").max(200),
  status: z
    .enum(["received", "docs_pending", "in_progress", "filed", "delivered", "cancelled"])
    .default("received"),
  assigned_to: optUuidField,
  deadline: optDateField,
  amount: moneyField,
  notes: optText(4000),
});

type OrderRow = Order & Record<string, unknown>;

function revalidateOrders() {
  revalidatePath("/orders");
  revalidatePath("/dashboard");
  revalidatePath("/approvals");
}

export async function createOrder(formData: FormData): Promise<ActionResult> {
  const g = await guard("orders");
  if (!g.ok) return fail(g.error);
  const parsed = orderSchema.safeParse(
    moneyFallback(formObject(formData), [["amount", "amount_paise"]]),
  );
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;
  const privileged = isManagerOrAdmin(g.profile);

  const { data, error } = await g.supabase
    .from("orders")
    .insert({
      customer_id: d.customer_id,
      service_id: d.service_id,
      service_name: d.service_name,
      status: d.status,
      approval_status: "draft",
      assigned_to: privileged ? d.assigned_to : g.profile.id,
      created_by: g.profile.id,
      deadline: d.deadline,
      amount_paise: d.amount,
      notes: d.notes,
    })
    .select("id")
    .single();
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "order.created", "order", data.id, {
    service_name: d.service_name,
    amount_paise: d.amount,
  });
  revalidateOrders();
  return ok(data.id);
}

export async function updateOrder(formData: FormData): Promise<ActionResult> {
  const g = await guard("orders");
  if (!g.ok) return fail(g.error);
  const raw = moneyFallback(formObject(formData), [["amount", "amount_paise"]]);
  if (!uuidField.safeParse(raw.id).success) return fail("id: must be a valid id");
  const parsed = orderSchema.safeParse(raw);
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const existing = await fetchRow<OrderRow>(g.supabase, "orders", raw.id);
  if (!existing) return fail("Order not found.");
  if (!canEditRecord(g.profile, existing)) {
    return fail("This order is locked or is not yours to edit.");
  }
  const privileged = isManagerOrAdmin(g.profile);

  const { error } = await g.supabase
    .from("orders")
    .update({
      customer_id: d.customer_id,
      service_id: d.service_id,
      service_name: d.service_name,
      status: d.status,
      assigned_to: privileged ? d.assigned_to : existing.assigned_to,
      deadline: d.deadline,
      amount_paise: d.amount,
      notes: d.notes,
    })
    .eq("id", raw.id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "order.updated", "order", raw.id, {
    service_name: d.service_name,
    status: d.status,
  });
  revalidateOrders();
  return ok(raw.id);
}

export async function submitOrder(input: string | FormData): Promise<ActionResult> {
  const g = await guard("orders");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  const existing = await fetchRow<OrderRow>(g.supabase, "orders", id);
  if (!existing) return fail("Order not found.");
  if (!canSubmitRecord(g.profile, existing)) {
    return fail("This order cannot be submitted in its current state.");
  }

  const { error } = await g.supabase
    .from("orders")
    .update({ approval_status: "submitted", approval_comment: null })
    .eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "order.submitted", "order", id, {
    service_name: existing.service_name,
  });
  revalidateOrders();
  return ok(id);
}

export async function deleteOrder(input: string | FormData): Promise<ActionResult> {
  const g = await guard("orders");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "order")) return fail("Only an admin can delete orders.");
  const id = idFrom(input);
  const existing = await fetchRow<OrderRow>(g.supabase, "orders", id);
  if (!existing) return fail("Order not found.");

  const { error } = await g.supabase.from("orders").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "order.deleted", "order", id, {
    service_name: existing.service_name,
  });
  revalidateOrders();
  return ok(id);
}
