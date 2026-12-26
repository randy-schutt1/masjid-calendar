"use client";

import { joinCalendar } from "@/app/login/join";
import { useFormAction } from "@/components/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The one question for someone new. A right answer leaves this page. */
export function JoinForm({ name }: { name: string }) {
  const { state, pending, onSubmit } = useFormAction<{ error?: string }>(joinCalendar);
  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-3 text-start">
      <div className="space-y-1.5">
        <Label htmlFor="join-name">Your name</Label>
        <Input id="join-name" name="name" required minLength={2} maxLength={100} defaultValue={name} autoComplete="name" className="h-11" />
      </div>
      <Button type="submit" className="h-11 w-full" disabled={pending}>{pending ? "Opening…" : "Open the calendar"}</Button>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
