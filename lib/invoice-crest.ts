/**
 * LAWFIC Crest template logic: discount math, Indian amount-in-words,
 * editable terms parsing and the exact company block from Saksham's
 * reference quotation (Invoice_LAW-DEL-QUT-DEC26_9867_Savitri_Electricals).
 * Pure functions — unit-tested in tests/invoice-crest.test.ts.
 */

export const CREST = {
  call: "+91 98825 75996",
  specialEmail: "family@lawfic.in",
  supportEmail: "care@lawfic.in",
  website: "lawfic.in",
  headOffice:
    "Head Office :- A-21, Second Floor, Maharana Pratap Building, Civil Line, Near Kacheri Adda, Dharamshala, Kangra, Himachal Pradesh – 176215, Bharat.",
  branchOffice:
    "Branch Office Delhi :- A-21, Second Floor, Chanakya Place, Near Bikaner Sweet, Janakpuri C1, West Delhi, New Delhi-110059, Bharat.",
} as const;

export type DiscountMode = "flat" | "percent";

export interface DiscountInput {
  mode: DiscountMode;
  /** flat: paise. percent: basis points (1000 = 10%). */
  value: number;
}

export interface CrestTotals {
  govt_total_paise: number;
  professional_total_paise: number;
  subtotal_paise: number;
  discount_mode: DiscountMode;
  discount_value: number;
  discount_amount_paise: number;
  gst_amount_paise: number;
  total_paise: number;
}

/**
 * Whole-service discount on the subtotal (govt + professional), capped at
 * the subtotal so a total can never go negative. GST is charged on the
 * professional fee net of its proportional share of the discount, so a
 * discounted bill never taxes money the client did not pay.
 */
export function computeCrestTotals(
  lines: { govt_fee_paise: number; professional_fee_paise: number }[],
  gstRateBp: number,
  discount: DiscountInput = { mode: "flat", value: 0 },
): CrestTotals {
  const govt = lines.reduce((s, l) => s + Math.max(0, l.govt_fee_paise), 0);
  const professional = lines.reduce((s, l) => s + Math.max(0, l.professional_fee_paise), 0);
  const subtotal = govt + professional;
  const raw =
    discount.mode === "percent"
      ? Math.round((subtotal * Math.min(Math.max(discount.value, 0), 10000)) / 10000)
      : Math.max(0, Math.round(discount.value));
  const discountAmount = Math.min(raw, subtotal);
  const professionalShare =
    subtotal > 0 ? Math.round((discountAmount * professional) / subtotal) : 0;
  const gstBase = Math.max(professional - professionalShare, 0);
  const gst = Math.round((gstBase * Math.min(Math.max(gstRateBp, 0), 10000)) / 10000);
  return {
    govt_total_paise: govt,
    professional_total_paise: professional,
    subtotal_paise: subtotal,
    discount_mode: discount.mode,
    discount_value: discount.value,
    discount_amount_paise: discountAmount,
    gst_amount_paise: gst,
    total_paise: subtotal - discountAmount + gst,
  };
}

// ---------------------------------------------------------- amount words --

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
}
function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? twoDigits(rest) : ""].filter(Boolean).join(" ");
}

/** Indian system: thousand / lakh / crore. "Rupees Three Thousand Only". */
export function amountInWords(paise: number): string {
  const rupees = Math.floor(Math.max(0, paise) / 100);
  const paisePart = Math.max(0, paise) % 100;
  if (rupees === 0 && paisePart === 0) return "Rupees Zero Only";
  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1_000);
  const rest = rupees % 1_000;
  const parts = [
    crore ? `${threeDigits(crore)} Crore` : "",
    lakh ? `${twoDigits(lakh)} Lakh` : "",
    thousand ? `${twoDigits(thousand)} Thousand` : "",
    rest ? threeDigits(rest) : "",
  ].filter(Boolean);
  let out = parts.length ? `Rupees ${parts.join(" ")}` : "Rupees Zero";
  if (paisePart) out += ` and ${twoDigits(paisePart)} Paise`;
  return `${out} Only`;
}

// ------------------------------------------------------------------ terms --

export const DEFAULT_TERMS_TITLE = "Terms & Conditions";

export const DEFAULT_TERMS_BODY = `## Payment
- Payment is due as per the payment terms shown on page 1 of this document.
- Work begins after confirmation and receipt of the advance amount stated.
- Government fees, where applicable, are charged at cost and shown separately; any change in government charges will be billed at actuals.

## Scope of work
- Only the services and deliverables listed under Particulars on page 1 are included.
- Any additional work, revision or service requested later will be quoted and billed separately after your approval.
- Timelines depend on receiving complete and correct documents and information from the client.

## Client responsibilities
- The client confirms that all documents and information provided are true, complete and authorised for use.
- Delays caused by pending documents, approvals or third-party / government processing are not the responsibility of LAWFIC.

## Refunds & cancellation
- Professional fees for work already started or completed are non-refundable.
- Government fees already paid to authorities are non-refundable.
- If a service cannot be delivered due to a reason attributable to LAWFIC, the professional fee for the undelivered part will be refunded.

## General
- GST, where applicable, is charged as shown on page 1.
- Renewal or recurring charges, where mentioned on page 1, apply from the date stated there.
- These terms are governed by the laws of India. Courts at Dharamshala, Himachal Pradesh / Delhi shall have jurisdiction, as applicable.`;

export interface TermsBlock {
  kind: "heading" | "bullet" | "para";
  text: string;
}

/** Simple editable markup: "## Heading", "- bullet", blank line = new para. */
export function parseTerms(body: string | null | undefined): TermsBlock[] {
  if (!body?.trim()) return [];
  const blocks: TermsBlock[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) blocks.push({ kind: "heading", text: line.slice(3).trim() });
    else if (line.startsWith("# ")) blocks.push({ kind: "heading", text: line.slice(2).trim() });
    else if (line.startsWith("- ") || line.startsWith("• "))
      blocks.push({ kind: "bullet", text: line.slice(2).trim() });
    else blocks.push({ kind: "para", text: line });
  }
  return blocks;
}

/** Deliverables typed one-per-line (or comma separated) → bullet list. */
export function parseDeliverables(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(/\r?\n|◆|•/)
    .map((s) => s.replace(/^[-–\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 40);
}
