-- ============================================================================
-- LAWFIC CRM — 0003: private storage bucket + service catalogue seed
-- Bucket: invoice-files (private). Object path: <uploader_uid>/<uuid>-<name>,
-- so the first path segment is the owner's uid and policies key off it.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('invoice-files', 'invoice-files', false)
on conflict (id) do update set public = false;

-- insert: active user, own prefix only (managers/admins also upload under
-- their own uid; the files table row records who uploaded what).
drop policy if exists invoice_files_insert on storage.objects;
create policy invoice_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'invoice-files'
    and public.auth_role() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- select: manager/admin see all; staff see their own prefix.
drop policy if exists invoice_files_select on storage.objects;
create policy invoice_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'invoice-files'
    and public.auth_role() is not null
    and (public.is_manager_or_admin()
         or (storage.foldername(name))[1] = auth.uid()::text)
  );

-- update (rename/move): own prefix, or manager/admin.
drop policy if exists invoice_files_update on storage.objects;
create policy invoice_files_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'invoice-files'
    and public.auth_role() is not null
    and (public.is_manager_or_admin()
         or (storage.foldername(name))[1] = auth.uid()::text)
  )
  with check (
    bucket_id = 'invoice-files'
    and public.auth_role() is not null
    and (public.is_manager_or_admin()
         or (storage.foldername(name))[1] = auth.uid()::text)
  );

-- delete: admin only, matching the files table.
drop policy if exists invoice_files_delete on storage.objects;
create policy invoice_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'invoice-files'
    and public.is_admin()
  );

-- ============================================================================
-- Service catalogue seed.
-- Only four prices are known (Aadhaar, Udyam/MSME, GST Registration, PAN);
-- everything else seeds at 0 paise for an admin to price in the Services
-- section — no invented prices. Turnaround is left null where unknown.
-- Idempotent: re-running does not duplicate or overwrite admin edits.
-- ============================================================================
insert into public.services
  (name, category, govt_fee_paise, professional_fee_paise, turnaround, is_active, sort_order)
values
  ('Aadhaar Services',       'Identity & Documents',  5000, 19900,  null, true,  10),
  ('PAN Services',           'Identity & Documents',     0, 29900,  null, true,  20),
  ('Indian Passport',        'Identity & Documents',     0,     0,  null, true,  30),
  ('Udyam/MSME',             'Business Registration',    0, 49900,  null, true,  40),
  ('GST Registration',       'Tax & Compliance',         0, 149900, null, true,  50),
  ('Income Tax Return',      'Tax & Compliance',         0,     0,  null, true,  60),
  ('FSSAI Registration',     'Business Registration',    0,     0,  null, true,  70),
  ('Private Limited Company','Business Registration',    0,     0,  null, true,  80),
  ('Trademark Registration', 'Business Registration',    0,     0,  null, true,  90),
  ('Rent Agreement',         'Legal Documents',          0,     0,  null, true, 100),
  ('Affidavit Preparation',  'Legal Documents',          0,     0,  null, true, 110),
  ('Will Preparation',       'Legal Documents',          0,     0,  null, true, 120),
  ('Power of Attorney',      'Legal Documents',          0,     0,  null, true, 130),
  ('Birth Certificate',      'Certificates',             0,     0,  null, true, 140),
  ('Domicile Certificate',   'Certificates',             0,     0,  null, true, 150),
  ('Marriage Certificate',   'Certificates',             0,     0,  null, true, 160),
  ('Caste Certificate',      'Certificates',             0,     0,  null, true, 170),
  ('Income Certificate',     'Certificates',             0,     0,  null, true, 180),
  ('EWS Certificate',        'Certificates',             0,     0,  null, true, 190),
  ('Legal Heir Certificate', 'Certificates',             0,     0,  null, true, 200)
on conflict (name) do nothing;
