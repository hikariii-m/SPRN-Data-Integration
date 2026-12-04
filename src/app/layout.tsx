import type { Metadata } from "next";
import Link from "next/link";
import { LangSwitch } from "@/components/LangSwitch";
import { NavLinks } from "@/components/NavLinks";
import { RoleSwitch } from "@/components/RoleSwitch";
import { PILOT_SITE } from "@/data/seed";
import { dict } from "@/i18n";
import { getAlerts } from "@/lib/records";
import { getLang, getRole } from "@/lib/session";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = dict(await getLang());
  // A prototype on synthetic data: keep it out of search engines.
  return { title: t.layout.title, description: t.layout.description, robots: { index: false, follow: false } };
}

// Every page reads the database at request time, never at build time (CI and
// production builds run without migrated tables).
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const t = dict(lang);
  const alertCount = (await getAlerts()).length; // only the count is used
  const role = await getRole();
  return (
    <html lang={t.htmlLang}>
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
          {t.layout.banner}
        </div>
        <header className="bg-navy text-white">
          <div className="mx-auto flex min-h-16 max-w-[1360px] flex-wrap items-center gap-4 px-4 py-2 sm:px-8">
            <Link href="/" className="flex flex-1 basis-72 items-center gap-3 text-white no-underline">
              <span className="flex size-8 items-center justify-center rounded-md bg-teal text-[13px] font-semibold">JPN</span>
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">{t.layout.appName}</span>
                <span className="text-xs text-navy-muted">{t.layout.siteSubtitle(PILOT_SITE)}</span>
              </span>
            </Link>
            <NavLinks alertCount={alertCount} lang={lang} />
            <RoleSwitch role={role} lang={lang} />
            <LangSwitch lang={lang} />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
