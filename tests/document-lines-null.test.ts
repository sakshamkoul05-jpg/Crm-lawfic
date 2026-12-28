/**
 * Regression (29 Dec 2026): invoice generation failed
 * "0.service_id: Invalid input" for custom lines — document-form sends
 * service_id: null in the lines JSON, but optUuidField only accepted
 * uuid / "" / missing. Optional helpers must accept null everywhere.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
const { parseLines, optUuidField, optText, optDateField, moneyField } =
  (await import("../lib/form-fields.ts" as string)) as typeof import("../lib/form-fields");

test("custom line with service_id null parses (exact screenshot payload)", () => {
  const r = parseLines(JSON.stringify([{
    service_id: null, description: "SEO & Google Business Profile",
    govt_fee_paise: 0, professional_fee_paise: 150000, qty: 1, deliverables: null,
  }]));
  assert.ok("lines" in r, JSON.stringify(r));
  if ("lines" in r) {
    assert.equal(r.lines[0].service_id, null);
    assert.equal(r.lines[0].professional_fee_paise, 150000);
    assert.equal(r.lines[0].deliverables, null);
  }
});

test("line with all optional fields null parses to defaults", () => {
  const r = parseLines(JSON.stringify([{
    service_id: null, description: "Custom", govt_fee: null,
    professional_fee: null, govt_fee_paise: null,
    professional_fee_paise: null, qty: null, deliverables: null,
  }]));
  assert.ok("lines" in r, JSON.stringify(r));
  if ("lines" in r) assert.deepEqual(
    [r.lines[0].govt_fee_paise, r.lines[0].professional_fee_paise, r.lines[0].qty],
    [0, 0, 1],
  );
});

test("optUuidField: null / '' / missing → null, uuid passes, junk rejected", () => {
  assert.equal(optUuidField.parse(null), null);
  assert.equal(optUuidField.parse(""), null);
  assert.equal(optUuidField.parse(undefined), null);
  const id = "123e4567-e89b-12d3-a456-426614174000";
  assert.equal(optUuidField.parse(id), id);
  assert.equal(optUuidField.safeParse("not-an-id").success, false);
});

test("optText / optDateField / moneyField accept null (terms, dates, amounts)", () => {
  assert.equal(optText(20000).parse(null), null);
  assert.equal(optText(200).parse("  Terms  "), "Terms");
  assert.equal(optDateField.parse(null), null);
  assert.equal(moneyField.parse(null), 0);
});
