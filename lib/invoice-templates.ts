/**
 * Invoice template catalogue + share/folder pure logic.
 *
 * Patterns adopted (researched 26 Dec 2026):
 * - Zoho Invoice: template gallery, tap a template to preview it with the
 *   real document, apply per-invoice, one marked default.
 * - Stripe Billing: hosted invoice page behind a long random URL that
 *   expires (30 days after due date, max 120 days) with PDF download and a
 *   branded "link expired, contact the business" state.
 * - QuickBooks/Mercury: amount-due-first summary, balance + due date above
 *   the fold, one clear share action.
 *
 * Pure functions only — unit-tested in tests/invoice-features.test.ts.
 */

export const INVOICE_TEMPLATES = [
  "crest", "royal-ink", "ivory-arch", "emerald-seal", "minimal-crest",
  "sapphire-court", "champagne-monogram", "classic", "modern", "minimal",
] as const;
export type InvoiceTemplate = (typeof INVOICE_TEMPLATES)[number];

export const TEMPLATE_META: Record<
  InvoiceTemplate,
  { name: string; tagline: string; bestFor: string }
> = {
  crest: {
    name: "LAWFIC Crest",
    tagline: "Saksham's quotation design — cream, gold crest watermark, serif",
    bestFor: "Default — quotations & invoices",
  },
  "royal-ink": {
    name: "Royal Ink",
    tagline: "Ink-black page, gold foil, glowing crest watermark",
    bestFor: "Premium quotations",
  },
  "ivory-arch": {
    name: "Ivory Arch",
    tagline: "Cream Mughal arch frame, gold arch behind the total",
    bestFor: "Heritage / family clients",
  },
  "emerald-seal": {
    name: "Emerald Seal",
    tagline: "Deep green side band, gold seal stamp, crest watermark",
    bestFor: "Formal / legal feel",
  },
  "minimal-crest": {
    name: "Minimal Crest",
    tagline: "White hairlines, huge serif numerals, cropped watermark",
    bestFor: "Corporate / print & file",
  },
  "sapphire-court": {
    name: "Sapphire Court",
    tagline: "Sapphire navy, platinum pinstripes, crest medallion",
    bestFor: "Court / compliance work",
  },
  "champagne-monogram": {
    name: "Champagne Monogram",
    tagline: "Champagne editorial layout, oversized LAWFIC monogram",
    bestFor: "Brand-led proposals",
  },
  classic: {
    name: "Classic LAWFIC",
    tagline: "The previous lawfic.pro bill — ink, brass, gold crest",
    bestFor: "Previous lawfic.pro bill",
  },
  modern: {
    name: "Modern",
    tagline: "Glass-era bone & brass, amount due up front",
    bestFor: "WhatsApp / screen sharing",
  },
  minimal: {
    name: "Minimal",
    tagline: "Clean monochrome, maximum whitespace",
    bestFor: "Corporate / print & file",
  },
};

export const DEFAULT_TEMPLATE: InvoiceTemplate = "crest";

/** Premium crest-family templates: Page 1 + editable T&C Page 2, crest
 *  watermark, discount/GST/words/payment/renewal wired to live data. */
export const PREMIUM_TEMPLATES = [
  "crest", "royal-ink", "ivory-arch", "emerald-seal", "minimal-crest",
  "sapphire-court", "champagne-monogram",
] as const;
export type PremiumTemplate = (typeof PREMIUM_TEMPLATES)[number];
export function isPremiumTemplate(t: string): t is PremiumTemplate {
  return (PREMIUM_TEMPLATES as readonly string[]).includes(t);
}

export function asTemplate(value: unknown): InvoiceTemplate {
  return (INVOICE_TEMPLATES as readonly string[]).includes(value as string)
    ? (value as InvoiceTemplate)
    : DEFAULT_TEMPLATE;
}

/** Company facts that are actually known. Nothing invented — see lawfic-f
 *  lib/company.ts: legal name, GSTIN, CIN and address are still null there,
 *  so they render as nothing here too. */
export const LAWFIC = {
  brand: "LAWFIC",
  tagline: "Registrations, licences and compliance",
  supportEmail: "royalmember@lawfic.pro",
  supportPhone: "+91 98825 75996",
  logoUrl: "https://lawfic.pro/lawfic-logo.png",
  site: "lawfic.pro",
} as const;

// ------------------------------------------------------------------ share --

/** Stripe's window: expires 30 days after the due date, never > 120 days. */
export function shareExpiry(from: Date, dueDate: string | null): Date {
  const DAY = 24 * 60 * 60 * 1000;
  const cap = new Date(from.getTime() + 120 * DAY);
  if (!dueDate) return new Date(Math.min(from.getTime() + 90 * DAY, cap.getTime()));
  const due = new Date(`${dueDate.slice(0, 10)}T23:59:59Z`);
  if (Number.isNaN(due.getTime())) return new Date(from.getTime() + 90 * DAY);
  const wanted = new Date(due.getTime() + 30 * DAY);
  const floor = new Date(from.getTime() + 7 * DAY);
  return new Date(Math.min(Math.max(wanted.getTime(), floor.getTime()), cap.getTime()));
}

export type ShareState = "active" | "expired" | "revoked";

export function shareState(
  link: { expires_at: string; revoked_at: string | null },
  now: Date = new Date(),
): ShareState {
  if (link.revoked_at) return "revoked";
  if (new Date(link.expires_at).getTime() <= now.getTime()) return "expired";
  return "active";
}

/** Normalise an Indian/international phone to wa.me digits, or null. */
export function whatsappDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

export interface ShareSummary {
  number: string;
  customerName: string;
  totalPaise: number;
  paidPaise: number;
  status: string;
  dueDate: string | null;
  url: string;
}

const inrText = (paise: number) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: paise % 100 ? 2 : 0 });

export function shareMessage(s: ShareSummary): string {
  const balance = Math.max(s.totalPaise - s.paidPaise, 0);
  const lines = [
    `Hello ${s.customerName},`,
    "",
    `Your LAWFIC invoice ${s.number} is ready.`,
    `Total: ${inrText(s.totalPaise)}${s.paidPaise > 0 ? ` · Paid: ${inrText(s.paidPaise)} · Balance due: ${inrText(balance)}` : ""}`,
  ];
  if (balance > 0 && s.dueDate) {
    lines.push(
      `Due date: ${new Date(`${s.dueDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`,
    );
  }
  lines.push("", `View / download your invoice: ${s.url}`, "", `Questions? ${LAWFIC.supportEmail} · ${LAWFIC.supportPhone}`, "— Team LAWFIC");
  return lines.join("\n");
}

export function whatsappShareUrl(s: ShareSummary, phone: string | null | undefined): string {
  const text = encodeURIComponent(shareMessage(s));
  const digits = whatsappDigits(phone);
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function emailShareUrl(s: ShareSummary, email: string | null | undefined): string {
  const subject = encodeURIComponent(`LAWFIC invoice ${s.number} — ${inrText(s.totalPaise)}`);
  const body = encodeURIComponent(shareMessage(s));
  return `mailto:${email ?? ""}?subject=${subject}&body=${body}`;
}

// ---------------------------------------------------------------- folders --

export interface FolderLike {
  id: string;
  name: string;
  parent_id: string | null;
  sort_order?: number | null;
  created_at?: string;
}

/** Sibling order: manual sort_order first, then name — stable pre-migration. */
export function sortFolders<T extends FolderLike>(folders: T[]): T[] {
  return [...folders].sort((a, b) => {
    const byOrder = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (byOrder !== 0) return byOrder;
    return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  });
}

/**
 * New sort_order values for moving `id` one step within its siblings.
 * Returns the minimal set of {id, sort_order} writes (usually a swap), or
 * a full renumber when gaps have closed up. Empty array = already at edge.
 */
export function reorderWrites<T extends FolderLike>(
  siblingsInOrder: T[],
  id: string,
  direction: "up" | "down",
): { id: string; sort_order: number }[] {
  const idx = siblingsInOrder.findIndex((f) => f.id === id);
  if (idx < 0) return [];
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= siblingsInOrder.length) return [];
  const reordered = [...siblingsInOrder];
  [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
  return renumberWrites(reordered);
}

/** Writes needed to persist `ordered` as the sibling order (gaps of 10). */
export function renumberWrites<T extends FolderLike>(
  ordered: T[],
): { id: string; sort_order: number }[] {
  const writes: { id: string; sort_order: number }[] = [];
  ordered.forEach((f, i) => {
    const wanted = i * 10;
    if ((f.sort_order ?? 0) !== wanted) writes.push({ id: f.id, sort_order: wanted });
  });
  return writes;
}

/** True if `candidateParentId` is the folder itself or one of its descendants. */
export function wouldCreateCycle<T extends FolderLike>(
  folders: T[],
  folderId: string,
  candidateParentId: string | null,
): boolean {
  if (!candidateParentId) return false;
  const byId = new Map(folders.map((f) => [f.id, f]));
  let cur: string | null = candidateParentId;
  let hops = 0;
  while (cur) {
    if (cur === folderId) return true;
    if (++hops > 100) return true;
    cur = byId.get(cur)?.parent_id ?? null;
  }
  return false;
}
