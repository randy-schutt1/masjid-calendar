import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getMyMasjids, viewerRole } from "@/lib/auth";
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

const pill = "shrink-0 rounded-full border border-primary-foreground/30 px-3 py-1 text-xs font-medium hover:bg-primary-foreground/10";

async function AccountLinks() {
  await connection();
  const role = await viewerRole();
  return (
    <div data-tour="help" className="flex shrink-0 gap-2">
      {role && (
        <Link href="/guide" className={pill}>
          Guide
        </Link>
      )}
      {role && (
        <Link href={role === "speaker" ? "/me" : role === "leader" ? "/my-masjid" : "/admin"} className={pill}>
          {role === "organizer" ? "Admin view" : "My account"}
        </Link>
      )}
    </div>
  );
}

async function Nav() {
  await connection();
  const [role, masjids] = await Promise.all([viewerRole(), getMyMasjids()]);
  return <MainNav role={role} masjid={masjids.length > 0} />;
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
            {/* The fallbacks below reserve the streamed parts' real height, so the page does not jump when they arrive. */}
            <Suspense fallback={<p className="h-8 text-xs sm:h-5 sm:text-sm">&nbsp;</p>}>
              <TodayLine />
            </Suspense>
          </div>
          <Suspense
            fallback={
              <div className="flex shrink-0 gap-2">
                <span className={`${pill} invisible`} aria-hidden="true">
                  Guide
                </span>
                <span className={`${pill} invisible`} aria-hidden="true">
                  Admin view
                </span>
              </div>
            }
          >
            <AccountLinks />
          </Suspense>
        </div>
        <Suspense fallback={<div className="h-10" />}>
          <Nav />
        </Suspense>
      </div>
    </header>
  );
}

/** Not for a masjid's people: they get calendar invitations by email. */
async function SubscribeLink() {
  await connection();
  if ((await viewerRole()) === "leader") return null;
  return (
    <>
      {" · "}
      <Link href="/subscribe" data-tour="subscribe" className="underline underline-offset-2">
        Add to your calendar
      </Link>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border/70 py-6 text-center text-xs text-muted-foreground">
      <p>
        Islamic dates follow the Umm al-Qura calendar and are confirmed by moon sighting. <Suspense>
          <SubscribeLink />
        </Suspense>
      </p>
    </footer>
  );
}
