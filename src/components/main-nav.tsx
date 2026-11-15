"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Upcoming" },
  { href: "/calendar", label: "Calendar" },
  { href: "/masjids", label: "Masjids" },
  { href: "/speakers", label: "Speakers" },
  { href: "/series", label: "Series" },
  { href: "/holidays", label: "Islamic dates" },
];

export function MainNav() {
  const path = usePathname();
  if (path.startsWith("/admin")) return null;
  return (
    <nav data-tour="main-nav" className="-mx-1 flex gap-1 overflow-x-auto pb-1 text-sm [scrollbar-width:none]">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cn(
              "shrink-0 rounded-t-md px-3 py-2 font-medium text-primary-foreground/80 transition-colors hover:text-primary-foreground",
              active && "bg-background text-primary hover:text-primary",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
