"use client";

import { startTransition, useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveSettings, type FormState } from "../actions";

export type Settings = { tell_speakers: boolean; tell_speakers_days: number; tell_leaders: boolean; tell_leaders_days: number };

export function SettingsForm({ settings: s }: { settings: Settings }) {
  const [dirty, setDirty] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, data) => {
    const res = await saveSettings(prev, data);
    if (res.ok) {
      setDirty(false);
      toast.success("Saved");
    }
    return res;
  }, {});
  const row = (name: "tell_speakers" | "tell_leaders", title: string, body: string, on: boolean, days: number, max: number) => (
    <div className="space-y-2 p-4">
      <label className="flex items-center gap-3 font-medium"><input type="checkbox" name={name} defaultChecked={on} className="size-5 accent-primary" /> {title}</label>
      <p className="text-sm text-muted-foreground">{body}</p>
      <label className="flex items-center gap-2 text-sm">
        <Input name={`${name}_days`} type="number" min={1} max={max} required defaultValue={days} className="w-20" /> days before the date
      </label>
    </div>
  );
  return (
    <form
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <div className="divide-y rounded-xl border bg-card">
        {row("tell_speakers", "Tell speakers when a date needs someone", "Goes to every speaker who chose that masjid, unless they’re away or already speaking that day. The first to accept gets the date, and the masjid confirms.", s.tell_speakers, s.tell_speakers_days, 90)}
        {row("tell_leaders", "Tell the masjid when a date is still open", "One email to the people there who can confirm bookings, with a button to say they already have someone.", s.tell_leaders, s.tell_leaders_days, 30)}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </div>
    </form>
  );
}
