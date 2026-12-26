import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Append one audit_log row. RLS only allows insert with actor_id =
 * auth.uid(), and nobody can update or delete audit rows.
 *
 * Never throws: a failed audit write must not roll back or mask the
 * mutation it describes. Failures are logged server-side.
 *
 * IMPORTANT: plain insert, never .insert(...).select() — staff have no
 * SELECT policy on audit_log, so INSERT ... RETURNING fails RLS for them.
 */
export async function writeAudit(
  supabase: SupabaseClient,
  actorId: string,
  action: string,
  entity: string,
  entityId: string | null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  try {
    const { error } = await supabase.from("audit_log").insert({
      actor_id: actorId,
      action,
      entity,
      entity_id: entityId,
      detail,
    });
    if (error) console.error("[audit] insert failed:", error.message);
  } catch (err) {
    console.error("[audit] insert threw:", err);
  }
}
