-- ============================================================================
-- 0007 — Remove legacy Classic / Modern / Minimal invoice templates
-- (28 Dec 2026, Saksham: "remove minimal modern and classic templates").
--
-- Remaining templates (7): crest (default), royal-ink, ivory-arch,
-- emerald-seal, minimal-crest, sapphire-court, champagne-monogram.
-- NOTE: Minimal Crest stays — only plain 'minimal' is removed.
--
-- Safest route chosen: existing invoices/share links stored with a legacy
-- template are migrated to 'crest' (document data untouched, only the skin
-- changes), then the check constraints accept only the 7 remaining values.
-- Before this runs the app already renders legacy values as Crest via
-- asTemplate(), so nothing crashes in the meantime. Run AFTER 0004–0006.
-- Safe to run once; re-running is a no-op.
-- ============================================================================

update public.invoices
   set template = 'crest'
 where template in ('classic', 'modern', 'minimal');

update public.invoice_share_links
   set template = 'crest'
 where template in ('classic', 'modern', 'minimal');

alter table public.invoices drop constraint if exists invoices_template_check;
alter table public.invoices
  alter column template set default 'crest';
alter table public.invoices
  add constraint invoices_template_check
  check (template in (
    'crest', 'royal-ink', 'ivory-arch', 'emerald-seal', 'minimal-crest',
    'sapphire-court', 'champagne-monogram'
  ));

alter table public.invoice_share_links drop constraint if exists invoice_share_links_template_check;
alter table public.invoice_share_links
  alter column template set default 'crest';
alter table public.invoice_share_links
  add constraint invoice_share_links_template_check
  check (template in (
    'crest', 'royal-ink', 'ivory-arch', 'emerald-seal', 'minimal-crest',
    'sapphire-court', 'champagne-monogram'
  ));
