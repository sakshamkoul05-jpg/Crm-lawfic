"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import { canApprove } from "../permissions";
import type { ActionResult, Section } from "../types";
import { fail, fetchRow, guard, ok, uuidField } from "./helpers";

type ApprovalEntity = "lead" | "quotation" | "invoice" | "order";

const ENTITIES: Record<
  ApprovalEntity,
  { table: string; section: Section; path: string; title: (row: Record<string, unknown>) => string }
> = {
  lead: {
    table: "leads",
    section: "leads",
    path: "/leads",
    title: (r) => String(r.client_name ?? "Lead"),
  },
  quotation: {
    table: "quotations",
    section: "quotations",
    path: "/quotations",
    title: (r) => String(r.number ?? "Quotation"),
  },
  invoice: {
    table: "invoices",
    section: "invoices",
    path: "/invoices",
    title: (r) => String(r.number ?? "Invoice"),
  },
  order: {
    table: "orders",
    section: "orders",
    path: "/orders",
    title: (r) => String(r.service_name ?? "Order"),
  },
};

/** Accept singular or plural entity names from the client. */
function normaliseEntity(entity: string): ApprovalEntity | null {
  const singular = entity.endsWith("s") ? entity.slice(0, -1) : entity;
  return singular in ENTITIES ? (singular as ApprovalEntity) : null;
}

async function decide(
  entityInput: string,
  id: string,
  decision: "approved" | "sent_back" | "rejected",
  comment?: string,
): Promise<ActionResult> {
  const entity = normaliseEntity(entityInput);
  if (!entity) return fail("Unknown record type.");
  if (!uuidField.safeParse(id).success) return fail("id: must be a valid id");
  if (decision !== "approved") {
    const parsed = z.string().trim().min(1, "a comment is required").max(2000).safeParse(comment ?? "");
    if (!parsed.success) return fail("comment: a comment is required when sending back or rejecting");
    comment = parsed.data;
  }

  const meta = ENTITIES[entity];
  const g = await guard("approvals");
  if (!g.ok) return fail(g.error);
  if (!canApprove(g.profile)) return fail("Only a manager or admin can approve records.");

  const existing = await fetchRow(g.supabase, meta.table, id);
  if (!existing) return fail("Record not found.");
  if (existing.approval_status !== "submitted") {
    return fail("Only a submitted record can be approved, sent back or rejected.");
  }

  const patch: Record<string, unknown> = {
    approval_status: decision,
    approval_comment: decision === "approved" ? null : comment,
  };
  if (entity === "lead") {
    patch.approved_by = decision === "approved" ? g.profile.id : null;
    // Approving a lead also approves its payout.
    if (decision === "approved") patch.payout_status = "approved";
  }

  const { error } = await g.supabase.from(meta.table).update(patch).eq("id", id);
  if (error) return fail(error.message);

  const action =
    decision === "approved"
      ? `${entity}.approved`
      : decision === "sent_back"
        ? `${entity}.sent_back`
        : `${entity}.rejected`;
  await writeAudit(g.supabase, g.profile.id, action, entity, id, {
    title: meta.title(existing),
    ...(comment ? { comment } : {}),
  });

  revalidatePath("/approvals");
  revalidatePath(meta.path);
  revalidatePath("/dashboard");
  return ok(id);
}

export async function approveRecord(entity: string, id: string): Promise<ActionResult> {
  return decide(entity, id, "approved");
}

export async function sendBackRecord(
  entity: string,
  id: string,
  comment: string,
): Promise<ActionResult> {
  return decide(entity, id, "sent_back", comment);
}

export async function rejectRecord(
  entity: string,
  id: string,
  comment: string,
): Promise<ActionResult> {
  return decide(entity, id, "rejected", comment);
}
