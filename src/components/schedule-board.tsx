"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { assignSpeaker, fillSlot, moveTalk, swapSpeakers, type QuickResult } from "@/app/admin/actions";
import { kindLabel } from "@/components/kind-label";
import { selectClass } from "@/components/filter-bar";
import type { TalkEvent } from "@/lib/data";
import { HIJRI_MONTHS, toHijri } from "@/lib/hijri";
import { dateInZone, formatDate, formatTime, partsOf } from "@/lib/time";
import { cn } from "@/lib/utils";

export type OpenSlot = {
  slotId: string;
  date: string;
  startsAt: string;
  endsAt: string;
  label: string;
  masjidId: string;
  masjidName: string;
  color: string;
};
export type SpeakerOption = { id: string; name: string };

type Drag =
  | { kind: "speaker"; speakerId: string; name: string }
  | { kind: "name"; eventId: string; speakerId: string; name: string }
  | { kind: "talk"; eventId: string; title: string };

type Item = { type: "talk"; event: TalkEvent; at: string } | { type: "open"; slot: OpenSlot; at: string };

const speakerName = (e: TalkEvent) => e.speaker?.full_name ?? e.outside_speaker ?? null;

export function ScheduleBoard({
  view,
  days,
  monthStart,
  monthEnd,
  today,
  events,
  open,
  speakers,
}: {
  view: "calendar" | "list";
  days: string[];
  monthStart: string;
  monthEnd: string; // exclusive
  today: string;
  events: TalkEvent[];
  open: OpenSlot[];
  speakers: SpeakerOption[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const byDay = new Map<string, Item[]>();
  for (const e of events) {
    const d = dateInZone(new Date(e.starts_at));
    byDay.set(d, [...(byDay.get(d) ?? []), { type: "talk", event: e, at: e.starts_at }]);
  }
  for (const s of open) byDay.set(s.date, [...(byDay.get(s.date) ?? []), { type: "open", slot: s, at: s.startsAt }]);
  for (const list of byDay.values()) list.sort((a, b) => a.at.localeCompare(b.at));

  /** Runs a quick edit, tells the organizer what happened, then reloads the board's data. */
  function run(key: string, done: string, action: () => Promise<QuickResult | QuickResult[]>) {
    setBusy(key);
    start(async () => {
      const results = [await action()].flat();
      const failed = results.find((r) => !r.ok);
      if (failed) toast.error(failed.error ?? "Could not save that change.");
      else {
        const conflicts = results.flatMap((r) => r.conflicts ?? []);
        if (conflicts.length) {
          toast.warning(`${done} — but it overlaps:`, {
            description: conflicts
              .map((c) => (c.reason === "speaker" ? `${c.speaker} is also at ${c.masjid} (${formatTime(c.starts_at)})` : `${c.masjid} already has “${c.title}” then`))
              .join("\n"),
            duration: 8000,
          });
        } else toast.success(done);
      }
      router.refresh();
      setBusy(null);
    });
  }

  // ---------------------------------------------------------------- dropping

  function dropOnDay(day: string) {
    const d = dragging;
    if (d?.kind !== "talk") return;
    run(d.eventId, `Moved “${d.title}” to ${formatDate(day, { weekday: "short", month: "short", day: "numeric" })}`, () => moveTalk(d.eventId, day));
  }

  function dropOnTalk(target: TalkEvent) {
    const d = dragging;
    if (!d) return;
    if (d.kind === "speaker") {
      run(target.id, `${d.name} is now on “${target.title}”`, () => assignSpeaker(target.id, d.speakerId));
    } else if (d.kind === "name" && d.eventId !== target.id) {
      const other = speakerName(target);
      run(target.id, other ? `Swapped ${d.name} and ${other}` : `Moved ${d.name} to “${target.title}”`, () => swapSpeakers(d.eventId, target.id));
    }
  }

  function dropOnSlot(slot: OpenSlot) {
    const d = dragging;
    if (!d || d.kind === "talk") return;
    const key = slot.slotId + slot.date;
    if (d.kind === "speaker") run(key, `${d.name} is on hold for ${slot.label} until the masjid confirms`, () => fillSlot(slot.slotId, slot.date, d.speakerId));
    else
      run(key, `Moved ${d.name} to ${slot.label}`, async () => {
        const filled = await fillSlot(slot.slotId, slot.date, d.speakerId);
        return filled.ok ? [filled, await assignSpeaker(d.eventId, null)] : filled;
      });
  }

  const target = (id: string, accept: (d: Drag) => boolean, onDrop: () => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (dragging && accept(dragging)) {
        e.preventDefault();
        e.stopPropagation();
        if (over !== id) setOver(id);
      }
    },
    onDragLeave: () => setOver((o) => (o === id ? null : o)),
    onDrop: (e: React.DragEvent) => {
      if (!dragging || !accept(dragging)) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      onDrop();
      setDragging(null);
    },
  });

  const source = (d: Drag) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      setDragging(d);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "name" in d ? d.name : d.title);
    },
    onDragEnd: () => {
      setDragging(null);
      setOver(null);
    },
  });

  // -------------------------------------------------------------- calendar

  const calendar = (
    <div className="grid gap-4 lg:grid-cols-[1fr_12rem]">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-7 border-b bg-muted/60 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className={cn("py-2", d === "Fri" && "text-primary")}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const inMonth = d >= monthStart && d < monthEnd;
              const h = toHijri(d);
              return (
                <div
                  key={d}
                  data-day={d}
                  {...target(`day:${d}`, (x) => x.kind === "talk", () => dropOnDay(d))}
                  className={cn(
                    "min-h-32 space-y-1 border-r border-b p-1.5 text-xs [&:nth-child(7n)]:border-r-0",
                    !inMonth && "bg-muted/30",
                    over === `day:${d}` && "bg-secondary ring-2 ring-primary ring-inset",
                  )}
                >
                  <div className="flex items-baseline justify-between">
                    <span className={cn("inline-flex size-6 items-center justify-center rounded-full text-sm font-semibold tabular-nums", d === today && "bg-primary text-primary-foreground", !inMonth && "text-muted-foreground/60")}>
                      {partsOf(d).d}
                    </span>
                    <span className="text-[10px] text-muted-foreground tabular-nums">{h.d === 1 ? HIJRI_MONTHS[h.m - 1] : h.d}</span>
                  </div>
                  {(byDay.get(d) ?? []).map((item) =>
                    item.type === "talk" ? (
                      talkChip(item.event)
                    ) : (
                      slotChip(item.slot)
                    ),
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <aside className="space-y-2 self-start rounded-xl border bg-card p-3 lg:sticky lg:top-2">
        <p className="text-sm font-semibold">Speakers</p>
        <p className="text-xs text-muted-foreground">Drag a name onto a talk or an open slot.</p>
        <ul className="flex flex-wrap gap-1.5 lg:flex-col">
          {speakers.map((s) => (
            <li
              key={s.id}
              data-speaker={s.id}
              {...source({ kind: "speaker", speakerId: s.id, name: s.name })}
              className="cursor-grab rounded-full border bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground active:cursor-grabbing"
            >
              {s.name}
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
          <p>• Drag a <strong>name on a talk</strong> onto another talk to swap them.</p>
          <p>• Drag a <strong>talk</strong> to another day to move it.</p>
        </div>
      </aside>
    </div>
  );

  function talkChip(e: TalkEvent) {
    const name = speakerName(e);
    return (
      <div
        key={e.id}
        data-event={e.id}
        {...source({ kind: "talk", eventId: e.id, title: e.title })}
        {...target(`talk:${e.id}`, (x) => x.kind === "speaker" || (x.kind === "name" && x.eventId !== e.id), () => dropOnTalk(e))}
        className={cn(
          "cursor-grab rounded-md border bg-background p-1 shadow-xs active:cursor-grabbing",
          e.status === "cancelled" && "opacity-50 line-through",
          e.status === "draft" && "border-dashed",
          e.status === "held" && "border-dashed border-gold bg-gold-soft",
          over === `talk:${e.id}` && "ring-2 ring-primary",
          busy === e.id && pending && "animate-pulse",
        )}
        style={{ borderLeft: `3px solid ${e.masjid?.color ?? "#999"}` }}
        title={`${e.title} · ${e.masjid?.name ?? ""}`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-muted-foreground tabular-nums">{formatTime(e.starts_at)}</span>
          <Link href={`/admin/talks/${e.id}`} className="text-[10px] text-primary hover:underline" draggable={false}>edit</Link>
        </div>
        {name && !e.speaker_id ? (
          <span className="my-0.5 inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold">{name}</span>
        ) : name ? (
          <span
            data-name={e.id}
            {...source({ kind: "name", eventId: e.id, speakerId: e.speaker_id!, name })}
            className="my-0.5 inline-block max-w-full cursor-grab truncate rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground"
          >
            {name}
          </span>
        ) : (
          <span className="my-0.5 inline-block rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground">No speaker</span>
        )}
        <p className="truncate leading-tight">{e.title}</p>
        {e.status === "held" && <p className="text-[10px] font-semibold text-accent-foreground">Waiting for the masjid</p>}
        {e.masjid && <p className="mt-0.5 wrap-anywhere text-[11px] leading-tight text-muted-foreground">{e.masjid.name}</p>}
      </div>
    );
  }

  function slotChip(s: OpenSlot) {
    const key = s.slotId + s.date;
    return (
      <div
        key={key}
        data-slot={key}
        {...target(`slot:${key}`, (x) => x.kind !== "talk", () => dropOnSlot(s))}
        title={s.masjidName || undefined}
        className={cn(
          "rounded-md border border-dashed border-open-slot-border bg-open-slot p-1 text-open-slot-foreground",
          over === `slot:${key}` && "ring-2 ring-primary",
          busy === key && pending && "animate-pulse",
        )}
        style={{ borderLeftColor: s.color, borderLeftStyle: "solid", borderLeftWidth: 3 }}
      >
        <span className="tabular-nums">{formatTime(s.startsAt)}</span>
        <p className="truncate font-medium leading-tight">{s.label}</p>
        {s.masjidName && <p className="mt-0.5 wrap-anywhere text-[11px] leading-tight">{s.masjidName}</p>}
        <p className="text-[10px] font-semibold">Open — drop a name</p>
      </div>
    );
  }

  // ------------------------------------------------------------------ list

  const listDays = days.filter((d) => d >= monthStart && d < monthEnd && byDay.has(d));
  const list = (
    <div className="space-y-6">
      {listDays.length === 0 && <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Nothing scheduled this month.</p>}
      {listDays.map((d) => (
        <section key={d}>
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
            {formatDate(d)}
            {d === today && <span className="ms-2 rounded bg-primary px-1.5 py-0.5 text-[10px] text-primary-foreground">Today</span>}
          </h2>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {byDay.get(d)!.map((item) => {
              if (item.type === "talk") {
                const e = item.event;
                return (
                  <li key={e.id} data-event={e.id} className={cn("grid gap-2 p-3 sm:grid-cols-[5rem_1fr_14rem_auto] sm:items-center", busy === e.id && pending && "opacity-60", e.status === "cancelled" && "opacity-60")}>
                    <span className="text-sm font-semibold tabular-nums">{formatTime(e.starts_at)}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="size-2 rounded-full" style={{ background: e.masjid?.color }} />
                        {e.masjid?.name} · {kindLabel(e.kind)}
                        {e.status !== "confirmed" && <span className="font-semibold uppercase">· {e.status === "held" ? "waiting for the masjid" : e.status}</span>}
                      </span>
                      <span className={cn("block truncate font-medium", e.status === "cancelled" && "line-through")}>{e.title}</span>
                      {e.topic && <span className="block truncate text-xs text-muted-foreground">{e.topic.title}</span>}
                    </span>
                    <select
                      aria-label={`Speaker for ${e.title}`}
                      value={e.speaker_id ?? ""}
                      onChange={(ev) => {
                        const id = ev.target.value || null;
                        const label = speakers.find((s) => s.id === id)?.name;
                        run(e.id, label ? `${label} is now on “${e.title}”` : `Removed the speaker from “${e.title}”`, () => assignSpeaker(e.id, id));
                      }}
                      className={cn(selectClass, "w-full", !e.speaker_id && "border-dashed text-muted-foreground")}
                    >
                      <option value="">{e.outside_speaker ? `${e.outside_speaker} (booked by the masjid)` : "— No speaker —"}</option>
                      {speakers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                    <Link href={`/admin/talks/${e.id}`} className="text-sm text-primary hover:underline">Edit</Link>
                  </li>
                );
              }
              const s = item.slot;
              const key = s.slotId + s.date;
              return (
                <li key={key} data-slot={key} className={cn("grid gap-2 bg-open-slot p-3 text-open-slot-foreground sm:grid-cols-[5rem_1fr_14rem_auto] sm:items-center", busy === key && pending && "opacity-60")}>
                  <span className="text-sm font-semibold tabular-nums">{formatTime(s.startsAt)}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-xs">
                      <span className="size-2 rounded-full" style={{ background: s.color }} />
                      {s.masjidName} · recurring slot
                    </span>
                    <span className="block font-medium">{s.label} <span className="text-xs font-semibold">— Open</span></span>
                  </span>
                  <select
                    aria-label={`Speaker for ${s.label} on ${s.date}`}
                    value=""
                    onChange={(ev) => {
                      const id = ev.target.value;
                      if (!id) return;
                      const label = speakers.find((x) => x.id === id)?.name;
                      run(key, `${label} is on hold for ${s.label} until the masjid confirms`, () => fillSlot(s.slotId, s.date, id));
                    }}
                    className={cn(selectClass, "w-full border-dashed")}
                  >
                    <option value="">Assign a speaker…</option>
                    {speakers.map((x) => (
                      <option key={x.id} value={x.id}>{x.name}</option>
                    ))}
                  </select>
                  <Link href={`/admin/talks/new?slot=${s.slotId}&date=${s.date}`} className="text-sm text-primary hover:underline">More…</Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );

  return view === "calendar" ? calendar : list;
}
