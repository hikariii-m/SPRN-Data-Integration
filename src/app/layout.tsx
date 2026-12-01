import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import Link from "next/link";
import { NavLinks } from "@/components/NavLinks";
import { PILOT_SITE } from "@/data/seed";
import { getAlerts } from "@/lib/records";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  title: "SPRN · Socioeconomic Integration (MVP)",
  description: "Tenancy monitoring and allocation integrity for JPN-managed PPR. Prototype with synthetic data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const alertCount = getAlerts().length;
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body className="min-h-screen font-sans antialiased">
        <div className="bg-flag-yellow-bg px-4 py-1.5 text-center text-xs text-flag-yellow-fg">
          Prototype with synthetic data only. No real tenant data or MyKAD numbers. Actions are not saved.
        </div>
        <header className="bg-navy text-white">
          <div className="mx-auto flex min-h-16 max-w-[1360px] flex-wrap items-center gap-4 px-4 py-2 sm:px-8">
            <Link href="/" className="flex flex-1 basis-72 items-center gap-3 text-white no-underline">
              <span className="flex size-8 items-center justify-center rounded-md bg-teal text-[13px] font-semibold">JPN</span>
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">SPRN · Socioeconomic Integration</span>
                <span className="text-xs text-navy-muted">{PILOT_SITE} · Modeled MVP dataset</span>
              </span>
            </Link>
            <NavLinks alertCount={alertCount} />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
