# LAWFIC CRM

Production CRM for LAWFIC (lawfic.pro) — separate app, separate codebase,
separate database. The public website and its existing admin are untouched.

**Stack:** Next.js 16 App Router · React 19 · TypeScript · Tailwind v4 ·
Supabase Auth + Postgres (Row Level Security) + Storage.

**Roles:** Admin (everything, incl. delete/void, Permission Centre) ·
Manager (manages staff, approves/sends back; deletes quotations/invoices only
if an admin grants it) · Staff (own lead sheet, own drafts; submitted work
locks; can create files/folders, never delete). Section visibility per user
is controlled by the admin and enforced server-side + in the database.

Security model: the database is the boundary. Every table has RLS; staff can
only reach their own records; submitted records are locked at DB level; the
audit log is append-only. Server actions re-check role/ownership/state and
recompute all money totals. No demo logins, no seeded passwords, no default
credentials anywhere.

---

## Go-live checklist (Vercel link first, domain later)

### 1. Create the Supabase project
1. supabase.com → New project (region: Mumbai `ap-south-1` recommended).
2. Authentication → Providers → Email: **disable "Allow new users to sign up"**
   (staff-only CRM; accounts are invite-created).
3. Authentication → URL Configuration:
   - Site URL: your Vercel URL (step 3), later the custom domain.
   - Redirect URLs: add `https://<your-vercel-url>/auth/callback` and
     `https://<your-vercel-url>/reset-password`.

### 2. Run the migrations
Supabase dashboard → SQL Editor → run in order:
1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls.sql`
3. `supabase/migrations/0003_storage_and_seed.sql`
4. `supabase/migrations/0004_invoice_templates_share_folders.sql`
5. `supabase/migrations/0005_crest_discount_terms.sql`
   (LAWFIC Crest template — new default, whole-service discount flat/%,
   editable page-2 Terms & Conditions + admin default T&C in app_settings;
   app degrades gracefully until this runs, but crest fields/discount
   detail/terms persistence need it)
6. `supabase/migrations/0006_premium_templates.sql`
   (six premium templates — Royal Ink, Ivory Arch, Emerald Seal,
   Minimal Crest, Sapphire Court, Champagne Monogram — each
   premium design with crest watermark + editable T&C page 2; previews
   work before it runs, saving a new template choice needs it)
7. `supabase/migrations/0007_remove_legacy_templates.sql`
8. `supabase/migrations/0008_customer_profile.sql`
   (Add Customer blueprint: profile/cover photo — upload / system photo /
   solid background / avatar — plus Title/First/Middle/Last name and
   Date Of Birth with auto age; existing customers untouched, but
   Add/Edit customer saving needs this migration — the app says so
   plainly until it runs. Safe to run more than once; a paste-ready
   copy is `RUN-THIS-migration-0008-customer-profile.sql`.)
   (removes Classic / Modern / Minimal — 7 templates remain, Crest default;
   old invoices/share links on a removed template migrate to Crest, and the
   app renders them as Crest even before this runs)
   (invoice templates, secure expiring share links, folder ordering;
   the app degrades gracefully until this runs, but share links and
   persisted folder order need it)
   (creates the private `invoice-files` storage bucket + seeds 20 services;
   only the 4 known prices are set — admin fills the rest in Services.)

Or with the Supabase CLI: `supabase link --project-ref <ref> && supabase db push`.

### 3. Deploy to Vercel
1. Push this folder to a new GitHub repo (e.g. `lawfic-crm`).
2. Vercel → Add New Project → import the repo. Framework: Next.js (auto).
3. Environment variables (Project Settings → Environment Variables):
   - `NEXT_PUBLIC_SUPABASE_URL` — Supabase → Settings → API → Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — anon/public key
   - `SUPABASE_SERVICE_ROLE_KEY` — service_role key (**server-only secret**;
     used only for admin invites)
   - `NEXT_PUBLIC_SITE_URL` — the Vercel deployment URL, no trailing slash
4. Deploy. Open the link — you should get the login screen with the LAWFIC
   crest. (Before env vars are set, the app shows a clean `/setup` page
   naming what's missing instead of crashing.)
5. Go back to Supabase Auth URL Configuration and set the real Vercel URL.

### 4. First admin (one-time bootstrap)
1. Supabase → Authentication → Users → **Add user**: admin email + password,
   tick "Auto Confirm User".
2. SQL Editor:
   ```sql
   update public.profiles
   set role = 'admin', is_active = true, full_name = 'Admin Name'
   where email = 'admin@example.com';
   ```
3. Log in to the CRM as admin → Team → invite managers/staff by email.
   They receive an invite email and set their own password.

### 5. Verify before handing to the client
- [ ] Admin login works; dashboard shows honest empty states (no fake data)
- [ ] Invite a staff test account; set password from email; login opens only
      their sections and their (empty) lead sheet
- [ ] Staff creates a lead → submits → row locks (no edit/delete)
- [ ] Manager login → Approvals → approve / send back with comment
- [ ] Staff creates quotation → convert to invoice → folder → upload a file
- [ ] Staff cannot delete anything; admin can
- [ ] Admin → Permission Centre: hide a section for staff → staff login no
      longer sees it (and direct URL is blocked)
- [ ] CSV exports download; printable invoice looks right
- [ ] Supabase → Database → Backups enabled (Pro plan) or scheduled export
- [ ] Service-role key exists ONLY in Vercel env, never in git

### 6. Custom domain later
Vercel → Domains → add `crm.lawfic.pro` → add the CNAME Vercel shows at the
DNS host → update `NEXT_PUBLIC_SITE_URL` + Supabase Auth URLs → redeploy.
The public lawfic.pro site is not affected.

---

## Local development

```bash
npm install
cp .env.example .env.local   # fill in your Supabase values
npm run dev
npm test                     # 56 tests: permission rules + RLS policies (pglite)
npm run build
```

Without env vars the app builds and runs in setup mode (`/setup` + login
notice) — useful for design review, no data exposed.

## Docs
- `docs/database.md` — schema, RLS matrix, bootstrap, invite flow, gotchas
- `docs/BUILD-SPEC.md` — architecture contract

## Known limits (honest list)
- Collected-trend chart buckets `amount_paid` by invoice `updated_at` month
  (no separate payments table yet) — fine for v1, add payments table if the
  client wants exact cash-flow dates.
- Staff can download only files they uploaded (storage prefix policy);
  manager/admin can read all. Signed-URL sharing for staff is a small
  follow-up if needed.
- If a file-row insert fails after a storage upload, the object is orphaned
  under the uploader's prefix for admin cleanup (staff have no delete).
- Rate limiting on auth relies on Supabase Auth's built-in limits; add
  Vercel/Upstash rate limiting if abuse appears.
