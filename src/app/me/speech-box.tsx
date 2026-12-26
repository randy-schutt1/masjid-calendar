"use client";

import { FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/filter-bar";
import { SpeechForm } from "@/components/speech-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { putSpeechOnTalk } from "./speaking-actions";

export type SpeechOption = { id: string; label: string; group: string };

/** The speech for one talk: add a new one, reuse a stored one, or take it off. */
export function SpeechBox({ eventId, current, library }: { eventId: string; current: { id: string; title: string } | null; library: SpeechOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<"new" | "reuse" | null>(null);
  const [pending, start] = useTransition();
  const put = (id: string | null, done: string) =>
    start(async () => {
      const res = await putSpeechOnTalk(eventId, id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(done);
      setOpen(null);
      router.refresh();
    });

  if (current) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <a href={`/speeches/${current.id}/file`} className="inline-flex min-h-9 items-center gap-1.5 font-medium text-primary hover:underline"><FileText className="size-4" aria-hidden />{current.title}</a>
        <button type="button" disabled={pending} className="min-h-9 text-muted-foreground hover:underline" onClick={() => put(null, "Taken off this talk. It’s still in your speeches.")}>Take off</button>
      </p>
    );
  }
  const groups = [...new Set(library.map((s) => s.group))];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="max-sm:h-11" aria-expanded={open === "new"} onClick={() => setOpen(open === "new" ? null : "new")}>Add your speech</Button>
        {library.length > 0 && <Button type="button" variant="ghost" className="max-sm:h-11" aria-expanded={open === "reuse"} onClick={() => setOpen(open === "reuse" ? null : "reuse")}>Reuse one</Button>}
      </div>
      {open === "new" && <SpeechForm eventId={eventId} onDone={() => setOpen(null)} />}
      {open === "reuse" && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            put(String(new FormData(e.currentTarget).get("speech")), "Speech added to this talk");
          }}
        >
          <label className="sr-only" htmlFor={`reuse-${eventId}`}>Stored speech</label>
          <select id={`reuse-${eventId}`} name="speech" required defaultValue="" className={cn(selectClass, "min-w-0 flex-1")}>
            <option value="" disabled>Choose a speech…</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {library.filter((s) => s.group === g).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </optgroup>
            ))}
          </select>
          <Button type="submit" className="max-sm:h-11" disabled={pending}>Use it</Button>
        </form>
      )}
    </div>
  );
}
