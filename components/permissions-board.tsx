"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { visibleSections } from "@/lib/permissions";
import { SECTIONS, SECTION_LABELS, type Profile, type Role, type Section } from "@/lib/types";
import { teamActions } from "./actions-client";
import { initials, titleCase } from "./format";
import { EmptyState, StatusBadge } from "./ui";

interface Draft {
  role: Role;
  managerCanDelete: boolean;
  sections: Record<Section, boolean>;
}

const draftFor = (member: Profile): Draft => {
  const visible = new Set(visibleSections(member));
  return {
    role: member.role,
    managerCanDelete: member.manager_can_delete,
    sections: Object.fromEntries(SECTIONS.map((s) => [s, visible.has(s)])) as Record<Section, boolean>,
  };
};

export function PermissionsBoard({ team, profile }: { team: Profile[]; profile: Profile }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(team.map((m) => [m.id, draftFor(m)])));
  const [saved, setSaved] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();

  if (team.length === 0) {
    return <EmptyState title="No team members yet" sub="Invite people from the Team section, then tune exactly what each person can see here." />;
  }

  const patch = (id: string, fn: (d: Draft) => Draft) =>
    setDrafts((p) => ({ ...p, [id]: fn(p[id] ?? draftFor(team.find((m) => m.id === id)!)) }));

  const save = (member: Profile) => {
    const draft = drafts[member.id] ?? draftFor(member);
    start(async () => {
      setBusy(member.id); setSaved(null);
      setErrors((p) => ({ ...p, [member.id]: "" }));
      const r = await teamActions.updatePermissions(member.id, {
        sections: draft.sections,
        permissions: member.permissions ?? {},
        manager_can_delete: draft.role === "manager" ? draft.managerCanDelete : false,
        role: draft.role,
      });
      setBusy(null);
      if (r.ok) { setSaved(member.id); router.refresh(); }
      else setErrors((p) => ({ ...p, [member.id]: r.error }));
    });
  };

  return (
    <div className="space-y-3">
      {team.map((member) => {
        const draft = drafts[member.id] ?? draftFor(member);
        const isSelf = member.id === profile.id;
        const dirty = JSON.stringify(draft) !== JSON.stringify(draftFor(member));
        return (
          <section key={member.id} className="card px-5 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-[11.5px] font-semibold"
                style={{ background: "var(--ink)", color: "var(--bone)" }}>
                {initials(member.full_name || member.email)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{member.full_name || member.email}{isSelf ? " (you)" : ""}</p>
                <p className="muted text-[12.5px] truncate">{member.email}</p>
              </div>
              <StatusBadge value={member.is_active ? "active" : "inactive"} />
              <label className="flex items-center gap-2 text-[12.5px] muted">
                Role
                <select className="select input-sm" style={{ width: 118 }} value={draft.role} disabled={isSelf}
                  title={isSelf ? "You cannot change your own role" : undefined}
                  onChange={(e) => patch(member.id, (d) => ({ ...d, role: e.target.value as Role }))}>
                  {(["staff", "manager", "admin"] as Role[]).map((r) => <option key={r} value={r}>{titleCase(r)}</option>)}
                </select>
              </label>
            </div>

            <div className="mt-4">
              <p className="stat-label mb-2">Visible sections</p>
              <div className="flex flex-wrap gap-1.5">
                {SECTIONS.map((s) => {
                  const on = draft.sections[s];
                  return (
                    <button key={s} type="button" aria-pressed={on}
                      className="btn btn-sm"
                      style={on
                        ? { background: "var(--ink)", borderColor: "var(--ink)", color: "var(--bone)" }
                        : { background: "transparent", borderColor: "var(--line-strong)", color: "var(--faint)" }}
                      onClick={() => patch(member.id, (d) => ({ ...d, sections: { ...d.sections, [s]: !d.sections[s] } }))}>
                      {on ? "✓ " : ""}{SECTION_LABELS[s]}
                    </button>
                  );
                })}
              </div>
              <p className="muted text-[12px] mt-2">
                Hidden sections are also blocked on the server and in the database — this is not just cosmetic.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 mt-4 pt-3" style={{ borderTop: "1px solid var(--line)" }}>
              <label className={`flex items-center gap-2.5 text-[13px] font-medium ${draft.role !== "manager" ? "opacity-45" : ""}`}>
                <input type="checkbox" className="h-4 w-4" style={{ accentColor: "var(--brass)" }}
                  checked={draft.role === "manager" && draft.managerCanDelete}
                  disabled={draft.role !== "manager"}
                  onChange={(e) => patch(member.id, (d) => ({ ...d, managerCanDelete: e.target.checked }))} />
                Manager may delete quotations &amp; invoices
              </label>
              <span className="muted text-[12px]">Off by default. Staff can never delete anything.</span>
              <span className="flex-1" />
              {saved === member.id && !dirty ? <span className="text-[12.5px] font-medium" style={{ color: "var(--ok)" }}>Saved ✓</span> : null}
              {errors[member.id] ? <span className="text-[12.5px]" style={{ color: "var(--bad)" }}>{errors[member.id]}</span> : null}
              <button type="button" className="btn btn-sm" disabled={!dirty || busy === member.id} onClick={() => save(member)}>
                {busy === member.id ? "Saving…" : dirty ? "Save changes" : "No changes"}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
