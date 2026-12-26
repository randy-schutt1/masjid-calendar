import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { getSession, viewerRole } from "@/lib/auth";
import { REGISTER_PAGE } from "@/lib/register-page";
import { signOut } from "@/app/admin/actions";

const LEADER_PAGES = ["/my-masjid", "/guide", "/login"];

/**
 * Shows the page only to invited people. Organizers and speakers may open every
 * page; a masjid's people have their own and the guide. Signed-out visitors
 * never get here (src/proxy.ts sends them to sign in), except on /login and /register.
 * The database enforces the same rule, so this is about a helpful message.
 */
export async function ViewerGate({ children }: { children: React.ReactNode }) {
  await connection(); // per-request: reading the session reads the clock
  const path = (await headers()).get("x-path") ?? ""; // set only by src/proxy.ts
  // A speaker's private link works whoever is signed in.
  if (REGISTER_PAGE.test(path)) return children;
  const [{ email }, role] = await Promise.all([getSession(), viewerRole()]);
  if (role === "leader" && !LEADER_PAGES.includes(path)) redirect("/my-masjid");
  if (!email || role) return children;
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center sm:mt-12">
      <h1 className="font-heading text-2xl font-semibold">This calendar is private</h1>
      <p className="mt-2 text-muted-foreground">
        You’re signed in as <strong className="text-foreground">{email}</strong>, but this address hasn’t been added by the organizers. Ask them to add this email for you, then reload this page.
      </p>
      <form action={signOut} className="mt-4">
        <button className={buttonVariants({ variant: "outline" })}>Sign out</button>
      </form>
    </div>
  );
}
