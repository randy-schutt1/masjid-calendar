"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addTimeOff, removeTimeOff, saveProfile, setMasjid, type Result } from "../speaking-actions";

type Saved = { ok: boolean; error?: string };

/** The masjids a speaker is willing to speak at. `save` lets an organizer choose for someone. */
export function MasjidChoice({ masjids, chosen, save = setMasjid }: { masjids: { id: string; name: string; city: string | null }[]; chosen: string[]; save?: (masjidId: string, on: boolean) => Promise<Saved> }) {
  const [, start] = useTransition();
  const [shown, flip] = useOptimistic(chosen, (now: string[], id: string) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {masjids.map((m) => (
        <li key={m.id}>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={shown.includes(m.id)}
              onChange={(e) => {
                const on = e.target.checked;
                start(async () => {
                  flip(m.id);
                  const res: Saved = await save(m.id, on);
                  if (!res.ok) toast.error(res.error ?? "Could not save that.");
                });
              }}
            />
            <span className="font-medium">{m.name}</span>
            <span className="text-sm text-muted-foreground">{m.city}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export function TimeOff({ rows, today }: { rows: { id: string; label: string; note: string | null }[]; today: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [removing, start] = useTransition();
  const [state, action, pending] = useActionState<Result, FormData>(async (prev, data) => {
    const res = await addTimeOff(prev, data);
    if (res.ok) {
      form.current?.reset();
      setDirty(false);
      router.refresh();
    }
    return res;
  }, { ok: true });
  return (
    <div className="space-y-3">
      {rows.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2">
              <span className="font-medium">{r.label}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{r.note}</span>
              <button
                type="button"
                disabled={removing}
                className="min-h-9 text-destructive hover:underline"
                aria-label={`Remove ${r.label}`}
                onClick={() =>
                  start(async () => {
                    const res = await removeTimeOff(r.id);
                    if (!res.ok) toast.error(res.error);
                    router.refresh();
                  })
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        ref={form}
        data-dirty={dirty}
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => action(data));
        }}
        className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-4"
      >
        <div className="space-y-1.5"><Label htmlFor="off-from">First day away</Label><Input id="off-from" name="starts_on" type="date" min={today} required /></div>
        <div className="space-y-1.5"><Label htmlFor="off-to">Last day</Label><Input id="off-to" name="ends_on" type="date" min={today} /></div>
        <div className="space-y-1.5"><Label htmlFor="off-note">Note (optional)</Label><Input id="off-note" name="note" maxLength={200} /></div>
        <Button type="submit" className="max-sm:h-11" disabled={pending}>{pending ? "Adding…" : "Add"}</Button>
        {!state.ok && <p role="alert" className="text-sm text-destructive sm:col-span-4">{state.error}</p>}
      </form>
    </div>
  );
}

export type Profile = { full_name: string; title: string | null; bio: string | null; languages: string[]; phone: string | null; email: string | null; email_open_dates: boolean };

export function ProfileForm({ profile: p }: { profile: Profile }) {
  const [dirty, setDirty] = useState(false);
  const [state, action, pending] = useActionState<Result, FormData>(async (prev, data) => {
    const res = await saveProfile(prev, data);
    if (res.ok) {
      setDirty(false);
      toast.success("Saved");
    }
    return res;
  }, { ok: true });
  return (
    <form
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-4"
    >
      <div className="space-y-1.5"><Label htmlFor="p-title">Title</Label><Input id="p-title" name="title" defaultValue={p.title ?? ""} maxLength={50} placeholder="Imam, Ustadha…" /></div>
      <div className="space-y-1.5 sm:col-span-3"><Label htmlFor="p-name">Name</Label><Input id="p-name" name="full_name" defaultValue={p.full_name} maxLength={100} required autoComplete="name" /></div>
      <div className="space-y-1.5 sm:col-span-4"><Label htmlFor="p-bio">About you</Label><Textarea id="p-bio" name="bio" defaultValue={p.bio ?? ""} maxLength={2000} rows={3} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="p-lang">Languages, separated by commas</Label><Input id="p-lang" name="languages" defaultValue={p.languages.join(", ")} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="p-phone">Phone (only organizers see it)</Label><Input id="p-phone" name="phone" type="tel" defaultValue={p.phone ?? ""} maxLength={50} autoComplete="tel" /></div>
      <label className="flex min-h-9 items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" name="email_open_dates" defaultChecked={p.email_open_dates} className="size-4 accent-primary" /> Email me when one of my masjids needs a speaker</label>
      <p className="text-sm text-muted-foreground sm:col-span-4">You sign in and get emails at {p.email}. Ask an organizer to change it.</p>
      <div className="flex items-center gap-3 sm:col-span-4">
        <Button type="submit" className="max-sm:h-11" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        {!state.ok && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </div>
    </form>
  );
}
