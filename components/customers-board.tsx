"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CUSTOMER_TITLES, DEFAULT_COVER, DEFAULT_PROFILE, MONTHS,
  ageInYears, asChoice, composeName, daysInMonth, dobFromParts, fmtDob,
  parseLegacyName, splitDob, type ProfileChoice,
} from "@/lib/customer-profile";
import { canDelete, isManagerOrAdmin } from "@/lib/permissions";
import type { Customer, Profile } from "@/lib/types";
import { customerActions } from "./actions-client";
import { CustomerProfilePicker, ProfileArt, type ProfileTarget } from "./customer-profile-picker";
import { fmtDate } from "./format";
import { EmptyState } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

export function CustomersBoard({
  customers, team, profile, selectedId,
}: {
  customers: Customer[];
  team: Pick<Profile, "id" | "full_name" | "email">[];
  profile: Profile; selectedId?: string;
}) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const manager = isManagerOrAdmin(profile);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return customers.filter((c) => !n || `${c.name} ${c.brand ?? ""} ${c.phone ?? ""} ${c.email ?? ""}`.toLowerCase().includes(n));
  }, [customers, q]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search name, brand, phone, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted text-[12.5px] tnum">{rows.length} of {customers.length}</span>
        <span className="flex-1" />
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add customer</button>
      </div>

      {customers.length === 0 ? (
        <EmptyState title="No customers yet" sub="Customers link leads, quotations, invoices and orders together. Add the first one."
          action={<button type="button" className="btn" onClick={() => setAdding(true)}>+ Add customer</button>} />
      ) : rows.length === 0 ? (
        <EmptyState title="No customers match" sub="Try a different search." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 860 }}>
            <thead><tr><th>Customer</th><th>Contact</th><th>Assigned</th><th>Since</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {rows.map((c) => {
                const age = c.date_of_birth ? ageInYears(c.date_of_birth) : null;
                return (
                <tr key={c.id} style={c.id === selectedId ? { background: "rgba(165,121,46,.08)" } : undefined}>
                  <td>
                    <span className="flex items-center gap-2.5">
                      <ProfileArt
                        choice={asChoice(c.profile_kind, c.profile_value)} name={c.name}
                        style={{ width: 36, height: 36, borderRadius: "50%", fontSize: 12.5, border: "1px solid var(--line-strong)" }}
                      />
                      <span className="min-w-0">
                        <Link href={`/customers?customer=${c.id}`} className="font-medium hover:underline underline-offset-4">{c.name}</Link>
                        {c.brand ? <span className="block text-[12px] muted">{c.brand}</span> : null}
                        {c.date_of_birth ? (
                          <span className="block text-[12px] muted">
                            Born {fmtDob(c.date_of_birth)}{age !== null ? ` · ${age} Years` : ""}
                          </span>
                        ) : null}
                        {c.notes ? <span className="block text-[12px] muted max-w-[300px] truncate" title={c.notes}>{c.notes}</span> : null}
                      </span>
                    </span>
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="block tnum">{c.phone ?? "—"}</span>
                    <span className="block text-[12px] muted">{c.whatsapp ? `WhatsApp ${c.whatsapp}` : c.email ?? ""}</span>
                  </td>
                  <td>{team.find((t) => t.id === c.assigned_to)?.full_name ?? (c.assigned_to === profile.id ? profile.full_name : "—")}</td>
                  <td className="whitespace-nowrap muted">{fmtDate(c.created_at)}</td>
                  <td>
                    <div className="flex gap-1.5 justify-end">
                      <Link href={`/customers?customer=${c.id}`} className="btn btn-quiet btn-sm">History</Link>
                      <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(c)}>Edit</button>
                      {canDelete(profile, "customer") ? (
                        <ActionButton label="Delete" className="btn btn-danger btn-sm" run={() => customerActions.delete(c.id)}
                          confirm={{ title: "Delete this customer?", body: `“${c.name}” will be permanently deleted. Linked records may block this.` }} />
                      ) : null}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {adding ? <CustomerForm title="Add customer" team={team} manager={manager} onClose={() => setAdding(false)} action={customerActions.create} /> : null}
      {editing ? <CustomerForm title={`Edit — ${editing.name}`} customer={editing} team={team} manager={manager} onClose={() => setEditing(null)} action={customerActions.update} /> : null}
    </>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--brass)" }}>
      {children}
    </h3>
  );
}

/**
 * Add / edit customer — blueprint format:
 *   I. Customer Profile / Cover Photo (4 options)
 *   II. Customer Personal Information (Title* First* Middle Last,
 *       Date Of Birth (Age)* with auto age)
 * then the existing contact fields, unchanged.
 * Exported for screenshot/preview harnesses.
 */
export function CustomerForm({
  title, customer, team, manager, onClose, action,
}: {
  title: string; customer?: Customer; team: Pick<Profile, "id" | "full_name" | "email">[];
  manager: boolean; onClose: () => void;
  action: (fd: FormData) => Promise<import("@/lib/types").ActionResult>;
}) {
  const legacy = customer && !customer.first_name ? parseLegacyName(customer.name) : null;
  const [nameParts, setNameParts] = useState({
    title: customer?.title ?? legacy?.title ?? "",
    firstName: customer?.first_name ?? legacy?.firstName ?? "",
    middleName: customer?.middle_name ?? legacy?.middleName ?? "",
    lastName: customer?.last_name ?? legacy?.lastName ?? "",
  });
  const [dob, setDob] = useState(splitDob(customer?.date_of_birth));
  const [profileChoice, setProfileChoice] = useState<ProfileChoice>(
    asChoice(customer?.profile_kind, customer?.profile_value) ?? DEFAULT_PROFILE,
  );
  const [coverChoice, setCoverChoice] = useState<ProfileChoice>(
    asChoice(customer?.cover_kind, customer?.cover_value) ?? DEFAULT_COVER,
  );
  const fullName = composeName(nameParts);
  const dobCheck = dob.day && dob.month && dob.year
    ? dobFromParts(Number(dob.day), Number(dob.month), Number(dob.year))
    : null;
  const age = dobCheck && "iso" in dobCheck ? ageInYears(dobCheck.iso) : null;
  const maxDay = dob.month && dob.year ? daysInMonth(Number(dob.month), Number(dob.year)) : 31;
  const thisYear = new Date().getFullYear();
  // Editing a pre-blueprint customer: DOB stays optional until filled
  // (server enforces the same rule); Add customer always requires it.
  const dobRequired = !customer || Boolean(customer.date_of_birth);

  const onChoice = (target: ProfileTarget, choice: ProfileChoice) => {
    if (target === "profile") setProfileChoice(choice);
    else setCoverChoice(choice);
  };

  return (
    <Modal title={title} onClose={onClose} wide>
      <ActionForm action={(fd) => { if (customer) fd.set("id", customer.id); return action(fd); }} onSuccess={onClose}>
        {/* Hidden blueprint state */}
        <input type="hidden" name="name" value={fullName} />
        <input type="hidden" name="profile_kind" value={profileChoice.kind} />
        <input type="hidden" name="profile_value" value={profileChoice.value} />
        <input type="hidden" name="cover_kind" value={coverChoice.kind} />
        <input type="hidden" name="cover_value" value={coverChoice.value} />

        <SectionHeading>I. Customer Profile / Cover Photo</SectionHeading>
        <div className="mt-3">
          <CustomerProfilePicker profile={profileChoice} cover={coverChoice} name={fullName} onChange={onChoice} />
        </div>

        <div className="mt-6">
          <SectionHeading>II. Customer Personal Information</SectionHeading>
          <p className="muted text-[12.5px] mt-1">Customer Name *</p>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 mt-2">
            <div>
              <label className="label" htmlFor="cust-title">Title *</label>
              <select id="cust-title" name="title" required className="select" value={nameParts.title}
                onChange={(e) => setNameParts({ ...nameParts, title: e.target.value })}>
                <option value="" disabled>Title</option>
                {CUSTOMER_TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
                {nameParts.title && !(CUSTOMER_TITLES as readonly string[]).includes(nameParts.title)
                  ? <option value={nameParts.title}>{nameParts.title}</option> : null}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="cust-first">First Name *</label>
              <input id="cust-first" name="first_name" required className="input" placeholder="Aarti"
                value={nameParts.firstName}
                onChange={(e) => setNameParts({ ...nameParts, firstName: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="cust-middle">Middle Name</label>
              <input id="cust-middle" name="middle_name" className="input" placeholder="Raj"
                value={nameParts.middleName}
                onChange={(e) => setNameParts({ ...nameParts, middleName: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="cust-last">Last Name</label>
              <input id="cust-last" name="last_name" className="input" placeholder="Chopra"
                value={nameParts.lastName}
                onChange={(e) => setNameParts({ ...nameParts, lastName: e.target.value })} />
            </div>
          </div>
          <p className="muted text-[12.5px] mt-2">
            Full name: <strong style={{ color: "var(--ink)" }}>{fullName || "—"}</strong>
          </p>

          <p className="muted text-[12.5px] mt-4">Date Of Birth (Age) *</p>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 mt-2">
            <div>
              <label className="label" htmlFor="cust-dob-day">Date</label>
              <select id="cust-dob-day" name="dob_day" required={dobRequired} className="select" value={dob.day}
                onChange={(e) => setDob({ ...dob, day: e.target.value })}>
                <option value="">Date</option>
                {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="cust-dob-month">Month</label>
              <select id="cust-dob-month" name="dob_month" required={dobRequired} className="select" value={dob.month}
                onChange={(e) => setDob({ ...dob, month: e.target.value })}>
                <option value="">Month</option>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="cust-dob-year">Year</label>
              <select id="cust-dob-year" name="dob_year" required={dobRequired} className="select" value={dob.year}
                onChange={(e) => setDob({ ...dob, year: e.target.value })}>
                <option value="">Year</option>
                {Array.from({ length: thisYear - 1900 + 1 }, (_, i) => thisYear - i).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="cust-age">Age In Year</label>
              <input id="cust-age" className="input tnum" readOnly aria-readonly="true"
                value={age !== null ? `${age} Years` : "—"}
                style={{ background: "rgba(165,121,46,.08)", fontWeight: 620 }} />
            </div>
          </div>
          {dobCheck && "error" in dobCheck ? <p className="field-error mt-2">{dobCheck.error}</p> : null}
          {!dobRequired && !dob.day && !dob.month && !dob.year ? (
            <p className="muted text-[12.5px] mt-2">
              This customer was added before the blueprint — date of birth can be filled now or left for later.
            </p>
          ) : null}
        </div>

        <div className="mt-6">
          <SectionHeading>Contact Details</SectionHeading>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <div><label className="label">Brand / company</label><input name="brand" className="input" defaultValue={customer?.brand ?? ""} /></div>
            <div><label className="label">Phone</label><input name="phone" className="input" defaultValue={customer?.phone ?? ""} /></div>
            <div><label className="label">WhatsApp</label><input name="whatsapp" className="input" defaultValue={customer?.whatsapp ?? ""} /></div>
            <div><label className="label">Email</label><input name="email" type="email" className="input" defaultValue={customer?.email ?? ""} /></div>
            {manager ? (
              <div>
                <label className="label">Assigned to</label>
                <select name="assigned_to" className="select" defaultValue={customer?.assigned_to ?? ""}>
                  <option value="">Unassigned</option>
                  {team.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
                </select>
              </div>
            ) : null}
            <div className="sm:col-span-2"><label className="label">Notes</label><textarea name="notes" rows={3} className="input" defaultValue={customer?.notes ?? ""} /></div>
          </div>
        </div>
        <SubmitRow label={customer ? "Save customer" : "Add customer"} onCancel={onClose} />
      </ActionForm>
    </Modal>
  );
}
