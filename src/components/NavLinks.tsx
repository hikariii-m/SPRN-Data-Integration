"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { dict, type Lang } from "@/i18n";

const LINKS = [
  { href: "/", key: "dashboard" },
  { href: "/sync", key: "sync" },
  { href: "/manager", key: "manager" },
  { href: "/audit", key: "audit" },
] as const;

export function NavLinks({ alertCount, lang }: { alertCount: number; lang: Lang }) {
  const t = dict(lang);
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" || pathname.startsWith("/tenants") : pathname.startsWith(href);

  return (
    <nav aria-label={t.layout.navLabel} className="flex flex-wrap items-center gap-1 text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={isActive(l.href) ? "page" : undefined}
          className={`rounded-md px-3 py-2 no-underline ${
            isActive(l.href) ? "bg-navy-2 text-white" : "text-navy-muted hover:text-white"
          }`}
        >
          {t.layout.nav[l.key]}
          {l.href === "/manager" && alertCount > 0 && (
            <span className="ml-2 rounded-full bg-[#e11d48] px-1.5 py-0.5 text-[11px] font-semibold text-white">
              {alertCount}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
