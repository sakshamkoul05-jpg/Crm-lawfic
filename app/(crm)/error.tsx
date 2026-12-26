"use client";

export default function CrmError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mx-auto max-w-[520px] px-6 py-10 text-center mt-10">
      <p className="font-semibold text-[16px]">Something went wrong loading this section</p>
      <p className="muted text-[13px] mt-2">
        Your data is safe — this is a display error. Try again, and if it keeps happening,
        share the reference below with whoever maintains the CRM.
      </p>
      {error.digest ? <p className="mono muted mt-3">Ref: {error.digest}</p> : null}
      <button type="button" className="btn mt-5" onClick={reset}>Try again</button>
    </div>
  );
}
