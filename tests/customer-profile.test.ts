/**
 * Blueprint (29 Dec 2026): Add Customer format —
 * I. Profile/Cover photo 4 options; II. Title* / First* / Middle / Last
 * + Date Of Birth (Age)* auto age. Example from the sheet:
 * Dr. Aarti Raj Chopra, 21 January 1994 = 32 Years.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
const {
  ageInYears, asChoice, composeName, dobFromParts, isMissingProfileColumn,
  parseCustomerProfile, parseLegacyName,
} = (await import("../lib/customer-profile.ts" as string)) as typeof import("../lib/customer-profile");

const TODAY = new Date(2026, 11, 29); // 29 Dec 2026

test("blueprint example: Dr. Aarti Raj Chopra, 21 Jan 1994 = 32 Years", () => {
  const r = parseCustomerProfile({
    title: "Dr.", first_name: "Aarti", middle_name: "Raj", last_name: "Chopra",
    dob_day: "21", dob_month: "1", dob_year: "1994",
    profile_kind: "avatar", profile_value: "av-2",
    cover_kind: "system", cover_value: "sys-columns",
  }, { requireDob: true, today: TODAY });
  assert.ok("data" in r, JSON.stringify(r));
  if ("data" in r) {
    assert.equal(r.data.name, "Dr. Aarti Raj Chopra");
    assert.equal(r.data.date_of_birth, "1994-01-21");
    assert.equal(ageInYears(r.data.date_of_birth!, TODAY), 32);
    assert.equal(r.data.profile_kind, "avatar");
    assert.equal(r.data.cover_value, "sys-columns");
  }
});

test("age: birthday edge cases", () => {
  assert.equal(ageInYears("1994-01-21", new Date(2026, 0, 20)), 31); // day before
  assert.equal(ageInYears("1994-01-21", new Date(2026, 0, 21)), 32); // on the day
  assert.equal(ageInYears("2000-02-29", new Date(2026, 1, 28)), 25); // leap baby
  assert.equal(ageInYears("2000-02-29", new Date(2026, 2, 1)), 26);
  assert.equal(ageInYears("not-a-date", TODAY), null);
});

test("starred fields required on Add: title, first name, DOB", () => {
  const base = { title: "Mr.", first_name: "Rohan", dob_day: "1", dob_month: "5", dob_year: "1990" };
  for (const missing of ["title", "first_name", "dob_day", "dob_month", "dob_year"] as const) {
    const raw = { ...base, [missing]: "" };
    const r = parseCustomerProfile(raw, { requireDob: true, today: TODAY });
    assert.ok("error" in r, `${missing} should be required`);
  }
  // Middle / last name are NOT starred.
  const ok = parseCustomerProfile(base, { requireDob: true, today: TODAY });
  assert.ok("data" in ok && ok.data.name === "Mr. Rohan" && ok.data.last_name === null);
});

test("legacy edit: no DOB on record yet does not block; partial DOB errors", () => {
  const r = parseCustomerProfile(
    { title: "Mrs.", first_name: "Meena", last_name: "Kaur" },
    { requireDob: false, today: TODAY },
  );
  assert.ok("data" in r && r.data.date_of_birth === null);
  const partial = parseCustomerProfile(
    { title: "Mrs.", first_name: "Meena", dob_day: "3" },
    { requireDob: false, today: TODAY },
  );
  assert.ok("error" in partial);
});

test("DOB validation: impossible dates and future dates rejected", () => {
  assert.ok("error" in dobFromParts(31, 2, 1994, TODAY)); // 31 Feb
  assert.ok("error" in dobFromParts(29, 2, 2025, TODAY)); // not a leap year
  assert.ok("iso" in dobFromParts(29, 2, 2024, TODAY)); // leap year
  assert.ok("error" in dobFromParts(30, 12, 2026, TODAY)); // tomorrow
  assert.ok("error" in dobFromParts(1, 1, 1899, TODAY));
});

test("legacy name split pre-fills edit form", () => {
  assert.deepEqual(parseLegacyName("Dr. Aarti Raj Chopra"),
    { title: "Dr.", firstName: "Aarti", middleName: "Raj", lastName: "Chopra" });
  assert.deepEqual(parseLegacyName("Savitri Electricals"),
    { title: "", firstName: "Savitri", middleName: "", lastName: "Electricals" });
  assert.deepEqual(parseLegacyName("Madonna"),
    { title: "", firstName: "Madonna", middleName: "", lastName: "" });
  assert.equal(composeName(parseLegacyName("Adv.  Vikram   Singh")), "Adv. Vikram Singh");
});

test("photo choices: catalogue ids valid, junk/upload rules enforced", () => {
  assert.deepEqual(asChoice("solid", "brass"), { kind: "solid", value: "brass" });
  assert.deepEqual(asChoice("system", "sys-scales"), { kind: "system", value: "sys-scales" });
  assert.deepEqual(asChoice("avatar", "av-8"), { kind: "avatar", value: "av-8" });
  assert.equal(asChoice("solid", "neon-pink"), null);
  assert.equal(asChoice("upload", "https://example.com/x.jpg"), null);
  assert.ok(asChoice("upload", "data:image/jpeg;base64,/9j/4AAQSkZJRg=="));
  assert.equal(asChoice("upload", `data:image/jpeg;base64,${"A".repeat(400_001)}`), null);

  // A bad upload must error, not silently become the default solid.
  const r = parseCustomerProfile({
    title: "Mr.", first_name: "Rohan", dob_day: "1", dob_month: "5", dob_year: "1990",
    profile_kind: "upload", profile_value: "not-an-image",
  }, { requireDob: true, today: TODAY });
  assert.ok("error" in r && /Profile photo/.test(r.error));

  // Absent choices fall back to defaults (old clients / partial forms).
  const d = parseCustomerProfile(
    { title: "Mr.", first_name: "Rohan", dob_day: "1", dob_month: "5", dob_year: "1990" },
    { requireDob: true, today: TODAY },
  );
  assert.ok("data" in d && d.data.profile_kind === "solid" && d.data.cover_kind === "system");
});

test("missing-migration error is recognised for the run-0008 hint", () => {
  assert.ok(isMissingProfileColumn(
    "Could not find the 'date_of_birth' column of 'customers' in the schema cache",
  ));
  assert.ok(!isMissingProfileColumn("duplicate key value violates unique constraint"));
});
