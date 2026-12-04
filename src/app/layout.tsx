import type { Metadata } from "next";
import Link from "next/link";
import { NavLinks } from "@/components/NavLinks";
import { RoleSwitch } from "@/components/RoleSwitch";
import { PILOT_SITE } from "@/data/seed";
import { getAlerts } from "@/lib/records";
import { getRole } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "SPRN · Socioeconomic Integration (MVP)",
  description: "Tenancy monitoring and allocation integrity for JPN-managed PPR. Prototype with synthetic data.",
};

// Every page reads the database at request time, never at build time (CI and
// production builds run without migrated tables).
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const alertCount = (await getAlerts()).length;
  const role = await getRole();
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap"
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <div className="bg-flag-yellow-bg px-4 py-1.5 text-center text-xs text-flag-yellow-fg">
          Prototype with synthetic data only. No real tenant data or MyKAD numbers. Everything you do here is saved and audited. The role switch shows who is acting; it is not a sign-in.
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
            <RoleSwitch role={role} />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
