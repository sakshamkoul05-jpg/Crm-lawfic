-- ============================================================================
-- LAWFIC CRM — 0001: schema
-- Tables, constraints, indexes, numbering + guard triggers, auth signup hook.
-- Columns mirror lib/types.ts exactly (plus profiles.updated_at per spec).
-- Money is integer paise everywhere. RLS lives in 0002, storage/seed in 0003.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- profiles: one row per Supabase Auth user. id = auth.users.id.
-- New signups land as inactive staff (see handle_new_user below); an admin
-- activates them and sets role/sections/permissions. Admin-invited users are
-- created through the service role, which then promotes/activates the profile.
-- ----------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  email              text not null unique,
  full_name          text not null default '',
  role               text not null default 'staff'
                       check (role in ('admin', 'manager', 'staff')),
  is_active          boolean not null default false,
  manager_can_delete boolean not null default false,
  sections           jsonb not null default '{}'::jsonb,
  permissions        jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  brand       text,
  phone       text,
  whatsapp    text,
  email       text,
  notes       text,
  created_by  uuid not null references public.profiles (id),
  assigned_to uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.services (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null unique,
  category               text not null default 'General',
  govt_fee_paise         bigint not null default 0 check (govt_fee_paise >= 0),
  professional_fee_paise bigint not null default 0 check (professional_fee_paise >= 0),
  turnaround             text,
  is_active              boolean not null default true,
  sort_order             integer not null default 0
);

-- Folders before invoices/files: invoices.folder_id references folders.
create table public.folders (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  parent_id   uuid references public.folders (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now()
);

create table public.leads (
  id                uuid primary key default gen_random_uuid(),
  client_name       text not null,
  phone             text,
  whatsapp          text,
  customer_id       uuid references public.customers (id) on delete set null,
  service_id        uuid references public.services (id) on delete set null,
  service_name      text not null default '',
  source            text,
  status            text not null default 'new'
                      check (status in ('new', 'contacted', 'docs_pending',
                                        'in_progress', 'completed', 'lost')),
  priority          text not null default 'normal'
                      check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to       uuid references public.profiles (id) on delete set null,
  created_by        uuid not null references public.profiles (id),
  deadline          timestamptz,
  follow_up_at      timestamptz,
  quote_amount_paise bigint not null default 0 check (quote_amount_paise >= 0),
  payment_status    text not null default 'unpaid'
                      check (payment_status in ('unpaid', 'part_paid', 'paid')),
  payout_paise      bigint not null default 0 check (payout_paise >= 0),
  payout_status     text not null default 'pending'
                      check (payout_status in ('pending', 'approved', 'paid')),
  notes             text,
  approval_status   text not null default 'draft'
                      check (approval_status in ('draft', 'submitted', 'approved',
                                                  'sent_back', 'rejected')),
  approval_comment  text,
  submitted_at      timestamptz,
  approved_by       uuid references public.profiles (id) on delete set null,
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Document numbering: LF/QT/<year>/<seq>, LF/INV/<year>/<seq>, seq from 1001.
-- Sequences are global (they do not reset each year), so numbers never repeat
-- across years. The trigger fills `number` only when the insert leaves it
-- blank, which is what the server actions do.
create sequence public.quotation_number_seq start with 1001;
create sequence public.invoice_number_seq   start with 1001;

create table public.quotations (
  id                       uuid primary key default gen_random_uuid(),
  number                   text not null default '' unique,
  customer_id              uuid not null references public.customers (id),
  created_by               uuid not null references public.profiles (id),
  assigned_to              uuid references public.profiles (id) on delete set null,
  status                   text not null default 'draft'
                             check (status in ('draft', 'sent', 'accepted',
                                               'declined', 'expired')),
  approval_status          text not null default 'draft'
                             check (approval_status in ('draft', 'submitted', 'approved',
                                                         'sent_back', 'rejected')),
  approval_comment         text,
  govt_total_paise         bigint not null default 0 check (govt_total_paise >= 0),
  professional_total_paise bigint not null default 0 check (professional_total_paise >= 0),
  gst_rate_bp              integer not null default 1800
                             check (gst_rate_bp between 0 and 10000),
  gst_amount_paise         bigint not null default 0 check (gst_amount_paise >= 0),
  total_paise              bigint not null default 0 check (total_paise >= 0),
  valid_until              date,
  notes                    text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table public.quotation_lines (
  id                     uuid primary key default gen_random_uuid(),
  quotation_id           uuid not null references public.quotations (id) on delete cascade,
  service_id             uuid references public.services (id) on delete set null,
  description            text not null default '',
  govt_fee_paise         bigint not null default 0 check (govt_fee_paise >= 0),
  professional_fee_paise bigint not null default 0 check (professional_fee_paise >= 0),
  sort_order             integer not null default 0
);

create table public.invoices (
  id                       uuid primary key default gen_random_uuid(),
  number                   text not null default '' unique,
  customer_id              uuid not null references public.customers (id),
  quotation_id             uuid references public.quotations (id) on delete set null,
  folder_id                uuid references public.folders (id) on delete set null,
  created_by               uuid not null references public.profiles (id),
  assigned_to              uuid references public.profiles (id) on delete set null,
  status                   text not null default 'draft'
                             check (status in ('draft', 'saved', 'issued',
                                               'part_paid', 'paid', 'void')),
  approval_status          text not null default 'draft'
                             check (approval_status in ('draft', 'submitted', 'approved',
                                                         'sent_back', 'rejected')),
  approval_comment         text,
  govt_total_paise         bigint not null default 0 check (govt_total_paise >= 0),
  professional_total_paise bigint not null default 0 check (professional_total_paise >= 0),
  gst_rate_bp              integer not null default 1800
                             check (gst_rate_bp between 0 and 10000),
  gst_amount_paise         bigint not null default 0 check (gst_amount_paise >= 0),
  total_paise              bigint not null default 0 check (total_paise >= 0),
  amount_paid_paise        bigint not null default 0 check (amount_paid_paise >= 0),
  due_date                 date,
  notes                    text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table public.invoice_lines (
  id                     uuid primary key default gen_random_uuid(),
  invoice_id             uuid not null references public.invoices (id) on delete cascade,
  service_id             uuid references public.services (id) on delete set null,
  description            text not null default '',
  govt_fee_paise         bigint not null default 0 check (govt_fee_paise >= 0),
  professional_fee_paise bigint not null default 0 check (professional_fee_paise >= 0),
  sort_order             integer not null default 0
);

create table public.files (
  id           uuid primary key default gen_random_uuid(),
  folder_id    uuid references public.folders (id) on delete set null,
  invoice_id   uuid references public.invoices (id) on delete set null,
  name         text not null,
  storage_path text not null unique,
  mime_type    text,
  size_bytes   bigint check (size_bytes is null or size_bytes >= 0),
  created_by   uuid not null references public.profiles (id),
  created_at   timestamptz not null default now()
);

create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.customers (id),
  service_id       uuid references public.services (id) on delete set null,
  service_name     text not null default '',
  status           text not null default 'received'
                     check (status in ('received', 'docs_pending', 'in_progress',
                                       'filed', 'delivered', 'cancelled')),
  approval_status  text not null default 'draft'
                     check (approval_status in ('draft', 'submitted', 'approved',
                                                 'sent_back', 'rejected')),
  approval_comment text,
  assigned_to      uuid references public.profiles (id) on delete set null,
  created_by       uuid not null references public.profiles (id),
  deadline         timestamptz,
  amount_paise     bigint not null default 0 check (amount_paise >= 0),
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Append-only (enforced in 0002: no update/delete policy, no update/delete grant).
create table public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Indexes (FKs + the filters the app runs: ownership, approval queue, dates)
-- ----------------------------------------------------------------------------
create index profiles_role_idx            on public.profiles (role);
create index customers_created_by_idx     on public.customers (created_by);
create index customers_assigned_to_idx    on public.customers (assigned_to);
create index services_active_sort_idx     on public.services (is_active, sort_order);
create index folders_parent_idx           on public.folders (parent_id);
create index folders_customer_idx         on public.folders (customer_id);
create index folders_created_by_idx       on public.folders (created_by);
create index leads_created_by_idx         on public.leads (created_by);
create index leads_assigned_to_idx        on public.leads (assigned_to);
create index leads_customer_idx           on public.leads (customer_id);
create index leads_approval_idx           on public.leads (approval_status);
create index leads_status_deadline_idx    on public.leads (status, deadline);
create index quotations_created_by_idx    on public.quotations (created_by);
create index quotations_assigned_to_idx   on public.quotations (assigned_to);
create index quotations_customer_idx      on public.quotations (customer_id);
create index quotations_approval_idx      on public.quotations (approval_status);
create index quotation_lines_parent_idx   on public.quotation_lines (quotation_id, sort_order);
create index invoices_created_by_idx      on public.invoices (created_by);
create index invoices_assigned_to_idx     on public.invoices (assigned_to);
create index invoices_customer_idx        on public.invoices (customer_id);
create index invoices_quotation_idx       on public.invoices (quotation_id);
create index invoices_folder_idx          on public.invoices (folder_id);
create index invoices_approval_idx        on public.invoices (approval_status);
create index invoice_lines_parent_idx     on public.invoice_lines (invoice_id, sort_order);
create index files_folder_idx             on public.files (folder_id);
create index files_invoice_idx            on public.files (invoice_id);
create index files_created_by_idx         on public.files (created_by);
create index orders_created_by_idx        on public.orders (created_by);
create index orders_assigned_to_idx       on public.orders (assigned_to);
create index orders_customer_idx          on public.orders (customer_id);
create index orders_approval_idx          on public.orders (approval_status);
create index audit_log_actor_idx          on public.audit_log (actor_id);
create index audit_log_entity_idx         on public.audit_log (entity, entity_id);
create index audit_log_created_idx        on public.audit_log (created_at desc);

-- ----------------------------------------------------------------------------
-- updated_at maintenance
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at   before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger customers_set_updated_at  before update on public.customers
  for each row execute function public.set_updated_at();
create trigger leads_set_updated_at      before update on public.leads
  for each row execute function public.set_updated_at();
create trigger quotations_set_updated_at before update on public.quotations
  for each row execute function public.set_updated_at();
create trigger invoices_set_updated_at   before update on public.invoices
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at     before update on public.orders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Document numbering. Year is taken in Asia/Kolkata (LAWFIC operates in India),
-- not the database session timezone (UTC on Supabase).
-- ----------------------------------------------------------------------------
create or replace function public.assign_document_number()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.number is null or btrim(new.number) = '' then
    new.number := 'LF/' || tg_argv[0] || '/'
      || extract(year from (now() at time zone 'Asia/Kolkata'))::integer
      || '/' || nextval(tg_argv[1]::regclass);
  end if;
  return new;
end;
$$;

create trigger quotations_assign_number before insert on public.quotations
  for each row execute function public.assign_document_number('QT', 'public.quotation_number_seq');
create trigger invoices_assign_number before insert on public.invoices
  for each row execute function public.assign_document_number('INV', 'public.invoice_number_seq');

-- ----------------------------------------------------------------------------
-- Privilege-escalation guard on profiles.
-- Only an active admin (or the service role / SQL editor, where auth.uid() is
-- null) may set or change role, manager_can_delete, sections or permissions.
-- RLS already restricts who can insert/update profiles; this trigger is the
-- second lock, e.g. a manager updating a staff profile cannot promote them.
-- is_active is deliberately NOT guarded: managers may activate/deactivate
-- staff (team management), admins control everything else.
-- ----------------------------------------------------------------------------
create or replace function public.guard_profile_privilege_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller is null then
    return new;  -- service role, SQL editor, or the auth signup trigger
  end if;

  select exists (
    select 1 from public.profiles p
    where p.id = caller and p.role = 'admin' and p.is_active
  ) into caller_is_admin;
  if caller_is_admin then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role <> 'staff' or new.manager_can_delete
       or new.sections <> '{}'::jsonb or new.permissions <> '{}'::jsonb then
      raise exception 'only an admin can create a profile with a privileged role or permissions';
    end if;
  else
    if new.id <> old.id then
      raise exception 'profile id is immutable';
    end if;
    if new.role <> old.role
       or new.manager_can_delete <> old.manager_can_delete
       or new.sections <> old.sections
       or new.permissions <> old.permissions then
      raise exception 'only an admin can change role, manager_can_delete, sections or permissions';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_privilege_fields
  before insert or update on public.profiles
  for each row execute function public.guard_profile_privilege_fields();

-- ----------------------------------------------------------------------------
-- Ownership guard: created_by is set at insert and only an admin (or the
-- service role) may reassign it. Prevents a staff member who is merely the
-- assignee from claiming ownership of a record through an update.
-- ----------------------------------------------------------------------------
create or replace function public.guard_created_by()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
begin
  if new.created_by is distinct from old.created_by and caller is not null then
    if not exists (
      select 1 from public.profiles p
      where p.id = caller and p.role = 'admin' and p.is_active
    ) then
      raise exception 'only an admin can change created_by';
    end if;
  end if;
  return new;
end;
$$;

create trigger customers_guard_created_by  before update on public.customers
  for each row execute function public.guard_created_by();
create trigger leads_guard_created_by      before update on public.leads
  for each row execute function public.guard_created_by();
create trigger quotations_guard_created_by before update on public.quotations
  for each row execute function public.guard_created_by();
create trigger invoices_guard_created_by   before update on public.invoices
  for each row execute function public.guard_created_by();
create trigger orders_guard_created_by     before update on public.orders
  for each row execute function public.guard_created_by();
create trigger folders_guard_created_by    before update on public.folders
  for each row execute function public.guard_created_by();
create trigger files_guard_created_by      before update on public.files
  for each row execute function public.guard_created_by();

-- ----------------------------------------------------------------------------
-- Auth signup hook: every new auth.users row gets a profile.
-- Decision: role 'staff', is_active = FALSE. A self-signup (if public signup
-- is ever enabled) therefore gets no access at all until an admin activates
-- the profile — every RLS helper in 0002 requires an active profile. The
-- admin invite flow creates the auth user via the service role and then
-- activates/promotes this profile (service role bypasses RLS and the guard
-- trigger sees auth.uid() = null). See docs/database.md.
-- `on conflict do nothing` so a profile problem can never break Auth signup.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'staff',
    false
  )
  on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
