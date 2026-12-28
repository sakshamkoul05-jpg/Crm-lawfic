-- ============================================================================
-- 0005 — LAWFIC Crest template, whole-service discount, editable T&C page 2
--
-- 1. invoices.template gains 'crest' (new default for new documents; the
--    app sends it explicitly, existing rows keep their template).
-- 2. Discount: discount_mode flat|percent, discount_value (flat = paise,
--    percent = basis points), discount_amount_paise (server-computed,
--    capped at subtotal). Totals remain server-recomputed.
-- 3. Crest document fields: doc_type quotation|invoice, contact person,
--    client address, display number/date overrides, payment percent/note,
--    renewal text, include_terms + editable terms title/body (page 2).
-- 4. invoice_lines.qty + deliverables (diamond-bullet list, one per line).
-- 5. app_settings: admin-editable defaults (default Terms & Conditions).
--    Authenticated read, admin-only write, no delete verb, anon nothing.
--
-- RLS on invoices/invoice_lines is unchanged: staff own records only,
-- submitted records lock, staff never delete. New columns inherit those
-- policies automatically. Safe to run once; app degrades gracefully
-- (strips unknown columns) until this runs.
-- ============================================================================

-- --------------------------------------------------------------- template --
alter table public.invoices drop constraint if exists invoices_template_check;
alter table public.invoices
  alter column template set default 'crest';
alter table public.invoices
  add constraint invoices_template_check
  check (template in ('crest', 'classic', 'modern', 'minimal'));

alter table public.invoice_share_links drop constraint if exists invoice_share_links_template_check;
alter table public.invoice_share_links
  alter column template set default 'crest';
alter table public.invoice_share_links
  add constraint invoice_share_links_template_check
  check (template in ('crest', 'classic', 'modern', 'minimal'));

-- ---------------------------------------------------------------- invoices --
alter table public.invoices
  add column if not exists doc_type text not null default 'invoice'
    check (doc_type in ('quotation', 'invoice')),
  add column if not exists discount_mode text not null default 'flat'
    check (discount_mode in ('flat', 'percent')),
  add column if not exists discount_value bigint not null default 0
    check (discount_value >= 0),
  add column if not exists discount_amount_paise bigint not null default 0
    check (discount_amount_paise >= 0),
  add column if not exists contact_person text,
  add column if not exists client_address text,
  add column if not exists display_number text,
  add column if not exists doc_date date,
  add column if not exists payment_percent integer not null default 100
    check (payment_percent between 0 and 100),
  add column if not exists payment_note text,
  add column if not exists renewal_text text,
  add column if not exists include_terms boolean not null default true,
  add column if not exists terms_title text,
  add column if not exists terms_body text;

-- ------------------------------------------------------------ invoice lines --
alter table public.invoice_lines
  add column if not exists qty numeric not null default 1 check (qty > 0),
  add column if not exists deliverables text;

-- ------------------------------------------------------------- app settings --
create table if not exists public.app_settings (
  key        text primary key,
  value      text not null default '',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

revoke all on public.app_settings from public, anon;
grant select, insert, update on public.app_settings to authenticated;
grant all on public.app_settings to service_role;

-- Everyone signed in may read defaults (staff need the default T&C);
-- only an admin may create/change them. No delete policy for app roles.
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (public.auth_role() is not null);

drop policy if exists app_settings_insert on public.app_settings;
create policy app_settings_insert on public.app_settings
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists app_settings_update on public.app_settings;
create policy app_settings_update on public.app_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Seed the default Terms & Conditions (admin can edit in the CRM;
-- per-invoice text overrides this). ON CONFLICT keeps admin edits.
insert into public.app_settings (key, value) values
  ('default_terms_title', 'Terms & Conditions'),
  ('default_terms_body', $terms$## Payment
- Payment is due as per the payment terms shown on page 1 of this document.
- Work begins after confirmation and receipt of the advance amount stated.
- Government fees, where applicable, are charged at cost and shown separately; any change in government charges will be billed at actuals.

## Scope of work
- Only the services and deliverables listed under Particulars on page 1 are included.
- Any additional work, revision or service requested later will be quoted and billed separately after your approval.
- Timelines depend on receiving complete and correct documents and information from the client.

## Client responsibilities
- The client confirms that all documents and information provided are true, complete and authorised for use.
- Delays caused by pending documents, approvals or third-party / government processing are not the responsibility of LAWFIC.

## Refunds & cancellation
- Professional fees for work already started or completed are non-refundable.
- Government fees already paid to authorities are non-refundable.
- If a service cannot be delivered due to a reason attributable to LAWFIC, the professional fee for the undelivered part will be refunded.

## General
- GST, where applicable, is charged as shown on page 1.
- Renewal or recurring charges, where mentioned on page 1, apply from the date stated there.
- These terms are governed by the laws of India. Courts at Dharamshala, Himachal Pradesh / Delhi shall have jurisdiction, as applicable.$terms$)
on conflict (key) do nothing;
