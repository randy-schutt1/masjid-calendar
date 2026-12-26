"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormAction } from "@/components/use-form-action";
import { selectClass } from "@/components/filter-bar";
import { cn } from "@/lib/utils";
import { giveAccessBack, invitePerson, setMasjidPart, setOpenSignIn, setPersonRole, settleNewcomer, takeAwayAccess, type FormState, type QuickResult } from "../actions";

const ROLES = {
  speaker: { label: "Speaker", note: "They see the calendar, take open dates, and add their topics and speeches." },
  leader: { label: "Masjid leader", note: "They see their masjid’s dates, confirm or fill them, and can invite speakers." },
  organizer: { label: "Admin", note: "They run the schedule: book speakers, change talks, and add people." },
};
type Role = keyof typeof ROLES;

export function InviteForm({ masjids, admin, canEmail }: { masjids: { id: string; name: string }[]; admin: boolean; canEmail: boolean }) {
  const [role, setRole] = useState<Role>("speaker");
  const { state, pending, onSubmit } = useFormAction<FormState>(invitePerson, () => setRole("speaker"));
  const field = "min-w-52 flex-1 space-y-1.5";
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap gap-3">
        <div className={field}><Label htmlFor="invite-name">Name</Label><Input id="invite-name" name="name" required maxLength={100} className="h-11" /></div>
        <div className={field}><Label htmlFor="invite-email">Email</Label><Input id="invite-email" name="email" type="email" required maxLength={200} className="h-11" /></div>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className={field}>
          <Label htmlFor="invite-role">They are a</Label>
          <select id="invite-role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={cn(selectClass, "h-11 w-full")}>
            {(Object.keys(ROLES) as Role[]).filter((r) => admin || r !== "organizer").map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
          </select>
        </div>
        {role === "leader" && (
          <div className={field}>
            <Label htmlFor="invite-masjid">Masjid</Label>
            <select id="invite-masjid" name="masjid" required defaultValue="" className={cn(selectClass, "h-11 w-full")}>
              <option value="">Choose…</option>
              {masjids.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{ROLES[role].note}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="h-11" disabled={pending}>{pending ? "Adding…" : canEmail ? "Add and send the app link" : "Add"}</Button>
        {(state.message || state.error) && <p aria-live="polite" className={cn("text-sm", state.error ? "text-destructive" : "text-primary")}>{state.error ?? state.message}</p>}
      </div>
    </form>
  );
}

function useQuick() {
  const [pending, start] = useTransition();
  const run = (change: () => Promise<QuickResult>, done: string) =>
    start(async () => {
      const res = await change();
      if (res.ok) toast.success(done);
      else toast.error(res.error ?? "Could not save that.");
    });
  return { pending, run };
}

/** Someone who let themselves in: are they already on the calendar under another profile? */
export function Newcomer({ id, name, email, guess, profiles }: { id: string; name: string; email: string; guess: string | null; profiles: { id: string; name: string }[] }) {
  const { pending, run } = useQuick();
  const [into, setInto] = useState(guess ?? "");
  const same = profiles.find((p) => p.id === into);
  return (
    <li data-newcomer={email} className="space-y-3 p-4">
      <p className="wrap-anywhere"><span className="font-semibold">{name}</span> <span className="text-sm text-muted-foreground">{email}</span></p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1 space-y-1.5">
          <Label htmlFor={`same-${id}`}>Already on the calendar as</Label>
          <select id={`same-${id}`} value={into} onChange={(e) => setInto(e.target.value)} className={cn(selectClass, "h-11 w-full")}>
            <option value="">Nobody, they’re new</option>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <Button className="h-11" disabled={pending} onClick={() => run(() => settleNewcomer(id, into || null), same ? `${name} now has ${same.name}’s talks.` : `${name} is on the calendar.`)}>
          {same ? `Yes, this is ${same.name}` : "OK, keep them"}
        </Button>
        <TakeAway email={email} name={name} />
      </div>
    </li>
  );
}

export function TakeAway({ email, name }: { email: string; name: string }) {
  const { pending, run } = useQuick();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 text-destructive"
      aria-label={`Remove ${name}`}
      disabled={pending}
      onClick={() => confirm(`Remove ${name}? They can’t open the calendar any more. Talks they’re booked for stay as they are.`) && run(() => takeAwayAccess(email, name), `${name} no longer has access.`)}
    >
      Remove
    </Button>
  );
}

// The database calls an admin "organizer" and an owner "admin".
const CALENDAR_ROLES = {
  speaker: { label: "Speaker: takes dates", now: "a speaker" },
  organizer: { label: "Admin: runs the schedule", now: "an admin" },
  admin: { label: "Owner: also picks admins", now: "an owner" },
} as const;
type CalendarRole = keyof typeof CALENDAR_ROLES;

/** `role` is null for someone who only answers for a masjid. */
export function RoleSwitch({ email, name, role }: { email: string; name: string; role: CalendarRole | null }) {
  const { pending, run } = useQuick();
  return (
    <select
      aria-label={`Role of ${name}`}
      value={role ?? ""}
      disabled={pending}
      className={cn(selectClass, "h-11 min-w-0 flex-1 text-base sm:text-sm")}
      onChange={(e) => {
        const next = e.target.value as CalendarRole;
        if (next === "admin" && !confirm(`Make ${name} an owner? They could then change anyone’s role, yours too.`)) return;
        run(() => setPersonRole(email, name, next), `${name} is now ${CALENDAR_ROLES[next].now}.`);
      }}
    >
      {!role && <option value="">Masjid only</option>}
      {(Object.keys(CALENDAR_ROLES) as CalendarRole[]).map((r) => <option key={r} value={r}>{CALENDAR_ROLES[r].label}</option>)}
    </select>
  );
}

/** What they do for one masjid. */
export function MasjidPart({ email, name, masjid, part }: { email: string; name: string; masjid: { id: string; name: string }; part: "none" | "news" | "confirms" }) {
  const { pending, run } = useQuick();
  return (
    <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      {masjid.name}
      <select
        value={part}
        disabled={pending}
        className={cn(selectClass, "h-11")}
        onChange={(e) => {
          const next = e.target.value as typeof part;
          run(() => setMasjidPart(email, name, masjid.id, next), next === "confirms" ? `${name} can confirm for ${masjid.name}.` : next === "news" ? `${name} gets the news of ${masjid.name}.` : `${name} is off ${masjid.name}’s list.`);
        }}
      >
        <option value="none">Not involved</option>
        <option value="news">Gets the news</option>
        <option value="confirms">Confirms bookings</option>
      </select>
    </label>
  );
}

export function GiveBack({ id, name }: { id: string; name: string }) {
  const { pending, run } = useQuick();
  return <Button variant="outline" className="h-11" disabled={pending} onClick={() => run(() => giveAccessBack(id), `${name} can sign in again.`)}>Give access back</Button>;
}

export function OpenSignIn({ on }: { on: boolean }) {
  const { pending, run } = useQuick();
  return (
    <label className="flex items-start gap-3 rounded-xl border bg-card p-4">
      <input
        type="checkbox"
        className="mt-0.5 size-5 accent-primary"
        checked={on}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          run(() => setOpenSignIn(next), next ? "Anyone who signs in gets in." : "Only people you add can get in.");
        }}
      />
      <span>
        <span className="block font-medium">Let anyone who signs in use the calendar</span>
        <span className="block text-sm text-muted-foreground">They give their name and come in as a speaker, and you’re emailed. Turn this off, and only people you add can get in. Nobody already here loses access.</span>
      </span>
    </label>
  );
}
