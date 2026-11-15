"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSpeakerSession } from "@/lib/auth";
import { loadTopicTalks, type RepeatNote } from "@/lib/topic-data";
import { repeatsFor } from "@/lib/topics";
import { addDays, dateInZone, isIsoDate } from "@/lib/time";

export type AvailabilityState = { error?: string; fieldErrors?: Record<string, string>; ok?: boolean; message?: string; at?: number };

/** A speaker acting for themself, or an organizer acting for any speaker. */
async function actor() {
  const s = await getSpeakerSession();
  if (!s.userId || (!s.organizer && !s.speaker)) throw new Error("Sign in as a speaker or organizer first.");
  return s;
}

const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Enter a time");
const availabilitySchema = z
  .object({
    speaker_id: z.string().optional(),
    masjid_id: z.string().transform((v) => v || null).pipe(z.guid().nullable()),
    weekday: z.coerce.number().int().min(0, "Pick a day").max(6),
    start_time: hhmm,
    end_time: hhmm,
    preference: z.enum(["preferred", "available"]),
    notes: z.string().trim().max(500).transform((v) => v || null),
  })
  .refine((v) => v.end_time > v.start_time, { path: ["end_time"], message: "Ends before it starts" });

export async function saveAvailability(_prev: AvailabilityState, formData: FormData): Promise<AvailabilityState> {
  const s = await actor();
  const obj: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") obj[k] = v;
  const parsed = availabilitySchema.safeParse(obj);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  // Organizers choose the speaker; a speaker always saves their own.
  const speakerId = s.organizer && parsed.data.speaker_id ? parsed.data.speaker_id : s.speaker?.id;
  if (!speakerId || !z.guid().safeParse(speakerId).success) return { error: "Choose a speaker.", fieldErrors: { speaker_id: "Choose a speaker" } };
  const { masjid_id, weekday, start_time, end_time, preference, notes } = parsed.data;
  const { error } = await s.supabase
    .from("speaker_availability")
    .insert({ speaker_id: speakerId, masjid_id, weekday, start_time, end_time, preference, notes });
  if (error) return { error: error.message };
  revalidatePath("/me");
  revalidatePath("/admin/availability");
  return { ok: true, message: "Added.", at: Date.now() };
}

export async function deleteAvailability(id: string): Promise<{ ok: boolean; error?: string }> {
  const s = await actor();
  if (!z.guid().safeParse(id).success) return { ok: false, error: "Unknown entry." };
  // RLS limits a speaker to their own rows.
  const { error, count } = await s.supabase.from("speaker_availability").delete({ count: "exact" }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  if (!count) return { ok: false, error: "That entry was already removed." };
  revalidatePath("/me");
  revalidatePath("/admin/availability");
  return { ok: true };
}

export type TopicResult = { ok: boolean; error?: string; topicId?: string | null; topicTitle?: string | null; repeats?: RepeatNote[] };

/** Sets the topic of a talk: an existing topic, a new title (added to the topic list), or none. */
export async function chooseTopic(eventId: string, topicId: string | null, newTitle: string | null): Promise<TopicResult> {
  const s = await actor();
  const input = z
    .object({ eventId: z.guid(), topicId: z.union([z.guid(), z.literal(""), z.null()]).transform((v) => v || null), newTitle: z.string().trim().max(200).nullable() })
    .safeParse({ eventId, topicId, newTitle });
  if (!input.success) return { ok: false, error: "Could not read that topic." };
  const { data, error } = await s.supabase.rpc("choose_talk_topic", {
    p_event: input.data.eventId,
    p_topic: input.data.newTitle ? null : input.data.topicId,
    p_title: input.data.newTitle || null,
  });
  if (error) return { ok: false, error: error.message };
  const id = (data as string | null) ?? null;
  const { data: t } = id ? await s.supabase.from("topics").select("title").eq("id", id).maybeSingle() : { data: null };
  revalidatePath("/me");
  return { ok: true, topicId: id, topicTitle: t?.title ?? null, repeats: await repeatsForTalk(s.supabase, input.data.eventId, !s.organizer) };
}

type Supabase = Awaited<ReturnType<typeof getSpeakerSession>>["supabase"];

async function repeatsForTalk(supabase: Supabase, eventId: string, publicOnly: boolean): Promise<RepeatNote[]> {
  const { data: e } = await supabase.from("events").select("starts_at").eq("id", eventId).maybeSingle();
  if (!e) return [];
  const day = dateInZone(new Date(e.starts_at));
  const talks = (await loadTopicTalks(supabase, addDays(day, -14), addDays(day, 14), { includeDrafts: true }))
    // Speakers only hear about other speakers' published talks.
    .filter((t) => !publicOnly || t.id === eventId || t.status === "confirmed");
  return repeatsFor(eventId, talks).map((r) => ({ ...r.other.note, match: r.match, daysApart: r.daysApart }));
}

/** For the organizer talk form: other speakers giving a same or similar topic at this masjid within two weeks. */
export async function findTopicRepeatsFor(input: { date: string; masjid_id: string; speaker_id: string; topic_id: string; exclude?: string | null }): Promise<RepeatNote[]> {
  const s = await getSpeakerSession();
  if (!s.organizer) return [];
  const ok = z.object({ date: z.string().refine(isIsoDate), masjid_id: z.guid(), speaker_id: z.guid(), topic_id: z.guid() }).safeParse(input);
  if (!ok.success) return [];
  const { data: topic } = await s.supabase.from("topics").select("title").eq("id", input.topic_id).maybeSingle();
  if (!topic) return [];
  const talks = (await loadTopicTalks(s.supabase, addDays(input.date, -14), addDays(input.date, 14), { includeDrafts: true })).filter((t) => t.id !== input.exclude);
  const probe = { id: "__new__", date: input.date, masjid_id: input.masjid_id, speaker_id: input.speaker_id, topic_id: input.topic_id, topic_title: topic.title, status: "confirmed", note: null as never };
  return repeatsFor("__new__", [...talks, probe]).map((r) => ({ ...r.other.note, match: r.match, daysApart: r.daysApart }));
}
