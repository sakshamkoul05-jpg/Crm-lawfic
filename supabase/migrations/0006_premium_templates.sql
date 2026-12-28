-- ============================================================================
-- 0006 — Six premium invoice templates (28 Dec 2026, Saksham approved all 4
-- gallery designs + 2 new premium designs):
--   royal-ink, ivory-arch, emerald-seal, minimal-crest,
--   sapphire-court, champagne-monogram
-- alongside crest / classic / modern / minimal (10 total).
--
-- Only the template check constraints change. RLS, discount, terms and all
-- other columns are untouched (0005). Safe to run once; run AFTER 0004/0005.
-- Before this runs the app still previews every template live; saving a new
-- template choice falls back gracefully with a clear note.
-- ============================================================================

alter table public.invoices drop constraint if exists invoices_template_check;
alter table public.invoices
  add constraint invoices_template_check
  check (template in (
    'crest', 'royal-ink', 'ivory-arch', 'emerald-seal', 'minimal-crest',
    'sapphire-court', 'champagne-monogram', 'classic', 'modern', 'minimal'
  ));

alter table public.invoice_share_links drop constraint if exists invoice_share_links_template_check;
alter table public.invoice_share_links
  add constraint invoice_share_links_template_check
  check (template in (
    'crest', 'royal-ink', 'ivory-arch', 'emerald-seal', 'minimal-crest',
    'sapphire-court', 'champagne-monogram', 'classic', 'modern', 'minimal'
  ));
