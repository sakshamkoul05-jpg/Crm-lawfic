"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "../audit";
import {
  canDelete,
  canEditRecord,
  canSubmitRecord,
  computeTotals,
  isManagerOrAdmin,
  staffCanSeeRecord,
} from "../permissions";
import type { ActionResult, LineItem, Quotation } from "../types";
import {
  fail,
  fetchRow,
  formObject,
  gstRateBp,
  guard,
  idFrom,
  insertLines,
  ok,
  optDateField,
  optText,
  optUuidField,
  parseLines,
  validateLineServices,
  uuidField,
  zodError,
} from "./helpers";

const quotationSchema = z.object({
  customer_id: uuidField,
  assigned_to: optUuidField,
  status: z.enum(["draft", "sent", "accepted", "declined", "expired"]).default("draft"),
  gst_rate_bp: z.string().optional(),
  gst_rate_percent: z.string().optional(),
  valid_until: optDateField,
  notes: optText(4000),
  lines: z.string().optional(),
});

type QuotationRow = Quotation & Record<string, unknown>;

function revalidateQuotations() {
  revalidatePath("/quotations");
  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  revalidatePath("/approvals");
}

export async function createQuotation(formData: FormData): Promise<ActionResult> {
  const g = await guard("quotations");
  if (!g.ok) return fail(g.error);
  const parsed = quotationSchema.safeParse(formObject(formData));
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const linesResult = parseLines(d.lines);
  if ("error" in linesResult) return fail(linesResult.error);
  const gstBp = gstRateBp(d);
  if (gstBp === null) return fail("gst_rate: must be between 0 and 100 percent");
  // Totals are always recomputed server-side; client amounts are ignored.
  const totals = computeTotals(linesResult.lines, gstBp);
  const privileged = isManagerOrAdmin(g.profile);
  const serviceError = await validateLineServices(g.supabase, linesResult.lines);
  if (serviceError) return fail(serviceError);

  const { data, error } = await g.supabase
    .from("quotations")
    .insert({
      customer_id: d.customer_id,
      created_by: g.profile.id,
      assigned_to: privileged ? d.assigned_to : g.profile.id,
      status: privileged ? d.status : d.status === "accepted" ? "sent" : d.status,
      approval_status: "draft",
      gst_rate_bp: gstBp,
      ...totals,
      valid_until: d.valid_until,
      notes: d.notes,
    })
    .select("id, number")
    .single();
  if (error) return fail(error.message);

  const lineError = await insertLines(
    g.supabase,
    "quotation_lines",
    "quotation_id",
    data.id,
    linesResult.lines,
  );
  if (lineError) {
    // Best-effort rollback (staff RLS refuses the delete, leaving a draft
    // the owner can re-save with lines — say so plainly).
    const { error: rollbackError } = await g.supabase
      .from("quotations")
      .delete()
      .eq("id", data.id);
    return fail(
      rollbackError
        ? `Quotation ${data.number} was created but its line items failed to save (${lineError}). Open it and save again.`
        : `Could not save line items: ${lineError}`,
    );
  }

  await writeAudit(g.supabase, g.profile.id, "quotation.created", "quotation", data.id, {
    number: data.number,
    total_paise: totals.total_paise,
  });
  revalidateQuotations();
  return ok(data.id);
}

export async function updateQuotation(formData: FormData): Promise<ActionResult> {
  const g = await guard("quotations");
  if (!g.ok) return fail(g.error);
  const raw = formObject(formData);
  if (!uuidField.safeParse(raw.id).success) return fail("id: must be a valid id");
  const parsed = quotationSchema.safeParse(raw);
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const existing = await fetchRow<QuotationRow>(g.supabase, "quotations", raw.id);
  if (!existing) return fail("Quotation not found.");
  if (!canEditRecord(g.profile, existing)) {
    return fail("This quotation is locked or is not yours to edit.");
  }
  const privileged = isManagerOrAdmin(g.profile);

  // Lines are replaced wholesale when supplied; otherwise totals stand.
  let totalsPatch: Record<string, number> = {};
  let newLines: LineItem[] | null = null;
  if (d.lines) {
    const linesResult = parseLines(d.lines);
    if ("error" in linesResult) return fail(linesResult.error);
    const gstBp = gstRateBp(d);
    if (gstBp === null) return fail("gst_rate: must be between 0 and 100 percent");
    newLines = linesResult.lines;
    totalsPatch = { gst_rate_bp: gstBp, ...computeTotals(newLines, gstBp) };
    const serviceError = await validateLineServices(g.supabase, newLines);
    if (serviceError) return fail(serviceError);
    // RLS: replacing lines on an approved/rejected document needs admin
    // or the manager_can_delete grant. Fail before touching the parent.
    if (
      (existing.approval_status === "approved" || existing.approval_status === "rejected") &&
      !canDelete(g.profile, "quotation")
    ) {
      return fail(
        "Line items on an approved or rejected quotation can only be changed by an admin " +
          "(or a manager granted delete permission).",
      );
    }
  }

  const { error } = await g.supabase
    .from("quotations")
    .update({
      customer_id: d.customer_id,
      assigned_to: privileged ? d.assigned_to : existing.assigned_to,
      status: privileged ? d.status : d.status === "accepted" ? existing.status : d.status,
      valid_until: d.valid_until,
      notes: d.notes,
      ...totalsPatch,
    })
    .eq("id", raw.id);
  if (error) return fail(error.message);

  if (newLines) {
    const { error: deleteError } = await g.supabase
      .from("quotation_lines")
      .delete()
      .eq("quotation_id", raw.id);
    if (deleteError) return fail(`Could not replace line items: ${deleteError.message}`);
    const lineError = await insertLines(
      g.supabase,
      "quotation_lines",
      "quotation_id",
      raw.id,
      newLines,
    );
    if (lineError) return fail(`Could not save line items: ${lineError}`);
  }

  await writeAudit(g.supabase, g.profile.id, "quotation.updated", "quotation", raw.id, {
    number: existing.number,
    status: d.status,
  });
  revalidateQuotations();
  return ok(raw.id);
}

export async function submitQuotation(input: string | FormData): Promise<ActionResult> {
  const g = await guard("quotations");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  const existing = await fetchRow<QuotationRow>(g.supabase, "quotations", id);
  if (!existing) return fail("Quotation not found.");
  if (!canSubmitRecord(g.profile, existing)) {
    return fail("This quotation cannot be submitted in its current state.");
  }

  const { error } = await g.supabase
    .from("quotations")
    .update({ approval_status: "submitted", approval_comment: null })
    .eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "quotation.submitted", "quotation", id, {
    number: existing.number,
  });
  revalidateQuotations();
  return ok(id);
}

/**
 * Create an invoice (with copied lines) from a quotation. Staff may only
 * convert their own approved quotations; manager/admin may convert any.
 * Optional folder_id (FormData field or second argument).
 */
export async function convertQuotationToInvoice(
  input: string | FormData,
  folderId?: string | null,
): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  let folder: string | null = folderId ?? null;
  if (input instanceof FormData) {
    const rawFolder = input.get("folder_id");
    folder = typeof rawFolder === "string" && rawFolder ? rawFolder : null;
  }
  if (folder !== null && !uuidField.safeParse(folder).success) {
    return fail("folder_id: must be a valid id");
  }

  const quotation = await fetchRow<QuotationRow>(g.supabase, "quotations", id);
  if (!quotation) return fail("Quotation not found.");
  const privileged = isManagerOrAdmin(g.profile);
  if (!privileged) {
    if (!staffCanSeeRecord(g.profile, quotation)) {
      return fail("This quotation is not yours to convert.");
    }
    if (quotation.approval_status !== "approved") {
      return fail("Only an approved quotation can be converted to an invoice.");
    }
  }

  const { data: lineRows, error: linesError } = await g.supabase
    .from("quotation_lines")
    .select("*")
    .eq("quotation_id", id)
    .order("sort_order", { ascending: true });
  if (linesError) return fail(linesError.message);
  const lines: LineItem[] = (lineRows ?? []).map((row: Record<string, unknown>) => ({
    service_id: (row.service_id as string | null) ?? null,
    description: String(row.description ?? ""),
    govt_fee_paise: Number(row.govt_fee_paise ?? 0),
    professional_fee_paise: Number(row.professional_fee_paise ?? 0),
  }));
  if (lines.length === 0) return fail("This quotation has no line items to convert.");

  // Recompute from the stored lines rather than trusting stored totals.
  const totals = computeTotals(lines, quotation.gst_rate_bp);

  const { data: invoice, error } = await g.supabase
    .from("invoices")
    .insert({
      customer_id: quotation.customer_id,
      quotation_id: quotation.id,
      folder_id: folder,
      created_by: g.profile.id,
      assigned_to: quotation.assigned_to ?? g.profile.id,
      status: "draft",
      approval_status: "draft",
      gst_rate_bp: quotation.gst_rate_bp,
      ...totals,
      amount_paid_paise: 0,
      notes: quotation.notes,
    })
    .select("id, number")
    .single();
  if (error) return fail(error.message);

  const lineError = await insertLines(g.supabase, "invoice_lines", "invoice_id", invoice.id, lines);
  if (lineError) {
    await g.supabase.from("invoices").delete().eq("id", invoice.id);
    return fail(`Could not save line items: ${lineError}`);
  }

  await writeAudit(g.supabase, g.profile.id, "quotation.converted", "quotation", id, {
    number: quotation.number,
    invoice_id: invoice.id,
    invoice_number: invoice.number,
  });
  await writeAudit(g.supabase, g.profile.id, "invoice.created", "invoice", invoice.id, {
    number: invoice.number,
    from_quotation: quotation.number,
    total_paise: totals.total_paise,
  });
  revalidateQuotations();
  return ok(invoice.id);
}

export async function deleteQuotation(input: string | FormData): Promise<ActionResult> {
  const g = await guard("quotations");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "quotation")) {
    return fail("You do not have permission to delete quotations.");
  }
  const id = idFrom(input);
  const existing = await fetchRow<QuotationRow>(g.supabase, "quotations", id);
  if (!existing) return fail("Quotation not found.");

  const { error } = await g.supabase.from("quotations").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "quotation.deleted", "quotation", id, {
    number: existing.number,
  });
  revalidateQuotations();
  return ok(id);
}
