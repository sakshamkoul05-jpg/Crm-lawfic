import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  if (!isSupabaseConfigured) redirect("/setup");
  const profile = await getProfile();
  redirect(profile ? "/dashboard" : "/login");
}
