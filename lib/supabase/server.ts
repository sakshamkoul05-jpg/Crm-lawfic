import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "./config";

/**
 * Server-side Supabase client, bound to the request's cookies so the
 * signed-in user's session is carried into RLS. Always the anon key —
 * queries through this client are constrained by RLS, which is the
 * security boundary. Returns null when Supabase is not configured;
 * callers must handle that (setup state) rather than throw.
 */
export async function createClient() {
  if (!isSupabaseConfigured) return null;

  const cookieStore = await cookies();

  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Session refresh happens in proxy.ts, so this is safe to ignore.
        }
      },
    },
  });
}
