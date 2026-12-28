"use server";

import { revalidatePath } from "next/cache";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { writeAudit } from "../audit";
import {
  canDelete,
  canEditRecord,
  canSubmitRecord,
  isManagerOrAdmin,
} from "../permissions";
import {
  asTemplate, renumberWrites, shareExpiry, sortFolders, wouldCreateCycle,
  type InvoiceTemplate,
} from "../invoice-templates";
import { computeCrestTotals, type DiscountInput } from "../invoice-crest";
import { SITE_URL } from "../supabase/config";
import type { ActionResult, CrmFile, Folder, Invoice, InvoiceShareLink, LineItem } from "../types";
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
  template: z.enum(["crest", "royal-ink", "ivory-arch", "emerald-seal", "minimal-crest", "sapphire-court", "champagne-monogram", "classic", "modern", "minimal"]).optional().default("crest"),
  lines: z.string().optional(),
  // Crest document fields (migration 0005)
  doc_type: z.enum(["quotation", "invoice"]).optional().default("invoice"),
  discount_mode: z.enum(["flat", "percent"]).optional().default("flat"),
  discount_value: z.string().optional(),
  contact_person: optText(200),
  client_address: optText(1000),
  display_number: optText(80),
  doc_date: optDateField,
  payment_percent: z.string().optional(),
  payment_note: optText(1000),
  renewal_text: optText(2000),
  include_terms: z.string().optional(),
  terms_title: optText(200),
  terms_body: optText(20000),
});

/** Discount from the form: flat = rupees, percent = % (stored as bp). */
function discountInput(d: { discount_mode: "flat" | "percent"; discount_value?: string }): DiscountInput | null {
  const raw = Number(d.discount_value ?? 0);
  if (!Number.isFinite(raw) || raw < 0) return null;
  if (d.discount_mode === "percent") {
    if (raw > 100) return null;
    return { mode: "percent", value: Math.round(raw * 100) };
  }
  return { mode: "flat", value: Math.round(raw * 100) };
}

function paymentPercent(d: { payment_percent?: string }): number | null {
  if (d.payment_percent === undefined || d.payment_percent === "") return 100;
  const n = Number(d.payment_percent);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : null;
}

/** Crest columns added by migration 0005 — stripped pre-migration. */
const CREST_COLUMNS = [
  "doc_type", "discount_mode", "discount_value", "discount_amount_paise",
  "contact_person", "client_address", "display_number", "doc_date",
  "payment_percent", "payment_note", "renewal_text", "include_terms",
  "terms_title", "terms_body", "template",
] as const;

function stripCrest<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out = { ...row };
  for (const k of CREST_COLUMNS) delete out[k];
  return out;
}

const isMissingColumn = (msg: string) =>
  /column|template|discount|doc_type|terms|renewal|payment_|contact_person|client_address|display_number|doc_date|include_terms|check constraint|violates check/.test(msg);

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
  const discount = discountInput(d);
  if (!discount) return fail("discount: enter a valid flat amount or a percent up to 100");
  const payPct = paymentPercent(d);
  if (payPct === null) return fail("payment_percent: must be between 0 and 100");
  const crest = computeCrestTotals(linesResult.lines, gstBp, discount);
  const totals = {
    govt_total_paise: crest.govt_total_paise,
    professional_total_paise: crest.professional_total_paise,
    gst_amount_paise: crest.gst_amount_paise,
    total_paise: crest.total_paise,
  };
  const privileged = isManagerOrAdmin(g.profile);
  const serviceError = await validateLineServices(g.supabase, linesResult.lines);
  if (serviceError) return fail(serviceError);
  const amountPaid = Math.min(d.amount_paid, totals.total_paise);

  const insertRow = {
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
      template: d.template,
      doc_type: d.doc_type,
      discount_mode: crest.discount_mode,
      discount_value: crest.discount_value,
      discount_amount_paise: crest.discount_amount_paise,
      contact_person: d.contact_person,
      client_address: d.client_address,
      display_number: d.display_number,
      doc_date: d.doc_date,
      payment_percent: payPct,
      payment_note: d.payment_note,
      renewal_text: d.renewal_text,
      include_terms: d.include_terms !== "false",
      terms_title: d.terms_title,
      terms_body: d.terms_body,
  };
  let { data, error } = await g.supabase
    .from("invoices").insert(insertRow).select("id, number").single();
  if (error && isMissingColumn(error.message)) {
    // Migrations 0004/0005 not run yet — create without crest columns.
    // (Discount is already inside total_paise; the row detail needs 0005.)
    ({ data, error } = await g.supabase
      .from("invoices").insert(stripCrest(insertRow)).select("id, number").single());
  }
  if (error || !data) return fail(error?.message ?? "Could not create invoice.");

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

  let totalsPatch: Record<string, unknown> = {};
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
    const discount = discountInput(d);
    if (!discount) return fail("discount: enter a valid flat amount or a percent up to 100");
    const crest = computeCrestTotals(newLines, gstBp, discount);
    totalPaise = crest.total_paise;
    totalsPatch = {
      gst_rate_bp: gstBp,
      govt_total_paise: crest.govt_total_paise,
      professional_total_paise: crest.professional_total_paise,
      gst_amount_paise: crest.gst_amount_paise,
      total_paise: crest.total_paise,
      discount_mode: crest.discount_mode,
      discount_value: crest.discount_value,
      discount_amount_paise: crest.discount_amount_paise,
    };
  }
  const amountPaid = Math.min(d.amount_paid, totalPaise);
  const payPct = paymentPercent(d);
  if (payPct === null) return fail("payment_percent: must be between 0 and 100");

  const updateRow: Record<string, unknown> = {
      customer_id: d.customer_id,
      folder_id: d.folder_id,
      assigned_to: privileged ? d.assigned_to : existing.assigned_to,
      status: deriveStatus(d.status, amountPaid, totalPaise),
      amount_paid_paise: amountPaid,
      due_date: d.due_date,
      notes: d.notes,
      template: d.template,
      doc_type: d.doc_type,
      contact_person: d.contact_person,
      client_address: d.client_address,
      display_number: d.display_number,
      doc_date: d.doc_date,
      payment_percent: payPct,
      payment_note: d.payment_note,
      renewal_text: d.renewal_text,
      include_terms: d.include_terms !== "false",
      terms_title: d.terms_title,
      terms_body: d.terms_body,
      ...totalsPatch,
  };
  let { error } = await g.supabase.from("invoices").update(updateRow).eq("id", raw.id);
  if (error && isMissingColumn(error.message)) {
    ({ error } = await g.supabase.from("invoices").update(stripCrest(updateRow)).eq("id", raw.id));
  }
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

// ------------------------------------------- templates / share / ordering

const MIGRATION_HINT =
  "This needs migrations 0004–0006 (supabase/migrations/) — run them in order in the Supabase SQL editor, then retry. Preview still works; the new template choice saves after 0006.";

function ownsInvoice(profile: { id: string; role: string }, inv: InvoiceRow): boolean {
  return isManagerOrAdmin(profile as Parameters<typeof isManagerOrAdmin>[0]) || inv.created_by === profile.id || inv.assigned_to === profile.id;
}

/** Persist the chosen template on an invoice (print + share use it). */
export async function setInvoiceTemplate(id: string, template: string): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!uuidField.safeParse(id).success) return fail("id: must be a valid id");
  const existing = await fetchRow<InvoiceRow>(g.supabase, "invoices", id);
  if (!existing) return fail("Invoice not found.");
  if (!ownsInvoice(g.profile, existing)) return fail("This invoice is not yours to change.");
  const { error } = await g.supabase
    .from("invoices").update({ template: asTemplate(template) }).eq("id", id);
  if (error) return fail(/template/.test(error.message) ? MIGRATION_HINT : error.message);
  await writeAudit(g.supabase, g.profile.id, "invoice.template", "invoice", id, {
    number: existing.number, template: asTemplate(template),
  });
  revalidateInvoices();
  return ok(id);
}

export type ShareLinkResult =
  | { ok: true; id: string; url: string; expires_at: string }
  | { ok: false; error: string };

/**
 * Create a Stripe-style hosted-invoice link: 32 random bytes in the URL,
 * only its SHA-256 hash stored, expiring (30 days after due date, max 120).
 * The raw URL is returned once and never stored.
 */
export async function createShareLink(id: string, template: string): Promise<ShareLinkResult> {
  const g = await guard("invoices");
  if (!g.ok) return { ok: false, error: g.error };
  if (!uuidField.safeParse(id).success) return { ok: false, error: "id: must be a valid id" };
  const existing = await fetchRow<InvoiceRow>(g.supabase, "invoices", id);
  if (!existing) return { ok: false, error: "Invoice not found." };
  if (!ownsInvoice(g.profile, existing)) {
    return { ok: false, error: "You can only share your own invoices." };
  }
  if (existing.status === "void") return { ok: false, error: "A void invoice cannot be shared." };

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expires = shareExpiry(new Date(), existing.due_date);
  const { data, error } = await g.supabase
    .from("invoice_share_links")
    .insert({
      invoice_id: id, token_hash: tokenHash, template: asTemplate(template),
      created_by: g.profile.id, expires_at: expires.toISOString(),
    })
    .select("id, expires_at")
    .single();
  if (error || !data) {
    return { ok: false, error: /invoice_share_links|relation/.test(error?.message ?? "") ? MIGRATION_HINT : (error?.message ?? "Could not create link.") };
  }
  await writeAudit(g.supabase, g.profile.id, "invoice.share_created", "invoice", id, {
    number: existing.number, expires_at: data.expires_at,
  });
  const base = SITE_URL || "https://crm-lawfic.vercel.app";
  return { ok: true, id: data.id, url: `${base}/share/${token}`, expires_at: data.expires_at };
}

export async function listShareLinks(
  id: string,
): Promise<{ ok: true; links: InvoiceShareLink[] } | { ok: false; error: string }> {
  const g = await guard("invoices");
  if (!g.ok) return { ok: false, error: g.error };
  const { data, error } = await g.supabase
    .from("invoice_share_links")
    .select("id, invoice_id, template, created_by, expires_at, revoked_at, last_viewed_at, view_count, created_at")
    .eq("invoice_id", id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return { ok: true, links: [] }; // pre-migration: sheet still works
  return { ok: true, links: (data ?? []) as InvoiceShareLink[] };
}

export async function revokeShareLink(linkId: string): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!uuidField.safeParse(linkId).success) return fail("id: must be a valid id");
  const { data, error } = await g.supabase
    .from("invoice_share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", linkId)
    .is("revoked_at", null)
    .select("id, invoice_id")
    .maybeSingle();
  if (error) return fail(error.message);
  if (!data) return fail("Link not found, already revoked, or not yours to revoke.");
  await writeAudit(g.supabase, g.profile.id, "invoice.share_revoked", "invoice", data.invoice_id, {
    link_id: linkId,
  });
  revalidateInvoices();
  return ok(linkId);
}

async function fetchFolders(
  supabase: import("@supabase/supabase-js").SupabaseClient,
): Promise<Folder[] | null> {
  const { data, error } = await supabase.from("folders").select("*").limit(1000);
  return error ? null : ((data ?? []) as Folder[]);
}

function canTouchFolder(profile: { id: string; role: string }, folder: Folder): boolean {
  return isManagerOrAdmin(profile as Parameters<typeof isManagerOrAdmin>[0]) || folder.created_by === profile.id;
}

/**
 * Persist a full sibling order (up/down and drag both land here).
 * Staff may only reorder folders they created; RLS enforces the same.
 */
export async function reorderFolders(orderedIds: string[]): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!Array.isArray(orderedIds) || orderedIds.length === 0 || orderedIds.length > 500) {
    return fail("orderedIds: invalid order.");
  }
  if (orderedIds.some((id) => !uuidField.safeParse(id).success)) return fail("orderedIds: invalid id.");
  const folders = await fetchFolders(g.supabase);
  if (!folders) return fail("Could not load folders.");
  const byId = new Map(folders.map((f) => [f.id, f]));
  const ordered = orderedIds.map((id) => byId.get(id)).filter(Boolean) as Folder[];
  if (ordered.length !== orderedIds.length) return fail("Some folders were not found.");
  if (new Set(ordered.map((f) => f.parent_id ?? "")).size > 1) {
    return fail("Folders can only be reordered within the same parent.");
  }
  if (ordered.some((f) => !canTouchFolder(g.profile, f))) {
    return fail("You can only reorder your own folders.");
  }
  for (const write of renumberWrites(ordered)) {
    const { error } = await g.supabase
      .from("folders").update({ sort_order: write.sort_order }).eq("id", write.id);
    if (error) return fail(/sort_order/.test(error.message) ? MIGRATION_HINT : error.message);
  }
  await writeAudit(g.supabase, g.profile.id, "folder.reordered", "folder", ordered[0].id, {
    count: ordered.length, parent_id: ordered[0].parent_id,
  });
  revalidateInvoices();
  return ok(ordered[0].id);
}

/** Move a folder under a new parent (or top level), cycle-safe. */
export async function moveFolder(id: string, parentId: string | null): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (!uuidField.safeParse(id).success) return fail("id: must be a valid id");
  if (parentId !== null && !uuidField.safeParse(parentId).success) return fail("parent_id: must be a valid id");
  const folders = await fetchFolders(g.supabase);
  if (!folders) return fail("Could not load folders.");
  const folder = folders.find((f) => f.id === id);
  if (!folder) return fail("Folder not found.");
  if (!canTouchFolder(g.profile, folder)) return fail("You can only move your own folders.");
  if (parentId && !folders.some((f) => f.id === parentId)) return fail("Destination folder not found.");
  if (wouldCreateCycle(folders, id, parentId)) {
    return fail("A folder cannot be moved into itself or its own subfolder.");
  }
  const siblings = sortFolders(folders.filter((f) => (f.parent_id ?? null) === parentId && f.id !== id));
  const sortOrder = siblings.length ? (siblings[siblings.length - 1].sort_order ?? 0) + 10 : 0;
  let { error } = await g.supabase
    .from("folders").update({ parent_id: parentId, sort_order: sortOrder }).eq("id", id);
  if (error && /sort_order/.test(error.message)) {
    ({ error } = await g.supabase.from("folders").update({ parent_id: parentId }).eq("id", id));
  }
  if (error) return fail(error.message);
  await writeAudit(g.supabase, g.profile.id, "folder.moved", "folder", id, {
    name: folder.name, from_parent_id: folder.parent_id, to_parent_id: parentId,
  });
  revalidateInvoices();
  return ok(id);
}

/** Admin-editable default Terms & Conditions (app_settings, migration 0005). */
export async function getDefaultTerms(): Promise<{ title: string | null; body: string | null }> {
  const g = await guard("invoices");
  if (!g.ok) return { title: null, body: null };
  const { data, error } = await g.supabase
    .from("app_settings").select("key, value")
    .in("key", ["default_terms_title", "default_terms_body"]);
  if (error || !data) return { title: null, body: null };
  const map = new Map(data.map((r) => [r.key as string, r.value as string]));
  return { title: map.get("default_terms_title") ?? null, body: map.get("default_terms_body") ?? null };
}

export async function saveDefaultTerms(title: string, body: string): Promise<ActionResult> {
  const g = await guard("invoices");
  if (!g.ok) return fail(g.error);
  if (g.profile.role !== "admin") return fail("Only an admin can change the default Terms & Conditions.");
  const parsed = z.object({
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(20000),
  }).safeParse({ title, body });
  if (!parsed.success) return fail(zodError(parsed.error));
  const rows = [
    { key: "default_terms_title", value: parsed.data.title, updated_by: g.profile.id, updated_at: new Date().toISOString() },
    { key: "default_terms_body", value: parsed.data.body, updated_by: g.profile.id, updated_at: new Date().toISOString() },
  ];
  const { error } = await g.supabase.from("app_settings").upsert(rows, { onConflict: "key" });
  if (error) {
    return fail(/app_settings|relation/.test(error.message)
      ? "This needs migration 0005 (supabase/migrations/0005_crest_discount_terms.sql) — run it in the Supabase SQL editor, then retry."
      : error.message);
  }
  await writeAudit(g.supabase, g.profile.id, "settings.default_terms", "app_settings", null, {});
  revalidateInvoices();
  return ok();
}

export type { InvoiceTemplate };
