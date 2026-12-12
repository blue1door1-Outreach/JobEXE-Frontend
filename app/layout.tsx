import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "JobEXE - discover, score, draft. You apply.",
  description:
    "A zero-cost job pipeline that discovers postings, filters noise, scores fit and drafts applications. Sending stays manual."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
