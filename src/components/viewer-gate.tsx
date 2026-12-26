import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { getSession, viewerRole } from "@/lib/auth";
import { REGISTER_PAGE } from "@/lib/register-page";
import { signOut } from "@/app/admin/actions";
import { JoinForm } from "./join-form";

const LEADER_PAGES = ["/my-masjid", "/guide", "/login"];

/**
 * Shows the page only to people with a role. Someone new gives their name first
 * and is let in as a speaker (join_calendar()), unless organizers turned that off. Organizers and speakers may open every
 * page; a masjid's people have their own and the guide. Signed-out visitors
 * never get here (src/proxy.ts sends them to sign in), except on /login and /register.
 * The database enforces the same rule, so this is about a helpful message.
 */
export async function ViewerGate({ children }: { children: React.ReactNode }) {
  await connection(); // per-request: reading the session reads the clock
  const path = (await headers()).get("x-path") ?? ""; // set only by src/proxy.ts
  // A speaker's private link works whoever is signed in.
  if (REGISTER_PAGE.test(path)) return children;
  const [{ supabase, email, fullName }, role] = await Promise.all([getSession(), viewerRole()]);
  if (role === "leader" && !LEADER_PAGES.includes(path)) redirect("/my-masjid");
  if (!email || role) return children;
  const { data: state } = await supabase.rpc("my_join_state");
  if (state === "open") {
    return (
      <div className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center sm:mt-12">
        <h1 className="font-heading text-2xl font-semibold">Welcome</h1>
        <p className="mt-2 text-muted-foreground">Tell us your name, and you’re in. Speakers and admins will see it.</p>
        <JoinForm name={fullName} />
        <p className="mt-5 text-sm text-muted-foreground">
          Signed in as {email}. Already on the calendar as a speaker? The admins will link your talks to you.
        </p>
        <form action={signOut} className="mt-2"><button className="text-sm text-primary hover:underline">Use another address</button></form>
      </div>
    );
  }
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center sm:mt-12">
      <h1 className="font-heading text-2xl font-semibold">This calendar is private</h1>
      <p className="mt-2 text-muted-foreground">
        You’re signed in as <strong className="text-foreground">{email}</strong>, {state === "paused" ? "but the admins have turned off access for this address. Please ask them." : "but this address hasn’t been added by the admins. Ask them to add this email for you, then reload this page."}
      </p>
      <form action={signOut} className="mt-4">
        <button className={buttonVariants({ variant: "outline" })}>Sign out</button>
      </form>
    </div>
  );
}
