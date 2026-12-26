/**
 * Supabase configuration. Reading this module never throws: with no env vars
 * set the app renders its /setup state instead of crashing. That is a
 * supported path until a Supabase project is provisioned.
 */

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** Public URL of this deployment, used for auth email redirects. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

const looksPlaceholder = (value: string) =>
  value.includes("YOUR-PROJECT-REF") || value.startsWith("your-");

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    /^https?:\/\//.test(SUPABASE_URL) &&
    !looksPlaceholder(SUPABASE_URL) &&
    !looksPlaceholder(SUPABASE_ANON_KEY),
);
