-- ============================================================================
-- 0004 — Invoice templates, secure share links, folder ordering
--
-- 1. folders.sort_order      — persisted up/down + drag ordering per parent.
-- 2. invoices.template       — 'classic' | 'modern' | 'minimal' (default
--                              'classic', the previous lawfic.pro look).
-- 3. invoice_share_links     — Stripe-style hosted-invoice links: only the
--                              SHA-256 hash of a random token is stored, links
--                              expire and can be revoked. No anon policy:
--                              the public /share/[token] page reads through
--                              the service role after hashing the token, so
--                              invoice rows are never world-readable.
-- 4. Folder cycle guard      — a folder can never be moved into itself or
--                              one of its own descendants (DB-level, so no
--                              client can create a loop).
--
-- Safe to run once on the live project. Existing rows are backfilled;
-- nothing is dropped or rewritten destructively.
-- ============================================================================

-- ---------------------------------------------------------------- folders --
alter table public.folders
  add column if not exists sort_order integer not null default 0;

-- Backfill: current alphabetical order becomes the starting manual order,
-- numbered independently inside each parent (top level = parent_id null).
with ranked as (
  select id,
         (row_number() over (
            partition by parent_id
            order by lower(name), created_at, id
          ) - 1) * 10 as pos
  from public.folders
)
update public.folders f
set sort_order = ranked.pos
from ranked
where ranked.id = f.id
  and f.sort_order = 0;

create index if not exists folders_parent_sort_idx
  on public.folders (parent_id, sort_order, lower(name));

-- Cycle guard: walk up from the proposed parent; meeting the folder itself
-- means the move would create a loop.
create or replace function public.prevent_folder_cycle()
returns trigger
language plpgsql
as $$
declare
  cursor_id uuid := new.parent_id;
  hops integer := 0;
begin
  while cursor_id is not null loop
    if cursor_id = new.id then
      raise exception 'A folder cannot be moved into itself or its own subfolder.';
    end if;
    hops := hops + 1;
    if hops > 100 then
      raise exception 'Folder nesting is too deep.';
    end if;
    select parent_id into cursor_id from public.folders where id = cursor_id;
  end loop;
  return new;
end;
$$;

drop trigger if exists folders_prevent_cycle on public.folders;
create trigger folders_prevent_cycle
  before insert or update of parent_id on public.folders
  for each row execute function public.prevent_folder_cycle();

-- --------------------------------------------------------------- invoices --
alter table public.invoices
  add column if not exists template text not null default 'classic'
  check (template in ('classic', 'modern', 'minimal'));

-- ---------------------------------------------------------- share links ----
create table if not exists public.invoice_share_links (
  id            uuid primary key default gen_random_uuid(),
  invoice_id    uuid not null references public.invoices (id) on delete cascade,
  -- SHA-256 hex of the random token in the URL. The raw token is shown to
  -- staff once at creation and never stored, so a DB leak cannot be replayed.
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  template      text not null default 'classic'
                check (template in ('classic', 'modern', 'minimal')),
  created_by    uuid not null references public.profiles (id),
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  last_viewed_at timestamptz,
  view_count    integer not null default 0 check (view_count >= 0),
  created_at    timestamptz not null default now()
);

create index if not exists invoice_share_links_invoice_idx
  on public.invoice_share_links (invoice_id, created_at desc);
create index if not exists invoice_share_links_expiry_idx
  on public.invoice_share_links (expires_at)
  where revoked_at is null;

alter table public.invoice_share_links enable row level security;

-- Grants: authenticated may select/insert/update (revoke = update revoked_at).
-- No delete verb for app roles, and nothing at all for anon — the public
-- share page is served server-side via the service role after token hashing.
revoke all on public.invoice_share_links from public, anon;
grant select, insert, update on public.invoice_share_links to authenticated;
grant all on public.invoice_share_links to service_role;

-- Staff manage links only for invoices they own (created or assigned);
-- manager/admin manage all. Mirrors the invoices policies in 0002.
drop policy if exists invoice_share_links_select on public.invoice_share_links;
create policy invoice_share_links_select on public.invoice_share_links
  for select to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and exists (
          select 1 from public.invoices i
          where i.id = invoice_id
            and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
        ))
  );

drop policy if exists invoice_share_links_insert on public.invoice_share_links;
create policy invoice_share_links_insert on public.invoice_share_links
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      public.is_manager_or_admin()
      or (public.auth_role() = 'staff'
          and exists (
            select 1 from public.invoices i
            where i.id = invoice_id
              and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
          ))
    )
  );

drop policy if exists invoice_share_links_update on public.invoice_share_links;
create policy invoice_share_links_update on public.invoice_share_links
  for update to authenticated
  using (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and exists (
          select 1 from public.invoices i
          where i.id = invoice_id
            and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
        ))
  )
  with check (
    public.is_manager_or_admin()
    or (public.auth_role() = 'staff'
        and exists (
          select 1 from public.invoices i
          where i.id = invoice_id
            and (i.created_by = auth.uid() or i.assigned_to = auth.uid())
        ))
  );
