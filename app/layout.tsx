import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Self-hosted by Next at build time (no runtime Google request), subset to
// latin, display:swap so text paints immediately in the fallback stack.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: { default: "LAWFIC CRM", template: "%s · LAWFIC CRM" },
  description: "LAWFIC internal CRM — leads, quotations, invoices, orders and approvals.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
