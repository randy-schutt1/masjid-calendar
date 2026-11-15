"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveAdjustment, type FormState } from "../actions";
import { selectClass } from "@/components/filter-bar";

export function AdjustRow({
  observanceKey,
  hijriYear,
  offset,
  confirmed,
  note,
  computedLabel,
  shownLabel,
  name,
  hijriLabel,
}: {
  observanceKey: string;
  hijriYear: number;
  offset: number;
  confirmed: boolean;
  note: string;
  computedLabel: string;
  shownLabel: string;
  name: string;
  hijriLabel: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAdjustment, {});
  // Edited since the last save result? A new result (after saving) clears it.
  const [editedAfter, setEditedAfter] = useState<FormState | null>(null);
  const dirty = editedAfter === state;
  const router = useRouter();
  // Show the shifted date right away (the action itself writes nothing to the page).
  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);
  return (
    <form action={action} onChange={() => setEditedAfter(state)} data-dirty={dirty} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <input type="hidden" name="observance_key" value={observanceKey} />
      <input type="hidden" name="hijri_year" value={hijriYear} />
      <div>
        <p className="font-medium">{name} <span className="text-sm font-normal text-muted-foreground">· {hijriLabel}</span></p>
        <p className="text-sm">
          {shownLabel}
          {offset !== 0 && <span className="text-muted-foreground"> (calculated: {computedLabel})</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="sr-only" htmlFor={`o-${observanceKey}-${hijriYear}`}>Shift</label>
        <select id={`o-${observanceKey}-${hijriYear}`} name="offset_days" defaultValue={String(offset)} className={selectClass}>
          <option value="-2">2 days earlier</option>
          <option value="-1">1 day earlier</option>
          <option value="0">As calculated</option>
          <option value="1">1 day later</option>
          <option value="2">2 days later</option>
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="confirmed" defaultChecked={confirmed} className="size-4 accent-[var(--primary)]" />
          Confirmed
        </label>
        <input name="note" defaultValue={note} placeholder="Note (e.g. local moon sighting)" className={`${selectClass} w-48`} />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        {state.ok && !dirty && <span className="text-xs text-primary">{state.message}</span>}
        {state.error && <span className="text-xs text-destructive">{state.error}</span>}
      </div>
    </form>
  );
}
