import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getProfile } from "@/lib/auth";
import { canSeeSection } from "@/lib/permissions";
import { listLeads } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const rupees = (paise: number) => (paise / 100).toFixed(2);

/**
 * CSV export of leads visible to the caller (RLS-filtered: staff get
 * their own). Requires an active profile with the leads section.
 */
export async function GET() {
  const profile = await getProfile();
  if (!profile) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!canSeeSection(profile, "leads")) {
    return NextResponse.json({ error: "No access to leads." }, { status: 403 });
  }

  const leads = await listLeads(profile, { limit: 5000 });

  const header = [
    "client_name",
    "phone",
    "whatsapp",
    "service",
    "status",
    "priority",
    "source",
    "deadline",
    "follow_up_at",
    "quote_inr",
    "payment_status",
    "payout_inr",
    "payout_status",
    "approval_status",
    "created_at",
  ];
  const lines = leads.map((lead) =>
    [
      lead.client_name,
      lead.phone ?? "",
      lead.whatsapp ?? "",
      lead.service_name,
      lead.status,
      lead.priority,
      lead.source ?? "",
      lead.deadline ?? "",
      lead.follow_up_at ?? "",
      rupees(lead.quote_amount_paise),
      lead.payment_status,
      rupees(lead.payout_paise),
      lead.payout_status,
      lead.approval_status,
      lead.created_at,
    ]
      .map(csvCell)
      .join(","),
  );
  const csv = "\uFEFF" + [header.join(","), ...lines].join("\r\n") + "\r\n";

  const supabase = await createClient();
  if (supabase) {
    await writeAudit(supabase, profile.id, "export.leads", "lead", null, {
      rows: leads.length,
    });
  }

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lawfic-leads-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
