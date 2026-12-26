import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/admin/actions";
import { ListSkeleton } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSpeakerSession } from "@/lib/auth";

// Signed-in, per-request pages (same reason as the admin layout).
export const instant = false;

export default function MeLayout({ children }: LayoutProps<"/me">) {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <Guard>{children}</Guard>
    </Suspense>
  );
}

/** Only for people with a speaker profile. */
async function Guard({ children }: { children: React.ReactNode }) {
  await connection();
  const { email, speaker, organizer } = await getSpeakerSession();
  if (!email) {
    return <p>Please <Link href="/login?next=/me" className="text-primary underline">sign in</Link>.</p>;
  }
  if (!speaker) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border bg-card p-6 text-center">
        <h1 className="font-heading text-2xl font-semibold">No speaker profile yet</h1>
        <p className="mt-2 text-muted-foreground">
          You’re signed in as <strong className="text-foreground">{email}</strong>, but no speaker profile has this address. Ask an organizer to add it to your profile, then reload this page.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          {organizer && <Link href="/admin" className={buttonVariants({ variant: "outline" })}>Organizer dashboard</Link>}
          <form action={signOut}><button className={buttonVariants({ variant: "ghost" })}>Sign out</button></form>
        </div>
      </div>
    );
  }
  return children;
}
