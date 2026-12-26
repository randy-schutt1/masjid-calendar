import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { SettingsForm, type Settings } from "./settings-form";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" subtitle="Emails, topics, Islamic dates, and who can organize." />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Load />
      </Suspense>
    </div>
  );
}

const LISTS = [
  { href: "/admin/topics", title: "Topics", body: "What speakers can choose from" },
  { href: "/admin/series", title: "Series", body: "Talks that belong together" },
  { href: "/admin/topic-log", title: "Topic log", body: "What was covered where, and any repeats" },
  { href: "/admin/islamic-dates", title: "Islamic dates", body: "Move a date once the moon is sighted" },
];

async function Load() {
  await connection();
  const { supabase, organizer } = await getSession();
  const { data } = await supabase.from("settings").select("tell_speakers, tell_speakers_days, tell_leaders, tell_leaders_days").maybeSingle();
  const lists = organizer?.role === "admin" ? [...LISTS, { href: "/admin/organizers", title: "Organizers", body: "Who can run the schedule" }] : LISTS;
  return (
    <div className="space-y-8">
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {lists.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/60">
              <span><span className="block font-medium">{l.title}</span><span className="block text-sm text-muted-foreground">{l.body}</span></span>
              <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Emails about open dates</h2>
        {data ? <SettingsForm settings={data as Settings} /> : <p className="text-muted-foreground">These settings aren’t available yet.</p>}
      </section>
      <p className="text-sm text-muted-foreground">Everyone uses the same app link. <Link href="/subscribe" className="text-primary underline underline-offset-3">Add the schedule to your own calendar</Link></p>
    </div>
  );
}
