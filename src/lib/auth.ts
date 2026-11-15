import "server-only";
import { createClient } from "./supabase/server";

export type Organizer = { user_id: string; email: string; display_name: string | null; role: "organizer" | "admin" };

/** The signed-in user and their organizer row (null when not invited). */
export async function getSession() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, userId: null, email: null, organizer: null as Organizer | null };
  const { data: organizer } = await supabase.from("organizers").select("*").eq("user_id", claims.sub).maybeSingle();
  return { supabase, userId: claims.sub as string, email: (claims.email as string) ?? null, organizer: organizer as Organizer | null };
}

/** For Server Actions: throws unless an organizer is signed in. */
export async function requireOrganizer() {
  const session = await getSession();
  if (!session.organizer) throw new Error("Only signed-in organizers can make changes.");
  return session as typeof session & { organizer: Organizer; userId: string };
}
