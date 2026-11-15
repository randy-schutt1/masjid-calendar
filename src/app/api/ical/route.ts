import { getEvents, getMasjid, getObservances, getSpeaker, publicClient } from "@/lib/data";
import { buildCalendar } from "@/lib/ical";
import { isUuid } from "@/lib/params";
import { addDays, todayInZone } from "@/lib/time";

// Subscribable calendar feed. Private: ?token=<feed token> (each organizer and
// speaker has their own, from /subscribe) is required; the database only
// answers while that person still has access. ?masjid=<id> / ?speaker=<id>
// narrow it; ?holidays=0 leaves out Islamic dates; ?only=holidays gives just those.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!/^[0-9a-f]{64}$/.test(token)) return forbidden();
  const db = publicClient(token);
  const { data: allowed } = await db.rpc("can_view");
  if (!allowed) return forbidden();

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
    only === "holidays" ? Promise.resolve([]) : getEvents({ from, to, masjid, speaker, includeCancelled: true }, db),
    withHolidays ? getObservances(from, to, db) : Promise.resolve([]),
    masjid ? getMasjid(masjid, db) : Promise.resolve(null),
    speaker ? getSpeaker(speaker, db) : Promise.resolve(null),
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
      // Cached per link (the token is in the URL) for a few minutes at most,
      // so a removed person's link stops within ~5 minutes.
      "Cache-Control": "private, max-age=300",
    },
  });
}

function forbidden() {
  return new Response("This calendar link is not valid. Get your own link from the calendar's Subscribe page after signing in.", {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
