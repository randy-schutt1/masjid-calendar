"use client";

import { useActionState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/filter-bar";
import { inviteOrganizer, revokeInvite, type FormState } from "../actions";
import { useRouter } from "next/navigation";

export function InviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(inviteOrganizer, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="min-w-56 flex-1">
        <label htmlFor="invite-email" className="mb-1.5 block text-sm font-medium">Email</label>
        <Input id="invite-email" name="email" type="email" required placeholder="organizer@example.com" />
      </div>
      <select name="role" defaultValue="organizer" className={selectClass} aria-label="Role">
        <option value="organizer">Organizer</option>
        <option value="admin">Admin (can invite others)</option>
      </select>
      <Button type="submit" disabled={pending}>{pending ? "Inviting…" : "Invite"}</Button>
      {state.message && <p className="basis-full text-sm text-primary">{state.message}</p>}
      {state.error && <p className="basis-full text-sm text-destructive">{state.error}</p>}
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
