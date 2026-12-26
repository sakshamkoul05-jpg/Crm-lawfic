"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { authActions } from "./actions-client";

/** Cinematic deep-ink auth frame with a frosted glass panel. */
export function AuthFrame({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10"
      style={{ background: "radial-gradient(1100px 600px at 78% -10%, rgba(196,154,74,.32), transparent 60%), radial-gradient(800px 520px at 8% 108%, rgba(165,121,46,.22), transparent 55%), linear-gradient(160deg, #211c14 0%, #14110c 52%, #0d0b08 100%)" }}>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{ backgroundImage: "linear-gradient(rgba(255,250,235,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,250,235,.045) 1px, transparent 1px)", backgroundSize: "56px 56px", maskImage: "radial-gradient(720px 520px at 50% 42%, black, transparent 78%)", WebkitMaskImage: "radial-gradient(720px 520px at 50% 42%, black, transparent 78%)" }} />
      <div className="relative w-full" style={{ maxWidth: 404 }}>
        <div className="mb-7 text-center">
          <Image src="https://lawfic.pro/lawfic-logo.png" alt="LAWFIC" width={72} height={72} priority
            className="mx-auto rounded-[16px] object-cover" style={{ boxShadow: "0 18px 44px rgba(0,0,0,.5), 0 0 0 1px rgba(196,154,74,.35)" }} />
          <p className="mt-4 text-[13px] font-semibold tracking-[0.32em]" style={{ color: "#e8dcc0" }}>LAWFIC</p>
          <p className="mt-1 text-[11px] tracking-[0.22em] uppercase" style={{ color: "rgba(232,220,192,.55)" }}>Internal CRM</p>
        </div>
        <div className="glass-dark rounded-[16px] px-6 py-6 sm:px-7" style={{ color: "#f3ecdc" }}>
          <h1 className="text-[19px]">{title}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "rgba(243,236,220,.62)" }}>{sub}</p>
          <div className="mt-5">{children}</div>
        </div>
        <p className="mt-5 text-center text-[12px]" style={{ color: "rgba(232,220,192,.42)" }}>
          Authorised team access only. Activity is audit-logged.
        </p>
      </div>
    </main>
  );
}

const darkInput: React.CSSProperties = {
  background: "rgba(255,250,235,.07)", borderColor: "rgba(255,250,235,.18)", color: "#f7f1e2",
};
const darkLabel: React.CSSProperties = { color: "rgba(243,236,220,.66)" };

function useAuthSubmit() {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return { error, setError, ok, setOk, pending, start, router };
}

export function LoginForm({ configured }: { configured: boolean }) {
  const { error, setError, pending, start, router } = useAuthSubmit();
  if (!configured) {
    return (
      <div>
        <p className="field-error" style={{ background: "rgba(180,35,24,.16)", borderColor: "rgba(255,150,130,.35)", color: "#ffb4a3" }}>
          The CRM database is not configured yet, so sign-in is unavailable.
        </p>
        <Link href="/setup" className="btn btn-brass w-full mt-4">View setup instructions</Link>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      start(async () => {
        setError(null);
        const r = await authActions.signIn(fd);
        if (r.ok) { router.push("/dashboard"); router.refresh(); }
        else setError(r.error);
      });
    }}>
      {error ? <p className="field-error mb-3" style={{ background: "rgba(180,35,24,.16)", borderColor: "rgba(255,150,130,.35)", color: "#ffb4a3" }}>{error}</p> : null}
      <label className="label" style={darkLabel} htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" className="input" style={darkInput} placeholder="you@lawfic.pro" />
      <label className="label mt-4" style={darkLabel} htmlFor="password">Password</label>
      <input id="password" name="password" type="password" required autoComplete="current-password" className="input" style={darkInput} placeholder="••••••••" />
      <button type="submit" className="btn btn-brass w-full mt-5" style={{ height: 40 }} disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="mt-4 text-center text-[13px]">
        <Link href="/forgot-password" className="underline underline-offset-4" style={{ color: "rgba(243,236,220,.75)" }}>Forgot your password?</Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const { error, setError, ok, setOk, pending, start } = useAuthSubmit();
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      start(async () => {
        setError(null); setOk(null);
        const r = await authActions.requestPasswordReset(fd);
        if (r.ok) setOk("If that email has an account, a reset link is on its way. Check your inbox.");
        else setError(r.error);
      });
    }}>
      {error ? <p className="field-error mb-3">{error}</p> : null}
      {ok ? <p className="field-ok mb-3">{ok}</p> : null}
      <label className="label" style={darkLabel} htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" className="input" style={darkInput} placeholder="you@lawfic.pro" />
      <button type="submit" className="btn btn-brass w-full mt-5" style={{ height: 40 }} disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </button>
      <p className="mt-4 text-center text-[13px]">
        <Link href="/login" className="underline underline-offset-4" style={{ color: "rgba(243,236,220,.75)" }}>Back to sign in</Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const { error, setError, ok, setOk, pending, start, router } = useAuthSubmit();
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if (fd.get("password") !== fd.get("confirm_password")) { setError("Passwords do not match."); return; }
      fd.set("new_password", String(fd.get("password") ?? ""));
      start(async () => {
        setError(null);
        const r = await authActions.updatePassword(fd);
        if (r.ok) { setOk("Password updated. Taking you to the dashboard…"); router.push("/dashboard"); router.refresh(); }
        else setError(r.error);
      });
    }}>
      {error ? <p className="field-error mb-3">{error}</p> : null}
      {ok ? <p className="field-ok mb-3">{ok}</p> : null}
      <label className="label" style={darkLabel} htmlFor="password">New password</label>
      <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" style={darkInput} placeholder="At least 8 characters" />
      <label className="label mt-4" style={darkLabel} htmlFor="confirm">Confirm new password</label>
      <input id="confirm" name="confirm_password" type="password" required minLength={8} autoComplete="new-password" className="input" style={darkInput} placeholder="Repeat it" />
      <button type="submit" className="btn btn-brass w-full mt-5" style={{ height: 40 }} disabled={pending}>
        {pending ? "Updating…" : "Set new password"}
      </button>
      <p className="mt-4 text-center text-[13px]">
        <Link href="/login" className="underline underline-offset-4" style={{ color: "rgba(243,236,220,.75)" }}>Back to sign in</Link>
      </p>
    </form>
  );
}
