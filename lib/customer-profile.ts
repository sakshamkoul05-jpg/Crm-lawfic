/**
 * Customer profile blueprint (Saksham's "Add Customer Details Blue Print",
 * 29 Dec 2026) — pure helpers + option catalogues, unit-testable in Node.
 *
 * Blueprint, exactly:
 *   I.  Customer Profile / Cover Photo — 4 options:
 *       1. Upload Profile Photo from Device
 *       2. Choose a Unique System Photo (Profile/Cover)
 *       3. Choose a Unique Solid Background (Profile/Cover)
 *       4. Choose an Avatar or Cartoon
 *   II. Customer Personal Information:
 *       Customer Name* = Title* / First Name* / Middle Name / Last Name
 *         (example: Dr. Aarti Raj Chopra)
 *       Date Of Birth (Age)* = Date / Month / Year / Age In Year (auto)
 *         (example: 21 January 1994 = 32 Years)
 * Nothing beyond the sheet is invented here; existing contact fields
 * (brand/phone/WhatsApp/email/notes/assigned) stay as they were.
 *
 * Storage (migration 0008): title/first/middle/last + date_of_birth +
 * profile_kind/profile_value + cover_kind/cover_value on customers.
 * `name` remains the composed full name so every existing screen,
 * invoice, export and search keeps working unchanged. Uploads are
 * resized in the browser and stored as a capped data-URL in
 * profile_value/cover_value (no storage-bucket RLS dance); system /
 * solid / avatar choices store their catalogue id.
 */

export type ProfileKind = "upload" | "system" | "solid" | "avatar";

export interface ProfileChoice {
  kind: ProfileKind;
  value: string;
}

export const PROFILE_KINDS: { kind: ProfileKind; label: string }[] = [
  { kind: "upload", label: "Upload Profile Photo from Device" },
  { kind: "system", label: "Choose a Unique System Photo (Profile/Cover)" },
  { kind: "solid", label: "Choose a Unique Solid Background (Profile/Cover)" },
  { kind: "avatar", label: "Choose an Avatar or Cartoon" },
];

export const CUSTOMER_TITLES = [
  "Mr.", "Mrs.", "Ms.", "Miss", "Dr.", "Prof.", "Adv.", "CA", "Er.", "Mx.",
] as const;

/** Solid backgrounds — ink/bone/brass family first, then deep jewel tones. */
export const SOLID_BACKGROUNDS: { id: string; label: string; color: string; ink: string }[] = [
  { id: "ink", label: "Ink", color: "#171410", ink: "#f6f3ec" },
  { id: "brass", label: "Brass", color: "#a5792e", ink: "#fffaf0" },
  { id: "bone", label: "Bone", color: "#efe9dc", ink: "#171410" },
  { id: "emerald", label: "Emerald", color: "#14532d", ink: "#ecfdf5" },
  { id: "sapphire", label: "Sapphire", color: "#1e3a5f", ink: "#eff6ff" },
  { id: "burgundy", label: "Burgundy", color: "#5b1f24", ink: "#fef2f2" },
  { id: "plum", label: "Plum", color: "#3b2340", ink: "#faf5ff" },
  { id: "slate", label: "Slate", color: "#334155", ink: "#f8fafc" },
  { id: "terracotta", label: "Terracotta", color: "#9a3b26", ink: "#fff7ed" },
  { id: "olive", label: "Olive", color: "#4d5320", ink: "#f7fee7" },
];

/**
 * System photos: built-in SVG scenes (no external images to break,
 * no stock-photo licensing). `scene` picks the artwork in the picker.
 */
export const SYSTEM_PHOTOS: {
  id: string; label: string; scene: "columns" | "scales" | "laurel" | "arch" | "sunrise" | "waves" | "crest" | "skyline";
  from: string; to: string; accent: string;
}[] = [
  { id: "sys-columns", label: "Court Columns", scene: "columns", from: "#221e17", to: "#4a3a1c", accent: "#c49a4a" },
  { id: "sys-scales", label: "Scales of Justice", scene: "scales", from: "#1e3a5f", to: "#0f2238", accent: "#d9bd7a" },
  { id: "sys-laurel", label: "Laurel Wreath", scene: "laurel", from: "#14532d", to: "#0b3520", accent: "#d9bd7a" },
  { id: "sys-arch", label: "Ivory Arch", scene: "arch", from: "#efe9dc", to: "#e2dac8", accent: "#a5792e" },
  { id: "sys-sunrise", label: "Brass Sunrise", scene: "sunrise", from: "#9a3b26", to: "#5b1f24", accent: "#f3d9a4" },
  { id: "sys-waves", label: "Ink Waves", scene: "waves", from: "#12303a", to: "#081c22", accent: "#7dd3c8" },
  { id: "sys-crest", label: "LAWFIC Crest", scene: "crest", from: "#171410", to: "#2a251c", accent: "#c49a4a" },
  { id: "sys-skyline", label: "City Skyline", scene: "skyline", from: "#334155", to: "#141c28", accent: "#f3d9a4" },
];

/** Avatar/cartoon choices: parametric SVG faces (skin/hair/outfit/accessory). */
export const AVATARS: {
  id: string; label: string; skin: string; hair: string; hairStyle: "short" | "long" | "bun" | "bald" | "curly" | "turban";
  outfit: string; bg: string; glasses?: boolean; beard?: boolean;
}[] = [
  { id: "av-1", label: "Avatar 1", skin: "#f2c9a0", hair: "#241a12", hairStyle: "short", outfit: "#1e3a5f", bg: "#efe9dc" },
  { id: "av-2", label: "Avatar 2", skin: "#c68863", hair: "#171410", hairStyle: "long", outfit: "#5b1f24", bg: "#f6f3ec" },
  { id: "av-3", label: "Avatar 3", skin: "#8d5524", hair: "#0f0c09", hairStyle: "bun", outfit: "#14532d", bg: "#efe9dc", glasses: true },
  { id: "av-4", label: "Avatar 4", skin: "#ffdbac", hair: "#6b4423", hairStyle: "curly", outfit: "#a5792e", bg: "#f6f3ec" },
  { id: "av-5", label: "Avatar 5", skin: "#e0ac69", hair: "#3a2a1a", hairStyle: "short", outfit: "#334155", bg: "#efe9dc", beard: true },
  { id: "av-6", label: "Avatar 6", skin: "#f2c9a0", hair: "#171410", hairStyle: "long", outfit: "#3b2340", bg: "#f6f3ec", glasses: true },
  { id: "av-7", label: "Avatar 7", skin: "#c68863", hair: "#241a12", hairStyle: "turban", outfit: "#9a3b26", bg: "#efe9dc", beard: true },
  { id: "av-8", label: "Avatar 8", skin: "#8d5524", hair: "#0f0c09", hairStyle: "bald", outfit: "#171410", bg: "#f6f3ec", glasses: true },
];

export const DEFAULT_PROFILE: ProfileChoice = { kind: "solid", value: "brass" };
export const DEFAULT_COVER: ProfileChoice = { kind: "system", value: "sys-columns" };

const solidIds = new Set(SOLID_BACKGROUNDS.map((s) => s.id));
const systemIds = new Set(SYSTEM_PHOTOS.map((s) => s.id));
const avatarIds = new Set(AVATARS.map((a) => a.id));

/** Uploads: browser-resized data-URL, hard cap so rows stay light. */
export const MAX_UPLOAD_CHARS = 400_000; // ~300 KB binary
const UPLOAD_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidChoice(kind: unknown, value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  switch (kind) {
    case "upload": return value.length <= MAX_UPLOAD_CHARS && UPLOAD_RE.test(value);
    case "system": return systemIds.has(value);
    case "solid": return solidIds.has(value);
    case "avatar": return avatarIds.has(value);
    default: return false;
  }
}

/** Normalise a stored/submitted choice; null when absent or unknown. */
export function asChoice(kind: unknown, value: unknown): ProfileChoice | null {
  return isValidChoice(kind, value) ? { kind: kind as ProfileKind, value } : null;
}

// ---------------------------------------------------------------------------
// Name: Title* / First Name* / Middle Name / Last Name
// ---------------------------------------------------------------------------

export interface NameParts {
  title: string;
  firstName: string;
  middleName: string;
  lastName: string;
}

export function composeName(p: NameParts): string {
  return [p.title, p.firstName, p.middleName, p.lastName]
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join(" ");
}

/**
 * Split a legacy single-field name for the edit form, so existing
 * customers open pre-filled: known title prefix, first token = first
 * name, last token = last name, anything between = middle name.
 * "Dr. Aarti Raj Chopra" → Dr. / Aarti / Raj / Chopra.
 */
export function parseLegacyName(name: string): NameParts {
  const tokens = name.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  let title = "";
  if (tokens.length > 1) {
    const head = tokens[0];
    const known = CUSTOMER_TITLES.find(
      (t) => t.toLowerCase() === head.toLowerCase() || t.toLowerCase() === `${head.toLowerCase()}.`,
    );
    if (known) { title = known; tokens.shift(); }
  }
  if (tokens.length === 0) return { title, firstName: "", middleName: "", lastName: "" };
  if (tokens.length === 1) return { title, firstName: tokens[0], middleName: "", lastName: "" };
  return {
    title,
    firstName: tokens[0],
    middleName: tokens.slice(1, -1).join(" "),
    lastName: tokens[tokens.length - 1],
  };
}

export function initialsOf(name: string): string {
  const parts = parseLegacyName(name);
  const a = parts.firstName[0] ?? "";
  const b = parts.lastName[0] ?? parts.middleName[0] ?? "";
  return (a + b).toUpperCase() || "?";
}

// ---------------------------------------------------------------------------
// Date of birth: Date / Month / Year selectors + Age In Year (auto)
// ---------------------------------------------------------------------------

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export function daysInMonth(month: number, year: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Validate D/M/Y parts → ISO yyyy-mm-dd, or an error message. */
export function dobFromParts(
  day: number, month: number, year: number, today = new Date(),
): { iso: string } | { error: string } {
  if (!Number.isInteger(day) || day < 1 || day > 31) return { error: "Date of birth: choose a valid date" };
  if (!Number.isInteger(month) || month < 1 || month > 12) return { error: "Date of birth: choose a valid month" };
  if (!Number.isInteger(year) || year < 1900 || year > today.getFullYear()) {
    return { error: "Date of birth: choose a valid year" };
  }
  if (day > daysInMonth(month, year)) {
    return { error: `Date of birth: ${MONTHS[month - 1]} ${year} has only ${daysInMonth(month, year)} days` };
  }
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (iso > isoOf(today)) return { error: "Date of birth cannot be in the future" };
  return { iso };
}

export function isoOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Completed years between an ISO date of birth and `today`. */
export function ageInYears(dobIso: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso ?? "");
  if (!m) return null;
  const [, y, mo, d] = m.map(Number) as unknown as [string, number, number, number];
  let age = today.getFullYear() - y;
  const hadBirthday =
    today.getMonth() + 1 > mo || (today.getMonth() + 1 === mo && today.getDate() >= d);
  if (!hadBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export function splitDob(iso: string | null | undefined): { day: string; month: string; year: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return { day: "", month: "", year: "" };
  return { day: String(Number(m[3])), month: String(Number(m[2])), year: m[1] };
}

export function fmtDob(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

// ---------------------------------------------------------------------------
// Whole-form parsing (server action + tests share this)
// ---------------------------------------------------------------------------

export interface CustomerProfileFields {
  name: string;
  title: string;
  first_name: string;
  middle_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  profile_kind: ProfileKind;
  profile_value: string;
  cover_kind: ProfileKind;
  cover_value: string;
}

/**
 * Parse the blueprint fields from raw form strings.
 * Starred = required: Title, First Name, Date Of Birth.
 * `requireDob=false` is only for editing a pre-blueprint customer who
 * has no DOB on record yet (backward compatibility — they are not
 * blocked from a phone-number edit); a partially-filled DOB is always
 * an error, and Add customer always requires it.
 */
export function parseCustomerProfile(
  raw: Record<string, string | undefined>,
  opts: { requireDob: boolean; today?: Date },
): { data: CustomerProfileFields } | { error: string } {
  const title = (raw.title ?? "").trim();
  const firstName = (raw.first_name ?? "").trim().replace(/\s+/g, " ");
  const middleName = (raw.middle_name ?? "").trim().replace(/\s+/g, " ");
  const lastName = (raw.last_name ?? "").trim().replace(/\s+/g, " ");
  if (!title) return { error: "Title is required" };
  if (title.length > 20) return { error: "Title is too long" };
  if (!firstName) return { error: "First name is required" };
  if (firstName.length > 80 || middleName.length > 80 || lastName.length > 80) {
    return { error: "Name fields are too long" };
  }

  const dayS = (raw.dob_day ?? "").trim();
  const monthS = (raw.dob_month ?? "").trim();
  const yearS = (raw.dob_year ?? "").trim();
  let dateOfBirth: string | null = null;
  if (!dayS && !monthS && !yearS) {
    if (opts.requireDob) return { error: "Date of birth is required" };
  } else if (!dayS || !monthS || !yearS) {
    return { error: "Date of birth: choose date, month and year" };
  } else {
    const r = dobFromParts(Number(dayS), Number(monthS), Number(yearS), opts.today);
    if ("error" in r) return r;
    dateOfBirth = r.iso;
  }

  const profile = asChoice(raw.profile_kind, raw.profile_value) ?? DEFAULT_PROFILE;
  const cover = asChoice(raw.cover_kind, raw.cover_value) ?? DEFAULT_COVER;
  // An upload that failed validation must not silently become a solid.
  if (raw.profile_kind === "upload" && profile.kind !== "upload") {
    return { error: "Profile photo: upload a JPG, PNG or WebP image (it is resized automatically)" };
  }
  if (raw.cover_kind === "upload" && cover.kind !== "upload") {
    return { error: "Cover photo: upload a JPG, PNG or WebP image (it is resized automatically)" };
  }

  return {
    data: {
      name: composeName({ title, firstName, middleName, lastName }),
      title,
      first_name: firstName,
      middle_name: middleName || null,
      last_name: lastName || null,
      date_of_birth: dateOfBirth,
      profile_kind: profile.kind,
      profile_value: profile.value,
      cover_kind: cover.kind,
      cover_value: cover.value,
    },
  };
}

/** True when a DB error means migration 0008 has not run yet. */
export function isMissingProfileColumn(message: string): boolean {
  return /title|first_name|middle_name|last_name|date_of_birth|profile_kind|profile_value|cover_kind|cover_value/.test(message)
    && /column|schema cache|does not exist/i.test(message);
}

export const MIGRATION_0008_HINT =
  "Customer profile fields need migration 0008 — run supabase/migrations/0008_customer_profile.sql in the Supabase SQL Editor, then save again.";
