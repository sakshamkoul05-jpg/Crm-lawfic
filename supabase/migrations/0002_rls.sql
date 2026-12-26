-- ============================================================================
-- LAWFIC CRM — 0002: row level security
-- The database is the security boundary; lib/permissions.ts mirrors these
-- rules for the UI/server actions. Every policy is `to authenticated` only:
-- anon gets no grants and no policies, so it can read/write nothing.
-- Inactive profiles get nothing: auth_role() returns null for them, which
-- fails every role check below (the one exception is reading your own
-- profile row, so the app can show an "account inactive" state).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helpers. SECURITY DEFINER so they can read profiles without recursing into
-- the profiles policies; search_path pinned. They only ever report facts
-- about the calling user (auth.uid()).
-- ----------------------------------------------------------------------------
create or replace function public.auth_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.is_active;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.auth_role() = 'admin', false);
$$;

create or replace function public.is_manager_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.auth_role() in ('admin', 'manager'), false);
$$;

-- True only for an active manager whom an admin granted manager_can_delete.
create or replace function public.manager_can_delete()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'manager'
      and p.is_active
      and p.manager_can_delete
  );
$$;

revoke execute on function public.auth_role()            from public;
revoke execute on function public.is_admin()             from public;
revoke execute on function public.is_manager_or_admin()  from public;
revoke execute on function public.manager_can_delete()   from public;
grant execute on function public.auth_role()             to authenticated, service_role;
grant execute on function public.is_admin()              to authenticated, service_role;
grant execute on function public.is_manager_or_admin()   to authenticated, service_role;
grant execute on function public.manager_can_delete()    to authenticated, service_role;

-- Trigger functions are never called directly by clients.
revoke execute on function public.set_updated_at()               from public;
revoke execute on function public.assign_document_number()       from public;
revoke execute on function public.guard_profile_privilege_fields() from public;
revoke execute on function public.guard_created_by()             from public;
revoke execute on function public.handle_new_user()              from public;

-- ----------------------------------------------------------------------------
-- Grants. RLS decides which rows; grants decide which verbs exist at all.
-- audit_log is append-only at the grant level too: no UPDATE/DELETE grant,
-- so even a future policy mistake cannot make it mutable for app roles.
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

revoke all on all tables in schema public from public, anon;

grant select, insert, update, delete on
  public.profiles, public.customers, public.services, public.folders,
  public.leads, public.quotations, public.quotation_lines,
  public.invoices, public.invoice_lines, public.files, public.orders
  to authenticated;

grant select, insert on public.audit_log to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on sequence public.quotation_number_seq to authenticated, service_role;
grant usage, select on sequence public.invoice_number_seq   to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Enable RLS everywhere. (Not FORCE: the table owner / service role bypasses
-- RLS by design — that is the admin invite/bootstrap path. App traffic always
-- arrives as `authenticated` and is fully policy-checked.)
-- ----------------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.customers       enable row level security;
alter table public.services        enable row level security;
alter table public.folders         enable row level security;
alter table public.leads           enable row level security;
alter table public.quotations      enable row level security;
alter table public.quotation_lines enable row level security;
alter table public.invoices        enable row level security;
alter table public.invoice_lines   enable row level security;
alter table public.files           enable row level security;
alter table public.orders          enable row level security;
alter table public.audit_log       enable row level security;

-- ============================================================================
-- profiles
-- select: own row; manager also sees staff; admin sees all.
-- insert: admin only (signup/invite profiles are created by the
--         handle_new_user trigger / service role, which bypass RLS).
-- update: admin any; manager staff only (guard trigger in 0001 stops a
--         manager changing role/manager_can_delete/sections/permissions).
-- delete: admin only.
-- ============================================================================
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.is_admin()
    or (public.auth_role() = 'manager' and role = 'staff')
  );

create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (public.is_admin());

create policy profiles_update on public.profiles
  for update to authenticated
  using (
    public.is_admin()
    or (public.auth_role() = 'manager' and role = 'staff')
  )
  with check (
    public.is_admin()
    or (public.auth_role() = 'manager' and role = 'staff')
  );

create policy profiles_delete on public.profiles
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- customers
-- staff: select/insert/update own (created_by or assigned_to), never delete.
-- manager: select/insert/update all, no delete. admin: all.
-- ============================================================================
create policy customers_select on public.customers
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  );

create policy customers_insert on public.customers
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (assigned_to is null or assigned_to = auth.uid()))
  );

create policy customers_update on public.customers
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  );

create policy customers_delete on public.customers
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- services: any active user reads active services (admin also reads inactive
-- ones so they can be reactivated); writes are admin-only.
-- ============================================================================
create policy services_select on public.services
  for select to authenticated
  using (
    public.auth_role() is not null
    and (is_active or public.is_admin())
  );

create policy services_insert on public.services
  for insert to authenticated
  with check (public.is_admin());

create policy services_update on public.services
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy services_delete on public.services
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- Approval-locked records: leads, quotations, invoices, orders.
-- staff: select own; insert own as draft/submitted only (never pre-approved);
--        update own ONLY while draft/sent_back, and the result must stay in
--        draft/submitted/sent_back — submitted/approved/rejected are locked,
--        and staff can never approve or reject their own work.
--        Staff have NO delete policy on any record table.
-- manager: select/insert/update all (approve / send back / reject);
--        delete quotations/invoices ONLY with the manager_can_delete grant.
-- admin: all.
-- ============================================================================

-- leads ----------------------------------------------------------------------
create policy leads_select on public.leads
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  );

create policy leads_insert on public.leads
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (assigned_to is null or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted')
        and approved_by is null)
  );

create policy leads_update on public.leads
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'sent_back'))
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted', 'sent_back'))
  );

create policy leads_delete on public.leads
  for delete to authenticated
  using (public.is_admin());

-- quotations -----------------------------------------------------------------
create policy quotations_select on public.quotations
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  );

create policy quotations_insert on public.quotations
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (assigned_to is null or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted'))
  );

create policy quotations_update on public.quotations
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'sent_back'))
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted', 'sent_back'))
  );

create policy quotations_delete on public.quotations
  for delete to authenticated
  using (public.is_admin() or public.manager_can_delete());

-- invoices -------------------------------------------------------------------
create policy invoices_select on public.invoices
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  );

create policy invoices_insert on public.invoices
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (assigned_to is null or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted'))
  );

create policy invoices_update on public.invoices
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'sent_back'))
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted', 'sent_back'))
  );

create policy invoices_delete on public.invoices
  for delete to authenticated
  using (public.is_admin() or public.manager_can_delete());

-- orders ---------------------------------------------------------------------
create policy orders_select on public.orders
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid()))
  );

create policy orders_insert on public.orders
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (assigned_to is null or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted'))
  );

create policy orders_update on public.orders
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'sent_back'))
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid() or assigned_to = auth.uid())
        and approval_status in ('draft', 'submitted', 'sent_back'))
  );

create policy orders_delete on public.orders
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- Line items follow the parent document's visibility and editability.
-- One deliberate exception to "staff never delete": removing a line from your
-- own draft/sent_back document is editing that draft (the server actions
-- replace lines on save), not deleting a record. Once submitted, lines lock
-- with the parent. A manager may delete lines while a document is still in
-- flight (draft/submitted/sent_back); deleting lines from an approved or
-- rejected document requires admin or the manager_can_delete grant, matching
-- the parent delete rule.
-- ============================================================================

-- quotation_lines ------------------------------------------------------------
create policy quotation_lines_select on public.quotation_lines
  for select to authenticated
  using (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (q.created_by = auth.uid() or q.assigned_to = auth.uid())))
    )
  );

create policy quotation_lines_insert on public.quotation_lines
  for insert to authenticated
  with check (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (q.created_by = auth.uid() or q.assigned_to = auth.uid())
                 and q.approval_status in ('draft', 'sent_back')))
    )
  );

create policy quotation_lines_update on public.quotation_lines
  for update to authenticated
  using (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (q.created_by = auth.uid() or q.assigned_to = auth.uid())
                 and q.approval_status in ('draft', 'sent_back')))
    )
  )
  with check (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (q.created_by = auth.uid() or q.assigned_to = auth.uid())
                 and q.approval_status in ('draft', 'sent_back')))
    )
  );

create policy quotation_lines_delete on public.quotation_lines
  for delete to authenticated
  using (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_id
        and (public.is_admin()
             or public.manager_can_delete()
             or (public.auth_role() = 'manager'
                 and q.approval_status in ('draft', 'submitted', 'sent_back'))
             or (public.auth_role() = 'staff'
                 and (q.created_by = auth.uid() or q.assigned_to = auth.uid())
                 and q.approval_status in ('draft', 'sent_back')))
    )
  );

-- invoice_lines --------------------------------------------------------------
create policy invoice_lines_select on public.invoice_lines
  for select to authenticated
  using (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())))
    )
  );

create policy invoice_lines_insert on public.invoice_lines
  for insert to authenticated
  with check (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
                 and i.approval_status in ('draft', 'sent_back')))
    )
  );

create policy invoice_lines_update on public.invoice_lines
  for update to authenticated
  using (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
                 and i.approval_status in ('draft', 'sent_back')))
    )
  )
  with check (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id
        and (public.is_manager_or_admin()
             or (public.auth_role() = 'staff'
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
                 and i.approval_status in ('draft', 'sent_back')))
    )
  );

create policy invoice_lines_delete on public.invoice_lines
  for delete to authenticated
  using (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id
        and (public.is_admin()
             or public.manager_can_delete()
             or (public.auth_role() = 'manager'
                 and i.approval_status in ('draft', 'submitted', 'sent_back'))
             or (public.auth_role() = 'staff'
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
                 and i.approval_status in ('draft', 'sent_back')))
    )
  );

-- ============================================================================
-- folders / files
-- staff: select own-created or linked to an own customer/invoice/folder;
--        insert own; update own (rename/move); never delete.
-- manager: select/insert/update all, no delete. admin: all incl. delete.
-- ============================================================================
create policy folders_select on public.folders
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid()
             or exists (
               select 1 from public.customers c
               where c.id = customer_id
                 and (c.created_by = auth.uid() or c.assigned_to = auth.uid())
             )))
  );

create policy folders_insert on public.folders
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (customer_id is null
             or exists (
               select 1 from public.customers c
               where c.id = customer_id
                 and (c.created_by = auth.uid() or c.assigned_to = auth.uid())
             )))
  );

create policy folders_update on public.folders
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff' and created_by = auth.uid())
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (customer_id is null
             or exists (
               select 1 from public.customers c
               where c.id = customer_id
                 and (c.created_by = auth.uid() or c.assigned_to = auth.uid())
             )))
  );

create policy folders_delete on public.folders
  for delete to authenticated
  using (public.is_admin());

create policy files_select on public.files
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and (created_by = auth.uid()
             or exists (
               select 1 from public.invoices i
               where i.id = invoice_id
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
             )
             or exists (
               select 1 from public.folders f
               where f.id = folder_id
                 and (f.created_by = auth.uid()
                      or exists (
                        select 1 from public.customers c
                        where c.id = f.customer_id
                          and (c.created_by = auth.uid() or c.assigned_to = auth.uid())
                      ))
             )))
  );

create policy files_insert on public.files
  for insert to authenticated
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (folder_id is null
             or exists (
               select 1 from public.folders f
               where f.id = folder_id
                 and (f.created_by = auth.uid()
                      or exists (
                        select 1 from public.customers c
                        where c.id = f.customer_id
                          and (c.created_by = auth.uid() or c.assigned_to = auth.uid())
                      ))
             ))
        and (invoice_id is null
             or exists (
               select 1 from public.invoices i
               where i.id = invoice_id
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
             )))
  );

create policy files_update on public.files
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff' and created_by = auth.uid())
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and created_by = auth.uid()
        and (folder_id is null
             or exists (
               select 1 from public.folders f
               where f.id = folder_id
                 and (f.created_by = auth.uid()
                      or exists (
                        select 1 from public.customers c
                        where c.id = f.customer_id
                          and (c.created_by = auth.uid() or c.assigned_to = auth.uid())
                      ))
             ))
        and (invoice_id is null
             or exists (
               select 1 from public.invoices i
               where i.id = invoice_id
                 and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
             )))
  );

create policy files_delete on public.files
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- audit_log: append-only. Any active user inserts rows only as themselves;
-- manager/admin read; nobody (app role) updates or deletes — there is no
-- update/delete policy and no update/delete grant.
-- ============================================================================
create policy audit_log_insert on public.audit_log
  for insert to authenticated
  with check (
    public.auth_role() is not null
    and actor_id = auth.uid()
  );

create policy audit_log_select on public.audit_log
  for select to authenticated
  using (public.is_manager_or_admin());
