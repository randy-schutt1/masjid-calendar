"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAttendance, releaseTalk } from "./speaking-actions";

/** "I'll be there" and "I can't make it" for one of the speaker's talks. */
export function TalkActions({ eventId, coming }: { eventId: string; coming: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const [reason, setReason] = useState("");

  if (leaving) {
    return (
      <form
        data-dirty={reason !== ""}
        className="space-y-2 rounded-lg bg-muted p-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await releaseTalk(eventId, reason);
            if (res.ok) toast.success("The organizers know, and the date is open for another speaker.");
            else toast.error(res.error);
            router.refresh();
          });
        }}
      >
        <label htmlFor={`why-${eventId}`} className="text-sm font-medium">Give this date back?</label>
        <Input id={`why-${eventId}`} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Reason for the organizers (optional)" />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="destructive" className="max-sm:h-11" disabled={pending}>{pending ? "Giving it back…" : "Yes, give it back"}</Button>
          <Button type="button" variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => (setLeaving(false), setReason(""))}>Keep it</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {coming ? (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary"><Check className="size-4" aria-hidden /> You’ll be there</span>
      ) : (
        <Button
          className="max-sm:h-11"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await confirmAttendance(eventId);
              if (!res.ok) toast.error(res.error);
              router.refresh();
            })
          }
        >
          I’ll be there
        </Button>
      )}
      <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => setLeaving(true)}>I can’t make it</Button>
    </div>
  );
}
