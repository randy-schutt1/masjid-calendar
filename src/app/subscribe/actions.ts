"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";

/** Replaces the signed-in person's feed token; calendars using the old links stop updating. */
export async function resetFeedLink(): Promise<{ ok: boolean; error?: string }> {
  const { supabase, userId } = await getSession();
  if (!userId) return { ok: false, error: "Sign in first." };
  const { error } = await supabase.rpc("reset_feed_token");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/subscribe");
  return { ok: true };
}
