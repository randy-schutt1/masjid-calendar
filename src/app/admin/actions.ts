"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOrganizer } from "@/lib/auth";
import { ENTITIES, isEntityKey, type EntityKey } from "@/lib/entities";
import { isIsoDate, zonedToUtc } from "@/lib/time";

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

// ------------------------------------------------------------ simple entities

export async function saveEntity(entity: EntityKey, id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isEntityKey(entity)) return { error: "Unknown type." };
  const { supabase } = await requireOrganizer();
  const def = ENTITIES[entity];
  const parsed = def.schema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const query = id ? supabase.from(def.table).update(parsed.data).eq("id", id) : supabase.from(def.table).insert(parsed.data);
  const { error } = await query;
  if (error) return { error: error.message };
  redirect(`/admin/${entity}?saved=1`);
}

export async function deleteEntity(entity: EntityKey, id: string): Promise<FormState> {
  if (!isEntityKey(entity)) return { error: "Unknown type." };
  const { supabase } = await requireOrganizer();
  const { error } = await supabase.from(ENTITIES[entity].table).delete().eq("id", id);
  if (error) return { error: error.message };
  redirect(`/admin/${entity}?deleted=1`);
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
    status: z.enum(["draft", "confirmed", "cancelled"]),
    notes: z.string().trim().max(3000).transform((v) => v || null),
  })
  .refine((v) => v.end > v.start, { path: ["end"], message: "Ends before it starts" });

export async function saveTalk(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireOrganizer();
  const parsed = talkSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const { date, start, end, ...rest } = parsed.data;
  const row = { ...rest, starts_at: zonedToUtc(date, start).toISOString(), ends_at: zonedToUtc(date, end).toISOString() };

  const { data, error } = id
    ? await supabase.from("events").update(row).eq("id", id).select("id").single()
    : await supabase.from("events").insert(row).select("id").single();
  if (error) {
    if (error.code === "23505") return { error: "That recurring slot already has a talk on this date." };
    return { error: error.message };
  }
  const next = String(formData.get("$next") || "");
  redirect(next.startsWith("/admin") ? next : `/admin/talks?saved=${data.id}`);
}

export async function deleteTalk(id: string): Promise<FormState> {
  const { supabase } = await requireOrganizer();
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) return { error: error.message };
  redirect("/admin/talks?deleted=1");
}

export type Conflict = { id: string; title: string; starts_at: string; ends_at: string; reason: "speaker" | "masjid"; masjid: string | null; speaker: string | null };

/** Talks that overlap the proposed one (same speaker anywhere, or same masjid). Soft warning only. */
export async function findConflicts(input: { date: string; start: string; end: string; speaker_id: string; masjid_id: string; exclude?: string | null }): Promise<Conflict[]> {
  const { supabase } = await requireOrganizer();
  if (!isIsoDate(input.date) || !/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end) || input.end <= input.start) return [];
  if (!z.guid().safeParse(input.masjid_id).success) return [];
  const speaker = z.guid().safeParse(input.speaker_id).success ? input.speaker_id : null;
  const { data, error } = await supabase.rpc("event_conflicts", {
    p_starts_at: zonedToUtc(input.date, input.start).toISOString(),
    p_ends_at: zonedToUtc(input.date, input.end).toISOString(),
    p_speaker_id: speaker,
    p_masjid_id: input.masjid_id,
    p_exclude_id: input.exclude && z.guid().safeParse(input.exclude).success ? input.exclude : null,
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

export async function inviteOrganizer(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, organizer } = await requireOrganizer();
  if (organizer.role !== "admin") return { error: "Only admins can invite organizers." };
  const parsed = z
    .object({ email: z.string().trim().toLowerCase().email("Enter an email address"), role: z.enum(["organizer", "admin"]) })
    .safeParse(formObject(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await supabase.from("organizer_invites").upsert(parsed.data);
  if (error) return { error: error.message };
  return { ok: true, message: `Invited ${parsed.data.email}. They can sign in with that address now.` };
}

export async function revokeInvite(email: string): Promise<FormState> {
  const { supabase, organizer } = await requireOrganizer();
  if (organizer.role !== "admin") return { error: "Only admins can change organizers." };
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
