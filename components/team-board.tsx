"use client";

import { useState } from "react";
import { canCreateRole, isAdmin } from "@/lib/permissions";
import type { Profile, Role } from "@/lib/types";
import { teamActions } from "./actions-client";
import { fmtDate, initials, titleCase } from "./format";
import { EmptyState, StatusBadge } from "./ui";
import { ActionButton, ActionForm, Modal, SubmitRow } from "./ui-client";

export function TeamBoard({ team, profile }: { team: Profile[]; profile: Profile }) {
  const [inviting, setInviting] = useState(false);
  const roles = (["staff", "manager", "admin"] as Role[]).filter((r) => canCreateRole(profile, r));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="muted text-[12.5px] tnum">
          {team.filter((t) => t.is_active).length} active · {team.length} total
        </span>
        <span className="flex-1" />
        {roles.length > 0 ? <button type="button" className="btn" onClick={() => setInviting(true)}>+ Invite member</button> : null}
      </div>

      {team.length === 0 ? (
        <EmptyState title="No team members visible" sub="Invite your first team member — they get an email to set their password, and their role decides what they can see." />
      ) : (
        <div className="card sheet-wrap">
          <table className="sheet" style={{ minWidth: 820 }}>
            <thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Joined</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {team.map((member) => {
                const isSelf = member.id === profile.id;
                const canToggle = !isSelf && (isAdmin(profile) || member.role === "staff");
                return (
                  <tr key={member.id} className={member.is_active ? undefined : "row-locked"}>
                    <td>
                      <span className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11px] font-semibold"
                          style={{ background: "var(--surface-2)", color: "var(--brass)" }}>
                          {initials(member.full_name || member.email)}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium truncate">{member.full_name || "—"}{isSelf ? " (you)" : ""}</span>
                          <span className="block text-[12px] muted truncate">{member.email}</span>
                        </span>
                      </span>
                    </td>
                    <td><span className="badge badge-plain capitalize">{member.role}</span>
                      {member.role === "manager" && member.manager_can_delete ? (
                        <span className="badge badge-brass ml-1.5">Can delete quotes/invoices</span>
                      ) : null}
                    </td>
                    <td><StatusBadge value={member.is_active ? "active" : "inactive"} /></td>
                    <td className="muted whitespace-nowrap">{fmtDate(member.created_at)}</td>
                    <td>
                      <div className="flex justify-end">
                        {canToggle ? (
                          member.is_active ? (
                            <ActionButton label="Deactivate" className="btn btn-danger btn-sm"
                              run={() => teamActions.setActive(member.id, false)}
                              confirm={{ title: "Deactivate this member?", body: `${member.full_name || member.email} will immediately lose CRM access. Their records stay intact and you can reactivate them later.` }} />
                          ) : (
                            <ActionButton label="Reactivate" className="btn btn-ghost btn-sm"
                              run={() => teamActions.setActive(member.id, true)} />
                          )
                        ) : (
                          <span className="faint text-[12px]">{isSelf ? "—" : "Admin only"}</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted text-[12px] mt-3">
        {isAdmin(profile)
          ? "Roles, section visibility and delete rights are managed in the Permission Centre."
          : "Managers can invite and manage staff. Roles and permissions are admin-only."}
      </p>

      {inviting ? (
        <Modal title="Invite team member" sub="They receive an email to set their password. Their role applies from first sign-in." onClose={() => setInviting(false)}>
          <ActionForm
            action={(fd) => teamActions.invite({
              email: String(fd.get("email") ?? ""),
              full_name: String(fd.get("full_name") ?? ""),
              role: String(fd.get("role") ?? "staff") as Role,
            })}
            onSuccess={() => setInviting(false)}
          >
            <div className="grid gap-3">
              <div><label className="label">Full name *</label><input name="full_name" required className="input" /></div>
              <div><label className="label">Email *</label><input name="email" type="email" required className="input" placeholder="name@lawfic.pro" /></div>
              <div>
                <label className="label">Role</label>
                <select name="role" className="select" defaultValue="staff">
                  {roles.map((r) => <option key={r} value={r}>{titleCase(r)}</option>)}
                </select>
                <p className="muted text-[12px] mt-1.5">
                  Staff see only their own work and it locks on submission. Managers see everything and approve.
                  Admins also manage permissions and deletions.
                </p>
              </div>
            </div>
            <SubmitRow label="Send invite" onCancel={() => setInviting(false)} />
          </ActionForm>
        </Modal>
      ) : null}
    </>
  );
}
