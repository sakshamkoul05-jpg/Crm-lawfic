/** Small presentation helpers shared by server + client components. */

export const titleCase = (s: string) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return (
    d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) +
    ", " +
    d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
  );
}

/** Rupees string for money inputs, from integer paise. */
export const rupeesInput = (paise: number) => (paise ? String(paise / 100) : "");

/** Human time-left / overdue label for a deadline. */
export function timeLeft(deadline: string | null, now: number): { label: string; tone: "ok" | "warn" | "bad" | "plain" } {
  if (!deadline) return { label: "No deadline", tone: "plain" };
  const diff = new Date(deadline).getTime() - now;
  const abs = Math.abs(diff);
  const mins = Math.floor(abs / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  const span =
    days >= 1 ? `${days}d ${hrs % 24}h` : hrs >= 1 ? `${hrs}h ${mins % 60}m` : mins >= 1 ? `${mins}m ${Math.floor((abs % 60000) / 1000)}s` : `${Math.floor(abs / 1000)}s`;
  if (diff < 0) return { label: `${span} overdue`, tone: "bad" };
  if (diff < 24 * 3600_000) return { label: `${span} left`, tone: "warn" };
  return { label: `${span} left`, tone: "ok" };
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
