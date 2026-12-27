"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteTalk, findConflicts, saveTalk, type Conflict, type FormState } from "@/app/admin/actions";
import { findTopicRepeatsFor } from "@/app/me/actions";
import { KIND_OPTIONS } from "@/lib/entities";
import { AFTER_MAGHRIB, afterMaghrib, type Place } from "@/lib/maghrib";
import { formatTime, isIsoDate, timeInZone } from "@/lib/time";
import type { RepeatNote } from "@/lib/topic-data";
import { TopicRepeatCallout } from "./topic-repeat-callout";
import { cn } from "@/lib/utils";
import { selectClass } from "./filter-bar";

type Option = { value: string; label: string };
export type TalkValues = {
  masjid_id: string;
  speaker_id: string;
  topic_id: string;
  series_id: string;
  slot_id: string;
  slot_date: string;
  title: string;
  kind: string;
  language: string;
  date: string;
  start: string;
  end: string;
  status: string;
  notes: string;
  after_maghrib: string;
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function addMinutes(hhmm: string, minutes: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function TalkForm({
  id,
  initial,
  masjids,
  speakers,
  topics,
  series,
}: {
  id: string | null;
  initial: TalkValues;
  masjids: (Option & { place: Place })[];
  speakers: Option[];
  topics: Option[];
  series: (Option & { speaker_id: string | null; masjid_id: string | null; topic_id: string | null })[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveTalk.bind(null, id), {});
  const [v, setV] = useState(initial);
  // Which date and masjid "Confirmed" was chosen for; the server asks the masjid again about any other.
  const [confirmedFor, setConfirmedFor] = useState(`${initial.masjid_id}|${initial.date}`);
  const [dirty, setDirty] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [repeats, setRepeats] = useState<RepeatNote[]>([]);
  const [deleting, startDelete] = useTransition();
  const titleTouched = useRef(!!initial.title);
  const err = state.fieldErrors ?? {};

  /** The start, when it follows Maghrib and the masjid and date are chosen. */
  const followed = (t: TalkValues) =>
    t.after_maghrib && isIsoDate(t.date) ? afterMaghrib(t.date, Number(t.after_maghrib), masjids.find((m) => m.value === t.masjid_id)?.place) : null;
  const maghrib = followed(v);

  const set = (patch: Partial<TalkValues>) => {
    setDirty(true);
    setV((old) => {
      const merged = { ...old, ...patch };
      const start = followed(merged);
      if (start) merged.start = timeInZone(start);
      // Keep the end time the same length after the start moves.
      if (merged.start && merged.start !== old.start && old.start && old.end) {
        const len = (Number(old.end.slice(0, 2)) * 60 + Number(old.end.slice(3))) - (Number(old.start.slice(0, 2)) * 60 + Number(old.start.slice(3)));
        if (len > 0) merged.end = addMinutes(merged.start, len);
      }
      // Suggest a title from the topic or series until the organizer types one.
      if (!titleTouched.current && (patch.topic_id !== undefined || patch.series_id !== undefined)) {
        const s = series.find((x) => x.value === merged.series_id);
        const t = topics.find((x) => x.value === merged.topic_id);
        merged.title = s ? `${s.label}${t ? `: ${t.label}` : ""}` : t?.label ?? merged.title;
      }
      // A different date or masjid has not been agreed yet.
      if (id && old.status === "confirmed" && ((patch.date && patch.date !== initial.date) || (patch.masjid_id && patch.masjid_id !== initial.masjid_id))) merged.status = "held";
      return merged;
    });
  };

  // Ask the server about overlaps whenever the when/who/where changes.
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!v.masjid_id || !v.date || !v.start || !v.end) return setConflicts([]);
      setConflicts(await findConflicts({ date: v.date, start: v.start, end: v.end, speaker_id: v.speaker_id, masjid_id: v.masjid_id, exclude: id }));
    }, 300);
    return () => clearTimeout(timer);
  }, [v.masjid_id, v.speaker_id, v.date, v.start, v.end, id]);

  // And about another speaker giving the same or a similar topic here within two weeks.
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!v.masjid_id || !v.speaker_id || !v.topic_id || !v.date || v.status === "cancelled") return setRepeats([]);
      setRepeats(await findTopicRepeatsFor({ date: v.date, masjid_id: v.masjid_id, speaker_id: v.speaker_id, topic_id: v.topic_id, exclude: id }));
    }, 300);
    return () => clearTimeout(timer);
  }, [v.masjid_id, v.speaker_id, v.topic_id, v.date, v.status, id]);

  const field = (name: keyof TalkValues, label: string, control: React.ReactNode, className?: string) => (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={`t-${name}`}>{label}</Label>
      {control}
      {err[name] && <p className="text-xs text-destructive">{err[name]}</p>}
    </div>
  );
  const select = (name: keyof TalkValues, options: Option[], placeholder: string, required = false) => (
    <select
      id={`t-${name}`}
      name={name}
      value={v[name]}
      required={required}
      onChange={(e) => {
        const patch: Partial<TalkValues> = { [name]: e.target.value };
        if (name === "series_id") {
          const s = series.find((x) => x.value === e.target.value);
          if (s?.speaker_id && !v.speaker_id) patch.speaker_id = s.speaker_id;
          if (s?.masjid_id && !v.masjid_id) patch.masjid_id = s.masjid_id;
          if (s?.topic_id && !v.topic_id) patch.topic_id = s.topic_id;
        }
        set(patch);
      }}
      className={cn(selectClass, "w-full")}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );

  return (
    <form action={action} data-dirty={dirty} className="space-y-6">
      <input type="hidden" name="slot_id" value={v.slot_id} />
      <input type="hidden" name="slot_date" value={v.slot_date} />
      <input type="hidden" name="$confirmed_for" value={confirmedFor} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Who & where</legend>
        {field("masjid_id", "Masjid *", select("masjid_id", masjids, "Choose a masjid…", true))}
        {field("speaker_id", "Speaker", select("speaker_id", speakers, "To be announced"))}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">When</legend>
        {field("date", "Date *", <Input id="t-date" type="date" name="date" required value={v.date} onChange={(e) => set({ date: e.target.value, slot_date: v.slot_id && e.target.value !== v.slot_date ? "" : v.slot_date, slot_id: v.slot_id && e.target.value !== v.slot_date ? "" : v.slot_id })} />)}
        {field("start", "Starts *", <Input id="t-start" type="time" name="start" required readOnly={!!maghrib} className={cn(maghrib && "bg-muted")} value={v.start} onChange={(e) => set({ start: e.target.value })} />)}
        {field("end", "Ends *", <Input id="t-end" type="time" name="end" required value={v.end} onChange={(e) => set({ end: e.target.value })} />)}
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="t-after_maghrib">Follows Maghrib</Label>
          {select("after_maghrib", AFTER_MAGHRIB, "No, use the start time")}
          {v.after_maghrib && (
            <p className="text-xs text-muted-foreground">
              {maghrib ? `${formatTime(maghrib)} that day. It moves with sunset if you change the date or masjid.` : "Choose the masjid and date to see the time."}
            </p>
          )}
        </div>
      </fieldset>

      {conflicts.length > 0 && (
        <div role="alert" className="rounded-xl border border-gold bg-gold-soft p-4 text-sm text-accent-foreground">
          <p className="font-semibold">Heads up — this overlaps with:</p>
          <ul className="mt-1 list-disc space-y-0.5 ps-5">
            {conflicts.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/talks/${c.id}`} className="font-medium underline" target="_blank">{c.title}</Link> ({fmt(c.starts_at)}) —{" "}
                {c.reason === "speaker" ? `${c.speaker ?? "this speaker"} is already speaking at ${c.masjid}` : `${c.masjid} already has a talk then`}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs opacity-80">You can still save if this is intended (for example, two halls).</p>
        </div>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">What</legend>
        {field("topic_id", "Topic", select("topic_id", topics, "The speaker will choose"), "sm:col-span-2")}
        {repeats.length > 0 && <TopicRepeatCallout repeats={repeats} linkTalks className="sm:col-span-2" />}
        {field(
          "title",
          "Title *",
          <Input id="t-title" name="title" required value={v.title} onChange={(e) => { titleTouched.current = true; set({ title: e.target.value }); }} />,
          "sm:col-span-2",
        )}
      </fieldset>

      <details className="rounded-lg border px-4 py-3" open={!!(err.kind || err.language || err.notes || err.series_id)}>
        <summary className="cursor-pointer font-medium text-primary">More details</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {field("kind", "Type", select("kind", KIND_OPTIONS, "Choose…", true))}
        {field("language", "Language", <Input id="t-language" name="language" value={v.language} onChange={(e) => set({ language: e.target.value })} placeholder="English" />)}
        {field("series_id", "Part of a series", select("series_id", series, "Not part of a series"))}
        {field("notes", "Notes (shown publicly)", <Textarea id="t-notes" name="notes" rows={3} value={v.notes} onChange={(e) => set({ notes: e.target.value })} />, "sm:col-span-2")}
        </div>
      </details>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Status</legend>
        <div className="flex flex-wrap gap-2">
          {[
            { value: "held", label: "Ask the masjid", hint: "On hold until they confirm" },
            { value: "confirmed", label: "Confirmed", hint: "The masjid has said yes" },
            { value: "draft", label: "Draft", hint: "Only admins see it" },
            { value: "cancelled", label: "Cancelled", hint: "Shown crossed out" },
          ].map((s) => (
            <label key={s.value} className={cn("cursor-pointer rounded-lg border px-3 py-2 text-sm", v.status === s.value && "border-primary bg-secondary")}>
              <input type="radio" name="status" value={s.value} checked={v.status === s.value} onChange={() => { set({ status: s.value }); if (s.value === "confirmed") setConfirmedFor(`${v.masjid_id}|${v.date}`); }} className="sr-only" />
              <span className="font-medium">{s.label}</span>
              <span className="block text-xs text-muted-foreground">{s.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {state.error && (
        <p className="text-sm text-destructive">
          {state.error}
          {/* Errors on fields with no visible input (e.g. the recurring slot). */}
          {Object.entries(err)
            .filter(([k]) => !["masjid_id", "speaker_id", "date", "start", "end", "topic_id", "series_id", "title", "kind", "language", "notes"].includes(k))
            .map(([k, m]) => ` ${k}: ${m}`)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : id ? "Save changes" : "Add talk"}</Button>
        {id && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={deleting}
            onClick={() => {
              if (!confirm("Delete this talk permanently? To keep it visible as cancelled, choose Cancelled instead.")) return;
              startDelete(async () => void (await deleteTalk(id)));
            }}
          >
            Delete
          </Button>
        )}
      </div>
    </form>
  );
}
