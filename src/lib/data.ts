// Read queries. The calendar is private: by default they run as the signed-in
// visitor (RLS lets only organizers and linked speakers read). The calendar
// feed passes its own client carrying a private feed token.

import "server-only";
import { createClient as createSupabase } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";
import { DB_SCHEMA } from "./supabase/schema";
import { observancesBetween, type Observance, type ObservanceAdjustment } from "./hijri";
import type { Place } from "./maghrib";
import type { RecurringSlot } from "./recurrence";
import { addDays, type IsoDate, zonedToUtc } from "./time";

/** A client with no session; with a feed token it reads as that token's owner. */
export function publicClient(feedToken?: string) {
  return createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
    global: feedToken ? { headers: { "x-feed-token": feedToken } } : undefined,
  });
}

/** The given client, or one acting as the signed-in visitor. */
async function viewer(client?: Client): Promise<Client> {
  return client ?? ((await createClient()) as unknown as Client);
}

export type Masjid = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  contact_name: string | null;
  contact_phone: string | null;
  website: string | null;
  notes: string | null;
  color: string;
  active: boolean;
};

export type Speaker = {
  id: string;
  full_name: string;
  title: string | null;
  bio: string | null;
  languages: string[];
  photo_url: string | null;
  active: boolean;
  phone?: string | null;
  email?: string | null;
};

export type Topic = { id: string; title: string; category: string | null; description: string | null };

export type Series = {
  id: string;
  title: string;
  description: string | null;
  speaker_id: string | null;
  masjid_id: string | null;
  topic_id: string | null;
};

export type EventKind = "khutbah" | "halaqa" | "lecture" | "class" | "special";
/** held: waiting for the masjid to confirm the date. */
export type EventStatus = "draft" | "held" | "confirmed" | "cancelled";

export type TalkEvent = {
  id: string;
  masjid_id: string;
  speaker_id: string | null;
  topic_id: string | null;
  series_id: string | null;
  slot_id: string | null;
  slot_date: string | null;
  /** Minutes after Maghrib begins; starts_at is that date's real time. */
  after_maghrib?: number | null;
  title: string;
  kind: EventKind;
  language: string | null;
  starts_at: string;
  ends_at: string;
  status: EventStatus;
  notes: string | null;
  /** Someone the masjid booked itself, with no speaker profile here. */
  outside_speaker?: string | null;
  /** The speech stored for this talk (readable only if shared, or yours). */
  speech_id?: string | null;
  /** When the speaker said "I'll be there" to this date. */
  speaker_confirmed_at?: string | null;
  masjid: Pick<Masjid, "id" | "name" | "color" | "city" | "address"> | null;
  speaker: Pick<Speaker, "id" | "full_name" | "title"> | null;
  topic: Pick<Topic, "id" | "title" | "category"> | null;
  series: Pick<Series, "id" | "title"> | null;
};

export const KINDS: { value: EventKind; label: string }[] = [
  { value: "khutbah", label: "Khutbah" },
  { value: "halaqa", label: "Halaqa" },
  { value: "lecture", label: "Lecture" },
  { value: "class", label: "Class" },
  { value: "special", label: "Special event" },
];

const EVENT_SELECT =
  "*, masjid:masjids(id,name,color,city,address), speaker:speakers_public(id,full_name,title), topic:topics(id,title,category), series:series(id,title)";

export type EventFilter = {
  from: IsoDate;
  to: IsoDate; // inclusive
  masjid?: string;
  speaker?: string;
  topic?: string;
  series?: string;
  kind?: string;
  includeCancelled?: boolean;
  includeDrafts?: boolean;
};

type Client = ReturnType<typeof publicClient>;

export async function getEvents(filter: EventFilter, client?: Client): Promise<TalkEvent[]> {
  let q = (await viewer(client))
    .from("events")
    .select(EVENT_SELECT)
    .gte("starts_at", zonedToUtc(filter.from, "00:00").toISOString())
    .lt("starts_at", zonedToUtc(addDays(filter.to, 1), "00:00").toISOString())
    .order("starts_at");
  if (filter.masjid) q = q.eq("masjid_id", filter.masjid);
  if (filter.speaker) q = q.eq("speaker_id", filter.speaker);
  if (filter.topic) q = q.eq("topic_id", filter.topic);
  if (filter.series) q = q.eq("series_id", filter.series);
  if (filter.kind) q = q.eq("kind", filter.kind);
  const hidden = [!filter.includeCancelled && "cancelled", !filter.includeDrafts && "draft"].filter(Boolean) as string[];
  if (hidden.length) q = q.not("status", "in", `(${hidden.join(",")})`);
  const { data, error } = await q;
  if (error) throw new Error(`Could not load talks: ${error.message}`);
  return (data ?? []) as TalkEvent[];
}

export async function getEvent(id: string, client?: Client): Promise<TalkEvent | null> {
  const { data } = await (await viewer(client)).from("events").select(EVENT_SELECT).eq("id", id).maybeSingle();
  return (data as TalkEvent) ?? null;
}

export async function getMasjids(client?: Client, { includeInactive = false } = {}): Promise<Masjid[]> {
  let q = (await viewer(client)).from("masjids").select("*").order("name");
  if (!includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as Masjid[];
}

export async function getMasjid(id: string, client?: Client): Promise<Masjid | null> {
  const { data } = await (await viewer(client)).from("masjids").select("*").eq("id", id).maybeSingle();
  return data as Masjid | null;
}

export async function getSpeakers({ includeInactive = false } = {}, client?: Client): Promise<Speaker[]> {
  let q = (await viewer(client)).from("speakers_public").select("*").order("full_name");
  if (!includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as Speaker[];
}

export async function getSpeaker(id: string, client?: Client): Promise<Speaker | null> {
  const { data } = await (await viewer(client)).from("speakers_public").select("*").eq("id", id).maybeSingle();
  return data as Speaker | null;
}

export async function getTopics(client?: Client): Promise<Topic[]> {
  const { data, error } = await (await viewer(client)).from("topics").select("*").order("title");
  if (error) throw new Error(error.message);
  return data as Topic[];
}

export async function getSeriesList(client?: Client) {
  const { data, error } = await (await viewer(client))
    .from("series")
    .select("*, speaker:speakers_public(id,full_name,title), masjid:masjids(id,name,color)")
    .order("title");
  if (error) throw new Error(error.message);
  return data as (Series & { speaker: TalkEvent["speaker"]; masjid: Pick<Masjid, "id" | "name" | "color"> | null })[];
}

export async function getSeries(id: string, client?: Client) {
  const { data } = await (await viewer(client))
    .from("series")
    .select("*, speaker:speakers_public(id,full_name,title), masjid:masjids(id,name,color), topic:topics(id,title,category)")
    .eq("id", id)
    .maybeSingle();
  return data as
    | (Series & { speaker: TalkEvent["speaker"]; masjid: Pick<Masjid, "id" | "name" | "color"> | null; topic: TalkEvent["topic"] })
    | null;
}

export async function getSeriesEvents(id: string, client?: Client): Promise<TalkEvent[]> {
  const { data } = await (await viewer(client)).from("events").select(EVENT_SELECT).eq("series_id", id).neq("status", "draft").order("starts_at");
  return (data ?? []) as TalkEvent[];
}

export async function getSlots(client?: Client): Promise<(RecurringSlot & { masjid: (Masjid & Place) | null })[]> {
  const { data, error } = await (await viewer(client)).from("recurring_slots").select("*, masjid:masjids(*)").order("weekday").order("start_time");
  if (error) throw new Error(error.message);
  return data as (RecurringSlot & { masjid: (Masjid & Place) | null })[];
}

/** Any linked event reserves its occurrence, including drafts and cancellations. */
export async function getSlotReservations(from: IsoDate, to: IsoDate) {
  const { data, error } = await (await viewer())
    .from("events")
    .select("slot_id, slot_date")
    .not("slot_id", "is", null)
    .gte("slot_date", from)
    .lte("slot_date", to);
  if (error) throw new Error(`Could not load slot reservations: ${error.message}`);
  return data ?? [];
}

export async function getObservanceData(client?: Client) {
  const [{ data: observances }, { data: adjustments }] = await Promise.all([
    (await viewer(client)).from("islamic_observances").select("*").order("sort_order"),
    (await viewer(client)).from("observance_adjustments").select("*"),
  ]);
  return { observances: (observances ?? []) as Observance[], adjustments: (adjustments ?? []) as ObservanceAdjustment[] };
}

export async function getObservances(from: IsoDate, to: IsoDate, client?: Client) {
  const { observances, adjustments } = await getObservanceData(await viewer(client));
  return observancesBetween(from, to, observances, adjustments);
}
