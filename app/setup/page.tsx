import Image from "next/image";
import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Setup" };

const VARS: { name: string; purpose: string; required: boolean }[] = [
  { name: "NEXT_PUBLIC_SUPABASE_URL", purpose: "Supabase project URL", required: true },
  { name: "NEXT_PUBLIC_SUPABASE_ANON_KEY", purpose: "Supabase anon (publishable) key — row-level security is the boundary", required: true },
  { name: "SUPABASE_SERVICE_ROLE_KEY", purpose: "Server-only key for inviting team members. Never expose it to the browser.", required: true },
  { name: "NEXT_PUBLIC_SITE_URL", purpose: "Public URL of this deployment, used in password-reset emails", required: false },
];

export default function SetupPage() {
  const present = (name: string) => Boolean(process.env[name]);
  return (
    <main className="mx-auto max-w-[720px] px-4 py-14">
      <div className="flex items-center gap-3">
        <Image src="https://lawfic.pro/lawfic-logo.png" alt="LAWFIC" width={44} height={44} className="rounded-[10px] object-cover" />
        <div>
          <p className="font-semibold tracking-[0.2em] text-[13px]">LAWFIC CRM</p>
          <p className="muted text-[12.5px]">Production setup</p>
        </div>
      </div>

      <h1 className="text-[26px] mt-8">
        {isSupabaseConfigured ? "Database connected" : "One step left: connect the database"}
      </h1>
      <p className="muted mt-2 text-[14px] leading-relaxed">
        {isSupabaseConfigured
          ? "Supabase environment variables are present. If you are seeing this page after configuring them, restart or redeploy the app, then sign in."
          : "The CRM is deployed but its Supabase project is not connected yet, so there is no data to show and sign-in is disabled. Add the environment variables below (names only shown here — values live in your hosting dashboard), apply the database migrations, then redeploy."}
      </p>

      <section className="card mt-6 overflow-hidden">
        <div className="px-5 pt-4 pb-3">
          <h2 className="text-[14.5px]">Environment variables</h2>
          <p className="muted text-[12.5px] mt-0.5">Set these in Vercel → Project → Settings → Environment Variables (or a local .env.local).</p>
        </div>
        <ul className="divide-hair">
          {VARS.map((v) => (
            <li key={v.name} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <code className="mono font-semibold">{v.name}</code>
              <span className={`badge ${present(v.name) ? "badge-ok" : v.required ? "badge-bad" : "badge-warn"}`}>
                {present(v.name) ? "Set" : v.required ? "Missing" : "Optional"}
              </span>
              <span className="muted text-[12.5px] w-full sm:w-auto sm:flex-1">{v.purpose}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card mt-4 px-5 py-4">
        <h2 className="text-[14.5px]">Then, in order</h2>
        <ol className="muted mt-2 space-y-1.5 text-[13.5px] list-decimal pl-5">
          <li>Apply the SQL migrations in <code className="mono">supabase/migrations/</code> to the Supabase project (tables, row-level security, storage bucket).</li>
          <li>Create the first admin user in Supabase Auth and insert their matching row in <code className="mono">profiles</code> with role <code className="mono">admin</code>.</li>
          <li>Redeploy (or restart locally) so the new variables are picked up.</li>
          <li>Sign in and invite the rest of the team from the Team section.</li>
        </ol>
        <p className="muted mt-3 text-[13px]">
          Full instructions, including the exact bootstrap SQL, are in the project <code className="mono">README.md</code>.
        </p>
      </section>

      <div className="mt-6 flex gap-2">
        <Link href="/login" className="btn">Go to sign in</Link>
        <Link href="/" className="btn btn-ghost">Retry</Link>
      </div>
    </main>
  );
}
