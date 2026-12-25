import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { emailReady, siteOrigin } from "@/lib/notify/send";
import { ContactRow, type Person } from "./contact-row";

export const metadata = { title: "Confirmations" };

export default function ConfirmationsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Confirmations" subtitle="Who hears about bookings at each masjid, and who says yes. A new booking stays on hold until one of them confirms." />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Contacts />
      </Suspense>
    </div>
  );
}

async function Contacts() {
  await connection();
  const { supabase } = await getSession();
  const { data, error } = await supabase
    .from("masjids")
    .select("id, name, color, contact_name, contact_phone, link:masjid_links(token), people:masjid_people(id, name, email, confirms)")
    .eq("active", true)
    .order("name")
    .order("name", { referencedTable: "masjid_people" });
  if (error) throw new Error(`Could not load the masjids: ${error.message}`);
  const masjids = data as unknown as { id: string; name: string; color: string; contact_name: string | null; contact_phone: string | null; link: { token: string } | null; people: Person[] }[];
  return (
    <div className="space-y-4">
      {!emailReady() && (
        <p className="rounded-lg bg-gold-soft px-3 py-2 text-sm text-accent-foreground">
          Emails aren’t set up yet, so nothing is sent. Until then, copy each masjid’s link and text it to their contact.
        </p>
      )}
      <ul className="divide-y rounded-xl border bg-card">
        {masjids.map((m) => (
          <ContactRow
            key={m.id}
            id={m.id}
            name={m.name}
            color={m.color}
            contact={[m.contact_name, m.contact_phone].filter(Boolean).join(" · ")}
            people={m.people}
            url={m.link ? `${siteOrigin()}/reply/${m.link.token}` : null}
          />
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">Admins and the speaker always get the news too. A masjid with nobody listed sends it to every organizer.</p>
      <p className="text-sm text-muted-foreground">Once a talk is confirmed, its speaker and the masjid’s people get a calendar invitation, and an email the day before and an hour before.</p>
      <p className="text-sm text-muted-foreground">Anyone with a masjid’s link can answer for it. If one reaches the wrong person, make a new link.</p>
    </div>
  );
}
