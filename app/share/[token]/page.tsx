import { createHash } from "node:crypto";
import Image from "next/image";
import { InvoiceDocument } from "@/components/invoice-document";
import { PrintButton } from "@/components/print-button";
import { LAWFIC, asTemplate, shareState } from "@/lib/invoice-templates";
import { createAdminClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import type { Invoice } from "@/lib/types";

export const metadata = {
  title: "Invoice · LAWFIC",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * Stripe-style hosted invoice page. The URL carries a 32-byte random token;
 * only its SHA-256 hash exists in the database. Lookup happens server-side
 * via the service role — invoice tables stay closed to anon, links expire
 * and can be revoked, and an expired/revoked link shows a branded contact
 * page instead of data.
 */
export default async function SharedInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const unavailable = (reason: "expired" | "revoked" | "missing") => (
    <main className="mx-auto max-w-[560px] px-4 py-16 text-center">
      <Image src={LAWFIC.logoUrl} alt="LAWFIC" width={64} height={64}
        className="rounded-[14px] object-cover mx-auto" />
      <h1 className="text-[22px] font-semibold mt-5">
        {reason === "expired" ? "This invoice link has expired"
          : reason === "revoked" ? "This invoice link was revoked"
          : "Invoice link not found"}
      </h1>
      <p className="muted text-[14px] mt-2 leading-relaxed">
        Please contact LAWFIC for a fresh copy of your invoice.
        <br />
        <a className="underline underline-offset-4" href={`mailto:${LAWFIC.supportEmail}`}>{LAWFIC.supportEmail}</a>
        {" · "}
        <a className="underline underline-offset-4" href={`tel:${LAWFIC.supportPhone.replace(/\s/g, "")}`}>{LAWFIC.supportPhone}</a>
      </p>
    </main>
  );

  if (!/^[A-Za-z0-9_-]{32,}$/.test(token) || !isServiceRoleConfigured) {
    return unavailable("missing");
  }

  const admin = createAdminClient();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: link } = await admin
    .from("invoice_share_links")
    .select("id, invoice_id, template, expires_at, revoked_at, view_count")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (!link) return unavailable("missing");
  const state = shareState(link);
  if (state !== "active") return unavailable(state);

  const { data: inv } = await admin
    .from("invoices")
    .select("*, customer:customers(id,name,brand,phone,email), lines:invoice_lines(*)")
    .eq("id", link.invoice_id)
    .maybeSingle();
  if (!inv || inv.status === "void") return unavailable("missing");

  // Fire-and-forget view tracking; never block the client on it.
  void admin
    .from("invoice_share_links")
    .update({ view_count: (link.view_count ?? 0) + 1, last_viewed_at: new Date().toISOString() })
    .eq("id", link.id)
    .then(() => undefined);

  const invoice = inv as Invoice & {
    customer: { name: string; brand: string | null; phone: string | null; email: string | null } | null;
  };

  return (
    <main className="mx-auto max-w-[840px] px-4 py-8">
      <div aria-hidden className="no-print gold-progress"><span /></div>
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="muted text-[13px]">
          Secure invoice link · expires {new Date(link.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
        </p>
        <PrintButton />
      </div>
      <InvoiceDocument
        inv={invoice}
        customer={invoice.customer}
        template={asTemplate(link.template)}
      />
      <p className="no-print muted text-[12.5px] text-center mt-5">
        Questions about this invoice? {LAWFIC.supportEmail} · {LAWFIC.supportPhone}
      </p>
    </main>
  );
}
