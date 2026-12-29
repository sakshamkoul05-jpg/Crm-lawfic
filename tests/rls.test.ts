/**
 * RLS tests for the LAWFIC CRM database layer.
 *
 * Runs the real migrations (supabase/migrations/0001–0008) against an
 * in-process Postgres (pglite) with minimal Supabase stubs:
 *   - auth.users table + auth.uid() reading the request.jwt.claim.sub setting
 *     (exactly how Supabase exposes the JWT subject to policies)
 *   - storage.buckets / storage.objects tables (RLS enabled, as on Supabase)
 *     + storage.foldername() (stub returns path segments; policies only use
 *     segment [1], the uploader uid, which matches the real function)
 *   - roles anon / authenticated / service_role (bypassrls), as on Supabase
 *
 * One line is stripped before applying 0001: `create extension pgcrypto`.
 * pglite does not bundle pgcrypto; gen_random_uuid() is core Postgres 13+,
 * so nothing else depends on it. The strip is asserted so it cannot silently
 * swallow a different statement later.
 *
 * Run: node --experimental-strip-types --test tests/rls.test.ts
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "supabase", "migrations");

const ADMIN = "a0000000-0000-4000-8000-000000000001";
const MANAGER = "a0000000-0000-4000-8000-000000000002";
const STAFF1 = "a0000000-0000-4000-8000-000000000003";
const STAFF2 = "a0000000-0000-4000-8000-000000000004";
const INACTIVE = "a0000000-0000-4000-8000-000000000005";

const CUST1 = "b0000000-0000-4000-8000-000000000001";
const CUST2 = "b0000000-0000-4000-8000-000000000002";
const LEAD1 = "c0000000-0000-4000-8000-000000000001"; // staff1, draft -> submitted -> approved
const LEAD2 = "c0000000-0000-4000-8000-000000000002"; // staff2
const LEAD_DRAFT = "c0000000-0000-4000-8000-000000000003"; // staff1, stays draft
const LEAD_ASSIGNED = "c0000000-0000-4000-8000-000000000004"; // created staff1, assigned staff2
const QUOT1 = "d0000000-0000-4000-8000-000000000001"; // staff1
const QUOT_DEL = "d0000000-0000-4000-8000-000000000002"; // staff1, manager-delete target
const QLINE1 = "d0000000-0000-4000-8000-000000000011";
const QLINE2 = "d0000000-0000-4000-8000-000000000012";
const INV1 = "e0000000-0000-4000-8000-000000000001"; // staff1
const FOLDER1 = "f0000000-0000-4000-8000-000000000001"; // staff1
const FILE1 = "f0000000-0000-4000-8000-000000000002"; // staff1
const ORDER1 = "f0000000-0000-4000-8000-000000000003"; // staff1
const AUDIT1 = "f0000000-0000-4000-8000-000000000004";

let db: PGlite;
let initialProfiles: Record<string, unknown>[] = [];

/** Run fn as an authenticated Supabase user (role + JWT subject), then reset. */
async function asUser<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`,
  );
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

const rows = async (sql: string, params?: unknown[]) =>
  (await db.query(sql, params as never[])).rows as Record<string, unknown>[];
const affected = async (sql: string, params?: unknown[]) =>
  (await db.query(sql, params as never[])).affectedRows ?? 0;

before(async () => {
  db = new PGlite();

  // --- Supabase stubs -------------------------------------------------------
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;

    create schema auth;
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
    create function auth.uid() returns uuid
      language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;

    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets (id),
      name text,
      owner uuid,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[]
      language sql immutable
      as $$ select string_to_array(name, '/') $$;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to authenticated;
    grant all on storage.buckets, storage.objects to service_role;
    grant execute on function storage.foldername(text) to anon, authenticated, service_role;
  `);

  // --- Real migrations ------------------------------------------------------
  for (const file of ["0001_schema.sql", "0002_rls.sql", "0003_storage_and_seed.sql", "0004_invoice_templates_share_folders.sql", "0005_crest_discount_terms.sql", "0006_premium_templates.sql", "0007_remove_legacy_templates.sql", "0008_customer_profile.sql"]) {
    let sql = readFileSync(join(migrationsDir, file), "utf8");
    if (file === "0001_schema.sql") {
      const stripped = sql.replace(/create extension if not exists pgcrypto;/, "-- pgcrypto: not bundled in pglite, stripped for tests");
      assert.notEqual(stripped, sql, "expected to strip the pgcrypto line from 0001");
      sql = stripped;
    }
    await db.exec(sql);
  }

  // --- Users: auth signup creates profiles via handle_new_user --------------
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN}',    'admin@lawfic.test',    '{"full_name":"Admin"}'),
      ('${MANAGER}',  'manager@lawfic.test',  '{"full_name":"Manager"}'),
      ('${STAFF1}',   'staff1@lawfic.test',   '{"full_name":"Staff One"}'),
      ('${STAFF2}',   'staff2@lawfic.test',   '{"full_name":"Staff Two"}'),
      ('${INACTIVE}', 'inactive@lawfic.test', '{"full_name":"Inactive"}');
  `);
  initialProfiles = await rows(
    `select id, email, full_name, role, is_active, manager_can_delete
       from public.profiles order by email`,
  );

  // Promote/activate as the SQL editor / service role would (auth.uid() null).
  await db.exec(`
    update public.profiles set role = 'admin',   is_active = true where id = '${ADMIN}';
    update public.profiles set role = 'manager', is_active = true where id = '${MANAGER}';
    update public.profiles set is_active = true where id in ('${STAFF1}', '${STAFF2}');
    -- INACTIVE stays staff + is_active = false.
  `);

  // --- Fixture records (superuser insert; RLS behaviour is tested below) ----
  await db.exec(`
    insert into public.customers (id, name, created_by) values
      ('${CUST1}', 'Customer One', '${STAFF1}'),
      ('${CUST2}', 'Customer Two', '${STAFF2}');

    insert into public.leads (id, client_name, customer_id, service_name, created_by) values
      ('${LEAD1}', 'Lead One', '${CUST1}', 'GST Registration', '${STAFF1}'),
      ('${LEAD2}', 'Lead Two', '${CUST2}', 'PAN Services', '${STAFF2}'),
      ('${LEAD_DRAFT}', 'Lead Draft', '${CUST1}', 'Aadhaar Services', '${STAFF1}');
    insert into public.leads (id, client_name, service_name, created_by, assigned_to) values
      ('${LEAD_ASSIGNED}', 'Lead Assigned', 'Rent Agreement', '${STAFF1}', '${STAFF2}');

    insert into public.quotations (id, customer_id, created_by, total_paise) values
      ('${QUOT1}', '${CUST1}', '${STAFF1}', 149900),
      ('${QUOT_DEL}', '${CUST1}', '${STAFF1}', 19900);
    insert into public.quotation_lines (id, quotation_id, description, professional_fee_paise, sort_order) values
      ('${QLINE1}', '${QUOT1}', 'GST Registration', 149900, 10),
      ('${QLINE2}', '${QUOT1}', 'Extra line', 10000, 20);

    insert into public.invoices (id, customer_id, quotation_id, created_by, total_paise) values
      ('${INV1}', '${CUST1}', '${QUOT1}', '${STAFF1}', 149900);

    insert into public.folders (id, name, customer_id, created_by) values
      ('${FOLDER1}', 'Customer One docs', '${CUST1}', '${STAFF1}');
    insert into public.files (id, folder_id, invoice_id, name, storage_path, created_by) values
      ('${FILE1}', '${FOLDER1}', '${INV1}', 'invoice.pdf',
       '${STAFF1}/00000000-0000-4000-8000-000000000099-invoice.pdf', '${STAFF1}');
    insert into storage.objects (bucket_id, name) values
      ('invoice-files', '${STAFF1}/00000000-0000-4000-8000-000000000099-invoice.pdf');

    insert into public.orders (id, customer_id, service_name, created_by) values
      ('${ORDER1}', '${CUST1}', 'GST Registration', '${STAFF1}');

    insert into public.audit_log (id, actor_id, action, entity, entity_id) values
      ('${AUDIT1}', '${STAFF1}', 'lead.created', 'lead', '${LEAD1}');
  `);
});

after(async () => {
  await db.close();
});

test("handle_new_user creates an inactive staff profile for every signup", () => {
  assert.equal(initialProfiles.length, 5);
  for (const p of initialProfiles) {
    assert.equal(p.role, "staff", `${p.email} should start as staff`);
    assert.equal(p.is_active, false, `${p.email} should start inactive`);
    assert.equal(p.manager_can_delete, false);
  }
  const admin = initialProfiles.find((p) => p.id === ADMIN);
  assert.equal(admin?.full_name, "Admin", "full_name comes from user metadata");
});

test("document numbering: LF/QT/<year>/1001+, LF/INV/<year>/1001+", async () => {
  const [q1, q2, inv] = await Promise.all([
    rows(`select number from public.quotations where id = $1`, [QUOT1]),
    rows(`select number from public.quotations where id = $1`, [QUOT_DEL]),
    rows(`select number from public.invoices where id = $1`, [INV1]),
  ]);
  assert.match(String(q1[0].number), /^LF\/QT\/\d{4}\/1001$/);
  assert.match(String(q2[0].number), /^LF\/QT\/\d{4}\/1002$/);
  assert.match(String(inv[0].number), /^LF\/INV\/\d{4}\/1001$/);
});

test("seed: 20 services, only the four known prices set", async () => {
  const all = await rows(`select name, govt_fee_paise, professional_fee_paise from public.services`);
  assert.equal(all.length, 20);
  const byName = new Map(all.map((s) => [s.name, s]));
  assert.equal(Number(byName.get("Aadhaar Services")?.professional_fee_paise), 19900);
  assert.equal(Number(byName.get("Aadhaar Services")?.govt_fee_paise), 5000);
  assert.equal(Number(byName.get("Udyam/MSME")?.professional_fee_paise), 49900);
  assert.equal(Number(byName.get("GST Registration")?.professional_fee_paise), 149900);
  assert.equal(Number(byName.get("PAN Services")?.professional_fee_paise), 29900);
  for (const name of ["Income Tax Return", "Trademark Registration", "Will Preparation"]) {
    assert.equal(Number(byName.get(name)?.professional_fee_paise), 0, `${name} price unknown -> 0`);
  }
});

test("staff sees only own records, never another staff member's lead", async () => {
  await asUser(STAFF1, async () => {
    const leads = await rows(`select id from public.leads`);
    const ids = leads.map((l) => l.id);
    assert.ok(ids.includes(LEAD1) && ids.includes(LEAD_DRAFT));
    assert.ok(!ids.includes(LEAD2), "staff1 must not see staff2's lead");
    assert.equal((await rows(`select id from public.leads where id = $1`, [LEAD2])).length, 0);
    assert.equal((await rows(`select id from public.customers where id = $1`, [CUST2])).length, 0);
    assert.equal((await rows(`select id from public.quotation_lines where quotation_id = $1`, [QUOT1])).length, 2);
  });
  await asUser(STAFF2, async () => {
    assert.equal((await rows(`select id from public.quotations where id = $1`, [QUOT1])).length, 0);
    assert.equal((await rows(`select id from public.quotation_lines where quotation_id = $1`, [QUOT1])).length, 0);
    // Assignee visibility: lead created by staff1, assigned to staff2.
    assert.equal((await rows(`select id from public.leads where id = $1`, [LEAD_ASSIGNED])).length, 1);
  });
  await asUser(MANAGER, async () => {
    const leads = await rows(`select id from public.leads`);
    assert.ok(leads.length >= 4, "manager sees all leads");
  });
});

test("profiles visibility: staff own only, manager staff+own, admin all", async () => {
  await asUser(STAFF1, async () => {
    const ps = await rows(`select id from public.profiles`);
    assert.deepEqual(ps.map((p) => p.id), [STAFF1]);
  });
  await asUser(MANAGER, async () => {
    const ids = (await rows(`select id from public.profiles`)).map((p) => p.id);
    assert.ok(ids.includes(MANAGER) && ids.includes(STAFF1) && ids.includes(STAFF2));
    assert.ok(!ids.includes(ADMIN), "manager must not see admin profile");
  });
  await asUser(ADMIN, async () => {
    assert.equal((await rows(`select id from public.profiles`)).length, 5);
  });
});

test("staff insert: own draft ok, someone else's or pre-approved rejected", async () => {
  await asUser(STAFF1, async () => {
    const inserted = await rows(
      `insert into public.leads (client_name, service_name, created_by)
       values ('Walk-in', 'PAN Services', $1) returning id, approval_status`,
      [STAFF1],
    );
    assert.equal(inserted[0].approval_status, "draft");

    await assert.rejects(
      db.query(
        `insert into public.leads (client_name, service_name, created_by) values ('X', 'Y', $1)`,
        [STAFF2],
      ),
      /row-level security/,
      "staff cannot create records owned by someone else",
    );
    await assert.rejects(
      db.query(
        `insert into public.leads (client_name, service_name, created_by, approval_status)
         values ('X', 'Y', $1, 'approved')`,
        [STAFF1],
      ),
      /row-level security/,
      "staff cannot insert a pre-approved record",
    );
  });
});

test("staff cannot approve their own work", async () => {
  await asUser(STAFF1, async () => {
    await assert.rejects(
      db.query(`update public.leads set approval_status = 'approved' where id = $1`, [LEAD_DRAFT]),
      /row-level security/,
    );
    await assert.rejects(
      db.query(`update public.leads set approval_status = 'rejected' where id = $1`, [LEAD_DRAFT]),
      /row-level security/,
    );
  });
  const [lead] = await rows(`select approval_status from public.leads where id = $1`, [LEAD_DRAFT]);
  assert.equal(lead.approval_status, "draft");
});

test("line items are editable while the parent is a draft", async () => {
  await asUser(STAFF1, async () => {
    assert.equal(
      await affected(`delete from public.quotation_lines where id = $1`, [QLINE2]),
      1,
      "removing a line from own draft is editing, allowed",
    );
    const inserted = await rows(
      `insert into public.quotation_lines (quotation_id, description, professional_fee_paise)
       values ($1, 'Replacement line', 5000) returning id`,
      [QUOT1],
    );
    assert.ok(inserted[0].id);
  });
  await asUser(STAFF2, async () => {
    await assert.rejects(
      db.query(
        `insert into public.quotation_lines (quotation_id, description) values ($1, 'sneaky')`,
        [QUOT1],
      ),
      /row-level security/,
      "staff cannot add lines to another staff member's quotation",
    );
  });
});

test("submitted lock: staff cannot update a submitted lead/quotation or its lines", async () => {
  await asUser(STAFF1, async () => {
    assert.equal(
      await affected(
        `update public.leads set approval_status = 'submitted', submitted_at = now() where id = $1`,
        [LEAD1],
      ),
      1,
      "draft -> submitted is the staff submit action",
    );
    assert.equal(
      await affected(`update public.leads set client_name = 'Edited after submit' where id = $1`, [LEAD1]),
      0,
      "submitted lead is locked for staff",
    );
    assert.equal(
      await affected(`update public.leads set approval_status = 'draft' where id = $1`, [LEAD1]),
      0,
      "staff cannot un-submit",
    );

    assert.equal(
      await affected(`update public.quotations set approval_status = 'submitted' where id = $1`, [QUOT1]),
      1,
    );
    assert.equal(
      await affected(`update public.quotations set notes = 'late edit' where id = $1`, [QUOT1]),
      0,
    );
    await assert.rejects(
      db.query(
        `insert into public.quotation_lines (quotation_id, description) values ($1, 'late line')`,
        [QUOT1],
      ),
      /row-level security/,
      "lines lock with the submitted parent",
    );
    assert.equal(
      await affected(`delete from public.quotation_lines where id = $1`, [QLINE1]),
      0,
      "staff cannot delete lines from a submitted quotation",
    );
  });
  const [lead] = await rows(`select client_name, approval_status from public.leads where id = $1`, [LEAD1]);
  assert.equal(lead.client_name, "Lead One");
  assert.equal(lead.approval_status, "submitted");
});

test("staff cannot delete anything (records, folders, files, services, profiles)", async () => {
  await asUser(STAFF1, async () => {
    const attempts: [string, string][] = [
      ["leads", LEAD_DRAFT],
      ["customers", CUST1],
      ["quotations", QUOT_DEL],
      ["invoices", INV1],
      ["orders", ORDER1],
      ["folders", FOLDER1],
      ["files", FILE1],
      ["profiles", STAFF2],
    ];
    for (const [table, id] of attempts) {
      assert.equal(
        await affected(`delete from public.${table} where id = $1`, [id]),
        0,
        `staff delete from ${table} must affect 0 rows`,
      );
    }
    assert.equal(
      await affected(`delete from public.services where name = 'Aadhaar Services'`),
      0,
    );
    await assert.rejects(
      db.query(`delete from public.audit_log where id = $1`, [AUDIT1]),
      /permission denied/,
      "audit_log has no DELETE grant at all",
    );
  });
  // Everything still there.
  for (const [table, id] of [
    ["leads", LEAD_DRAFT], ["customers", CUST1], ["quotations", QUOT_DEL],
    ["invoices", INV1], ["orders", ORDER1], ["folders", FOLDER1], ["files", FILE1],
  ] as const) {
    assert.equal((await rows(`select id from public.${table} where id = $1`, [id])).length, 1, table);
  }
});

test("manager can approve and send back; sent_back unlocks staff editing", async () => {
  await asUser(MANAGER, async () => {
    assert.equal(
      await affected(
        `update public.leads set approval_status = 'approved', approved_by = $1 where id = $2`,
        [MANAGER, LEAD1],
      ),
      1,
      "manager approves submitted lead",
    );
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      await affected(`update public.leads set approval_status = 'submitted' where id = $1`, [LEAD2]),
      1,
    );
    assert.equal(await affected(`update public.leads set notes = 'locked' where id = $1`, [LEAD2]), 0);
  });
  await asUser(MANAGER, async () => {
    assert.equal(
      await affected(
        `update public.leads set approval_status = 'sent_back', approval_comment = 'Need docs' where id = $1`,
        [LEAD2],
      ),
      1,
    );
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      await affected(`update public.leads set notes = 'docs attached' where id = $1`, [LEAD2]),
      1,
      "sent_back record is editable by staff again",
    );
  });
});

test("manager cannot delete quotations/invoices by default, can with the flag", async () => {
  await asUser(MANAGER, async () => {
    assert.equal(await affected(`delete from public.quotations where id = $1`, [QUOT_DEL]), 0);
    assert.equal(await affected(`delete from public.invoices where id = $1`, [INV1]), 0);
    assert.equal(await affected(`delete from public.leads where id = $1`, [LEAD_DRAFT]), 0);
    assert.equal(await affected(`delete from public.customers where id = $1`, [CUST1]), 0);
    assert.equal(await affected(`delete from public.folders where id = $1`, [FOLDER1]), 0);
  });

  // Admin grants the flag.
  await asUser(ADMIN, async () => {
    assert.equal(
      await affected(`update public.profiles set manager_can_delete = true where id = $1`, [MANAGER]),
      1,
    );
  });

  await asUser(MANAGER, async () => {
    assert.equal(
      await affected(`delete from public.quotations where id = $1`, [QUOT_DEL]),
      1,
      "manager with manager_can_delete can delete a quotation",
    );
    // The flag covers quotations/invoices only — nothing else opens up.
    assert.equal(await affected(`delete from public.leads where id = $1`, [LEAD_DRAFT]), 0);
    assert.equal(await affected(`delete from public.customers where id = $1`, [CUST1]), 0);
    assert.equal(await affected(`delete from public.orders where id = $1`, [ORDER1]), 0);
    assert.equal(await affected(`delete from public.files where id = $1`, [FILE1]), 0);
  });
});

test("profile privilege guard: manager cannot promote staff or grant permissions", async () => {
  await asUser(MANAGER, async () => {
    await assert.rejects(
      db.query(`update public.profiles set role = 'admin' where id = $1`, [STAFF1]),
      /only an admin can change/,
    );
    await assert.rejects(
      db.query(`update public.profiles set manager_can_delete = true where id = $1`, [STAFF1]),
      /only an admin can change/,
    );
    await assert.rejects(
      db.query(`update public.profiles set sections = '{"team":true}'::jsonb where id = $1`, [STAFF1]),
      /only an admin can change/,
    );
    await assert.rejects(
      db.query(`update public.profiles set permissions = '{"x":true}'::jsonb where id = $1`, [STAFF1]),
      /only an admin can change/,
    );
    // Ordinary team management still works: rename + deactivate/reactivate staff.
    assert.equal(
      await affected(`update public.profiles set full_name = 'Staff One Renamed' where id = $1`, [STAFF1]),
      1,
    );
    // Manager cannot touch the admin's profile at all.
    assert.equal(
      await affected(`update public.profiles set full_name = 'Hacked' where id = $1`, [ADMIN]),
      0,
    );
  });
  await asUser(STAFF1, async () => {
    assert.equal(
      await affected(`update public.profiles set full_name = 'Self Rename' where id = $1`, [STAFF1]),
      0,
      "staff cannot update profiles (not even their own)",
    );
    await assert.rejects(
      db.query(
        `insert into public.profiles (id, email, role, is_active)
         values ('a0000000-0000-4000-8000-000000000099', 'evil@lawfic.test', 'admin', true)`,
      ),
      /row-level security|only an admin/,
    );
  });
  const [staff1] = await rows(`select role, manager_can_delete from public.profiles where id = $1`, [STAFF1]);
  assert.equal(staff1.role, "staff");
  assert.equal(staff1.manager_can_delete, false);
});

test("created_by cannot be reassigned by staff or manager, only admin", async () => {
  await asUser(STAFF2, async () => {
    // Assignee can edit the draft lead…
    assert.equal(
      await affected(`update public.leads set notes = 'working on it' where id = $1`, [LEAD_ASSIGNED]),
      1,
    );
    // …but cannot claim ownership of it.
    await assert.rejects(
      db.query(`update public.leads set created_by = $1 where id = $2`, [STAFF2, LEAD_ASSIGNED]),
      /only an admin can change created_by/,
    );
  });
  await asUser(MANAGER, async () => {
    await assert.rejects(
      db.query(`update public.leads set created_by = $1 where id = $2`, [MANAGER, LEAD_ASSIGNED]),
      /only an admin can change created_by/,
    );
  });
});

test("admin can delete records, folders and files", async () => {
  await asUser(ADMIN, async () => {
    assert.equal(await affected(`delete from public.orders where id = $1`, [ORDER1]), 1);
    assert.equal(await affected(`delete from public.files where id = $1`, [FILE1]), 1);
    assert.equal(await affected(`delete from public.folders where id = $1`, [FOLDER1]), 1);
    assert.equal(await affected(`delete from public.leads where id = $1`, [LEAD_DRAFT]), 1);
  });
});

test("audit log is append-only and readable by manager/admin only", async () => {
  await asUser(STAFF1, async () => {
    // NOTE: no RETURNING here — staff have no SELECT policy on audit_log, and
    // INSERT ... RETURNING requires one, so it would fail RLS. The server
    // layer's writeAudit must insert without .select() (see docs/database.md).
    assert.equal(
      await affected(
        `insert into public.audit_log (actor_id, action, entity, entity_id)
         values ($1, 'lead.submitted', 'lead', $2)`,
        [STAFF1, LEAD1],
      ),
      1,
      "staff can append audit rows as themselves",
    );
    await assert.rejects(
      db.query(
        `insert into public.audit_log (actor_id, action, entity) values ($1, 'fake', 'lead')`,
        [STAFF2],
      ),
      /row-level security/,
      "cannot forge audit rows as another actor",
    );
    assert.equal((await rows(`select id from public.audit_log`)).length, 0, "staff cannot read audit log");
  });
  await asUser(MANAGER, async () => {
    assert.ok((await rows(`select id from public.audit_log`)).length >= 2, "manager reads audit log");
    await assert.rejects(
      db.query(`update public.audit_log set action = 'tampered' where id = $1`, [AUDIT1]),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`delete from public.audit_log where id = $1`, [AUDIT1]),
      /permission denied/,
    );
  });
  await asUser(ADMIN, async () => {
    await assert.rejects(
      db.query(`update public.audit_log set action = 'tampered' where id = $1`, [AUDIT1]),
      /permission denied/,
      "even admin (app role) cannot rewrite audit history",
    );
    await assert.rejects(
      db.query(`delete from public.audit_log where id = $1`, [AUDIT1]),
      /permission denied/,
    );
  });
  const [entry] = await rows(`select action from public.audit_log where id = $1`, [AUDIT1]);
  assert.equal(entry.action, "lead.created");
});

test("services: staff read active only, writes are admin-only", async () => {
  await asUser(STAFF1, async () => {
    assert.equal((await rows(`select id from public.services`)).length, 20);
    await assert.rejects(
      db.query(`insert into public.services (name) values ('Staff Service')`),
      /row-level security/,
    );
    assert.equal(
      await affected(`update public.services set professional_fee_paise = 1 where name = 'Aadhaar Services'`),
      0,
    );
  });
  let hiddenId: unknown;
  await asUser(ADMIN, async () => {
    const inserted = await rows(
      `insert into public.services (name, is_active) values ('Retired Service', false) returning id`,
    );
    hiddenId = inserted[0].id;
    assert.equal((await rows(`select id from public.services`)).length, 21, "admin sees inactive services");
  });
  await asUser(STAFF1, async () => {
    assert.equal((await rows(`select id from public.services`)).length, 20, "staff do not see inactive services");
  });
  await asUser(MANAGER, async () => {
    assert.equal((await rows(`select id from public.services`)).length, 20);
    await assert.rejects(
      db.query(`insert into public.services (name) values ('Manager Service')`),
      /row-level security/,
      "service writes are admin-only, manager included",
    );
  });
  await asUser(ADMIN, async () => {
    assert.equal(await affected(`delete from public.services where id = $1`, [hiddenId]), 1);
  });
});

test("inactive profile gets nothing except its own profile row", async () => {
  await asUser(INACTIVE, async () => {
    assert.equal((await rows(`select id from public.leads`)).length, 0);
    assert.equal((await rows(`select id from public.customers`)).length, 0);
    assert.equal((await rows(`select id from public.services`)).length, 0);
    const own = await rows(`select id, is_active from public.profiles`);
    assert.equal(own.length, 1);
    assert.equal(own[0].is_active, false);
    await assert.rejects(
      db.query(
        `insert into public.leads (client_name, service_name, created_by) values ('X', 'Y', $1)`,
        [INACTIVE],
      ),
      /row-level security/,
    );
  });
});

test("storage invoice-files: own-prefix upload, manager/admin read, admin delete", async () => {
  const ownPath = `${STAFF1}/00000000-0000-4000-8000-000000000100-upload.pdf`;
  await asUser(STAFF1, async () => {
    const inserted = await rows(
      `insert into storage.objects (bucket_id, name) values ('invoice-files', $1) returning id`,
      [ownPath],
    );
    assert.ok(inserted[0].id, "staff uploads under own uid prefix");
    await assert.rejects(
      db.query(`insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [
        `${STAFF2}/00000000-0000-4000-8000-000000000101-forged.pdf`,
      ]),
      /row-level security/,
      "cannot upload into another user's prefix",
    );
    assert.ok((await rows(`select id from storage.objects where bucket_id = 'invoice-files'`)).length >= 1);
    assert.equal(
      await affected(`delete from storage.objects where name = $1`, [ownPath]),
      0,
      "staff cannot delete storage objects",
    );
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      (await rows(`select id from storage.objects where name = $1`, [ownPath])).length,
      0,
      "staff cannot see another user's files",
    );
  });
  await asUser(MANAGER, async () => {
    assert.equal((await rows(`select id from storage.objects where name = $1`, [ownPath])).length, 1);
    assert.equal(
      await affected(`delete from storage.objects where name = $1`, [ownPath]),
      0,
      "manager cannot delete storage objects",
    );
  });
  await asUser(INACTIVE, async () => {
    await assert.rejects(
      db.query(`insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [
        `${INACTIVE}/00000000-0000-4000-8000-000000000102-nope.pdf`,
      ]),
      /row-level security/,
      "inactive user cannot upload even under own prefix",
    );
  });
  await asUser(ADMIN, async () => {
    assert.equal(await affected(`delete from storage.objects where name = $1`, [ownPath]), 1);
  });
  const [bucket] = await rows(`select public from storage.buckets where id = 'invoice-files'`);
  assert.equal(bucket.public, false, "bucket is private");
});

test("anon can read nothing", async () => {
  await db.exec(`set role anon;`);
  try {
    await assert.rejects(db.query(`select id from public.leads`), /permission denied/);
    await assert.rejects(db.query(`select id from public.services`), /permission denied/);
    await assert.rejects(db.query(`select id from public.profiles`), /permission denied/);
  } finally {
    await db.exec(`reset role;`);
  }
});

test("0004: share links are owner-scoped, anon-blind, revoke-only", async () => {
  const hash = "a".repeat(64);
  await asUser(STAFF1, async () => {
    await db.query(
      `insert into public.invoice_share_links (invoice_id, token_hash, created_by, expires_at)
       values ($1, $2, $3, now() + interval '30 days')`,
      [INV1, hash, STAFF1],
    );
    assert.equal((await rows(`select id from public.invoice_share_links`)).length, 1);
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      (await rows(`select id from public.invoice_share_links`)).length, 0,
      "another staff member cannot see the link",
    );
    await assert.rejects(
      db.query(
        `insert into public.invoice_share_links (invoice_id, token_hash, created_by, expires_at)
         values ($1, $2, $3, now() + interval '30 days')`,
        [INV1, "b".repeat(64), STAFF2],
      ),
      /row-level security/,
      "staff cannot share someone else's invoice",
    );
  });
  await db.exec(`set role anon;`);
  try {
    await assert.rejects(
      db.query(`select id from public.invoice_share_links`),
      /permission denied/,
      "anon cannot read share links at all",
    );
  } finally {
    await db.exec(`reset role;`);
  }
  await asUser(STAFF1, async () => {
    assert.equal(
      await affected(`update public.invoice_share_links set revoked_at = now() where token_hash = $1`, [hash]),
      1, "owner can revoke",
    );
    await assert.rejects(
      db.query(`delete from public.invoice_share_links where token_hash = $1`, [hash]),
      /permission denied/,
      "no delete verb for app roles — revoke is the only off switch",
    );
  });
});

test("0004: folder sort_order backfilled, cycle move rejected by trigger", async () => {
  await db.query(
    `insert into public.folders (id, name, created_by) values ($1, 'Order test', $2)
     on conflict (id) do nothing`,
    [FOLDER1, STAFF1],
  );
  const [f] = await rows(`select sort_order from public.folders where id = $1`, [FOLDER1]);
  assert.equal(typeof f.sort_order, "number");
  const [inv] = await rows(`select template from public.invoices where id = $1`, [INV1]);
  assert.equal(inv.template, "crest", "new invoices default to LAWFIC Crest (0005)");

  // Child folder under FOLDER1, then try to move FOLDER1 inside its child.
  const CHILD = "f0000000-0000-4000-8000-000000000099";
  await db.query(
    `insert into public.folders (id, name, parent_id, created_by) values ($1, 'Child', $2, $3)
     on conflict (id) do nothing`,
    [CHILD, FOLDER1, STAFF1],
  );
  await asUser(STAFF1, async () => {
    await assert.rejects(
      db.query(`update public.folders set parent_id = $1 where id = $2`, [CHILD, FOLDER1]),
      /cannot be moved into itself/,
      "DB trigger blocks folder cycles even if the client forgets",
    );
    assert.equal(
      await affected(`update public.folders set sort_order = 30 where id = $1`, [FOLDER1]),
      1, "staff can reorder own folder",
    );
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      await affected(`update public.folders set sort_order = 40 where id = $1`, [FOLDER1]),
      0, "staff cannot reorder another staff member's folder",
    );
  });
});

test("0005: crest columns, discount fields, app_settings admin-only write", async () => {
  // Seeded default terms readable by staff, writable only by admin.
  await asUser(STAFF1, async () => {
    const seeded = await rows(`select key from public.app_settings order by key`);
    assert.deepEqual(seeded.map((r) => r.key), ["default_terms_body", "default_terms_title"]);
    assert.equal(
      await affected(`update public.app_settings set value = 'hacked' where key = 'default_terms_title'`),
      0, "staff cannot change default terms",
    );
    await assert.rejects(
      db.query(`insert into public.app_settings (key, value) values ('x', 'y')`),
      /row-level security|permission/i, "staff cannot insert settings",
    );
    await assert.rejects(
      db.query(`delete from public.app_settings where key = 'default_terms_title'`),
      /permission/i, "no delete verb on settings",
    );
    // Own invoice: crest + discount + terms columns writable.
    assert.equal(
      await affected(
        `update public.invoices set template = 'crest', doc_type = 'quotation',
           discount_mode = 'flat', discount_value = 400000, discount_amount_paise = 400000,
           include_terms = true, terms_title = 'Terms & Conditions'
         where id = $1`, [INV1]),
      1, "staff can set crest/discount/terms on own invoice",
    );
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      await affected(`update public.invoices set discount_amount_paise = 1 where id = $1`, [INV1]),
      0, "staff cannot touch another staff member's discount",
    );
  });
  await asUser(ADMIN, async () => {
    assert.equal(
      await affected(`update public.app_settings set value = 'Terms & Conditions' where key = 'default_terms_title'`),
      1, "admin can edit default terms",
    );
  });
  // Anon sees nothing.
  await db.exec(`set role anon;`);
  try {
    await assert.rejects(db.query(`select key from public.app_settings`), /permission/i);
  } finally {
    await db.exec(`reset role;`);
  }
});

test("0006: all six premium templates accepted, bogus rejected, RLS unchanged", async () => {
  const premium = [
    "royal-ink", "ivory-arch", "emerald-seal", "minimal-crest",
    "sapphire-court", "champagne-monogram",
  ];
  await asUser(STAFF1, async () => {
    for (const t of premium) {
      assert.equal(
        await affected(`update public.invoices set template = $1 where id = $2`, [t, INV1]),
        1, `staff can set ${t} on own invoice`,
      );
    }
    await assert.rejects(
      db.query(`update public.invoices set template = 'bogus' where id = $1`, [INV1]),
      /check|constraint/i, "unknown template rejected by check constraint",
    );
  });
  await asUser(STAFF2, async () => {
    assert.equal(
      await affected(`update public.invoices set template = 'royal-ink' where id = $1`, [INV1]),
      0, "staff cannot restyle another staff member's invoice",
    );
  });
});

test("0007: legacy classic/modern/minimal migrated to crest and rejected after", async () => {
  // Simulate a pre-0007 row: drop the constraint, store a legacy value,
  // then re-run the real 0007 migration and check the row became crest.
  await db.exec(`alter table public.invoices drop constraint if exists invoices_template_check;`);
  await db.exec(`update public.invoices set template = 'classic' where id = '${INV1}';`);
  const sql = readFileSync(join(migrationsDir, "0007_remove_legacy_templates.sql"), "utf8");
  await db.exec(sql);
  const [inv] = await rows(`select template from public.invoices where id = $1`, [INV1]);
  assert.equal(inv.template, "crest", "legacy classic invoice migrated to crest");
  await asUser(STAFF1, async () => {
    for (const legacy of ["classic", "modern", "minimal"]) {
      await assert.rejects(
        db.query(`update public.invoices set template = $1 where id = $2`, [legacy, INV1]),
        /check|constraint/i, `removed template ${legacy} rejected`,
      );
    }
    assert.equal(
      await affected(`update public.invoices set template = 'minimal-crest' where id = $1`, [INV1]),
      1, "Minimal Crest stays",
    );
  });
});

test("0008: customer blueprint fields save, legacy rows untouched, rerun idempotent", async () => {
  // Legacy fixture customer has null blueprint fields and still reads fine.
  const [legacy] = await rows(
    `select name, title, date_of_birth, profile_kind from public.customers where id = $1`, [CUST1]);
  assert.equal(legacy.name, "Customer One");
  assert.equal(legacy.title, null);
  assert.equal(legacy.date_of_birth, null);

  // Blueprint example saves through RLS as the owning staff member.
  await asUser(STAFF1, async () => {
    assert.equal(await affected(
      `update public.customers
          set name = 'Dr. Aarti Raj Chopra', title = 'Dr.', first_name = 'Aarti',
              middle_name = 'Raj', last_name = 'Chopra',
              date_of_birth = date '1994-01-21',
              profile_kind = 'avatar', profile_value = 'av-2',
              cover_kind = 'system', cover_value = 'sys-columns'
        where id = $1`, [CUST1]), 1);
    await assert.rejects(
      db.query(`update public.customers set profile_kind = 'bogus' where id = $1`, [CUST1]),
      /check|constraint/i, "unknown profile kind rejected");
    await assert.rejects(
      db.query(`update public.customers set date_of_birth = current_date + 1 where id = $1`, [CUST1]),
      /check|constraint/i, "future DOB rejected");
  });
  const [saved] = await rows(
    `select name, first_name, date_of_birth::text as dob, profile_kind, cover_value
       from public.customers where id = $1`, [CUST1]);
  assert.equal(saved.name, "Dr. Aarti Raj Chopra");
  assert.equal(saved.dob, "1994-01-21");
  assert.equal(saved.profile_kind, "avatar");
  assert.equal(saved.cover_value, "sys-columns");

  // Safe to run again (Saksham may paste it twice).
  const sql = readFileSync(join(migrationsDir, "0008_customer_profile.sql"), "utf8");
  await db.exec(sql);
  await db.exec(sql);
});
