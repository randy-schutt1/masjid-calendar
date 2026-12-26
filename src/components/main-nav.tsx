"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ViewerRole } from "@/lib/auth";
import { cn } from "@/lib/utils";

type NavLink = { href: string; label: string };

const LINKS: NavLink[] = [
  { href: "/", label: "All talks" },
  { href: "/calendar", label: "Calendar" },
  { href: "/masjids", label: "Masjids" },
  { href: "/speakers", label: "Speakers" },
  { href: "/series", label: "Series" },
  { href: "/speeches", label: "Speeches" },
  { href: "/holidays", label: "Islamic dates" },
];

// Speakers get their own page first; people and series are a tap away from any talk.
const SPEAKER_LINKS: NavLink[] = [
  { href: "/me", label: "My talks" },
  { href: "/", label: "All talks" },
  { href: "/calendar", label: "Calendar" },
  { href: "/speeches", label: "Speeches" },
  { href: "/masjids", label: "Masjids" },
  { href: "/holidays", label: "Islamic dates" },
];

const YOUR_MASJID: NavLink = { href: "/my-masjid", label: "Your masjid" };

/** `masjid`: this person is on a masjid's list, whatever else they are. */
export function MainNav({ role, masjid }: { role: ViewerRole | null; masjid: boolean }) {
  const path = usePathname();
  // Without a role there is nothing to open yet.
  if (path.startsWith("/admin") || !role) return null;
  const links = role === "leader" ? [YOUR_MASJID] : [...(role === "speaker" ? SPEAKER_LINKS : LINKS), ...(masjid ? [YOUR_MASJID] : [])];
  return (
    <nav data-tour="main-nav" className="-mx-1 flex gap-1 overflow-x-auto pb-1 text-sm [scrollbar-width:none]">
      {links.map((l) => {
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
