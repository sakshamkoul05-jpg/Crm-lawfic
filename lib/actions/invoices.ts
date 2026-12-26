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
} from "../permissions";
import type { ActionResult, CrmFile, Folder, Invoice, LineItem } from "../types";
import {
  fail,
  fetchRow,
  formObject,
  gstRateBp,
  guard,
  idFrom,
  insertLines,
  moneyFallback,
  moneyField,
  ok,
  optDateField,
  optText,
  optUuidField,
  parseLines,
  validateLineServices,
  uuidField,
  zodError,
} from "./helpers";

const invoiceSchema = z.object({
  customer_id: uuidField,
  quotation_id: optUuidField,
  folder_id: optUuidField,
  assigned_to: optUuidField,
  status: z.enum(["draft", "saved", "issued", "part_paid", "paid", "void"]).default("draft"),
  gst_rate_bp: z.string().optional(),
  gst_rate_percent: z.string().optional(),
  amount_paid: moneyField,
  due_date: optDateField,
  notes: optText(4000),
  lines: z.string().optional(),
});

type InvoiceRow = Invoice & Record<string, unknown>;
type FolderRow = Folder & Record<string, unknown>;
type FileRow = CrmFile & Record<string, unknown>;

function revalidateInvoices() {
  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  revalidatePath("/approvals");
  revalidatePath("/reports");
}

/** Derive paid/part_paid from amount_paid unless draft/void. */
function deriveStatus(
  requested: Invoice["status"],
  amountPaidPaise: number,
  totalPaise: number,
): Invoice["status"] {
  if (requested === "draft" || requested === "void") return requested;
  if (totalPaise > 0 && amountPaidPaise >= totalPaise) return "paid";
  if (amountPaidPaise > 0) return "part_paid";
  return requested === "paid" || requested === "part_paid" ? "issued" : requested;
}

export async function createInvoice(formData: FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  const parsed = invoiceSchema.safeParse(
    moneyFallback(formObject(formData), [["amount_paid", "amount_paid_paise"]]),
  );
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const linesResult = parseLines(d.lines);
  if ("error" in linesResult) return fail(linesResult.error);
  const gstBp = gstRateBp(d);
  if (gstBp === null) return fail("gst_rate: must be between 0 and 100 percent");
  const totals = computeTotals(linesResult.lines, gstBp);
  const privileged = isManagerOrAdmin(g.profile);
  const serviceError = await validateLineServices(g.supabase, linesResult.lines);
  if (serviceError) return fail(serviceError);
  const amountPaid = Math.min(d.amount_paid, totals.total_paise);

  const { data, error } = await g.supabase
    .from("invoices")
    .insert({
      customer_id: d.customer_id,
      quotation_id: d.quotation_id,
      folder_id: d.folder_id,
      created_by: g.profile.id,
      assigned_to: privileged ? d.assigned_to : g.profile.id,
      status: deriveStatus(d.status, amountPaid, totals.total_paise),
      approval_status: "draft",
      gst_rate_bp: gstBp,
      ...totals,
      amount_paid_paise: amountPaid,
      due_date: d.due_date,
      notes: d.notes,
    })
    .select("id, number")
    .single();
  if (error) return fail(error.message);

  const lineError = await insertLines(
    g.supabase,
    "invoice_lines",
    "invoice_id",
    data.id,
    linesResult.lines,
  );
  if (lineError) {
    const { error: rollbackError } = await g.supabase
      .from("invoices")
      .delete()
      .eq("id", data.id);
    return fail(
      rollbackError
        ? `Invoice ${data.number} was created but its line items failed to save (${lineError}). Open it and save again.`
        : `Could not save line items: ${lineError}`,
    );
  }

  await writeAudit(g.supabase, g.profile.id, "invoice.created", "invoice", data.id, {
    number: data.number,
    total_paise: totals.total_paise,
  });
  revalidateInvoices();
  return ok(data.id);
}

export async function updateInvoice(formData: FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  const raw = moneyFallback(formObject(formData), [["amount_paid", "amount_paid_paise"]]);
  if (!uuidField.safeParse(raw.id).success) return fail("id: must be a valid id");
  const parsed = invoiceSchema.safeParse(raw);
  if (!parsed.success) return fail(zodError(parsed.error));
  const d = parsed.data;

  const existing = await fetchRow<InvoiceRow>(g.supabase, "invoices", raw.id);
  if (!existing) return fail("Invoice not found.");
  if (!canEditRecord(g.profile, existing)) {
    return fail("This invoice is locked or is not yours to edit.");
  }
  const privileged = isManagerOrAdmin(g.profile);
  if (d.status === "void" && !privileged) return fail("Only a manager or admin can void an invoice.");

  let totalsPatch: Record<string, number> = {};
  let newLines: LineItem[] | null = null;
  let totalPaise = existing.total_paise;
  if (d.lines) {
    const linesResult = parseLines(d.lines);
    if ("error" in linesResult) return fail(linesResult.error);
    const gstBp = gstRateBp(d);
    if (gstBp === null) return fail("gst_rate: must be between 0 and 100 percent");
    newLines = linesResult.lines;
    const serviceError = await validateLineServices(g.supabase, newLines);
    if (serviceError) return fail(serviceError);
    if (
      (existing.approval_status === "approved" || existing.approval_status === "rejected") &&
      !canDelete(g.profile, "invoice")
    ) {
      return fail(
        "Line items on an approved or rejected invoice can only be changed by an admin " +
          "(or a manager granted delete permission).",
      );
    }
    const totals = computeTotals(newLines, gstBp);
    totalPaise = totals.total_paise;
    totalsPatch = { gst_rate_bp: gstBp, ...totals };
  }
  const amountPaid = Math.min(d.amount_paid, totalPaise);

  const { error } = await g.supabase
    .from("invoices")
    .update({
      customer_id: d.customer_id,
      folder_id: d.folder_id,
      assigned_to: privileged ? d.assigned_to : existing.assigned_to,
      status: deriveStatus(d.status, amountPaid, totalPaise),
      amount_paid_paise: amountPaid,
      due_date: d.due_date,
      notes: d.notes,
      ...totalsPatch,
    })
    .eq("id", raw.id);
  if (error) return fail(error.message);

  if (newLines) {
    const { error: deleteError } = await g.supabase
      .from("invoice_lines")
      .delete()
      .eq("invoice_id", raw.id);
    if (deleteError) return fail(`Could not replace line items: ${deleteError.message}`);
    const lineError = await insertLines(g.supabase, "invoice_lines", "invoice_id", raw.id, newLines);
    if (lineError) return fail(`Could not save line items: ${lineError}`);
  }

  await writeAudit(g.supabase, g.profile.id, "invoice.updated", "invoice", raw.id, {
    number: existing.number,
    status: d.status,
    amount_paid_paise: amountPaid,
  });
  revalidateInvoices();
  return ok(raw.id);
}

export async function submitInvoice(input: string | FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  const existing = await fetchRow<InvoiceRow>(g.supabase, "invoices", id);
  if (!existing) return fail("Invoice not found.");
  if (!canSubmitRecord(g.profile, existing)) {
    return fail("This invoice cannot be submitted in its current state.");
  }

  const { error } = await g.supabase
    .from("invoices")
    .update({ approval_status: "submitted", approval_comment: null })
    .eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "invoice.submitted", "invoice", id, {
    number: existing.number,
  });
  revalidateInvoices();
  return ok(id);
}

export async function deleteInvoice(input: string | FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "invoice")) {
    return fail("You do not have permission to delete invoices.");
  }
  const id = idFrom(input);
  const existing = await fetchRow<InvoiceRow>(g.supabase, "invoices", id);
  if (!existing) return fail("Invoice not found.");

  const { error } = await g.supabase.from("invoices").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "invoice.deleted", "invoice", id, {
    number: existing.number,
  });
  revalidateInvoices();
  return ok(id);
}

// ---------------------------------------------------------------- folders

const folderSchema = z.object({
  name: z.string().trim().min(1, "folder name is required").max(200),
  parent_id: optUuidField,
  customer_id: optUuidField,
});

export async function createFolder(
  input: FormData | { name: string; parent_id?: string | null; customer_id?: string | null },
): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  const raw =
    input instanceof FormData
      ? formObject(input)
      : {
          name: input.name,
          parent_id: input.parent_id ?? "",
          customer_id: input.customer_id ?? "",
        };
  const parsed = folderSchema.safeParse(raw);
  if (!parsed.success) return fail(zodError(parsed.error));

  const { data, error } = await g.supabase
    .from("folders")
    .insert({ ...parsed.data, created_by: g.profile.id })
    .select("id")
    .single();
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "folder.created", "folder", data.id, {
    name: parsed.data.name,
  });
  revalidateInvoices();
  return ok(data.id);
}

export async function renameFolder(
  input: string | FormData,
  name?: string,
): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  const id = idFrom(input);
  const newName =
    input instanceof FormData
      ? String(input.get("name") ?? "")
      : (name ?? "");
  const parsed = z.string().trim().min(1, "folder name is required").max(200).safeParse(newName);
  if (!parsed.success) return fail(zodError(parsed.error));

  const existing = await fetchRow<FolderRow>(g.supabase, "folders", id);
  if (!existing) return fail("Folder not found.");
  if (!isManagerOrAdmin(g.profile) && existing.created_by !== g.profile.id) {
    return fail("You can only rename your own folders.");
  }

  const { error } = await g.supabase.from("folders").update({ name: parsed.data }).eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "folder.renamed", "folder", id, {
    from: existing.name,
    to: parsed.data,
  });
  revalidateInvoices();
  return ok(id);
}

export async function deleteFolder(input: string | FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "folder")) return fail("Only an admin can delete folders.");
  const id = idFrom(input);
  const existing = await fetchRow<FolderRow>(g.supabase, "folders", id);
  if (!existing) return fail("Folder not found.");

  const { error } = await g.supabase.from("folders").delete().eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "folder.deleted", "folder", id, {
    name: existing.name,
  });
  revalidateInvoices();
  return ok(id);
}

// ------------------------------------------------------------------ files

export async function moveFile(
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

  const existing = await fetchRow<FileRow>(g.supabase, "files", id);
  if (!existing) return fail("File not found.");
  if (!isManagerOrAdmin(g.profile) && existing.created_by !== g.profile.id) {
    return fail("You can only move your own files.");
  }

  const { error } = await g.supabase.from("files").update({ folder_id: folder }).eq("id", id);
  if (error) return fail(error.message);

  await writeAudit(g.supabase, g.profile.id, "file.moved", "file", id, {
    name: existing.name,
    folder_id: folder,
  });
  revalidateInvoices();
  return ok(id);
}

export async function deleteFile(input: string | FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!canDelete(g.profile, "file")) return fail("Only an admin can delete files.");
  const id = idFrom(input);
  const existing = await fetchRow<FileRow>(g.supabase, "files", id);
  if (!existing) return fail("File not found.");

  const { error } = await g.supabase.from("files").delete().eq("id", id);
  if (error) return fail(error.message);

  // Storage delete is admin-only in RLS; best-effort after the row is gone.
  const { error: storageError } = await g.supabase.storage
    .from("invoice-files")
    .remove([existing.storage_path]);
  if (storageError) console.error("[files] storage remove failed:", storageError.message);

  await writeAudit(g.supabase, g.profile.id, "file.deleted", "file", id, {
    name: existing.name,
    storage_path: existing.storage_path,
  });
  revalidateInvoices();
  return ok(id);
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
]);

/**
 * Upload a file (FormData: file, optional folder_id, invoice_id) to the
 * private invoice-files bucket at <uid>/<uuid>-<safe name>, then record it
 * in the files table.
 */
export async function uploadFile(formData: FormData): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("file: choose a file to upload");
  if (file.size > MAX_FILE_BYTES) return fail("file: maximum size is 10 MB");
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return fail("file: only PDFs, images and office documents are allowed");
  }

  const rawFolder = formData.get("folder_id");
  const rawInvoice = formData.get("invoice_id");
  const folderId = typeof rawFolder === "string" && rawFolder ? rawFolder : null;
  const invoiceId = typeof rawInvoice === "string" && rawInvoice ? rawInvoice : null;
  if (folderId && !uuidField.safeParse(folderId).success) return fail("folder_id: must be a valid id");
  if (invoiceId && !uuidField.safeParse(invoiceId).success) return fail("invoice_id: must be a valid id");

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "file";
  const storagePath = `${g.profile.id}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await g.supabase.storage
    .from("invoice-files")
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (uploadError) return fail(`Upload failed: ${uploadError.message}`);

  const { data, error } = await g.supabase
    .from("files")
    .insert({
      folder_id: folderId,
      invoice_id: invoiceId,
      name: file.name,
      storage_path: storagePath,
      mime_type: file.type,
      size_bytes: file.size,
      created_by: g.profile.id,
    })
    .select("id")
    .single();
  if (error) {
    // Best-effort cleanup: staff have no storage delete policy, so the
    // object may remain orphaned under their prefix for an admin to clear.
    await g.supabase.storage.from("invoice-files").remove([storagePath]);
    return fail(error.message);
  }

  await writeAudit(g.supabase, g.profile.id, "file.uploaded", "file", data.id, {
    name: file.name,
    size_bytes: file.size,
    folder_id: folderId,
    invoice_id: invoiceId,
  });
  revalidateInvoices();
  return ok(data.id);
}
