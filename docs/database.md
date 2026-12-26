# LAWFIC CRM — database layer

Supabase Postgres. The database is the security boundary: every table has RLS
enabled, and `lib/permissions.ts` mirrors these rules so the UI and server
actions make the same decision. If the two ever disagree, the database wins
(the action fails) — fix the mirror, not the policy.

## Migrations

Apply in order (Supabase SQL editor, or `supabase db push` with the CLI):

| File | Contents |
|---|---|
| `supabase/migrations/0001_schema.sql` | pgcrypto, all tables, constraints, indexes, `updated_at` triggers, document-numbering triggers, profile/ownership guard triggers, `handle_new_user` auth hook |
| `supabase/migrations/0002_rls.sql` | Helper functions, grants, RLS enabled + policies on every table |
| `supabase/migrations/0003_storage_and_seed.sql` | Private `invoice-files` bucket + storage policies, 20-service catalogue seed |

## Schema notes

- Columns mirror `lib/types.ts` exactly (one addition: `profiles.updated_at`,
  per the build spec's "timestamps"). Status/role fields are `text` with
  `CHECK` constraints rather than Postgres enums, so adding a status later is
  a one-line constraint change.
- Money is integer **paise** (`bigint`) everywhere. GST is stored as basis
  points (`gst_rate_bp`, default 1800 = 18%) and applies to the professional
  fee only — totals are computed by the server actions (`computeTotals`), the
  DB just stores them.
- **Numbering:** quotations `LF/QT/<year>/<seq>`, invoices
  `LF/INV/<year>/<seq>`, sequences starting at 1001. A `BEFORE INSERT` trigger
  fills `number` when the insert leaves it blank (which is what the server
  actions do); an explicitly supplied number is kept (legacy imports). The
  year is taken in `Asia/Kolkata`, not the DB session timezone. Sequences do
  **not** reset each year, so numbers can never repeat. To jump the sequence
  (e.g. after importing old documents):
  `select setval('public.quotation_number_seq', 1234);`
- Foreign keys: line items cascade with their parent document; deleting a
  folder cascades to sub-folders and nulls `files.folder_id` /
  `invoices.folder_id`; `assigned_to` nulls when a profile is deleted.
  `created_by` has no cascade — a user who created records cannot be deleted
  until those records are reassigned by an admin. In practice, deactivate
  people (`is_active = false`) instead of deleting them.
- `services.name` is unique (makes the seed idempotent). The seed sets only
  the four known prices — Aadhaar ₹199 + ₹50 govt, Udyam/MSME ₹499,
  GST Registration ₹1,499, PAN ₹299 — everything else seeds at ₹0 with
  `turnaround = null` for an admin to fill in. No invented prices.

## Who gets access: profiles and the inactive-by-default rule

Every `auth.users` insert fires `handle_new_user`, which creates a profile
with `role = 'staff'` and **`is_active = false`**. This is deliberate: if
public signup is ever enabled, a self-signup gets *nothing* — every RLS
helper requires an active profile — until an admin activates them. The only
thing an inactive user can read is their own profile row (so the app can show
an "account inactive" state). Still, turn public signups off in
Supabase → Authentication → Providers → Email ("Allow new users to sign up")
for a staff-only CRM.

### First-admin bootstrap

1. Apply the three migrations.
2. Supabase dashboard → Authentication → Users → **Add user**: create the
   admin's email + password (tick "Auto Confirm User"). The trigger creates
   their inactive staff profile.
3. SQL editor — promote them (this runs as `postgres`, `auth.uid()` is null,
   so the guard trigger allows it):

   ```sql
   update public.profiles
   set role = 'admin', is_active = true, full_name = 'Your Name'
   where email = 'admin@example.com';
   ```

   If the profile row is somehow missing (e.g. email conflict at signup),
   insert it directly:

   ```sql
   insert into public.profiles (id, email, full_name, role, is_active)
   select id, email, 'Your Name', 'admin', true
   from auth.users where email = 'admin@example.com'
   on conflict (id) do update set role = 'admin', is_active = true;
   ```

4. Log in to the CRM as that user; invite everyone else from the Team section.

### How invites work

`inviteUser` (server action) uses the **service-role** client:
`auth.admin.inviteUserByEmail(email, { data: { full_name } })` creates the
auth user (trigger makes the inactive staff profile), then the action updates
that profile via the service role to set `role`, `full_name` and
`is_active = true`. The service role bypasses RLS and the guard trigger sees
`auth.uid() = null`, so this works for any role — which means **the server
action is the gate**: it must check `canCreateRole` (manager → staff only,
admin → any role) before calling it. Managers cannot create/promote profiles
through RLS directly: profile insert is admin-only, and the
`guard_profile_privilege_fields` trigger blocks any non-admin from changing
`role`, `manager_can_delete`, `sections` or `permissions` even on rows they
may otherwise update. Managers *can* rename and activate/deactivate staff
(`is_active` is intentionally not guarded).

## RLS rules (0002)

Helpers (all `SECURITY DEFINER`, `search_path` pinned, report only facts
about the caller): `auth_role()` (null if no/inactive profile), `is_admin()`,
`is_manager_or_admin()`, `manager_can_delete()` (active manager + admin-granted
flag). All policies are `to authenticated`; `anon` has no grants and no
policies and can read nothing.

| Table | Staff | Manager | Admin |
|---|---|---|---|
| profiles | select own | select staff + own; update staff (guard trigger blocks privilege fields) | all |
| customers | select/insert/update own (created or assigned); **no delete** | select/insert/update all; no delete | all |
| services | select active | select active | all (incl. inactive, so they can be reactivated) |
| leads / orders | select own; insert own as draft/submitted; update own only while draft/sent_back, result must stay draft/submitted/sent_back; **no delete** | select/insert/update all (approve/send back/reject); no delete | all |
| quotations / invoices | same as leads | same, plus delete **only if** `manager_can_delete` flag granted | all |
| quotation/invoice lines | follow parent (see exception below) | follow parent | all |
| folders / files | select own-created or linked to own customer/invoice/folder; insert own; update own; **no delete** | select/insert/update all; no delete | all incl. delete |
| audit_log | insert as self only; cannot read | insert as self; read | insert as self; read |
| storage `invoice-files` | upload/read/update own `<uid>/…` prefix; no delete | read/update all; upload own prefix; no delete | all incl. delete |

Key mechanics:

- **Submitted lock.** Staff update policies require the *current*
  `approval_status in ('draft','sent_back')` and the *new* status in
  `('draft','submitted','sent_back')`. Once submitted/approved/rejected, staff
  cannot edit, un-submit, approve or reject — only a manager/admin can move
  the record (approve, send back, reject). Staff inserts likewise cannot be
  pre-approved (`approval_status` must be draft/submitted, `approved_by`
  null on leads).
- **Staff never delete records.** There is no staff delete policy on any
  record table. One deliberate exception: *line items*. Removing a line from
  your own draft/sent_back quotation/invoice is editing that draft (the
  server actions replace lines on save), so line delete follows parent
  editability. Once the parent is submitted, lines lock with it. A manager
  may delete lines while a document is in flight (draft/submitted/sent_back);
  deleting lines from an approved/rejected document needs admin or the
  `manager_can_delete` grant, matching the parent delete rule.
- **`created_by` is immutable** for staff and managers (guard trigger); only
  an admin or the service role can reassign ownership. This stops an assignee
  claiming someone else's record.
- **Audit log is append-only** at two levels: no UPDATE/DELETE policy *and*
  no UPDATE/DELETE grant for `authenticated`, so even an admin using the app
  cannot rewrite history. (The service role / SQL editor can — that's
  inherent to Supabase; protect those credentials.) Inserts must have
  `actor_id = auth.uid()`, so audit rows cannot be forged as someone else.
- **Storage paths** are `<uploader_uid>/<uuid>-<filename>` in the private
  `invoice-files` bucket; policies key off the first path segment. Staff see
  only their own prefix in storage even if a `files` row is linked to their
  invoice — file *downloads* for manager/admin go through their broader
  storage read; staff download their own uploads. If staff later need to open
  files a manager uploaded to their invoice, serve those via short-lived
  signed URLs minted by a server action after an ownership check.

## Gotchas for the server layer

- **`writeAudit` must insert without `RETURNING` / `.select()`.** Staff have
  no SELECT policy on `audit_log`, and `INSERT ... RETURNING` requires one,
  so `.insert(...).select()` fails RLS for staff. Plain `.insert(...)` works.
  (Covered by a test.)
- Inserts of quotations/invoices should omit `number` (or pass `''`) and read
  it back with `.select('number')` — the trigger assigns it, and the creator
  can select their own row.
- Deleting a quotation/invoice cascades its lines. Deleting a customer who
  has quotations/invoices/orders is blocked by FK — reassign or void first.
- Profile updates by managers go through RLS (staff rows only); role/section/
  permission changes are admin-only at both the policy and trigger level, so
  `updateUserPermissions` needs an admin session (or the service role after
  an explicit admin check in the action).

## Tests

`tests/rls.test.ts` applies the real migrations to an in-process Postgres
(pglite) with minimal Supabase stubs (`auth.users` + `auth.uid()` reading the
JWT-subject setting, `storage.buckets`/`storage.objects` with RLS,
`storage.foldername()`, and the `anon`/`authenticated`/`service_role` roles),
then exercises the policies as each role:

```bash
node --experimental-strip-types --test tests/rls.test.ts
```

20 tests: signup defaults, numbering, seed prices, staff isolation,
submitted lock, staff delete denial, manager approve/send-back,
`manager_can_delete` off/on, profile privilege guard, `created_by` guard,
admin delete, audit append-only, service visibility, inactive user,
storage prefixes, anon denial.

Known stub limits: `create extension pgcrypto` is stripped for pglite (not
bundled there; `gen_random_uuid()` is core Postgres), and the storage/auth
stubs mimic Supabase's shape rather than running GoTrue/Storage themselves —
so the policies are proven, but the first real deploy should still smoke-test
signup → invite → upload in the Supabase dashboard.
