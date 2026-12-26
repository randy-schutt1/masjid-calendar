import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getMyMasjids, getSession, getSpeakerSession } from "@/lib/auth";
import { signOut } from "./actions";
import { AdminNav } from "./admin-nav";

// Signed-in, per-request pages: opt out of Next's instant-navigation
// validation. In 16.4 dev, replaying that validation's warning crashed
// hydration of the schedule board ("reading 'apply'" in resolveErrorDev).
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Guard>{children}</Guard>
      </Suspense>
    </div>
  );
}

async function Guard({ children }: { children: React.ReactNode }) {
  await connection();
  const { organizer, email } = await getSession();
  if (!email) {
    return (
      <p>
        Please <Link href="/login?next=/admin" className="text-primary underline">sign in</Link>.
      </p>
    );
  }
  if (!organizer) {
    // Speakers sign in through the same page; point them to their own.
    if ((await getSpeakerSession()).speaker) {
      return (
        <div className="mx-auto max-w-md rounded-2xl border bg-card p-6 text-center">
          <h1 className="font-heading text-2xl font-semibold">You’re signed in as a speaker</h1>
          <p className="mt-2 text-muted-foreground">These pages are for organizers. Your availability and talks are on your own page.</p>
          <Link href="/me" className={buttonVariants({ className: "mt-4" })}>Go to my page</Link>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-md rounded-2xl border bg-card p-6 text-center">
        <h1 className="font-heading text-2xl font-semibold">Not an organizer yet</h1>
        <p className="mt-2 text-muted-foreground">
          You’re signed in as <strong className="text-foreground">{email}</strong>, but this address hasn’t been invited. Ask an admin to add you.
        </p>
        <form action={signOut} className="mt-4">
          <button className={buttonVariants({ variant: "outline" })}>Sign out</button>
        </form>
      </div>
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <AdminNav />
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span className="hidden text-xs lg:inline">{email}</span>
          {(await getMyMasjids()).length > 0 && <Link href="/my-masjid" className="text-primary hover:underline">Your masjid</Link>}
          <Link href="/" className="text-primary hover:underline">Shared view</Link>
          <form action={signOut}>
            <button className="text-primary hover:underline">Sign out</button>
          </form>
        </div>
      </div>
      {children}
    </>
  );
}
