import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { getMasjids } from "@/lib/data";
import { CopyLink } from "./copy-link";
import { ResetLink } from "./reset-link";

export const metadata = { title: "Add to your calendar" };

export default function SubscribePage() {
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Add to your calendar"
        subtitle="Subscribe once and new talks appear in Apple Calendar, Google Calendar or Outlook by themselves. These links are yours alone — they work without signing in, so don’t share them."
      />
      <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted" />}>
        <Feeds />
      </Suspense>
    </div>
  );
}

async function Feeds() {
  await connection();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3038";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const { supabase } = await getSession();
  const [{ data: token, error }, masjids] = await Promise.all([supabase.rpc("my_feed_token"), getMasjids()]);
  if (error || !token) return <p className="text-sm text-destructive">Your calendar link isn’t available: {error?.message ?? "please sign in again"}.</p>;
  const base = `${proto}://${host}/api/ical?token=${token}`;
  const feeds = [
    { label: "Everything", hint: "All talks at every masjid, plus Islamic dates", path: "" },
    { label: "Islamic dates only", hint: "Ramadan, Eids, Ashura and more", path: "&only=holidays" },
    ...masjids.map((m) => ({ label: m.name, hint: "Talks at this masjid, plus Islamic dates", path: `&masjid=${m.id}` })),
  ];
  return (
    <div className="space-y-6">
      <ul className="divide-y rounded-xl border bg-card">
        {feeds.map((f) => (
          <li key={f.label} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{f.label}</p>
              <p className="text-sm text-muted-foreground">{f.hint}</p>
            </div>
            <CopyLink url={`${base}${f.path}`} />
          </li>
        ))}
      </ul>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p><strong className="text-foreground">iPhone / Mac:</strong> tap “Subscribe”, then confirm.</p>
        <p><strong className="text-foreground">Shared a link by mistake?</strong> <ResetLink /> — your old links stop working, then subscribe again with the new ones.</p>
        <p><strong className="text-foreground">Google Calendar:</strong> copy the link, then in Google Calendar on a computer choose Other calendars → + → From URL and paste it.</p>
      </div>
    </div>
  );
}
