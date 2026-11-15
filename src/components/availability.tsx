"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteAvailability, saveAvailability, type AvailabilityState } from "@/app/me/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WEEKDAY_NAMES } from "@/lib/availability";
import { cn } from "@/lib/utils";
import { selectClass } from "./filter-bar";

type Option = { value: string; label: string };

/** Adds one "I can speak then" window. Organizers also pick whose it is. */
export function AvailabilityForm({ masjids, speakers }: { masjids: Option[]; speakers?: Option[] }) {
  const [dirty, setDirty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(async (prev, data) => {
    const result = await saveAvailability(prev, data);
    if (result.ok) {
      form.current?.reset();
      setDirty(false);
      toast.success("Availability added");
    }
    return result;
  }, {});
  const err = state.fieldErrors ?? {};

  const field = (name: string, label: string, control: React.ReactNode, className?: string) => (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={`a-${name}`}>{label}</Label>
      {control}
      {err[name] && <p className="text-xs text-destructive">{err[name]}</p>}
    </div>
  );

  return (
    <form
      ref={form}
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-4 sm:grid-cols-6"
    >
      {speakers &&
        field(
          "speaker_id",
          "Speaker *",
          <select id="a-speaker_id" name="speaker_id" required defaultValue="" className={cn(selectClass, "w-full")}>
            <option value="" disabled>Choose a speaker…</option>
            {speakers.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>,
          "sm:col-span-6",
        )}
      {field(
        "weekday",
        "Day *",
        <select id="a-weekday" name="weekday" required defaultValue="5" className={cn(selectClass, "w-full")}>
          {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </select>,
        "sm:col-span-2",
      )}
      {field(
        "masjid_id",
        "Masjid",
        <select id="a-masjid_id" name="masjid_id" defaultValue="" className={cn(selectClass, "w-full")}>
          <option value="">Any masjid</option>
          {masjids.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>,
        "sm:col-span-4",
      )}
      {field("start_time", "From *", <Input id="a-start_time" type="time" name="start_time" required defaultValue="13:00" />, "sm:col-span-2")}
      {field("end_time", "Until *", <Input id="a-end_time" type="time" name="end_time" required defaultValue="15:00" />, "sm:col-span-2")}
      <fieldset className="space-y-1.5 sm:col-span-2">
        <legend className="text-sm font-medium">Preference</legend>
        <div className="flex gap-2 pt-1.5">
          {[
            { value: "preferred", label: "Preferred" },
            { value: "available", label: "If needed" },
          ].map((p) => (
            <label key={p.value} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm has-checked:border-primary has-checked:bg-secondary">
              <input type="radio" name="preference" value={p.value} defaultChecked={p.value === "preferred"} className="accent-primary" />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      {field("notes", "Note (optional)", <Input id="a-notes" name="notes" maxLength={500} placeholder="e.g. not during school holidays, Arabic or English" />, "sm:col-span-6")}
      <div className="flex items-center gap-3 sm:col-span-6">
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add availability"}</Button>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      </div>
    </form>
  );
}

export type AvailabilityRow = {
  id: string;
  weekday: number;
  start: string; // formatted, e.g. "1:00 PM"
  end: string;
  masjid: string | null;
  masjidColor?: string | null;
  preference: "preferred" | "available";
  notes: string | null;
  speaker?: string | null;
};

export function AvailabilityList({ rows, showSpeaker = false, empty }: { rows: AvailabilityRow[]; showSpeaker?: boolean; empty: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  if (rows.length === 0) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
          <span className="w-24 font-medium">{WEEKDAY_NAMES[r.weekday]}</span>
          <span className="tabular-nums text-muted-foreground">{r.start} – {r.end}</span>
          <span className="flex items-center gap-1.5">
            {r.masjidColor && <span className="size-2.5 rounded-full" style={{ background: r.masjidColor }} />}
            {r.masjid ?? "Any masjid"}
          </span>
          {showSpeaker && r.speaker && <span className="font-medium">{r.speaker}</span>}
          <span className={cn("rounded-full px-2 py-0.5 text-xs", r.preference === "preferred" ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground")}>
            {r.preference === "preferred" ? "Preferred" : "If needed"}
          </span>
          {r.notes && <span className="basis-full text-muted-foreground sm:basis-auto">{r.notes}</span>}
          <button
            type="button"
            disabled={busy}
            className="ms-auto text-xs text-destructive hover:underline disabled:opacity-50"
            onClick={() =>
              start(async () => {
                const res = await deleteAvailability(r.id);
                if (!res.ok) toast.error(res.error ?? "Could not remove it");
                router.refresh();
              })
            }
          >
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}
