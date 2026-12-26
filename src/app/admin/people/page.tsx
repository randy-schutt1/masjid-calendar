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
import { likelySame } from "@/lib/same-person";
import { personName } from "@/lib/schedule";
import { GiveBack, InviteForm, MasjidPart, Newcomer, OpenSignIn, RoleSwitch, TakeAway } from "./forms";

export const metadata = { title: "People" };

export default function PeoplePage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="People"
        subtitle="Everyone uses the same link and signs in with their email. To change what someone can do, pick it in the menu under their name."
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
  const [organizers, invites, speakers, people, masjids, settings] = await Promise.all([
    supabase.from("organizers").select("email, role, display_name"),
    supabase.from("organizer_invites").select("email, role"),
    supabase.from("speakers").select("*").order("full_name"),
    supabase.from("masjid_people").select("*, masjid:masjids(id, name)").order("name"),
    getMasjids(supabase),
    supabase.from("settings").select("*").maybeSingle(),
  ]);
  const error = organizers.error ?? invites.error ?? speakers.error ?? people.error;
  if (error) throw new Error(`Could not load the people: ${error.message}`);
  const profiles = speakers.data as { id: string; full_name: string; title: string | null; email: string | null; user_id: string | null; active: boolean; joined_at?: string | null }[];
  const active = profiles.filter((s) => s.active);
  const newcomers = active.filter((s) => s.joined_at && s.email);
  // Whoever has no email can't have signed in yet, so a newcomer may be one of them.
  const unclaimed = active.filter((s) => !s.email?.trim() && !s.user_id);
  const paused = profiles.filter((s) => !s.active && s.email?.trim());
  const openSignIn = settings.data?.open_sign_in as boolean | undefined;
  const list = everyone({ organizers: organizers.data, invites: invites.data, speakers: active, people: people.data } as unknown as AccessRows);
  const canEmail = emailReady(), url = siteOrigin();
  const link = "text-primary underline-offset-2 hover:underline";
  return (
    <div className="space-y-8">
      {newcomers.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-heading text-xl font-semibold">New</h2>
            <p className="text-sm text-muted-foreground">They signed in by themselves and can already use the calendar as speakers. If someone was here before without an email, choose them, and their talks move over.</p>
          </div>
          <ul className="divide-y rounded-xl border border-gold bg-card">
            {newcomers.map((s) => (
              <Newcomer key={s.id} id={s.id} name={personName(s)} email={s.email!} guess={likelySame(s.full_name, unclaimed)?.id ?? null} profiles={unclaimed.map((u) => ({ id: u.id, name: personName(u) }))} />
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Who can sign in</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {list.map((p) => {
            const name = p.name || p.email;
            const appLink = <AppLink email={p.email} name={name} url={url} canEmail={canEmail} />;
            const self = p.email === organizer?.email.toLowerCase();
            const roles = [
              p.organizer && <span key="o">{p.organizer === "admin" ? "Owner" : "Admin"}</span>,
              p.speaker && <Link key="s" href={`/admin/speakers/${p.speaker.id}`} className={link}>Speaker</Link>,
              ...p.masjids.map((m) => <Link key={m.id} href={`/admin/masjids/${m.id}`} className={link}>{m.confirms ? "Confirms for" : "Gets news of"} {m.name}</Link>),
            ].filter(Boolean);
            return (
              <li key={p.email} data-person={p.email} className="space-y-2 p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 wrap-anywhere">
                    <p><span className="text-base font-medium">{name}</span>{p.name && <span className="text-muted-foreground"> {p.email}</span>}</p>
                    {roles.length > 0 && <p className="flex flex-wrap gap-x-3">{roles}</p>}
                    {!p.signedIn && <p className="text-muted-foreground">Hasn’t signed in yet</p>}
                  </div>
                  {self ? <span className="text-muted-foreground">You</span> : !p.signedIn && appLink}
                </div>
                {!self && (admin || !p.organizer) && (
                  <div className="flex max-w-md items-center gap-2">
                    {admin && <RoleSwitch email={p.email} name={name} role={p.organizer ?? (p.speaker ? "speaker" : null)} />}
                    <TakeAway email={p.email} name={name} />
                  </div>
                )}
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-primary">Their masjids</summary>
                  <div className="max-w-md space-y-2 pb-1">
                    {masjids.map((m) => {
                      const on = p.masjids.find((x) => x.id === m.id);
                      return <MasjidPart key={m.id} email={p.email} name={name} masjid={{ id: m.id, name: m.name }} part={on ? (on.confirms ? "confirms" : "news") : "none"} />;
                    })}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        {!admin && <p className="text-sm text-muted-foreground">Only an owner can change roles or remove an admin.</p>}
      </section>
      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Invite someone</h2>
        <InviteForm masjids={masjids.map((m) => ({ id: m.id, name: m.name }))} admin={admin} canEmail={canEmail} />
      </section>
      {paused.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">No access</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {paused.map((s) => (
              <li key={s.id} data-paused={s.email} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                <span className="wrap-anywhere"><span className="font-medium">{personName(s)}</span> <span className="text-muted-foreground">{s.email}</span></span>
                <GiveBack id={s.id} name={personName(s)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {openSignIn !== undefined && <OpenSignIn on={openSignIn} />}
    </div>
  );
}
