"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { inr, type Profile } from "@/lib/types";
import { approvalActions } from "./actions-client";
import { fmtDateTime, titleCase } from "./format";
import type { ApprovalItem } from "./server-data";
import { EmptyState } from "./ui";

export function ApprovalsBoard({
  items, team,
}: {
  items: ApprovalItem[]; team: Pick<Profile, "id" | "full_name" | "email">[];
}) {
  const router = useRouter();
  const [comments, setComments] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();

  const decide = (item: ApprovalItem, kind: "approve" | "sendBack" | "reject") => {
    const comment = (comments[item.id] ?? "").trim();
    if (kind !== "approve" && !comment) {
      setErrors((p) => ({ ...p, [item.id]: "Add a comment so they know what to fix." }));
      return;
    }
    start(async () => {
      setBusy(item.id);
      setErrors((p) => ({ ...p, [item.id]: "" }));
      const r = kind === "approve"
        ? await approvalActions.approve(item.entity, item.id)
        : kind === "sendBack"
          ? await approvalActions.sendBack(item.entity, item.id, comment)
          : await approvalActions.reject(item.entity, item.id, comment);
      setBusy(null);
      if (r.ok) router.refresh();
      else setErrors((p) => ({ ...p, [item.id]: r.error }));
    });
  };

  if (items.length === 0) {
    return (
      <EmptyState title="Approval queue is clear"
        sub="When staff submit a lead, quotation, invoice or order it locks for them and lands here for your decision." />
    );
  }

  const groups = (["lead", "quotation", "invoice", "order"] as const)
    .map((entity) => ({ entity, rows: items.filter((i) => i.entity === entity) }))
    .filter((g) => g.rows.length > 0);

  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <section key={g.entity} className="card overflow-hidden">
          <div className="px-5 pt-4 pb-2 flex items-center gap-2">
            <h2 className="text-[14.5px]">{titleCase(g.entity)}s</h2>
            <span className="badge badge-brass tnum">{g.rows.length} waiting</span>
          </div>
          <ul className="divide-hair">
            {g.rows.map((item) => (
              <li key={item.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <Link href={item.href} className={`font-semibold hover:underline underline-offset-4 ${g.entity === "quotation" || g.entity === "invoice" ? "mono" : ""}`}>
                      {item.title}
                    </Link>
                    <p className="muted text-[12.5px] mt-0.5">
                      {item.detail} · submitted by {team.find((t) => t.id === item.created_by)?.full_name ?? "a team member"} · {fmtDateTime(item.created_at)}
                    </p>
                  </div>
                  {item.amountPaise != null && item.amountPaise > 0 ? (
                    <span className="tnum font-semibold">{inr(item.amountPaise)}</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <input
                    className="input" style={{ maxWidth: 420 }} placeholder="Comment (required to send back or reject)"
                    value={comments[item.id] ?? ""}
                    onChange={(e) => setComments((p) => ({ ...p, [item.id]: e.target.value }))}
                    aria-label={`Comment for ${item.title}`}
                  />
                  <button type="button" className="btn btn-sm" disabled={busy === item.id} onClick={() => decide(item, "approve")}>
                    {busy === item.id ? "Working…" : "Approve"}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy === item.id} onClick={() => decide(item, "sendBack")}>Send back</button>
                  <button type="button" className="btn btn-danger btn-sm" disabled={busy === item.id} onClick={() => decide(item, "reject")}>Reject</button>
                </div>
                {errors[item.id] ? <p className="text-[12.5px] mt-2" style={{ color: "var(--bad)" }}>{errors[item.id]}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
