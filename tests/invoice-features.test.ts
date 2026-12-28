/**
 * Unit tests for invoice templates / share links / folder ordering
 * (lib/invoice-templates.ts pure logic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
const {
  asTemplate, emailShareUrl, renumberWrites, reorderWrites, shareExpiry,
  INVOICE_TEMPLATES, PREMIUM_TEMPLATES, TEMPLATE_META, isPremiumTemplate,
  shareMessage, shareState, sortFolders, whatsappDigits, whatsappShareUrl,
  wouldCreateCycle,
} = (await import("../lib/invoice-templates.ts" as string)) as typeof import("../lib/invoice-templates");

const DAY = 24 * 60 * 60 * 1000;

test("asTemplate falls back to crest (incl. removed legacy templates)", () => {
  assert.equal(asTemplate("crest"), "crest");
  assert.equal(asTemplate("minimal-crest"), "minimal-crest");
  // Removed 28 Dec 2026 — old invoices/share links render as Crest.
  for (const legacy of ["classic", "modern", "minimal"]) {
    assert.equal(asTemplate(legacy), "crest", `${legacy} falls back to crest`);
  }
  assert.equal(asTemplate("bogus"), "crest");
  assert.equal(asTemplate(undefined), "crest");
});

test("template registry: 7 templates, all premium crest-family, meta complete", () => {
  assert.equal(INVOICE_TEMPLATES.length, 7);
  assert.deepEqual([...INVOICE_TEMPLATES], [...PREMIUM_TEMPLATES]);
  assert.deepEqual([...PREMIUM_TEMPLATES], [
    "crest", "royal-ink", "ivory-arch", "emerald-seal", "minimal-crest",
    "sapphire-court", "champagne-monogram",
  ]);
  for (const t of INVOICE_TEMPLATES) {
    assert.equal(asTemplate(t), t, `${t} round-trips`);
    assert.ok(TEMPLATE_META[t].name.length > 2, `${t} has a name`);
    assert.ok(TEMPLATE_META[t].tagline.length > 10, `${t} has a tagline`);
  }
  for (const t of PREMIUM_TEMPLATES) assert.ok(isPremiumTemplate(t));
  for (const t of ["classic", "modern", "minimal", "bogus"]) {
    assert.equal(isPremiumTemplate(t), false);
  }
  assert.equal(new Set(INVOICE_TEMPLATES).size, 7, "no duplicate template ids");
});

test("share expiry: 30 days after due date, capped at 120, floored at 7", () => {
  const from = new Date("2026-12-26T00:00:00Z");
  const normal = shareExpiry(from, "2027-01-15");
  assert.equal(normal.toISOString().slice(0, 10), "2027-02-14");
  const far = shareExpiry(from, "2027-12-31");
  assert.ok(far.getTime() <= from.getTime() + 120 * DAY);
  const overdue = shareExpiry(from, "2026-01-01");
  assert.ok(overdue.getTime() >= from.getTime() + 7 * DAY);
  const noDue = shareExpiry(from, null);
  assert.equal(Math.round((noDue.getTime() - from.getTime()) / DAY), 90);
});

test("shareState: revoked beats expired beats active", () => {
  const now = new Date("2026-12-26T00:00:00Z");
  assert.equal(shareState({ expires_at: "2027-01-01", revoked_at: null }, now), "active");
  assert.equal(shareState({ expires_at: "2026-01-01", revoked_at: null }, now), "expired");
  assert.equal(shareState({ expires_at: "2027-01-01", revoked_at: "2026-12-01" }, now), "revoked");
});

test("whatsappDigits normalises Indian numbers, rejects junk", () => {
  assert.equal(whatsappDigits("+91 98825 75996"), "919882575996");
  assert.equal(whatsappDigits("9882575996"), "919882575996");
  assert.equal(whatsappDigits("09882575996"), "919882575996");
  assert.equal(whatsappDigits("123"), null);
  assert.equal(whatsappDigits(null), null);
});

test("share message carries number, balance, due date and link", () => {
  const s = {
    number: "LF/INV/2027/1001", customerName: "Acme", totalPaise: 196882,
    paidPaise: 98441, status: "part_paid", dueDate: "2027-01-15",
    url: "https://crm-lawfic.vercel.app/share/abc",
  };
  const msg = shareMessage(s);
  assert.match(msg, /LF\/INV\/2027\/1001/);
  assert.match(msg, /Balance due: ₹984\.41/);
  assert.match(msg, /15 Jan 2027/);
  assert.match(msg, /share\/abc/);
  assert.match(whatsappShareUrl(s, "9882575996"), /^https:\/\/wa\.me\/919882575996\?text=/);
  assert.match(emailShareUrl(s, "a@b.in"), /^mailto:a@b\.in\?subject=/);
});

const folder = (id: string, name: string, parent_id: string | null, sort_order = 0) =>
  ({ id, name, parent_id, sort_order });

test("sortFolders: manual order first, name as tiebreak", () => {
  const sorted = sortFolders([
    folder("b", "Beta", null, 10), folder("a", "Alpha", null, 0), folder("c", "Aardvark", null, 10),
  ]);
  assert.deepEqual(sorted.map((f) => f.id), ["a", "c", "b"]);
});

test("reorderWrites swaps neighbours and renumbers with gaps of 10", () => {
  const siblings = [folder("a", "A", null, 0), folder("b", "B", null, 10), folder("c", "C", null, 20)];
  assert.deepEqual(reorderWrites(siblings, "b", "up"), [
    { id: "b", sort_order: 0 }, { id: "a", sort_order: 10 },
  ]);
  assert.deepEqual(reorderWrites(siblings, "a", "up"), []);
  assert.deepEqual(reorderWrites(siblings, "c", "down"), []);
  assert.deepEqual(renumberWrites(siblings), []);
});

test("wouldCreateCycle blocks self and descendant moves", () => {
  const folders = [
    folder("a", "A", null), folder("b", "B", "a"), folder("c", "C", "b"), folder("d", "D", null),
  ];
  assert.equal(wouldCreateCycle(folders, "a", "a"), true);
  assert.equal(wouldCreateCycle(folders, "a", "c"), true);
  assert.equal(wouldCreateCycle(folders, "a", "d"), false);
  assert.equal(wouldCreateCycle(folders, "c", null), false);
});
