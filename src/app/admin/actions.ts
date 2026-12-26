"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireOrganizer } from "@/lib/auth";
import { ENTITIES, isEntityKey, type EntityKey } from "@/lib/entities";
import { deliverNotifications, emailReady } from "@/lib/notify/send";
import { AFTER_MAGHRIB, afterMaghrib } from "@/lib/maghrib";
import { slotMatches, slotStart, type RecurringSlot } from "@/lib/recurrence";
import { isIsoDate, timeInZone, todayInZone, zonedToUtc } from "@/lib/time";

type Supabase = Awaited<ReturnType<typeof requireOrganizer>>["supabase"];

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: boolean; message?: string };

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

function formObject(formData: FormData) {
  const obj: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$")) obj[k] = v;
  return obj;
}

// -------------------------------------------------- speakers asking for dates

const ANSWER_ERRORS: Record<string, string> = {
  answered: "That request was already answered. Reload the page.",
  busy: "The speaker already has a talk at that time.",
  overlap: "The masjid already has a talk at that time.",
  bad_time: "Pick a time in the coming year that ends after it starts.",
  past: "That date has passed.",
};

const suggestionSchema = z
  .object({ masjid_id: z.guid(), date: z.string().refine(isIsoDate), start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) })
  .refine((v) => v.end > v.start);

/** Yes, no, or another date for a speaker's request. A yes asks the masjid. */
export async function answerDateRequest(
  id: string,
  answer: "approve" | "decline" | "counter",
  note = "",
  suggestion?: { masjid_id: string; date: string; start: string; end: string },
): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  const known = z.object({ id: z.guid(), answer: z.enum(["approve", "decline", "counter"]) }).safeParse({ id, answer });
  if (!known.success) return { ok: false, error: "Unknown request." };
  const other = answer === "counter" ? suggestionSchema.safeParse(suggestion) : null;
  if (other && !other.success) return { ok: false, error: ANSWER_ERRORS.bad_time };
  const { data, error } = await supabase.rpc("answer_date_request", {
    p_id: id,
    p_answer: answer,
    p_note: String(note).slice(0, 500) || null,
    ...(other?.success && {
      p_masjid: other.data.masjid_id,
      p_starts_at: zonedToUtc(other.data.date, other.data.start).toISOString(),
      p_ends_at: zonedToUtc(other.data.date, other.data.end).toISOString(),
    }),
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  if (data !== "ok") return { ok: false, error: ANSWER_ERRORS[data as string] ?? "Could not save your answer." };
  after(deliverNotifications);
  return { ok: true };
}

/** Which open-date emails go out, and how early. */
export async function saveSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireOrganizer();
  const days = (max: number) => z.coerce.number().int().min(1).max(max);
  const parsed = z.object({ tell_speakers_days: days(90), tell_leaders_days: days(30) }).safeParse(formObject(formData));
  if (!parsed.success) return { error: "Speakers: 1 to 90 days. Masjids: 1 to 30 days." };
  const { error } = await supabase
    .from("settings")
    .update({ ...parsed.data, tell_speakers: formData.get("tell_speakers") === "on", tell_leaders: formData.get("tell_leaders") === "on" })
    .eq("id", true);
  if (error) return { error: error.message };
  revalidatePath("/admin/settings");
  return { ok: true, message: "Saved." };
}

// ------------------------------------------------------------ simple entities

const masjidOf = (row: unknown) => (row as { masjid_id: string }).masjid_id;

export async function saveEntity(entity: EntityKey, id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isEntityKey(entity)) return { error: "Unknown type." };
  const { supabase } = await requireOrganizer();
  const def = ENTITIES[entity];
  const parsed = def.schema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { data, error } = await (id ? supabase.from(def.table).update(parsed.data).eq("id", id) : supabase.from(def.table).insert(parsed.data)).select("id").single();
  if (error) return { error: error.message };
  if (entity === "slots" && id) {
    const { moved, unlinked } = await syncSlotTalks(supabase, id);
    redirect(`/admin/masjids/${masjidOf(parsed.data)}?saved=1&moved=${moved}&unlinked=${unlinked}`);
  }
  // Weekly times belong to a masjid, so they go back to it. A speaker or masjid opens on its own page.
  if (entity === "slots") redirect(`/admin/masjids/${masjidOf(parsed.data)}?saved=1`);
  redirect(entity === "speakers" || entity === "masjids" ? `/admin/${entity}/${data.id}?saved=1` : `/admin/${entity}?saved=1`);
}

/**
 * After a recurring slot is edited, brings its upcoming assigned talks along:
 * a new time or length moves them; a talk whose date no longer fits the slot
 * (new day of the week, ended, paused) stays on the calendar but is no
 * longer tied to the slot. Past talks are never touched.
 */
async function syncSlotTalks(supabase: Supabase, slotId: string): Promise<{ moved: number; unlinked: number }> {
  const [{ data: slot }, { data: talks }] = await Promise.all([
    supabase.from("recurring_slots").select("*, masjid:masjids(*)").eq("id", slotId).single(),
    supabase.from("events").select("*").eq("slot_id", slotId).gte("slot_date", todayInZone()),
  ]);
  if (!slot || !talks?.length) return { moved: 0, unlinked: 0 };
  let moved = 0;
  let unlinked = 0;
  for (const t of talks) {
    if (!t.slot_date) continue;
    if (!slotMatches(slot as RecurringSlot, t.slot_date)) {
      await supabase.from("events").update({ slot_id: null, slot_date: null }).eq("id", t.id);
      unlinked++;
      continue;
    }
    const startsAt = slotStart(slot as RecurringSlot, t.slot_date);
    const endsAt = new Date(startsAt.getTime() + slot.duration_min * 60_000);
    if (startsAt.getTime() === new Date(t.starts_at).getTime() && endsAt.getTime() === new Date(t.ends_at).getTime() && t.after_maghrib === slot.after_maghrib) continue;
    await supabase.from("events").update({ starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), after_maghrib: slot.after_maghrib }).eq("id", t.id);
    moved++;
  }
  return { moved, unlinked };
}

export async function deleteEntity(entity: EntityKey, id: string): Promise<FormState> {
  if (!isEntityKey(entity)) return { error: "Unknown type." };
  const { supabase } = await requireOrganizer();
  const { error } = await supabase.from(ENTITIES[entity].table).delete().eq("id", id);
  if (error) return { error: error.message };
  redirect(`/admin/${entity === "slots" ? "masjids" : entity}?deleted=1`);
}

// ---------------------------------------------------------------------- talks

const uuidOrNull = z.string().transform((v) => v || null).pipe(z.guid().nullable());

const talkSchema = z
  .object({
    masjid_id: z.guid("Choose a masjid"),
    speaker_id: uuidOrNull,
    topic_id: uuidOrNull,
    series_id: uuidOrNull,
    slot_id: uuidOrNull,
    slot_date: z.string().transform((v) => (v && isIsoDate(v) ? v : null)),
    title: z.string().trim().min(1, "Give the talk a title").max(200),
    kind: z.enum(["khutbah", "halaqa", "lecture", "class", "special"]),
    language: z.string().trim().max(40).transform((v) => v || null),
    date: z.string().refine(isIsoDate, "Pick a date"),
    start: z.string().regex(/^\d{2}:\d{2}$/, "Enter a start time"),
    end: z.string().regex(/^\d{2}:\d{2}$/, "Enter an end time"),
    after_maghrib: z.enum(["", ...AFTER_MAGHRIB.map((o) => o.value)]).transform((v) => (v ? Number(v) : null)),
    status: z.enum(["draft", "held", "confirmed", "cancelled"]),
    notes: z.string().trim().max(3000).transform((v) => v || null),
  })
  .refine((v) => v.end > v.start, { path: ["end"], message: "Ends before it starts" });

export async function saveTalk(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireOrganizer();
  const parsed = talkSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const { date, start, end, ...rest } = parsed.data;
  const row = { ...rest, starts_at: zonedToUtc(date, start).toISOString(), ends_at: zonedToUtc(date, end).toISOString() };

  // Confirmed was agreed for one date at one masjid. Moved since, it has to be asked again.
  if (id && row.status === "confirmed" && formData.get("$confirmed_for") !== `${row.masjid_id}|${date}`) row.status = "held";

  const { data, error } = id
    ? await supabase.from("events").update(row).eq("id", id).select("id").single()
    : await supabase.from("events").insert(row).select("id").single();
  if (error) {
    if (error.code === "23505") return { error: "That weekly time already has a talk on this date." };
    return { error: error.message };
  }
  after(deliverNotifications);
  redirect(`/admin?talk=${data.id}`);
}

export async function deleteTalk(id: string): Promise<FormState> {
  const { supabase } = await requireOrganizer();
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) return { error: error.message };
  after(deliverNotifications);
  redirect("/admin?deleted=1");
}

export type Conflict = { id: string; title: string; starts_at: string; ends_at: string; reason: "speaker" | "masjid"; masjid: string | null; speaker: string | null };

async function conflictsFor(supabase: Supabase, startsAt: Date, endsAt: Date, speakerId: string | null, masjidId: string, exclude: string | null): Promise<Conflict[]> {
  const { data, error } = await supabase.rpc("event_conflicts", {
    p_starts_at: startsAt.toISOString(),
    p_ends_at: endsAt.toISOString(),
    p_speaker_id: speakerId,
    p_masjid_id: masjidId,
    p_exclude_id: exclude,
  });
  if (error || !data?.length) return [];
  const rows = data as { id: string; title: string; starts_at: string; ends_at: string; masjid_id: string; speaker_id: string | null; reason: "speaker" | "masjid" }[];
  const [{ data: masjids }, { data: speakers }] = await Promise.all([
    supabase.from("masjids").select("id,name").in("id", [...new Set(rows.map((r) => r.masjid_id))]),
    supabase.from("speakers").select("id,full_name").in("id", [...new Set(rows.map((r) => r.speaker_id).filter(Boolean))] as string[]),
  ]);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    reason: r.reason,
    masjid: masjids?.find((m) => m.id === r.masjid_id)?.name ?? null,
    speaker: speakers?.find((s) => s.id === r.speaker_id)?.full_name ?? null,
  }));
}

/** Talks that overlap the proposed one (same speaker anywhere, or same masjid). Soft warning only. */
export async function findConflicts(input: { date: string; start: string; end: string; speaker_id: string; masjid_id: string; exclude?: string | null }): Promise<Conflict[]> {
  const { supabase } = await requireOrganizer();
  if (!isIsoDate(input.date) || !/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end) || input.end <= input.start) return [];
  if (!z.guid().safeParse(input.masjid_id).success) return [];
  const speaker = z.guid().safeParse(input.speaker_id).success ? input.speaker_id : null;
  const exclude = input.exclude && z.guid().safeParse(input.exclude).success ? input.exclude : null;
  return conflictsFor(supabase, zonedToUtc(input.date, input.start), zonedToUtc(input.date, input.end), speaker, input.masjid_id, exclude);
}

// ------------------------------------------------- schedule board quick edits

export type QuickResult = { ok: boolean; error?: string; conflicts?: Conflict[]; /** The talk that was made. */ id?: string };

const guidOrNull = z.union([z.guid(), z.literal(""), z.null()]).transform((v) => v || null);

/** Puts a different speaker (or nobody) on a talk. */
export async function assignSpeaker(eventId: string, speakerId: string | null): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  const ids = z.object({ eventId: z.guid(), speakerId: guidOrNull }).safeParse({ eventId, speakerId });
  if (!ids.success) return { ok: false, error: "Unknown talk or speaker." };
  const { data, error } = await supabase
    .from("events")
    .update({ speaker_id: ids.data.speakerId })
    .eq("id", ids.data.eventId)
    .select("id, masjid_id, speaker_id, starts_at, ends_at")
    .single();
  if (error) return { ok: false, error: error.message };
  after(deliverNotifications);
  const conflicts = data.speaker_id
    ? (await conflictsFor(supabase, new Date(data.starts_at), new Date(data.ends_at), data.speaker_id, data.masjid_id, data.id)).filter((c) => c.reason === "speaker")
    : [];
  return { ok: true, conflicts };
}

/** Fills one occurrence of a recurring slot with a speaker, on hold until the masjid confirms. */
export async function fillSlot(slotId: string, date: string, speakerId: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  const ids = z.object({ slotId: z.guid(), speakerId: z.guid(), date: z.string().refine(isIsoDate) }).safeParse({ slotId, speakerId, date });
  if (!ids.success) return { ok: false, error: "Unknown slot, date or speaker." };
  const { data: slot } = await supabase.from("recurring_slots").select("*, masjid:masjids(*)").eq("id", slotId).maybeSingle();
  if (!slot) return { ok: false, error: "That weekly time no longer exists." };
  const startsAt = slotStart(slot as RecurringSlot, date);
  const endsAt = new Date(startsAt.getTime() + slot.duration_min * 60_000);
  const { data, error } = await supabase
    .from("events")
    .insert({
      masjid_id: slot.masjid_id,
      speaker_id: speakerId,
      slot_id: slot.id,
      slot_date: date,
      title: slot.label,
      kind: slot.kind,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: "held",
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "That slot was already filled." : error.message };
  after(deliverNotifications);
  return { ok: true, id: data.id, conflicts: await conflictsFor(supabase, startsAt, endsAt, speakerId, slot.masjid_id, data.id) };
}

/** Moves a talk to another day, keeping its time of day and length. The masjid is asked about the new day. */
export async function moveTalk(eventId: string, newDate: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(eventId).success || !isIsoDate(newDate)) return { ok: false, error: "Unknown talk or date." };
  const { data: e } = await supabase.from("events").select("*, masjid:masjids(*)").eq("id", eventId).maybeSingle();
  if (!e) return { ok: false, error: "That talk no longer exists." };
  const startsAt = afterMaghrib(newDate, e.after_maghrib, e.masjid) ?? zonedToUtc(newDate, timeInZone(new Date(e.starts_at)));
  const endsAt = new Date(startsAt.getTime() + (new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime()));
  // A talk moved off its recurring slot's date no longer fills that slot.
  const keepsSlot = e.slot_id && e.slot_date === newDate;
  const { error } = await supabase
    .from("events")
    .update({
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      ...(keepsSlot ? {} : { slot_id: null, slot_date: null }),
      ...(e.status === "confirmed" && !e.outside_speaker && startsAt.toISOString() !== new Date(e.starts_at).toISOString() ? { status: "held" } : {}),
    })
    .eq("id", eventId);
  if (error) return { ok: false, error: error.message };
  after(deliverNotifications);
  return { ok: true, conflicts: await conflictsFor(supabase, startsAt, endsAt, e.speaker_id, e.masjid_id, e.id) };
}

/** Calls a talk off, or puts it back. Put back, the masjid is asked again. */
export async function setTalkCancelled(eventId: string, cancelled: boolean): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(eventId).success) return { ok: false, error: "Unknown talk." };
  const { data: talk } = await supabase.from("events").select("outside_speaker").eq("id", eventId).maybeSingle();
  // Someone the masjid booked itself needs no asking.
  const back = talk?.outside_speaker ? "confirmed" : "held";
  const change = supabase.from("events").update({ status: cancelled === true ? "cancelled" : back }).eq("id", eventId);
  const { data, error } = await (cancelled === true ? change.neq("status", "cancelled") : change.eq("status", "cancelled")).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data.length) return { ok: false, error: "Someone already changed that talk." };
  after(deliverNotifications);
  return { ok: true };
}

/** Whether a speaker is told about open dates at a masjid. Speakers can change it themselves. */
export async function setSpeakerMasjid(speakerId: string, masjidId: string, on: boolean): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(speakerId).success || !z.guid().safeParse(masjidId).success) return { ok: false, error: "Unknown speaker or masjid." };
  const table = supabase.from("speaker_masjids");
  const { error } = on
    ? await table.upsert({ speaker_id: speakerId, masjid_id: masjidId }, { ignoreDuplicates: true })
    : await table.delete().eq("speaker_id", speakerId).eq("masjid_id", masjidId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Swaps the speakers of two talks. */
export async function swapSpeakers(eventA: string, eventB: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(eventA).success || !z.guid().safeParse(eventB).success || eventA === eventB) return { ok: false, error: "Pick two different talks." };
  const { data } = await supabase.from("events").select("id, speaker_id").in("id", [eventA, eventB]);
  const a = data?.find((r) => r.id === eventA);
  const b = data?.find((r) => r.id === eventB);
  if (!a || !b) return { ok: false, error: "One of those talks no longer exists." };
  const [r1, r2] = await Promise.all([
    supabase.from("events").update({ speaker_id: b.speaker_id }).eq("id", a.id),
    supabase.from("events").update({ speaker_id: a.speaker_id }).eq("id", b.id),
  ]);
  if (r1.error || r2.error) return { ok: false, error: (r1.error ?? r2.error)!.message };
  after(deliverNotifications);
  return { ok: true };
}

// ------------------------------------------------- asking the masjid

/** An organizer heard the yes themselves (a call, a text). */
export async function confirmByHand(eventId: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(eventId).success) return { ok: false, error: "Unknown talk." };
  const { data, error } = await supabase.from("events").update({ status: "confirmed" }).eq("id", eventId).eq("status", "held").select("id");
  if (error) return { ok: false, error: error.message };
  if (!data.length) return { ok: false, error: "That talk is no longer waiting." };
  after(deliverNotifications);
  revalidatePath("/admin");
  return { ok: true };
}

const personSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter an email address").max(200)),
  confirms: z.string().optional().transform((v) => v === "on"),
});

/** Adds someone who hears about a masjid's bookings, and may confirm them. */
export async function addMasjidPerson(masjidId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(masjidId).success) return { error: "Unknown masjid." };
  const parsed = personSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await supabase.from("masjid_people").insert({ masjid_id: masjidId, ...parsed.data });
  if (error) return { error: error.code === "23505" ? "That address is already on this masjid’s list." : error.message };
  await supabase.rpc("send_app_link", { p_email: parsed.data.email });
  after(deliverNotifications);
  revalidatePath("/", "layout");
  return { ok: true, message: `${parsed.data.name} added.${emailReady() ? " They’ve been sent the app link." : ""}` };
}

export async function setPersonConfirms(personId: string, confirms: boolean): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(personId).success || typeof confirms !== "boolean") return { ok: false, error: "Unknown person." };
  const { error } = await supabase.from("masjid_people").update({ confirms }).eq("id", personId);
  if (error) return { ok: false, error: error.message };
  after(deliverNotifications);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeMasjidPerson(personId: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(personId).success) return { ok: false, error: "Unknown person." };
  const { error } = await supabase.from("masjid_people").delete().eq("id", personId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Emails someone the app link, with what they can do here. Only people who already have access. */
export async function sendAppLink(email: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  const { data, error } = await supabase.rpc("send_app_link", { p_email: String(email) });
  if (error) return { ok: false, error: error.message };
  if (data === "none") return { ok: false, error: "This address isn’t on the calendar." };
  if (data === "recent") return { ok: false, error: "They were sent it a few minutes ago." };
  after(deliverNotifications);
  return { ok: true };
}

const inviteSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100),
  email: z.string().trim().toLowerCase().max(200).email("Enter an email address"),
  role: z.enum(["speaker", "leader", "organizer"]),
  masjid: z.union([z.guid(), z.literal("")]).optional(),
});

/** Adds a speaker, a masjid's leader or an organizer, and sends them the app link. */
export async function invitePerson(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, organizer } = await requireOrganizer();
  const parsed = inviteSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, role, masjid } = parsed.data;
  if (role === "speaker") {
    const { data: all, error } = await supabase.from("speakers").select("email");
    if (error) return { error: error.message };
    if (all.some((s) => s.email?.trim().toLowerCase() === email)) return { error: "A speaker already has that address." };
    const added = await supabase.from("speakers").insert({ full_name: name, email });
    if (added.error) return { error: added.error.message };
  } else if (role === "leader") {
    if (!masjid) return { error: "Choose their masjid." };
    const { error } = await supabase.from("masjid_people").insert({ masjid_id: masjid, name, email, confirms: true });
    if (error) return { error: error.code === "23505" ? "That address is already on this masjid’s list." : error.message };
  } else {
    if (organizer.role !== "admin") return { error: "Only an owner can add admins." };
    // Never lower an admin who is invited again.
    const known = await Promise.all((["organizers", "organizer_invites"] as const).map((t) => supabase.from(t).select("email").eq("email", email).limit(1)));
    if (known.some((k) => k.data?.length)) return { error: "They’re already an admin." };
    const { error } = await supabase.rpc("grant_organizer", { p_email: email, p_role: "organizer" });
    if (error) return { error: error.message };
  }
  const { error: linkError } = await supabase.rpc("send_app_link", { p_email: email });
  after(deliverNotifications);
  revalidatePath("/", "layout");
  return { ok: true, message: emailReady() && !linkError ? `${name} has been sent the app link.` : `${name} can sign in now. Copy the app link and send it to them.` };
}

// -------------------------------------------------------------- Islamic dates

const adjustmentSchema = z.object({
  observance_key: z.string().min(1),
  hijri_year: z.coerce.number().int().min(1400).max(1600),
  offset_days: z.coerce.number().int().min(-2).max(2),
  confirmed: z.string().optional().transform((v) => v === "on"),
  note: z.string().trim().max(300).transform((v) => v || null),
});

export async function saveAdjustment(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await requireOrganizer();
  const parsed = adjustmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Could not read that change." };
  const v = parsed.data;
  const { error } =
    v.offset_days === 0 && !v.confirmed && !v.note
      ? await supabase.from("observance_adjustments").delete().eq("observance_key", v.observance_key).eq("hijri_year", v.hijri_year)
      : await supabase.from("observance_adjustments").upsert({ ...v, updated_by: userId, updated_at: new Date().toISOString() });
  if (error) return { error: error.message };
  return { ok: true, message: "Saved" };
}

// ----------------------------------------------------------------- organizers

/** Changes someone's role (organizer or admin); takes effect immediately. */
export async function setOrganizerRole(email: string, role: "organizer" | "admin"): Promise<FormState> {
  const { supabase, organizer } = await requireOrganizer();
  if (organizer.role !== "admin") return { error: "Only an owner can change roles." };
  if (!["organizer", "admin"].includes(role)) return { error: "Unknown role." };
  const { error } = await supabase.rpc("grant_organizer", { p_email: email, p_role: role });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Withdraws an invitation and removes that person's organizer access. */
export async function revokeInvite(email: string): Promise<FormState> {
  const { supabase, organizer } = await requireOrganizer();
  if (organizer.role !== "admin") return { error: "Only an owner can change admins." };
  const { error } = await supabase.from("organizer_invites").delete().eq("email", email);
  if (error) return { error: error.message };
  // Also take away access from someone who already signed in with that address.
  const { error: removeError } = await supabase.from("organizers").delete().eq("email", email);
  if (removeError) return { error: removeError.message };
  return { ok: true };
}

export async function signOut() {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient({ writeCookies: true });
  await supabase.auth.signOut();
  redirect("/");
}

// ------------------------------------------------- people who let themselves in

/** An organizer has looked at someone new: they are who the profile says, or `into`, who was here already. */
export async function settleNewcomer(id: string, into: string | null): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(id).success || (into !== null && !z.guid().safeParse(into).success)) return { ok: false, error: "Unknown person." };
  if (into) {
    const { data, error } = await supabase.rpc("join_profiles", { p_from: id, p_into: into });
    if (error) return { ok: false, error: error.message };
    if (data !== "ok") return { ok: false, error: "One of the two has changed. Reload the page and look again." };
    after(deliverNotifications);
  } else {
    const { error } = await supabase.from("speakers").update({ joined_at: null }).eq("id", id);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const whoSchema = z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().min(1).max(100) });

/** The speaker profiles with this address, whatever its capitals. */
async function profilesOf(supabase: Supabase, email: string) {
  const { data, error } = await supabase.from("speakers").select("id, email, active").not("email", "is", null);
  if (error) throw new Error(error.message);
  return data.filter((s) => s.email.trim().toLowerCase() === email);
}

async function organizes(supabase: Supabase, email: string) {
  const known = await Promise.all((["organizers", "organizer_invites"] as const).map((t) => supabase.from(t).select("email").eq("email", email).limit(1)));
  return known.some((k) => k.data?.length);
}

/** What someone is on the whole calendar. What they do for a masjid is apart (setMasjidPart). */
export async function setPersonRole(address: string, who: string, role: "speaker" | "organizer" | "admin"): Promise<QuickResult> {
  const { supabase, organizer } = await requireOrganizer();
  const parsed = whoSchema.safeParse({ email: address, name: who });
  if (!parsed.success || !["speaker", "organizer", "admin"].includes(role)) return { ok: false, error: "Unknown choice." };
  const { email, name } = parsed.data;
  if (organizer.role !== "admin") return { ok: false, error: "Only an owner can change roles." };
  if (email === organizer.email.toLowerCase()) return { ok: false, error: "You can’t change your own role." };
  if (role === "speaker") {
    // The profile first, so they are never left without any access.
    const profiles = await profilesOf(supabase, email);
    if (!profiles.some((s) => s.active)) {
      const { error } = profiles.length
        ? await supabase.from("speakers").update({ active: true }).eq("id", profiles[0].id)
        : await supabase.from("speakers").insert({ full_name: name, email });
      if (error) return { ok: false, error: error.message };
    }
    const res = await revokeInvite(email);
    if (res.error) return { ok: false, error: res.error };
  } else {
    const res = await setOrganizerRole(email, role);
    if (res.error) return { ok: false, error: res.error };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** What someone does for one masjid: nothing, only gets its news, or confirms its bookings. */
export async function setMasjidPart(address: string, who: string, masjidId: string, part: "none" | "news" | "confirms"): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  const parsed = whoSchema.safeParse({ email: address, name: who });
  if (!parsed.success || !z.guid().safeParse(masjidId).success || !["none", "news", "confirms"].includes(part)) return { ok: false, error: "Unknown choice." };
  const { email, name } = parsed.data;
  const { data: row, error } = await supabase.from("masjid_people").select("id").eq("masjid_id", masjidId).eq("email", email).maybeSingle();
  if (error) return { ok: false, error: error.message };
  const people = supabase.from("masjid_people"), confirms = part === "confirms";
  const saved = part === "none"
    ? await people.delete().eq("masjid_id", masjidId).eq("email", email)
    : row ? await people.update({ confirms }).eq("id", row.id) : await people.insert({ masjid_id: masjidId, name, email, confirms });
  if (saved.error) return { ok: false, error: saved.error.message };
  after(deliverNotifications);
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Ends everything this address can do here. Their talks stay as they are. The
 * switched-off profile is also what keeps them from joining again by signing in.
 */
export async function takeAwayAccess(address: string, who: string): Promise<QuickResult> {
  const { supabase, organizer } = await requireOrganizer();
  const parsed = whoSchema.safeParse({ email: address, name: who });
  if (!parsed.success) return { ok: false, error: "Unknown person." };
  const { email, name } = parsed.data;
  if (email === organizer.email.toLowerCase()) return { ok: false, error: "You can’t take away your own access." };
  if (await organizes(supabase, email)) {
    const res = await revokeInvite(email); // admins only
    if (res.error) return { ok: false, error: res.error };
  }
  const ids = (await profilesOf(supabase, email)).map((s) => s.id);
  const done = await Promise.all([
    ids.length
      ? supabase.from("speakers").update({ active: false, joined_at: null }).in("id", ids)
      : supabase.from("speakers").insert({ full_name: name, email, active: false }),
    supabase.from("masjid_people").delete().eq("email", email),
  ]);
  const failed = done.find((d) => d.error)?.error;
  if (failed) return { ok: false, error: failed.message };
  after(deliverNotifications);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function giveAccessBack(speakerId: string): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (!z.guid().safeParse(speakerId).success) return { ok: false, error: "Unknown person." };
  const { error } = await supabase.from("speakers").update({ active: true }).eq("id", speakerId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Whether anyone who signs in is let in as a speaker, or only people an organizer added. */
export async function setOpenSignIn(on: boolean): Promise<QuickResult> {
  const { supabase } = await requireOrganizer();
  if (typeof on !== "boolean") return { ok: false, error: "Unknown choice." };
  const { error } = await supabase.from("settings").update({ open_sign_in: on }).eq("id", true);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/people");
  return { ok: true };
}
