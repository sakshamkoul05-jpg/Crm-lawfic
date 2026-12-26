import { Shell } from "@/components/shell";
import { requireProfile } from "@/lib/auth";
import { visibleSections } from "@/lib/permissions";
import { listPaletteRecords } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const sections = visibleSections(profile);

  // Recent records for the ⌘K palette — tiny column-limited query
  // (RLS-filtered); full lists load only on their own pages.
  const records = await listPaletteRecords(sections);

  return (
    <Shell
      profile={{ full_name: profile.full_name, email: profile.email, role: profile.role }}
      sections={sections}
      records={records}
    >
      {children}
    </Shell>
  );
}
