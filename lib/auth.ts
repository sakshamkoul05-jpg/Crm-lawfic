import { redirect } from "next/navigation";
import { cache } from "react";
import { canSeeSection, visibleSections } from "./permissions";
import { isSupabaseConfigured } from "./supabase/config";
import { createClient } from "./supabase/server";
import type { Profile, Section } from "./types";

/**
 * The signed-in user's profile, or null when Supabase is unconfigured,
 * there is no session, no profile row exists, or the profile is inactive.
 * An inactive profile is treated as no access everywhere.
 */
/**
 * Memoised per request (React cache): layout + page both resolve the
 * profile, so this halves auth/profile round-trips per navigation.
 * Per-request only — nothing is shared across users or requests.
 */
export const getProfile = cache(async (): Promise<Profile | null> => {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (error || !data) return null;

  const profile = data as Profile;
  if (!profile.is_active) return null;
  // Normalise jsonb columns defensively; DB defaults are '{}'.
  profile.sections = profile.sections ?? {};
  profile.permissions = profile.permissions ?? {};
  return profile;
});

/** Profile or redirect: /setup when unconfigured, /login otherwise. */
export async function requireProfile(): Promise<Profile> {
  if (!isSupabaseConfigured) redirect("/setup");
  const profile = await getProfile();
  if (!profile) redirect("/login");
  return profile;
}

/**
 * Profile with access to `section`, or redirect. Hidden sections are
 * blocked server-side here, not just removed from the sidebar.
 */
export async function requireSection(section: Section): Promise<Profile> {
  const profile = await requireProfile();
  if (!canSeeSection(profile, section)) {
    const first = visibleSections(profile)[0];
    redirect(first ? `/${first}` : "/login");
  }
  return profile;
}
