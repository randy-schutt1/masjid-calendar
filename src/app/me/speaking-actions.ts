"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getSpeakerSession } from "@/lib/auth";
import { deliverNotifications } from "@/lib/notify/send";
import { isIsoDate, todayInZone, zonedToUtc } from "@/lib/time";

export type Result = { ok: boolean; error?: string };

/** The signed-in speaker. The database checks again: every function here acts only on the caller's own profile. */
async function me() {
  const s = await getSpeakerSession();
  if (!s.speaker) throw new Error("Sign in as a speaker first.");
  return { supabase: s.supabase, speakerId: s.speaker.id };
}

/** For stored speeches: their speaker, or an organizer. The database decides which rows. */
async function keeper() {
  const s = await getSpeakerSession();
  if (!s.speaker && !s.organizer) throw new Error("Sign in as a speaker or organizer first.");
  return s;
}

const fail = (error: string): Result => ({ ok: false, error });
const oops = "Something went wrong. Please try again.";
const guid = (v: unknown) => z.guid().safeParse(v).success;

/** Refreshes what these changes show up in, and sends the mail they queued. */
function changed() {
  revalidatePath("/", "layout");
  after(deliverNotifications);
}

const OPEN_ERRORS: Record<string, string> = {
  taken: "Someone else just took that date.",
  away: "You marked that day as away. Remove it under My details first.",
  busy: "You already have a talk at that time.",
};

/** First come, first served; the masjid then confirms. */
export async function takeOpenDate(key: string): Promise<Result> {
  const { supabase } = await me();
  const { data, error } = await supabase.rpc("take_open_date", { p_key: String(key).slice(0, 100) });
  if (error) return fail(oops);
  const result = (data as { result: string }).result;
  changed(); // also when it was taken, so the date disappears
  return result === "ok" ? { ok: true } : fail(OPEN_ERRORS[result] ?? oops);
}

export async function confirmAttendance(eventId: string): Promise<Result> {
  const { supabase } = await me();
  if (!guid(eventId)) return fail("Unknown talk.");
  const { data, error } = await supabase.rpc("confirm_attendance", { p_event: eventId });
  if (error || !data) return fail("That talk has changed. Reload the page.");
  changed();
  return { ok: true };
}

export async function releaseTalk(eventId: string, reason: string): Promise<Result> {
  const { supabase } = await me();
  if (!guid(eventId)) return fail("Unknown talk.");
  const { data, error } = await supabase.rpc("release_talk", { p_event: eventId, p_reason: String(reason).slice(0, 500) });
  if (error || !data) return fail("That talk has changed. Reload the page.");
  changed();
  return { ok: true };
}

const REQUEST_ERRORS: Record<string, string> = {
  bad_time: "Pick a date from tomorrow up to a year ahead.",
  bad_masjid: "Choose a masjid.",
  busy: "You already have a talk at that time.",
  overlap: "That masjid already has a talk at that time.",
  duplicate: "You already asked for that date.",
  too_many: "You have 20 requests waiting. Withdraw one first.",
  answered: "That request was already answered. Reload the page.",
  past: "That date has passed.",
};

export type RequestState = Result & { fieldErrors?: Record<string, string> };

const requestSchema = z
  .object({
    masjid_id: z.guid("Choose a masjid"),
    date: z.string().refine(isIsoDate, "Pick a date"),
    start: z.string().regex(/^\d{2}:\d{2}$/, "Enter a time"),
    end: z.string().regex(/^\d{2}:\d{2}$/, "Enter a time"),
    topic: z.string().trim().max(200),
    note: z.string().trim().max(500),
  })
  .refine((v) => v.end > v.start, { path: ["end"], message: "Ends before it starts" })
  .refine((v) => v.date >= todayInZone(), { path: ["date"], message: "That date has passed" });

export async function requestDate(_prev: RequestState, form: FormData): Promise<RequestState> {
  const { supabase } = await me();
  const parsed = requestSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = parsed.data;
  const { data, error } = await supabase.rpc("request_date", {
    p_masjid: v.masjid_id,
    p_starts_at: zonedToUtc(v.date, v.start).toISOString(),
    p_ends_at: zonedToUtc(v.date, v.end).toISOString(),
    p_topic: v.topic || null,
    p_note: v.note || null,
  });
  if (error) return fail(oops);
  if (data !== "ok") return fail(REQUEST_ERRORS[data as string] ?? oops);
  changed();
  return { ok: true };
}

/** Accepts the date an organizer suggested, or drops the request. */
export async function settleRequest(id: string, accept: boolean): Promise<Result> {
  const { supabase } = await me();
  if (!guid(id)) return fail("Unknown request.");
  const { data, error } = await supabase.rpc("settle_date_request", { p_id: id, p_accept: accept === true });
  if (error) return fail(oops);
  changed();
  return data === "ok" ? { ok: true } : fail(REQUEST_ERRORS[data as string] ?? oops);
}

export async function setMasjid(masjidId: string, on: boolean): Promise<Result> {
  const { supabase, speakerId } = await me();
  if (!guid(masjidId)) return fail("Unknown masjid.");
  const table = supabase.from("speaker_masjids");
  const { error } = on
    ? await table.upsert({ speaker_id: speakerId, masjid_id: masjidId }, { ignoreDuplicates: true })
    : await table.delete().eq("speaker_id", speakerId).eq("masjid_id", masjidId);
  if (error) return fail(oops);
  changed();
  return { ok: true };
}

export async function addTimeOff(_prev: Result, form: FormData): Promise<Result> {
  const { supabase, speakerId } = await me();
  const from = String(form.get("starts_on") ?? ""), to = String(form.get("ends_on") ?? "") || from;
  if (!isIsoDate(from) || !isIsoDate(to)) return fail("Pick the first day you’re away.");
  if (to < from) return fail("The last day is before the first.");
  if (to < todayInZone()) return fail("Those days have passed.");
  const { error } = await supabase
    .from("speaker_time_off")
    .insert({ speaker_id: speakerId, starts_on: from, ends_on: to, note: String(form.get("note") ?? "").trim().slice(0, 200) || null });
  if (error) return fail(error.code === "23514" ? "Add at most a year at a time." : oops);
  changed();
  return { ok: true };
}

export async function removeTimeOff(id: string): Promise<Result> {
  const { supabase, speakerId } = await me();
  if (!guid(id)) return fail("Unknown entry.");
  const { error } = await supabase.from("speaker_time_off").delete().eq("id", id).eq("speaker_id", speakerId);
  if (error) return fail(oops);
  changed();
  return { ok: true };
}

export async function saveProfile(_prev: Result, form: FormData): Promise<Result> {
  const { supabase } = await me();
  const s = (k: string) => String(form.get(k) ?? "").trim();
  if (!s("full_name")) return fail("Enter your name.");
  const { error } = await supabase.rpc("update_my_profile", {
    p_full_name: s("full_name"),
    p_title: s("title"),
    p_bio: s("bio"),
    p_languages: s("languages").split(",").map((l) => l.trim()).filter(Boolean),
    p_phone: s("phone"),
    p_email_open_dates: form.get("email_open_dates") === "on",
  });
  if (error) return fail(error.code === "22023" ? error.message : oops);
  changed();
  return { ok: true };
}

// ---------------------------------------------------------------- speeches
// Uploading is a route (/speeches/upload): files are larger than an action accepts.

/** Puts a stored speech on one of the speaker's talks; null takes it off. */
export async function putSpeechOnTalk(eventId: string, speechId: string | null): Promise<Result> {
  const { supabase } = await me();
  if (!guid(eventId) || (speechId !== null && !guid(speechId))) return fail("Unknown talk or speech.");
  const { error } = await supabase.rpc("use_speech", { p_event: eventId, p_speech: speechId });
  if (error) return fail(error.code === "22023" ? error.message : oops);
  changed();
  return { ok: true };
}

export async function shareSpeech(id: string, shared: boolean): Promise<Result> {
  const { supabase } = await keeper();
  if (!guid(id)) return fail("Unknown speech.");
  const { error, count } = await supabase.from("speeches").update({ shared: shared === true }, { count: "exact" }).eq("id", id);
  if (error || !count) return fail("That speech is no longer there.");
  changed();
  return { ok: true };
}

export async function deleteSpeech(id: string): Promise<Result> {
  const { supabase } = await keeper();
  if (!guid(id)) return fail("Unknown speech.");
  const { error } = await supabase.from("speeches").delete().eq("id", id);
  if (error) return fail(oops);
  changed();
  return { ok: true };
}
