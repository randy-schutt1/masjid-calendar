"use client";

import Link from "next/link";
import { useState } from "react";
import { assignSpeaker, fillSlot, moveTalk, swapSpeakers } from "@/app/admin/actions";
import { useQuick } from "@/components/use-quick";
import type { TalkEvent } from "@/lib/data";
import type { OpenSlot } from "@/lib/schedule";
import { HIJRI_MONTHS, toHijri } from "@/lib/hijri";
import { dateInZone, formatDate, formatTime, partsOf } from "@/lib/time";
import { cn } from "@/lib/utils";

export type SpeakerOption = { id: string; name: string };

type Drag =
  | { kind: "speaker"; speakerId: string; name: string }
  | { kind: "name"; eventId: string; speakerId: string; name: string }
  | { kind: "talk"; eventId: string; title: string };

type Item = { type: "talk"; event: TalkEvent; at: string } | { type: "open"; slot: OpenSlot; at: string };

const speakerName = (e: TalkEvent) => e.speaker?.full_name ?? e.outside_speaker ?? null;

/** A month at a glance. Organizers drag speakers and talks around, or tap anything to open it beside the calendar. */
export function ScheduleBoard({
  days,
  monthStart,
  monthEnd,
  today,
  events,
  open,
  speakers,
  holidays,
  selected,
  base,
}: {
  days: string[];
  monthStart: string;
  monthEnd: string; // exclusive
  today: string;
  events: TalkEvent[];
  open: OpenSlot[];
  speakers: SpeakerOption[];
  /** Islamic dates by day. */
  holidays: Record<string, string>;
  /** The open talk or slot, as in its data attribute. */
  selected?: string;
  /** The page's address, ready for "talk=…" or "slot=…" to be added. */
  base: string;
}) {
  const { run, busy } = useQuick();
  const [dragging, setDragging] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const byDay = new Map<string, Item[]>();
  for (const e of events) {
    const d = dateInZone(new Date(e.starts_at));
    byDay.set(d, [...(byDay.get(d) ?? []), { type: "talk", event: e, at: e.starts_at }]);
  }
  for (const s of open) byDay.set(s.date, [...(byDay.get(s.date) ?? []), { type: "open", slot: s, at: s.startsAt }]);
  for (const list of byDay.values()) list.sort((a, b) => a.at.localeCompare(b.at));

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
    <div className="space-y-3">
      {/* Dragging needs a mouse; on a phone, tap a date instead. */}
      <div className="hidden flex-wrap items-center gap-1.5 md:flex">
        <p className="basis-full text-sm text-muted-foreground">Drag a speaker onto a date to book them. Drag a talk to another day to move it, or a name onto another talk to swap.</p>
        {speakers.map((s) => (
          <span
            key={s.id}
            data-speaker={s.id}
            {...source({ kind: "speaker", speakerId: s.id, name: s.name })}
            className="cursor-grab rounded-full border bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground active:cursor-grabbing"
          >
            {s.name}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <div className="min-w-[680px]">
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
                  {holidays[d] && <p className="rounded bg-gold-soft px-1 py-0.5 text-[11px] leading-tight font-medium text-accent-foreground">{holidays[d]}</p>}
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
          "relative cursor-grab rounded-md border bg-background p-1 shadow-xs active:cursor-grabbing",
          e.status === "cancelled" && "opacity-50 line-through",
          e.status === "draft" && "border-dashed",
          e.status === "held" && "border-dashed border-gold bg-gold-soft",
          (over === `talk:${e.id}` || selected === e.id) && "ring-2 ring-primary",
          busy === e.id && "animate-pulse",
        )}
        style={{ borderLeft: `3px solid ${e.masjid?.color ?? "#999"}` }}
        title={`${e.title} · ${e.masjid?.name ?? ""}`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-muted-foreground tabular-nums">{formatTime(e.starts_at)}</span>
        </div>
        {name && !e.speaker_id ? (
          <span className="my-0.5 inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold">{name}</span>
        ) : name ? (
          <span
            data-name={e.id}
            {...source({ kind: "name", eventId: e.id, speakerId: e.speaker_id!, name })}
            className="relative z-1 my-0.5 inline-block max-w-full cursor-grab truncate rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground"
          >
            {name}
          </span>
        ) : (
          <span className="my-0.5 inline-block rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground">No speaker</span>
        )}
        <Link href={`${base}talk=${e.id}`} scroll={false} draggable={false} className="block truncate leading-tight font-medium after:absolute after:inset-0 hover:underline">{e.title}</Link>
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
          "relative rounded-md border border-dashed border-open-slot-border bg-open-slot p-1 text-open-slot-foreground",
          (over === `slot:${key}` || selected === key) && "ring-2 ring-primary",
          busy === key && "animate-pulse",
        )}
        style={{ borderLeftColor: s.color, borderLeftStyle: "solid", borderLeftWidth: 3 }}
      >
        <span className="tabular-nums">{formatTime(s.startsAt)}</span>
        <Link href={`${base}slot=${s.slotId}&date=${s.date}`} scroll={false} draggable={false} className="block truncate font-medium leading-tight after:absolute after:inset-0 hover:underline">{s.label}</Link>
        {s.masjidName && <p className="mt-0.5 wrap-anywhere text-[11px] leading-tight">{s.masjidName}</p>}
        <p className="text-[10px] font-semibold">Needs a speaker</p>
      </div>
    );
  }

  return calendar;
}
