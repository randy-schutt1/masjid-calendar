// What speakers decide for themselves: open dates, requests for other dates,
// and stored speeches. Reads run as the signed-in person, so the database's
// rules decide what comes back.
import "server-only";
import { cache } from "react";
import { getSession } from "./auth";
import type { Masjid } from "./data";

type Client = Awaited<ReturnType<typeof getSession>>["supabase"];

/**
 * Whether the database has the tables behind this file. A preview can run
 * before its migration is applied; the pages then leave these parts out.
 */
export const speakingReady = cache(async function speakingReady(): Promise<boolean> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.from("settings").select("id").maybeSingle();
  return !error && !!data;
});

export type OpenDate = {
  /** "<slot>|<date>", or the id of a talk that has no speaker. */
  key: string;
  masjid_id: string;
  slot_id: string | null;
  slot_date: string | null;
  event_id: string | null;
  starts_at: string;
  ends_at: string;
  label: string;
  kind: string;
};

/** Dates that need a speaker, soonest first. */
export async function getOpenDates(supabase: Client, days = 56): Promise<OpenDate[]> {
  if (!(await speakingReady())) return [];
  const { data, error } = await supabase.rpc("list_open_dates", { p_days: days });
  if (error) throw new Error(`Could not load open dates: ${error.message}`);
  return (data ?? []) as OpenDate[];
}

export type DateRequest = {
  id: string;
  speaker_id: string;
  masjid_id: string;
  starts_at: string;
  ends_at: string;
  asked_at: string;
  topic: string | null;
  note: string | null;
  status: "pending" | "countered" | "approved" | "declined" | "withdrawn";
  answer_note: string | null;
  answered_at: string | null;
  masjid: Pick<Masjid, "id" | "name" | "color"> | null;
  speaker?: { full_name: string; title: string | null } | null;
};

export type Speech = {
  id: string;
  speaker_id: string;
  topic_id: string | null;
  title: string;
  shared: boolean;
  file_name: string;
  file_type: string;
  file_size: number;
  created_at: string;
  speaker: { full_name: string; title: string | null } | null;
  topic: { title: string } | null;
};

const SPEECH_SELECT = "*, speaker:speakers_public(full_name,title), topic:topics(title)";

/** Every speech this person may open, newest first. */
export async function getSpeeches(supabase: Client): Promise<Speech[]> {
  if (!(await speakingReady())) return [];
  const { data, error } = await supabase.from("speeches").select(SPEECH_SELECT).order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load speeches: ${error.message}`);
  return (data ?? []) as unknown as Speech[];
}

/** One speech, or null when it is gone or private to someone else. */
export async function getSpeech(supabase: Client, id: string): Promise<Speech | null> {
  const { data } = await supabase.from("speeches").select(SPEECH_SELECT).eq("id", id).maybeSingle();
  return (data as unknown as Speech) ?? null;
}
