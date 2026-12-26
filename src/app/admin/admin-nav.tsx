"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const links = [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/talks", label: "Schedule" },
    { href: "/admin/slots", label: "Recurring slots" },
    { href: "/admin/series", label: "Series" },
    { href: "/admin/masjids", label: "Masjids" },
    { href: "/admin/confirmations", label: "Confirmations" },
    { href: "/admin/speakers", label: "Speakers" },
    { href: "/admin/availability", label: "Availability" },
    { href: "/admin/topics", label: "Topics" },
    { href: "/admin/topic-log", label: "Topic log" },
    { href: "/admin/islamic-dates", label: "Islamic dates" },
    { href: "/admin/settings", label: "Settings" },
    ...(isAdmin ? [{ href: "/admin/organizers", label: "Organizers" }] : []),
    { href: "/", label: "View site ↗" },
  ];
  return (
    <nav data-tour="admin-nav" className="-mx-1 flex gap-1 overflow-x-auto text-sm [scrollbar-width:none]">
      {links.map((l) => {
        const active = l.href === "/admin" ? path === "/admin" : l.href !== "/" && path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cn("shrink-0 rounded-md px-2.5 py-1.5 font-medium text-muted-foreground hover:bg-muted hover:text-foreground", active && "bg-secondary text-secondary-foreground")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
