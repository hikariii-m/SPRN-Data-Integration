"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AuditIcon, BellIcon, DashboardIcon, SyncIcon } from "@/components/icons";
import { dict, type Lang } from "@/i18n";

const LINKS = [
  { href: "/", key: "dashboard", Icon: DashboardIcon },
  { href: "/sync", key: "sync", Icon: SyncIcon },
  { href: "/manager", key: "manager", Icon: BellIcon },
  { href: "/audit", key: "audit", Icon: AuditIcon },
] as const;

/** The sidebar menu. The active item carries a thin KPKT-red marker. */
export function NavLinks({ alertCount, lang }: { alertCount: number; lang: Lang }) {
  const t = dict(lang);
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" || pathname.startsWith("/tenants") : pathname.startsWith(href);

  return (
    <nav aria-label={t.layout.navLabel} className="flex flex-row flex-wrap gap-1 md:flex-col">
      {LINKS.map(({ href, key, Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm no-underline transition-colors ${
              active
                ? "bg-accent-tint font-semibold text-ink shadow-[inset_3px_0_0_var(--color-kpkt-line)]"
                : "text-ink-soft hover:bg-accent-tint/60"
            }`}
          >
            <Icon className={active ? "text-accent" : "text-muted"} />
            {t.layout.nav[key]}
            {href === "/manager" && alertCount > 0 && (
              <span className="ml-auto flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-white">
                {alertCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
