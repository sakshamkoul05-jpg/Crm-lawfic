import { redirect } from "next/navigation";
import { AuthFrame, LoginForm } from "@/components/auth-forms";
import { getProfile } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (isSupabaseConfigured && (await getProfile())) redirect("/dashboard");
  return (
    <AuthFrame title="Welcome back" sub="Sign in with your LAWFIC team account.">
      <LoginForm configured={isSupabaseConfigured} />
    </AuthFrame>
  );
}
