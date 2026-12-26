# LAWFIC CRM — production build contract

Separate app. Next.js 16.3 App Router (proxy.ts, not middleware.ts — read
~/workspace/lawfic-f/node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md
and 07-mutating-data.md before coding), React 19, TS strict, Tailwind v4,
Supabase Auth + Postgres RLS + Storage via @supabase/ssr.

## Shared contract (already written, do not change signatures)
- lib/types.ts — all row types, SECTIONS, inr()
- lib/permissions.ts — pure role/lock/delete/section rules mirroring RLS

## Money: integer paise everywhere. GST on professional fee only. 50/25/25 split.
## Numbering: quotations LF/QT/<year>/<seq from 1001>, invoices LF/INV/<year>/<seq from 1001> via DB trigger.

## Tables
profiles(id fk auth.users, email, full_name, role admin|manager|staff, is_active,
 manager_can_delete bool default false, sections jsonb default '{}', permissions jsonb default '{}', timestamps)
customers, services, leads, quotations, quotation_lines, invoices, invoice_lines,
folders, files, orders, audit_log — columns exactly as lib/types.ts (lines tables:
id, quotation_id|invoice_id, service_id, description, govt_fee_paise, professional_fee_paise, sort_order).
approval_status on leads/quotations/invoices/orders: draft|submitted|approved|sent_back|rejected.
Storage bucket: invoice-files (private). Object path: <uploader_uid>/<uuid>-<filename>.

## RLS summary (DB is the boundary)
- Helper fns security definer: auth_role(), is_admin(), is_manager_or_admin(), manager_can_delete()
- profiles: select own; manager select staff+own; admin all. insert/update admin; manager update staff only
  (trigger blocks non-admin changing role/manager_can_delete/sections/permissions). delete admin.
- customers: staff select/insert own(created_by or assigned_to); staff update own; NO staff delete.
  manager select/insert/update all, no delete. admin all.
- services: select authenticated active; write admin only.
- leads/quotations/invoices/orders: staff select own(created_by or assigned_to), insert own,
  update own ONLY when approval_status in (draft, sent_back) and new status in (draft, submitted, sent_back)
  — submitted/approved/rejected locked. staff NO delete.
  manager select/insert/update all (incl approve/send_back), delete quotations/invoices ONLY if manager_can_delete.
  admin all.
- quotation_lines/invoice_lines: follow parent visibility/editability.
- folders/files: staff select own created or customer-linked own; insert own; update own (rename/move);
  NO staff delete. manager select/insert/update all, no delete. admin all incl delete.
- audit_log: insert authenticated with actor_id=auth.uid(); select manager/admin; no update/delete for anyone.
- storage.objects invoice-files: insert authenticated own prefix; select admin/manager or own prefix;
  update own prefix or admin/manager; delete admin only.

## Server layer contract (lib/)
- lib/supabase/config.ts: SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured (env presence, no throw)
- lib/supabase/server.ts: createClient() async server client (@supabase/ssr cookies)
- lib/supabase/client.ts: browser client
- lib/supabase/admin.ts: service-role client, server-only, throws if key missing; never imported by client code
- lib/auth.ts: getProfile(): Promise<Profile|null> (null if unconfigured/anon/no profile/inactive),
  requireProfile(): Promise<Profile> redirect /login or /setup, requireSection(section)
- lib/audit.ts: writeAudit(supabase, actorId, action, entity, entityId, detail)
- lib/actions/*.ts ('use server', zod validate, re-check role/ownership/state, audit, revalidatePath,
  return ActionResult): auth.ts signIn/signOut/requestPasswordReset/updatePassword;
  leads.ts createLead/updateLead/submitLead/completeLead/assignLead/deleteLead;
  customers.ts createCustomer/updateCustomer/deleteCustomer;
  quotations.ts createQuotation/updateQuotation/submitQuotation/convertQuotationToInvoice/deleteQuotation;
  invoices.ts createInvoice/updateInvoice/submitInvoice/deleteInvoice/createFolder/renameFolder/
  moveFile/deleteFolder/deleteFile/uploadFile(formData with file);
  orders.ts createOrder/updateOrder/submitOrder/deleteOrder;
  approvals.ts approveRecord(entity,id)/sendBackRecord(entity,id,comment)/rejectRecord(entity,id,comment);
  team.ts inviteUser({email,full_name,role})/setUserActive(id,active)/
  updateUserPermissions(id,{sections,permissions,manager_can_delete,role?});
  services.ts upsertService/deleteService
  Form actions accept FormData; money fields arrive as rupees strings -> paise int.
  Lines arrive as JSON string field "lines".
- lib/queries.ts: getDashboard(profile), listLeads(profile, filters), listCustomers, listQuotations,
  listInvoices, listFolders, listFiles, listOrders, listServices, listTeam, listApprovals, listAudit,
  getCustomerHistory(id) — all section-checked by caller, RLS-filtered by DB, return [] / zeroed
  shapes when unconfigured. Dashboard shape: { northStarPaise, northStarLabel, collectedPaise,
  outstandingPaise, pendingApprovals, overdueLeads, dueToday, expectedPayoutPaise, approvedPayoutPaise,
  needsAttention: {kind,id,title,detail,href,severity}[], trend: {label,valuePaise}[],
  workloadByStaff: {name,pending,overdue,completed,payoutPaise}[], statusCounts: {label,count}[] }

## Frontend contract (app/, components/)
Routes: / (redirect dashboard|login|setup), /login, /forgot-password, /reset-password,
/setup (env missing instructions), /auth/callback (route handler, code exchange),
(crm) group with shell layout: /dashboard /leads /customers /quotations /invoices /orders
/services /approvals /team /reports /audit /permissions.
Shell: quiet grouped sidebar w/ original logo /lawfic-logo.png, frosted topbar + ⌘K palette
(search across sections/records passed as props), user menu + sign out. Section visibility from
visibleSections(profile); hidden sections also blocked server-side via requireSection.
Design: ink/bone/brass, neutrals ~95%, hairlines, Inter tight tracking, tabular-nums,
glass ONLY login/topbar/palette/modals, colour=status, 8px buttons, 12px cards, responsive.
No fake/demo data: empty states when no rows; setup state when env missing.
Printable invoice: /invoices/[id]/print route, clean bill w/ logo, split, 50/25/25.
CSV export: route handlers /api/export/invoices and /api/export/leads (auth+section checked, audit).

## Tests
tests/permissions.test.ts (node --experimental-strip-types --test) covering lib/permissions.
SQL RLS tests with @electric-sql/pglite if feasible: tests/rls.test.ts applying migrations
with stubbed auth schema (auth.users, auth.uid()).
