import { getEvents, getMasjid, getObservances, getSpeaker } from "@/lib/data";
import { buildCalendar } from "@/lib/ical";
import { isUuid } from "@/lib/params";
import { addDays, todayInZone } from "@/lib/time";

// Subscribable calendar feed. ?masjid=<id> / ?speaker=<id> narrow it;
// ?holidays=0 leaves out Islamic dates; ?only=holidays gives just those.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const masjidId = url.searchParams.get("masjid");
  const speakerId = url.searchParams.get("speaker");
  const only = url.searchParams.get("only");
  const masjid = masjidId && isUuid(masjidId) ? masjidId : undefined;
  const speaker = speakerId && isUuid(speakerId) ? speakerId : undefined;
  const withHolidays = url.searchParams.get("holidays") !== "0";

  const today = todayInZone();
  const from = addDays(today, -30);
  const to = addDays(today, 365);
  const [events, occurrences, m, s] = await Promise.all([
    only === "holidays" ? Promise.resolve([]) : getEvents({ from, to, masjid, speaker, includeCancelled: true }),
    withHolidays ? getObservances(from, to) : Promise.resolve([]),
    masjid ? getMasjid(masjid) : Promise.resolve(null),
    speaker ? getSpeaker(speaker) : Promise.resolve(null),
  ]);

  const site = process.env.NEXT_PUBLIC_SITE_NAME || "Masjid Calendar";
  const name = only === "holidays" ? `${site} — Islamic dates` : [site, m?.name, s?.full_name].filter(Boolean).join(" — ");
  const host = url.host;
  const ics = buildCalendar(
    name,
    events.map((e) => ({
      uid: `${e.id}@${host}`,
      start: new Date(e.starts_at),
      end: new Date(e.ends_at),
      summary: e.speaker ? `${e.title} — ${e.speaker.full_name}` : e.title,
      location: [e.masjid?.name, e.masjid?.address, e.masjid?.city].filter(Boolean).join(", "),
      description: [e.topic?.title, e.series && `Part of ${e.series.title}`, e.notes, `${url.origin}/talks/${e.id}`].filter(Boolean).join("\n"),
      cancelled: e.status === "cancelled",
    })),
    occurrences.map((o) => ({
      uid: `${o.key}-${o.hijri.y}@${host}`,
      start: o.start,
      end: o.end,
      summary: o.confirmed ? o.name : `${o.name} (expected)`,
      description: o.description ?? undefined,
    })),
  );

  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="masjid-calendar.ics"`,
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
