import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppLink } from "@/components/app-link";
import { CopyButton } from "@/components/copy-button";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { getMasjids } from "@/lib/data";
import { emailReady, siteOrigin } from "@/lib/notify/send";
import { everyone, type AccessRows } from "@/lib/people";
import { InviteForm, RevokeButton, RoleSwitch } from "./forms";

export const metadata = { title: "People" };

export default function PeoplePage() {
  return (
    <div className="max-w-3xl">
      <p className="mb-2"><Link href="/admin/settings" className="text-primary hover:underline">← Settings</Link></p>
      <PageHeader
        title="People"
        subtitle="Everyone uses the same link and signs in with their email. What they see depends on what they are here."
        actions={<CopyButton text={siteOrigin()} label="Copy the app link" className="h-10 px-4 text-sm" />}
      />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  await connection();
  const { supabase, organizer } = await getSession();
  const admin = organizer?.role === "admin";
  const [organizers, invites, speakers, people, masjids] = await Promise.all([
    supabase.from("organizers").select("email, role, display_name"),
    supabase.from("organizer_invites").select("email, role"),
    supabase.from("speakers").select("id, full_name, title, email, user_id").eq("active", true),
    supabase.from("masjid_people").select("*, masjid:masjids(id, name)").order("name"),
    getMasjids(supabase),
  ]);
  const error = organizers.error ?? invites.error ?? speakers.error ?? people.error;
  if (error) throw new Error(`Could not load the people: ${error.message}`);
  const list = everyone({ organizers: organizers.data, invites: invites.data, speakers: speakers.data, people: people.data } as unknown as AccessRows);
  const canEmail = emailReady(), url = siteOrigin();
  const link = "text-primary underline-offset-2 hover:underline";
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Invite someone</h2>
        <InviteForm masjids={masjids.map((m) => ({ id: m.id, name: m.name }))} admin={admin} canEmail={canEmail} />
      </section>
      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Who can sign in</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {list.map((p) => {
            const self = p.email === organizer?.email.toLowerCase();
            const roles = [
              p.organizer && <span key="o">{p.organizer === "admin" ? "Admin" : "Organizer"}</span>,
              p.speaker && <Link key="s" href={`/admin/speakers/${p.speaker.id}`} className={link}>Speaker</Link>,
              ...p.masjids.map((m) => <Link key={m.id} href={`/admin/masjids/${m.id}`} className={link}>{m.confirms ? "Confirms for" : "Gets news of"} {m.name}</Link>),
            ].filter(Boolean);
            return (
              <li key={p.email} data-person={p.email} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <p><span className="font-medium">{p.name || p.email}</span>{p.name && <span className="text-muted-foreground"> {p.email}</span>}</p>
                  <p className="flex flex-wrap gap-x-3">{roles}</p>
                  {!p.signedIn && <p className="text-muted-foreground">Hasn’t signed in yet</p>}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {self ? <span className="text-muted-foreground">You</span> : <AppLink email={p.email} name={p.name || p.email} url={url} canEmail={canEmail} />}
                  {admin && p.organizer && !self && (
                    <>
                      <RoleSwitch email={p.email} role={p.organizer} />
                      <RevokeButton email={p.email} />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">To take someone off, change them on their speaker or masjid page. {admin ? "Admins can also invite and remove organizers here." : "Only admins can invite and remove organizers."}</p>
      </section>
    </div>
  );
}
