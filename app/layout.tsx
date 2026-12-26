import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LAWFIC CRM", template: "%s · LAWFIC CRM" },
  description: "LAWFIC internal CRM — leads, quotations, invoices, orders and approvals.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
