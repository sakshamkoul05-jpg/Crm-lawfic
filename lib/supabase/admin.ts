import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL, isSupabaseConfigured } from "./config";

/**
 * Service-role client. Bypasses RLS entirely — server-only, never import
 * from client code. Its only legitimate use here is team management
 * (auth.admin.inviteUserByEmail + the profile upsert that follows), after
 * the caller's role has been verified in the server action. Never use it
 * to serve reads/writes on behalf of a user; that is what RLS is for.
 *
 * The key deliberately has no NEXT_PUBLIC_ prefix, so Next will not inline
 * it into the browser bundle even by accident.
 */

const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export const isServiceRoleConfigured = Boolean(
  isSupabaseConfigured && SERVICE_KEY && !SERVICE_KEY.startsWith("your-"),
);

/** Throws if the service-role key is missing — check isServiceRoleConfigured first. */
export function createAdminClient(): SupabaseClient {
  if (!isServiceRoleConfigured) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not configured on the server. " +
        "Team invites need it (Supabase Dashboard → Project Settings → API).",
    );
  }
  return createSupabaseClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
