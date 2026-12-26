"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/admin", label: "Schedule", also: ["/admin/talks"] },
  { href: "/admin/speakers", label: "Speakers", also: [] },
  { href: "/admin/masjids", label: "Masjids", also: ["/admin/slots"] },
  { href: "/admin/people", label: "People", also: [] },
  { href: "/admin/settings", label: "Settings", also: ["/admin/topics", "/admin/topic-log", "/admin/series", "/admin/islamic-dates"] },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Organizer" data-tour="admin-nav" className="-mx-1 flex sm:gap-1 overflow-x-auto [scrollbar-width:none]">
      {LINKS.map((l) => {
        const active = path === l.href || [l.href === "/admin" ? "" : l.href, ...l.also].some((p) => p && path.startsWith(p));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn("flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm font-medium sm:px-3 sm:text-base text-muted-foreground hover:bg-muted hover:text-foreground", active && "bg-secondary text-secondary-foreground")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
