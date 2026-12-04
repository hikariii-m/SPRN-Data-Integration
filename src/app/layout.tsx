import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/inter";
import { LangSwitch } from "@/components/LangSwitch";
import { NavLinks } from "@/components/NavLinks";
import { RoleSwitch } from "@/components/RoleSwitch";
import { Skyline } from "@/components/Skyline";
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
  const alertCount = (await getAlerts(t)).length; // cached: the dashboard reads the same list
  const role = await getRole();
  return (
    <html lang={t.htmlLang}>
      {/* data-role sets the accent: Slate Blue for the Officer, Deep Teal for the Housing Manager (globals.css). */}
      <body data-role={role} className="min-h-screen font-sans antialiased">
        <div className="flex min-h-screen flex-wrap md:flex-nowrap">
          {/* Below tablet width the sidebar sits above the page; from md it stays in view while the page scrolls. */}
          <aside className="flex w-full flex-col gap-5 border-b border-dusty/45 bg-white/70 px-4 py-5 backdrop-blur-xl md:sticky md:top-0 md:h-screen md:w-64 md:flex-none md:gap-7 md:overflow-y-auto md:border-b-0 md:border-r md:py-6">
            <Link href="/" className="flex items-center gap-3 px-2 text-ink no-underline">
              <span className="flex size-10 items-center justify-center rounded-xl bg-slate-blue text-[13px] font-bold tracking-wide text-white">JPN</span>
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">{t.layout.appShort}</span>
                <span className="text-xs text-muted">{t.layout.appSub}</span>
              </span>
            </Link>
            <NavLinks alertCount={alertCount} lang={lang} />
            <div className="flex flex-col gap-3 rounded-2xl border border-accent-border bg-accent-tint/80 p-4 md:mt-auto">
              <RoleSwitch role={role} lang={lang} />
              <LangSwitch lang={lang} />
              <p className="text-[11px] leading-relaxed text-muted">{t.layout.prototypeNote}</p>
            </div>
          </aside>
          <div className="relative isolate min-w-0 flex-1">
            <Skyline />
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
