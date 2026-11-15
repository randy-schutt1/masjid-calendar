import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatHijri, toHijri } from "@/lib/hijri";
import { formatDate, todayInZone } from "@/lib/time";
import { MainNav } from "./main-nav";

const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "Masjid Calendar";

async function TodayLine() {
  await connection();
  const today = todayInZone();
  return (
    <p className="text-xs text-primary-foreground/75 sm:text-sm">
      {formatDate(today, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
      <span className="mx-2 text-gold">✦</span>
      {formatHijri(toHijri(today))}
    </p>
  );
}

export function SiteHeader() {
  return (
    <header className="pattern-stars bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-4 pb-2 sm:px-6 sm:pt-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <Link href="/" className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              {siteName}
            </Link>
            <Suspense fallback={<p className="h-5 text-xs sm:text-sm">&nbsp;</p>}>
              <TodayLine />
            </Suspense>
          </div>
          <Link
            href="/admin"
            className="shrink-0 rounded-full border border-primary-foreground/30 px-3 py-1 text-xs font-medium hover:bg-primary-foreground/10"
          >
            Speakers &amp; organizers
          </Link>
        </div>
        <Suspense fallback={<div className="h-9" />}>
          <MainNav />
        </Suspense>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border/70 py-6 text-center text-xs text-muted-foreground">
      <p>
        Islamic dates follow the Umm al-Qura calendar and are confirmed by moon sighting. ·{" "}
        <Link href="/subscribe" className="underline underline-offset-2">
          Add to your calendar
        </Link>
      </p>
    </footer>
  );
}
