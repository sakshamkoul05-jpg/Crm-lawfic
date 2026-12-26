import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getProfile } from "@/lib/auth";
import { canSeeSection } from "@/lib/permissions";
import { listInvoices } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const rupees = (paise: number) => (paise / 100).toFixed(2);

/**
 * CSV export of invoices visible to the caller (RLS-filtered: staff get
 * their own). Requires an active profile with the invoices section.
 */
export async function GET() {
  const profile = await getProfile();
  if (!profile) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!canSeeSection(profile, "invoices")) {
    return NextResponse.json({ error: "No access to invoices." }, { status: 403 });
  }

  const invoices = await listInvoices(profile, { limit: 5000 });

  const header = [
    "number",
    "customer",
    "status",
    "approval_status",
    "govt_fee_inr",
    "professional_fee_inr",
    "gst_rate_percent",
    "gst_inr",
    "total_inr",
    "amount_paid_inr",
    "outstanding_inr",
    "due_date",
    "created_at",
  ];
  const lines = invoices.map((inv) =>
    [
      inv.number,
      inv.customer?.name ?? "",
      inv.status,
      inv.approval_status,
      rupees(inv.govt_total_paise),
      rupees(inv.professional_total_paise),
      (inv.gst_rate_bp / 100).toFixed(2),
      rupees(inv.gst_amount_paise),
      rupees(inv.total_paise),
      rupees(inv.amount_paid_paise),
      rupees(Math.max(inv.total_paise - inv.amount_paid_paise, 0)),
      inv.due_date ?? "",
      inv.created_at,
    ]
      .map(csvCell)
      .join(","),
  );
  const csv = "\uFEFF" + [header.join(","), ...lines].join("\r\n") + "\r\n";

  const supabase = await createClient();
  if (supabase) {
    await writeAudit(supabase, profile.id, "export.invoices", "invoice", null, {
      rows: invoices.length,
    });
  }

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lawfic-invoices-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
