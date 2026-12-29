-- ============================================================================
-- LAWFIC CRM — 0008: customer profile blueprint
-- "Add Customer Details Blue Print" (29 Dec 2026):
--   I.  Customer Profile / Cover Photo (upload / system photo /
--       solid background / avatar-cartoon)  -> profile_kind/value,
--       cover_kind/value. Uploads are browser-resized data-URLs;
--       other choices store a catalogue id from lib/customer-profile.ts.
--   II. Customer Personal Information: Title* / First Name* /
--       Middle Name / Last Name + Date Of Birth (Age)*.
-- `customers.name` stays the composed full name, so invoices, exports,
-- search and every existing screen keep working. All new columns are
-- nullable: existing customers are untouched and keep displaying.
-- Safe + idempotent: run it as many times as you like.
-- ============================================================================

alter table public.customers add column if not exists title         text;
alter table public.customers add column if not exists first_name    text;
alter table public.customers add column if not exists middle_name   text;
alter table public.customers add column if not exists last_name     text;
alter table public.customers add column if not exists date_of_birth date;
alter table public.customers add column if not exists profile_kind  text;
alter table public.customers add column if not exists profile_value text;
alter table public.customers add column if not exists cover_kind    text;
alter table public.customers add column if not exists cover_value   text;

-- Kind checks (added once; re-runs skip them).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customers_profile_kind_check') then
    alter table public.customers
      add constraint customers_profile_kind_check
      check (profile_kind is null or profile_kind in ('upload', 'system', 'solid', 'avatar'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_cover_kind_check') then
    alter table public.customers
      add constraint customers_cover_kind_check
      check (cover_kind is null or cover_kind in ('upload', 'system', 'solid', 'avatar'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_dob_sane_check') then
    alter table public.customers
      add constraint customers_dob_sane_check
      check (date_of_birth is null
             or (date_of_birth >= date '1900-01-01' and date_of_birth <= current_date));
  end if;
  -- Upload data-URLs are capped in the app (~300 KB); this is the backstop.
  if not exists (select 1 from pg_constraint where conname = 'customers_profile_value_size_check') then
    alter table public.customers
      add constraint customers_profile_value_size_check
      check (profile_value is null or length(profile_value) <= 400000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_cover_value_size_check') then
    alter table public.customers
      add constraint customers_cover_value_size_check
      check (cover_value is null or length(cover_value) <= 400000);
  end if;
end $$;

comment on column public.customers.date_of_birth is
  'Blueprint II: Date Of Birth (Age)* — age is auto-calculated in the app, never stored.';
comment on column public.customers.profile_kind is
  'Blueprint I: upload | system | solid | avatar. profile_value = data-URL (upload) or catalogue id.';
comment on column public.customers.cover_kind is
  'Blueprint I: upload | system | solid | avatar. cover_value = data-URL (upload) or catalogue id.';
