import { headers } from "next/headers";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { getSession, getSpeakerSession } from "@/lib/auth";
import { signOut } from "@/app/admin/actions";

/**
 * Shows the page only to invited organizers and speakers. Signed-out visitors
 * never get here (src/proxy.ts sends them to sign in), except on /login itself.
 * The database enforces the same rule, so this is about a helpful message.
 */
export async function ViewerGate({ children }: { children: React.ReactNode }) {
  await connection(); // per-request: reading the session reads the clock
  // A private link (/reply, /register) works whoever is signed in (set only by src/proxy.ts).
  if ((await headers()).get("x-reply-page")) return children;
  const { email, organizer } = await getSession();
  if (!email || organizer || (await getSpeakerSession()).speaker) return children;
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center sm:mt-12">
      <h1 className="font-heading text-2xl font-semibold">This calendar is private</h1>
      <p className="mt-2 text-muted-foreground">
        You’re signed in as <strong className="text-foreground">{email}</strong>, but this address hasn’t been added by the organizers. Ask them to invite you as an organizer, or to put this email on your speaker profile, then reload this page.
      </p>
      <form action={signOut} className="mt-4">
        <button className={buttonVariants({ variant: "outline" })}>Sign out</button>
      </form>
    </div>
  );
}
