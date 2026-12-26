"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getSession } from "@/lib/auth";
import { deliverNotifications } from "@/lib/notify/send";

const MESSAGES: Record<string, string> = {
  bad_name: "Enter your name, 2 to 100 letters.",
  closed: "New people can’t join right now. Ask the admins to add your email.",
  paused: "The admins have turned off access for this address. Please ask them.",
  busy: "Many people joined today. Please try again tomorrow, or ask the admins to add your email.",
};

/** Someone new gives their name and is let in as a speaker. The database decides whether they may. */
export async function joinCalendar(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const { supabase, userId } = await getSession();
  if (!userId) redirect("/login");
  const { data, error } = await supabase.rpc("join_calendar", { p_name: String(formData.get("name") ?? "") });
  if (error || data !== "ok") return { error: MESSAGES[String(data)] ?? "That didn’t work. Please try again." };
  after(deliverNotifications);
  revalidatePath("/", "layout");
  redirect("/me");
}
