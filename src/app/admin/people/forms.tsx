"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormAction } from "@/components/use-form-action";
import { selectClass } from "@/components/filter-bar";
import { cn } from "@/lib/utils";
import { invitePerson, revokeInvite, setOrganizerRole, type FormState } from "../actions";
import { useRouter } from "next/navigation";

const ROLES = {
  speaker: { label: "Speaker", note: "They see the calendar, take open dates, and add their topics and speeches." },
  leader: { label: "Masjid leader", note: "They see their masjid’s dates, confirm or fill them, and can invite speakers." },
  organizer: { label: "Organizer", note: "They can see and change everything on the schedule." },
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

export function RevokeButton({ email }: { email: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pending}
      className="text-sm text-destructive hover:underline disabled:opacity-50"
      onClick={() => {
        if (!confirm(`Remove ${email}'s organizer access?`)) return;
        start(async () => {
          const res = await revokeInvite(email);
          if (res.error) alert(res.error);
          router.refresh();
        });
      }}
    >
      Remove
    </button>
  );
}

export function RoleSwitch({ email, role }: { email: string; role: "organizer" | "admin" }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <select
      aria-label={`Role for ${email}`}
      value={role}
      disabled={pending}
      className={`${selectClass} h-8 text-sm`}
      onChange={(e) => {
        const next = e.target.value as "organizer" | "admin";
        start(async () => {
          const res = await setOrganizerRole(email, next);
          if (res.error) alert(res.error);
          router.refresh();
        });
      }}
    >
      <option value="organizer">Organizer</option>
      <option value="admin">Admin</option>
    </select>
  );
}
