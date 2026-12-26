import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";

export type Organizer = { user_id: string; email: string; display_name: string | null; role: "organizer" | "admin" };

/** The name Google gave, to fill in for someone new. They can type any other. */
function nameOf(meta: unknown): string {
  const name = (meta as { full_name?: unknown } | undefined)?.full_name;
  return typeof name === "string" ? name.slice(0, 100) : "";
}

/** The signed-in user and their organizer row (null when not invited). Once per request. */
export const getSession = cache(async function getSession() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, userId: null, email: null, fullName: "", organizer: null as Organizer | null };
  const { data: organizer } = await supabase.from("organizers").select("*").eq("user_id", claims.sub).maybeSingle();
  return { supabase, userId: claims.sub as string, email: (claims.email as string) ?? null, fullName: nameOf(claims.user_metadata), organizer: organizer as Organizer | null };
});

/** For Server Actions: throws unless an organizer is signed in. */
export async function requireOrganizer() {
  const session = await getSession();
  if (!session.organizer) throw new Error("Only signed-in admins can make changes.");
  return session as typeof session & { organizer: Organizer; userId: string };
}

export type SpeakerProfile = { id: string; full_name: string; title: string | null; email: string | null };

/**
 * The signed-in person's speaker profile, linking it first if an organizer has
 * put their email on one since they signed in.
 */
export const getSpeakerSession = cache(async function getSpeakerSession() {
  const session = await getSession();
  if (!session.userId) return { ...session, speaker: null as SpeakerProfile | null };
  let { data: speakerId } = await session.supabase.rpc("my_speaker_id");
  if (!speakerId) ({ data: speakerId } = await session.supabase.rpc("claim_speaker"));
  if (!speakerId) return { ...session, speaker: null as SpeakerProfile | null };
  const { data } = await session.supabase.from("speakers").select("id, full_name, title, email").eq("id", speakerId).maybeSingle();
  return { ...session, speaker: (data as SpeakerProfile | null) ?? null };
});

export type MyMasjid = { id: string; name: string; confirms: boolean };

/** The masjids whose list has the signed-in address, from the address itself. Empty when signed out. */
export const getMyMasjids = cache(async function getMyMasjids(): Promise<MyMasjid[]> {
  const { supabase, userId } = await getSession();
  if (!userId) return [];
  const { data } = await supabase.rpc("my_masjids");
  return (data as MyMasjid[] | null) ?? [];
});

export type ViewerRole = "organizer" | "speaker" | "leader";

/**
 * The visitor's role: organizers manage, speakers have their own page, and a
 * masjid's people (leader) see only their masjid; anyone else is null.
 */
export async function viewerRole(): Promise<ViewerRole | null> {
  const { email, organizer } = await getSession();
  if (!email) return null;
  if (organizer) return "organizer";
  if ((await getSpeakerSession()).speaker) return "speaker";
  return (await getMyMasjids()).length ? "leader" : null;
}

/** The signed-in person's private calendar-feed token (null if they have none). */
export const getFeedToken = cache(async function getFeedToken(): Promise<string | null> {
  const { supabase, userId } = await getSession();
  if (!userId) return null;
  const { data } = await supabase.rpc("my_feed_token");
  return (data as string | null) ?? null;
});
