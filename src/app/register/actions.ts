"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { getSession } from "@/lib/auth";
import { deliverNotifications } from "@/lib/notify/send";

export type RegisterState = { error?: string };

const MESSAGES: Record<string, string> = {
  sign_in: "Please sign in first.",
  bad_link: "This link no longer works. Ask the organizers for a new one.",
  has_profile: "This address already belongs to a speaker. Sign in with another one below.",
};

/** The link says which profile, the sign-in says whose address; the database checks both. */
export async function register(token: string): Promise<RegisterState> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("register_speaker", { p_token: token });
  if (error || data !== "ok") return { error: MESSAGES[String(data)] ?? "That didn’t work. Please try again." };
  after(deliverNotifications);
  redirect("/me");
}
