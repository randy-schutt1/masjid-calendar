"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { deliverNotifications, emailReady } from "@/lib/notify/send";
import { slotMatches, type RecurringSlot } from "@/lib/recurrence";
import { isIsoDate, zonedToUtc } from "@/lib/time";

// For the people on a masjid's list. The database checks on every call that the
// signed-in address is on it and may confirm.

export type ReplyState = { error?: string; message?: string; at?: number };

const MESSAGES: Record<string, string> = {
  not_yours: "You can’t answer for this masjid. Ask the organizers to let you confirm its bookings.",
  bad_name: "Enter a name (up to 100 letters).",
  bad_email: "Enter an email address.",
  paused: "The organizers have paused this speaker. Please ask them.",
  too_many: "That’s enough invitations for today. Please try again tomorrow.",
  bad_time: "Choose a date and time that are still to come.",
  changed: "This booking was changed since you opened the page. Please check the new details.",
  answered: "This date was already answered.",
  overlap: "There is already a booking at that time. See the list on this page.",
};

function finish(result: { data: unknown; error: unknown }, done: string): ReplyState {
  // Show the current state either way: a refusal usually means the page was out of date.
  revalidatePath("/", "layout");
  if (result.error || result.data !== "ok") return { error: MESSAGES[String(result.data)] ?? "That didn’t work. Please try again.", at: Date.now() };
  after(deliverNotifications);
  return { message: done, at: Date.now() };
}

export async function confirmBooking(masjid: string, eventId: string, startsAt: string): Promise<ReplyState> {
  const { supabase } = await getSession();
  return finish(await supabase.rpc("masjid_answer", { p_masjid: masjid, p_event: eventId, p_starts_at: startsAt }), "Confirmed. Thank you.");
}

export async function alreadyBooked(masjid: string, eventId: string, startsAt: string, name: string): Promise<ReplyState> {
  // An empty name would count as a yes in the database.
  if (typeof name !== "string" || !name.trim()) return { error: MESSAGES.bad_name, at: Date.now() };
  const { supabase } = await getSession();
  const result = await supabase.rpc("masjid_answer", { p_masjid: masjid, p_event: eventId, p_starts_at: startsAt, p_taken_by: name });
  return finish(result, "Saved. We’ll let the organizers know.");
}

const ownBooking = z.object({
  name: z.string().trim().min(1).max(100),
  slot: z.union([z.literal("other"), z.string().regex(/^[0-9a-f-]{36}\|\d{4}-\d{2}-\d{2}$/)]),
  date: z.string().optional(),
  start: z.string().optional(),
  end: z.string().optional(),
});

export async function addOwnBooking(masjid: string, _prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const parsed = ownBooking.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].path[0] === "name" ? MESSAGES.bad_name : MESSAGES.bad_time, at: Date.now() };
  const { name, slot, date, start, end } = parsed.data;
  const { supabase: db } = await getSession();
  let when: { p_starts_at: string; p_ends_at: string; p_slot?: string; p_slot_date?: string };
  if (slot === "other") {
    const hhmm = /^\d{2}:\d{2}$/;
    if (!isIsoDate(date) || !hhmm.test(start ?? "") || !hhmm.test(end ?? "") || end! <= start!) return { error: MESSAGES.bad_time, at: Date.now() };
    when = { p_starts_at: zonedToUtc(date, start!).toISOString(), p_ends_at: zonedToUtc(date, end!).toISOString() };
  } else {
    const [slotId, slotDate] = slot.split("|");
    const { data: page } = await db.rpc("masjid_page", { p_masjid: masjid });
    const found = (page?.slots as RecurringSlot[] | undefined)?.find((s) => s.id === slotId);
    if (!found || !slotMatches(found, slotDate)) return { error: MESSAGES.bad_time, at: Date.now() };
    const starts = zonedToUtc(slotDate, found.start_time.slice(0, 5));
    when = {
      p_starts_at: starts.toISOString(),
      p_ends_at: new Date(starts.getTime() + found.duration_min * 60_000).toISOString(),
      p_slot: slotId,
      p_slot_date: slotDate,
    };
  }
  return finish(await db.rpc("masjid_add_booking", { p_masjid: masjid, p_name: name, ...when }), "Saved. That date is now closed.");
}

export async function inviteSpeaker(masjid: string, _prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const { supabase } = await getSession();
  const name = String(formData.get("name") ?? "").trim();
  const result = await supabase.rpc("masjid_invite_speaker", { p_masjid: masjid, p_name: name, p_email: String(formData.get("email") ?? "") });
  if (result.data === "recent") return { message: `${name} was sent the app link already today.`, at: Date.now() };
  return finish(result, emailReady() ? `${name} has been sent the app link.` : `${name} can sign in now. Send them this site’s address.`);
}
