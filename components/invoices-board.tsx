"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { asTemplate, sortFolders, wouldCreateCycle } from "@/lib/invoice-templates";
import { canDelete, canEditRecord, isLockedForStaff, isManagerOrAdmin } from "@/lib/permissions";
import { inr, type CrmFile, type Customer, type Folder, type Invoice, type Profile, type Service } from "@/lib/types";
import { invoiceActions } from "./actions-client";
import { DocumentFormModal } from "./document-form";
import { ShareSheet } from "./share-sheet";
import { fmtDate } from "./format";
import { EmptyState, StatusBadge } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

type View = { kind: "all" } | { kind: "unfiled" } | { kind: "folder"; id: string };

export function InvoicesBoard({
  invoices, folders, files, customers, services, profile,
}: {
  invoices: Invoice[]; folders: Folder[]; files: CrmFile[];
  customers: Customer[]; services: Service[]; profile: Profile;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "all" });
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const [renaming, setRenaming] = useState<Folder | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sharing, setSharing] = useState<Invoice | null>(null);
  const [folderOrder, setFolderOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const crumbs = useMemo(() => {
    if (view.kind !== "folder") return [];
    const chain: Folder[] = [];
    let cur = folderById.get(view.id);
    while (cur) { chain.unshift(cur); cur = cur.parent_id ? folderById.get(cur.parent_id) : undefined; }
    return chain;
  }, [view, folderById]);
  const orderedFolders = useMemo(() => {
    const base = sortFolders(folders);
    if (!folderOrder) return base;
    const rank = new Map(folderOrder.map((id, i) => [id, i]));
    return [...base].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }, [folders, folderOrder]);
  const childFolders = orderedFolders.filter((f) =>
    view.kind === "folder" ? f.parent_id === view.id : view.kind === "all" ? !f.parent_id : false);
  const inView = (folderId: string | null) =>
    view.kind === "all" ? true : view.kind === "unfiled" ? !folderId : folderId === view.id;
  const needle = q.trim().toLowerCase();
  const shownInvoices = invoices.filter((i) =>
    inView(i.folder_id) && (!needle || `${i.number} ${i.customer?.name ?? ""} ${i.status}`.toLowerCase().includes(needle)));
  const shownFiles = files.filter((f) =>
    inView(f.folder_id) && (!needle || f.name.toLowerCase().includes(needle)));
  const folderCount = (id: string) =>
    invoices.filter((i) => i.folder_id === id).length + files.filter((f) => f.folder_id === id).length;

  const run = (fn: () => Promise<import("@/lib/types").ActionResult>) =>
    start(async () => { setError(null); const r = await fn(); if (r.ok) router.refresh(); else setError(r.error); });

  const canReorder = (f: Folder) => isManagerOrAdmin(profile) || f.created_by === profile.id;
  const persistOrder = (siblings: Folder[]) => {
    // Optimistic: paint the new order instantly, persist in background.
    setFolderOrder((prev) => {
      const rest = (prev ?? sortFolders(folders).map((f) => f.id))
        .filter((id) => !siblings.some((f) => f.id === id));
      return [...siblings.map((f) => f.id), ...rest];
    });
    start(async () => {
      const r = await invoiceActions.reorderFolders(siblings.map((f) => f.id));
      if (!r.ok) { setError(r.error); setFolderOrder(null); }
      router.refresh();
    });
  };
  const moveSibling = (folder: Folder, direction: "up" | "down") => {
    const siblings = childFolders;
    const idx = siblings.findIndex((f) => f.id === folder.id);
    const swap = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swap < 0 || swap >= siblings.length) return;
    const next = [...siblings];
    [next[idx], next[swap]] = [next[swap], next[idx]];
    persistOrder(next);
  };
  const dropOn = (target: Folder) => {
    if (!dragId || dragId === target.id) return;
    const siblings = childFolders;
    const from = siblings.findIndex((f) => f.id === dragId);
    const to = siblings.findIndex((f) => f.id === target.id);
    if (from < 0 || to < 0) return;
    const next = [...siblings];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setDragId(null); setDropId(null);
    persistOrder(next);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 260 }} placeholder="Search invoices and files…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="flex-1" />
        <a href="/api/export/invoices" className="btn btn-ghost">Export CSV</a>
        <button type="button" className="btn btn-ghost" onClick={() => setNewFolder(true)}>+ Folder</button>
        <button type="button" className="btn btn-ghost" onClick={() => setUploading(true)}>Upload file</button>
        <button type="button" className="btn" onClick={() => setAdding(true)} disabled={customers.length === 0}>Generate invoice</button>
      </div>
      {customers.length === 0 ? <p className="field-error mb-3">Add a customer first — invoices are always issued to a customer.</p> : null}
      {error ? <p className="field-error mb-3">{error}</p> : null}

      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-1 text-[13px] mb-3" aria-label="Folder path">
        <button type="button" className={`btn btn-quiet btn-sm${view.kind === "all" ? " font-semibold" : ""}`} onClick={() => setView({ kind: "all" })}>All invoices</button>
        <span className="faint">/</span>
        <button type="button" className={`btn btn-quiet btn-sm${view.kind === "unfiled" ? " font-semibold" : ""}`} onClick={() => setView({ kind: "unfiled" })}>Unfiled</button>
        {crumbs.map((f) => (
          <span key={f.id} className="flex items-center gap-1">
            <span className="faint">/</span>
            <button type="button" className="btn btn-quiet btn-sm font-semibold" onClick={() => setView({ kind: "folder", id: f.id })}>📁 {f.name}</button>
          </span>
        ))}
      </nav>

      {/* Folders */}
      {childFolders.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 mb-4">
          {childFolders.map((f, idx) => (
            <div key={f.id} className="card px-3.5 py-3 group"
              draggable={canReorder(f)}
              onDragStart={() => setDragId(f.id)}
              onDragEnd={() => { setDragId(null); setDropId(null); }}
              onDragOver={(e) => { if (dragId && dragId !== f.id) { e.preventDefault(); setDropId(f.id); } }}
              onDrop={(e) => { e.preventDefault(); dropOn(f); }}
              style={{
                opacity: dragId === f.id ? 0.45 : 1,
                outline: dropId === f.id ? "2px dashed var(--brass)" : undefined,
                outlineOffset: 2, transition: "opacity .15s ease",
              }}>
              <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setView({ kind: "folder", id: f.id })}>
                <span aria-hidden className="text-[17px]">📁</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[13.5px]">{f.name}</span>
                  <span className="block text-[11.5px] muted tnum">{folderCount(f.id)} item{folderCount(f.id) === 1 ? "" : "s"}</span>
                </span>
              </button>
              <div className="flex flex-wrap gap-1 mt-2">
                {canReorder(f) ? (
                  <>
                    <span className="btn btn-quiet btn-sm" title="Drag to reorder" aria-hidden style={{ cursor: "grab" }}>⠿</span>
                    <button type="button" className="btn btn-quiet btn-sm" aria-label={`Move ${f.name} up`}
                      disabled={idx === 0} onClick={() => moveSibling(f, "up")}>↑</button>
                    <button type="button" className="btn btn-quiet btn-sm" aria-label={`Move ${f.name} down`}
                      disabled={idx === childFolders.length - 1} onClick={() => moveSibling(f, "down")}>↓</button>
                  </>
                ) : null}
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => setRenaming(f)}>Rename / move</button>
                {canDelete(profile, "folder") ? (
                  <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => invoiceActions.deleteFolder(f.id)}
                    confirm={{ title: "Delete this folder?", body: `“${f.name}” will be deleted. Invoices and files inside keep existing but become unfiled, unless the database blocks it.` }} />
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Invoices */}
      {shownInvoices.length === 0 && shownFiles.length === 0 ? (
        <EmptyState
          title={invoices.length === 0 && files.length === 0 ? "No invoices yet" : "Nothing in this view"}
          sub={invoices.length === 0 ? "Create an invoice or convert a quotation. Numbers are issued automatically (LF/INV/…). Files can be uploaded into folders." : "Try another folder or clear the search."}
          action={customers.length ? <button type="button" className="btn" onClick={() => setAdding(true)}>Generate invoice</button> : undefined}
        />
      ) : (
        <>
          {shownInvoices.length > 0 ? (
            <div className="card sheet-wrap">
              <table className="sheet" style={{ minWidth: 980 }}>
                <thead><tr><th>Number</th><th>Customer</th><th>Status</th><th>Approval</th><th>Folder</th><th>Due</th><th className="text-right">Total</th><th className="text-right">Paid</th><th aria-label="Actions" /></tr></thead>
                <tbody>
                  {shownInvoices.map((inv) => {
                    const editable = canEditRecord(profile, inv);
                    const locked = !isManagerOrAdmin(profile) && isLockedForStaff(inv.approval_status);
                    return (
                      <tr key={inv.id} className={locked ? "row-locked" : undefined}>
                        <td className="mono font-semibold whitespace-nowrap">
                          <Link href={`/invoices/${inv.id}/print`} className="hover:underline underline-offset-4">{inv.number}</Link>
                          {locked ? <span className="ml-1.5" title="Locked after submission">🔒</span> : null}
                        </td>
                        <td>{inv.customer?.name ?? customers.find((c) => c.id === inv.customer_id)?.name ?? "—"}
                          {inv.approval_comment ? <span className="block text-[12px] max-w-[220px] truncate" style={{ color: "var(--warn)" }} title={inv.approval_comment}>“{inv.approval_comment}”</span> : null}
                        </td>
                        <td><StatusBadge value={inv.status} /></td>
                        <td><StatusBadge value={inv.approval_status} /></td>
                        <td className="muted whitespace-nowrap">{inv.folder_id ? folderById.get(inv.folder_id)?.name ?? "—" : "Unfiled"}</td>
                        <td className="whitespace-nowrap muted">{fmtDate(inv.due_date)}</td>
                        <td className="tnum text-right font-semibold whitespace-nowrap">{inr(inv.total_paise)}</td>
                        <td className="tnum text-right whitespace-nowrap" style={{ color: inv.amount_paid_paise >= inv.total_paise && inv.total_paise > 0 ? "var(--ok)" : undefined }}>
                          {inr(inv.amount_paid_paise)}
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1.5 justify-end">
                            <Link href={`/invoices/${inv.id}/print`} className="btn btn-quiet btn-sm">Print</Link>
                            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setSharing(inv)}>Share</button>
                            {editable ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(inv)}>Edit</button> : null}
                            {editable && inv.approval_status !== "submitted" && inv.approval_status !== "approved" ? (
                              <ActionButton label="Submit" run={() => invoiceActions.submit(inv.id)} />
                            ) : null}
                            {canDelete(profile, "invoice") ? (
                              <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => invoiceActions.delete(inv.id)}
                                confirm={{ title: "Delete this invoice?", body: `${inv.number} will be permanently deleted.` }} />
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* Files */}
          {shownFiles.length > 0 ? (
            <div className="card mt-3 overflow-hidden">
              <div className="px-5 pt-4 pb-2"><h2 className="text-[14.5px]">Files</h2></div>
              <ul className="divide-hair">
                {shownFiles.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <span aria-hidden>📄</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[13.5px]">{f.name}</span>
                      <span className="block text-[12px] muted">
                        {fmtDate(f.created_at)}{f.size_bytes ? ` · ${(f.size_bytes / 1024).toFixed(0)} KB` : ""}
                        {f.invoice_id ? ` · linked to ${invoices.find((i) => i.id === f.invoice_id)?.number ?? "an invoice"}` : ""}
                      </span>
                    </span>
                    <label className="flex items-center gap-2 text-[12.5px] muted">
                      Move to
                      <select className="select input-sm" style={{ width: 160 }} value={f.folder_id ?? ""} aria-label={`Move ${f.name}`}
                        onChange={(e) => run(() => invoiceActions.moveFile(f.id, e.target.value || null))}>
                        <option value="">Unfiled</option>
                        {folders.map((fo) => <option key={fo.id} value={fo.id}>{fo.name}</option>)}
                      </select>
                    </label>
                    {canDelete(profile, "file") ? (
                      <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => invoiceActions.deleteFile(f.id)}
                        confirm={{ title: "Delete this file?", body: `“${f.name}” will be permanently deleted from storage.` }} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      {adding ? (
        <DocumentFormModal kind="invoice" title="Generate invoice" customers={customers} services={services} folders={folders}
          initial={{ customer_id: "", status: "draft", gst_rate_bp: 1800, notes: null, folder_id: view.kind === "folder" ? view.id : null }}
          onClose={() => setAdding(false)} action={invoiceActions.create} isAdmin={profile.role === "admin"} />
      ) : null}
      {editing ? (
        <DocumentFormModal kind="invoice" title={`Edit ${editing.number}`} docId={editing.id}
          customers={customers} services={services} folders={folders} initial={editing}
          onClose={() => setEditing(null)} action={invoiceActions.update} isAdmin={profile.role === "admin"} />
      ) : null}

      {newFolder ? (
        <Modal title="New folder" sub="Folders organise invoices and uploaded files. Staff can create folders but never delete them." onClose={() => setNewFolder(false)}>
          <ActionForm action={invoiceActions.createFolder} onSuccess={() => setNewFolder(false)}>
            <label className="label">Folder name *</label>
            <input name="name" required className="input" placeholder="e.g. Acme Traders — FY 2026-27" />
            <div className="grid gap-3 sm:grid-cols-2 mt-3">
              <div>
                <label className="label">Inside folder</label>
                <select name="parent_id" className="select" defaultValue={view.kind === "folder" ? view.id : ""}>
                  <option value="">Top level</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Customer (optional)</label>
                <select name="customer_id" className="select" defaultValue="">
                  <option value="">Not linked</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <SubmitRow label="Create folder" onCancel={() => setNewFolder(false)} />
          </ActionForm>
        </Modal>
      ) : null}

      {renaming ? (
        <Modal title="Rename / move folder" sub="Moving a folder keeps everything inside it. A folder cannot go inside itself." onClose={() => setRenaming(null)}>
          <ActionForm
            action={async (fd) => {
              const name = String(fd.get("name") ?? "");
              const parent = String(fd.get("parent_id") ?? "") || null;
              if (name !== renaming.name) {
                const r = await invoiceActions.renameFolder(renaming.id, name);
                if (!r.ok) return r;
              }
              if (parent !== (renaming.parent_id ?? null)) {
                return invoiceActions.moveFolder(renaming.id, parent);
              }
              return { ok: true as const };
            }}
            onSuccess={() => setRenaming(null)}>
            <label className="label">Folder name *</label>
            <input name="name" required className="input" defaultValue={renaming.name} />
            <label className="label mt-3">Inside folder</label>
            <select name="parent_id" className="select" defaultValue={renaming.parent_id ?? ""}>
              <option value="">Top level</option>
              {sortFolders(folders)
                .filter((f) => f.id !== renaming.id && !wouldCreateCycle(folders, renaming.id, f.id))
                .map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <SubmitRow label="Save" onCancel={() => setRenaming(null)} />
          </ActionForm>
        </Modal>
      ) : null}

      {sharing ? (
        <ShareSheet
          invoice={sharing}
          customerName={sharing.customer?.name ?? customers.find((c) => c.id === sharing.customer_id)?.name ?? "Customer"}
          customerPhone={customers.find((c) => c.id === sharing.customer_id)?.whatsapp
            ?? customers.find((c) => c.id === sharing.customer_id)?.phone ?? null}
          customerEmail={customers.find((c) => c.id === sharing.customer_id)?.email ?? null}
          template={asTemplate(sharing.template)}
          onClose={() => setSharing(null)}
        />
      ) : null}

      {uploading ? (
        <Modal title="Upload file" sub="PDFs, images and office documents, up to 10 MB. Stored privately." onClose={() => setUploading(false)}>
          <ActionForm action={invoiceActions.uploadFile} onSuccess={() => setUploading(false)}>
            <label className="label">File *</label>
            <input name="file" type="file" required className="input" style={{ paddingTop: 6 }}
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv" />
            <div className="grid gap-3 sm:grid-cols-2 mt-3">
              <div>
                <label className="label">Folder</label>
                <select name="folder_id" className="select" defaultValue={view.kind === "folder" ? view.id : ""}>
                  <option value="">Unfiled</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Link to invoice (optional)</label>
                <select name="invoice_id" className="select" defaultValue="">
                  <option value="">Not linked</option>
                  {invoices.map((i) => <option key={i.id} value={i.id}>{i.number}</option>)}
                </select>
              </div>
            </div>
            <SubmitRow label="Upload" onCancel={() => setUploading(false)} />
          </ActionForm>
        </Modal>
      ) : null}
    </>
  );
}
