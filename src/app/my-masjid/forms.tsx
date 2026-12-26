"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/filter-bar";
import { useFormAction } from "@/components/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { addOwnBooking, alreadyBooked, confirmBooking, inviteSpeaker, type ReplyState } from "./actions";

export function WaitingBooking({ masjid, id, startsAt, when, speaker, title, canAnswer }: { masjid: string; id: string; startsAt: string; when: string; speaker: string; title: string; canAnswer: boolean }) {
  const [pending, start] = useTransition();
  const [taken, setTaken] = useState(false);
  const [name, setName] = useState("");
  const run = (action: () => Promise<ReplyState>) =>
    start(async () => {
      const res = await action();
      if (res.error) toast.error(res.error);
      else toast.success(res.message);
    });
  return (
    <li className="space-y-3 rounded-xl border bg-card p-4" data-dirty={taken && name !== ""} data-booking={id}>
      <div>
        <p className="font-semibold">{when}</p>
        <p>{speaker}</p>
        <p className="text-sm text-muted-foreground">{title}</p>
      </div>
      {!canAnswer ? null : taken ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => alreadyBooked(masjid, id, startsAt, name));
          }}
        >
          <Label htmlFor={`name-${id}`}>Who is speaking that day?</Label>
          <Input id={`name-${id}`} required maxLength={100} autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11" disabled={pending || !name.trim()}>{pending ? "Saving…" : "Save"}</Button>
            <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={() => setTaken(false)}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button className="h-11" disabled={pending} onClick={() => run(() => confirmBooking(masjid, id, startsAt))}>{pending ? "Saving…" : "Confirm"}</Button>
          <Button variant="outline" className="h-11" disabled={pending} onClick={() => setTaken(true)}>We already have someone</Button>
        </div>
      )}
    </li>
  );
}

export function OwnBookingForm({ masjid, open, minDate }: { masjid: string; open: { value: string; label: string }[]; minDate: string }) {
  const [chosen, setChosen] = useState("");
  const { state, pending, onSubmit } = useFormAction<ReplyState>(addOwnBooking.bind(null, masjid), () => setChosen(""));
  // After a save the chosen date is no longer open: fall back to the first choice.
  const slot = chosen === "other" || open.some((o) => o.value === chosen) ? chosen : "";
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border bg-card p-4" data-dirty={slot !== ""}>
      <div className="space-y-1.5">
        <Label htmlFor="own-slot">Which date?</Label>
        <select id="own-slot" name="slot" required value={slot} onChange={(e) => setChosen(e.target.value)} className={cn(selectClass, "h-11 w-full")}>
          <option value="">Choose a date…</option>
          {open.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
          <option value="other">Another date or time…</option>
        </select>
      </div>
      {slot === "other" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="own-date">Date</Label><Input id="own-date" type="date" name="date" min={minDate} required className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="own-start">Starts</Label><Input id="own-start" type="time" name="start" required className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="own-end">Ends</Label><Input id="own-end" type="time" name="end" required className="h-11" /></div>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="own-name">Speaker’s name</Label>
        <Input id="own-name" name="name" required maxLength={100} className="h-11" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="h-11" disabled={pending}>{pending ? "Saving…" : "Add booking"}</Button>
        <p aria-live="polite" className={cn("text-sm", state.error ? "text-destructive" : "text-muted-foreground")}>{state.error ?? state.message}</p>
      </div>
    </form>
  );
}

export function InviteSpeakerForm({ masjid }: { masjid: string }) {
  const { state, pending, onSubmit } = useFormAction<ReplyState>(inviteSpeaker.bind(null, masjid));
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="invite-name">Name</Label><Input id="invite-name" name="name" required maxLength={100} className="h-11" /></div>
        <div className="space-y-1.5"><Label htmlFor="invite-email">Email</Label><Input id="invite-email" name="email" type="email" required maxLength={200} className="h-11" /></div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="h-11" disabled={pending}>{pending ? "Sending…" : "Send the app link"}</Button>
        <p aria-live="polite" className={cn("text-sm", state.error ? "text-destructive" : "text-muted-foreground")}>{state.error ?? state.message}</p>
      </div>
    </form>
  );
}
