"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/sync", label: "Sync results" },
  { href: "/manager", label: "Manager centre" },
  { href: "/audit", label: "Audit log" },
];

export function NavLinks({ alertCount }: { alertCount: number }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" || pathname.startsWith("/tenants") : pathname.startsWith(href);

  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-1 text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={isActive(l.href) ? "page" : undefined}
          className={`rounded-md px-3 py-2 no-underline ${
            isActive(l.href) ? "bg-navy-2 text-white" : "text-navy-muted hover:text-white"
          }`}
        >
          {l.label}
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
