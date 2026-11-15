import { headers } from "next/headers";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getMasjids } from "@/lib/data";
import { CopyLink } from "./copy-link";

export const metadata = { title: "Add to your calendar" };

export default function SubscribePage() {
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Add to your calendar"
        subtitle="Subscribe once and new talks appear in Apple Calendar, Google Calendar or Outlook by themselves."
      />
      <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted" />}>
        <Feeds />
      </Suspense>
    </div>
  );
}

async function Feeds() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3038";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const base = `${proto}://${host}/api/ical`;
  const masjids = await getMasjids();
  const feeds = [
    { label: "Everything", hint: "All talks at every masjid, plus Islamic dates", path: "" },
    { label: "Islamic dates only", hint: "Ramadan, Eids, Ashura and more", path: "?only=holidays" },
    ...masjids.map((m) => ({ label: m.name, hint: "Talks at this masjid, plus Islamic dates", path: `?masjid=${m.id}` })),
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
        <p><strong className="text-foreground">Google Calendar:</strong> copy the link, then in Google Calendar on a computer choose Other calendars → + → From URL and paste it.</p>
      </div>
    </div>
  );
}
