"use client";

/**
 * Client-side wrappers over lib/actions/* (built in parallel to
 * docs/BUILD-SPEC.md). The spec pins form actions to FormData (money as
 * rupee strings, lines as a JSON "lines" field) and a few argument-style
 * actions (approvals, team, permissions) exactly; the remaining
 * single-record actions are called with the record id. Casts keep this
 * file compiling against the contract regardless of incidental typing.
 */
import { requestPasswordReset, signIn, signOut, updatePassword } from "@/lib/actions/auth";
import { approveRecord, rejectRecord, sendBackRecord } from "@/lib/actions/approvals";
import { createCustomer, deleteCustomer, updateCustomer } from "@/lib/actions/customers";
import {
  createFolder, createInvoice, createShareLink, deleteFile, deleteFolder, deleteInvoice,
  listShareLinks, moveFile, moveFolder, renameFolder, reorderFolders, revokeShareLink,
  getDefaultTerms, saveDefaultTerms, setInvoiceTemplate, submitInvoice, updateInvoice, uploadFile,
} from "@/lib/actions/invoices";
import type { InvoiceTemplate } from "@/lib/invoice-templates";
import type { InvoiceShareLink } from "@/lib/types";
import { assignLead, completeLead, createLead, deleteLead, submitLead, updateLead } from "@/lib/actions/leads";
import { createOrder, deleteOrder, submitOrder, updateOrder } from "@/lib/actions/orders";
import {
  convertQuotationToInvoice, createQuotation, deleteQuotation, submitQuotation, updateQuotation,
} from "@/lib/actions/quotations";
import { deleteService, upsertService } from "@/lib/actions/services";
import { inviteUser, setUserActive, updateUserPermissions } from "@/lib/actions/team";
import type { ActionResult, Role, Section } from "@/lib/types";

type FormAction = (fd: FormData) => Promise<ActionResult>;
type IdAction = (id: string) => Promise<ActionResult>;
const form = (fn: unknown) => fn as FormAction;
const byId = (fn: unknown) => fn as IdAction;

export const authActions = {
  signIn: form(signIn),
  signOut: () => form(signOut)(new FormData()),
  requestPasswordReset: form(requestPasswordReset),
  updatePassword: form(updatePassword),
};
export const leadActions = {
  create: form(createLead), update: form(updateLead),
  submit: byId(submitLead), complete: byId(completeLead), delete: byId(deleteLead),
  assign: (id: string, assignedTo: string | null) =>
    (assignLead as unknown as (id: string, to: string | null) => Promise<ActionResult>)(id, assignedTo),
};
export const customerActions = {
  create: form(createCustomer), update: form(updateCustomer), delete: byId(deleteCustomer),
};
export const quotationActions = {
  create: form(createQuotation), update: form(updateQuotation),
  submit: byId(submitQuotation), convert: byId(convertQuotationToInvoice), delete: byId(deleteQuotation),
};
export const invoiceActions = {
  create: form(createInvoice), update: form(updateInvoice),
  submit: byId(submitInvoice), delete: byId(deleteInvoice),
  createFolder: form(createFolder),
  renameFolder: (id: string, name: string) =>
    (renameFolder as unknown as (id: string, name: string) => Promise<ActionResult>)(id, name),
  moveFile: (fileId: string, folderId: string | null) =>
    (moveFile as unknown as (id: string, folder: string | null) => Promise<ActionResult>)(fileId, folderId),
  deleteFolder: byId(deleteFolder), deleteFile: byId(deleteFile),
  uploadFile: form(uploadFile),
  setTemplate: (id: string, template: InvoiceTemplate) =>
    (setInvoiceTemplate as unknown as (i: string, t: string) => Promise<ActionResult>)(id, template),
  createShareLink: (id: string, template: InvoiceTemplate) =>
    (createShareLink as unknown as (
      i: string, t: string,
    ) => Promise<{ ok: true; id: string; url: string; expires_at: string } | { ok: false; error: string }>)(id, template),
  listShareLinks: (id: string) =>
    (listShareLinks as unknown as (
      i: string,
    ) => Promise<{ ok: true; links: InvoiceShareLink[] } | { ok: false; error: string }>)(id),
  revokeShareLink: byId(revokeShareLink),
  reorderFolders: (orderedIds: string[]) =>
    (reorderFolders as unknown as (ids: string[]) => Promise<ActionResult>)(orderedIds),
  getDefaultTerms: () =>
    (getDefaultTerms as unknown as () => Promise<{ title: string | null; body: string | null }>)(),
  saveDefaultTerms: (title: string, body: string) =>
    (saveDefaultTerms as unknown as (t: string, b: string) => Promise<ActionResult>)(title, body),
  moveFolder: (id: string, parentId: string | null) =>
    (moveFolder as unknown as (i: string, p: string | null) => Promise<ActionResult>)(id, parentId),
};
export const orderActions = {
  create: form(createOrder), update: form(updateOrder),
  submit: byId(submitOrder), delete: byId(deleteOrder),
};
export const approvalActions = {
  approve: (entity: string, id: string) =>
    (approveRecord as unknown as (e: string, id: string) => Promise<ActionResult>)(entity, id),
  sendBack: (entity: string, id: string, comment: string) =>
    (sendBackRecord as unknown as (e: string, id: string, c: string) => Promise<ActionResult>)(entity, id, comment),
  reject: (entity: string, id: string, comment: string) =>
    (rejectRecord as unknown as (e: string, id: string, c: string) => Promise<ActionResult>)(entity, id, comment),
};
export const teamActions = {
  invite: (input: { email: string; full_name: string; role: Role }) =>
    (inviteUser as unknown as (i: typeof input) => Promise<ActionResult>)(input),
  setActive: (id: string, active: boolean) =>
    (setUserActive as unknown as (id: string, a: boolean) => Promise<ActionResult>)(id, active),
  updatePermissions: (
    id: string,
    input: {
      sections: Partial<Record<Section, boolean>>;
      permissions: Record<string, boolean>;
      manager_can_delete: boolean;
      role?: Role;
    },
  ) => (updateUserPermissions as unknown as (id: string, i: typeof input) => Promise<ActionResult>)(id, input),
};
export const serviceActions = { upsert: form(upsertService), delete: byId(deleteService) };

/**
 * Set a money field under its rupee name(s) and its *_paise name, so the
 * server action finds whichever spelling its schema reads. Rupee values
 * are strings per the contract; *_paise values are integer paise.
 */
export function setMoney(fd: FormData, rupeeNames: string[], paiseName: string, rupees: string) {
  const n = Number(rupees);
  const clean = Number.isFinite(n) ? String(n) : "0";
  for (const name of rupeeNames) fd.set(name, clean);
  fd.set(paiseName, String(Math.round((Number.isFinite(n) ? n : 0) * 100)));
}

/** Normalise empty optional fields to "" (server treats as null) — kept explicit. */
export function fdFrom(entries: Record<string, string | null | undefined>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v ?? "");
  return fd;
}
