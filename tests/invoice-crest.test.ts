/**
 * Unit tests for LAWFIC Crest logic (lib/invoice-crest.ts):
 * whole-service discount math, Indian amount-in-words, terms parsing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
const {
  amountInWords, computeCrestTotals, parseDeliverables, parseTerms,
  DEFAULT_TERMS_BODY,
} = (await import("../lib/invoice-crest.ts" as string)) as typeof import("../lib/invoice-crest");

const line = (govt: number, prof: number) => ({ govt_fee_paise: govt, professional_fee_paise: prof });

test("reference quotation: ₹7,000 − ₹4,000 flat discount = ₹3,000, excluding GST", () => {
  const t = computeCrestTotals([line(0, 700_000)], 0, { mode: "flat", value: 400_000 });
  assert.equal(t.subtotal_paise, 700_000);
  assert.equal(t.discount_amount_paise, 400_000);
  assert.equal(t.gst_amount_paise, 0);
  assert.equal(t.total_paise, 300_000);
});

test("percent discount applies to whole subtotal (govt + professional)", () => {
  const t = computeCrestTotals([line(100_000, 900_000)], 0, { mode: "percent", value: 1000 });
  assert.equal(t.discount_amount_paise, 100_000); // 10% of ₹10,000
  assert.equal(t.total_paise, 900_000);
});

test("discount is capped at subtotal, total never negative", () => {
  const flat = computeCrestTotals([line(0, 50_000)], 1800, { mode: "flat", value: 999_999_999 });
  assert.equal(flat.discount_amount_paise, 50_000);
  assert.equal(flat.total_paise, 0);
  const pct = computeCrestTotals([line(0, 50_000)], 0, { mode: "percent", value: 50_000 });
  assert.equal(pct.discount_amount_paise, 50_000);
  assert.equal(pct.total_paise, 0);
});

test("GST charged on professional fee net of its discount share", () => {
  // ₹10,000 professional, 10% discount, 18% GST -> GST on ₹9,000 = ₹1,620
  const t = computeCrestTotals([line(0, 1_000_000)], 1800, { mode: "percent", value: 1000 });
  assert.equal(t.gst_amount_paise, 162_000);
  assert.equal(t.total_paise, 900_000 + 162_000);
  // No discount: unchanged from classic behaviour
  const plain = computeCrestTotals([line(20_000, 149_900)], 1800);
  assert.equal(plain.gst_amount_paise, 26_982);
  assert.equal(plain.total_paise, 196_882);
  assert.equal(plain.discount_amount_paise, 0);
});

test("amount in words, Indian system", () => {
  assert.equal(amountInWords(300_000), "Rupees Three Thousand Only");
  assert.equal(amountInWords(0), "Rupees Zero Only");
  assert.equal(amountInWords(100), "Rupees One Only");
  assert.equal(amountInWords(150_050), "Rupees One Thousand Five Hundred and Fifty Paise Only");
  assert.equal(amountInWords(10_000_000), "Rupees One Lakh Only");
  assert.equal(amountInWords(123_456_700), "Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only");
  assert.equal(amountInWords(1_000_000_000), "Rupees One Crore Only");
  assert.equal(amountInWords(2_50_00_000_00), "Rupees Two Crore Fifty Lakh Only");
});

test("terms markup: headings, bullets, paragraphs", () => {
  const blocks = parseTerms("## Payment\n- 100% advance\n- GST extra\n\nPlain note.");
  assert.deepEqual(blocks, [
    { kind: "heading", text: "Payment" },
    { kind: "bullet", text: "100% advance" },
    { kind: "bullet", text: "GST extra" },
    { kind: "para", text: "Plain note." },
  ]);
  assert.deepEqual(parseTerms(""), []);
  assert.deepEqual(parseTerms(null), []);
  const seeded = parseTerms(DEFAULT_TERMS_BODY);
  assert.ok(seeded.some((b) => b.kind === "heading" && b.text === "Payment"));
  assert.ok(seeded.filter((b) => b.kind === "bullet").length >= 10);
  assert.ok(!/GSTIN|CIN/.test(DEFAULT_TERMS_BODY), "no invented registration numbers");
});

test("deliverables split into diamond bullets", () => {
  assert.deepEqual(
    parseDeliverables("Keyword research\nOn-page Local SEO\n- Google Business Profile setup"),
    ["Keyword research", "On-page Local SEO", "Google Business Profile setup"],
  );
  assert.deepEqual(parseDeliverables(""), []);
  assert.deepEqual(parseDeliverables(null), []);
});
