"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { answerDateRequest, type QuickResult } from "./actions";

export type AskedDate = {
  id: string;
  speaker: string;
  masjidId: string;
  masjid: string;
  when: string;
  date: string;
  start: string;
  end: string;
  topic: string | null;
  note: string | null;
  /** We suggested this date and the speaker has not answered yet. */
  suggested: boolean;
};

/** Speakers' requests for dates that weren't open: approve, suggest another, or say no. */
export function DateRequests({ items, masjids, today }: { items: AskedDate[]; masjids: { value: string; label: string }[]; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<{ id: string; what: "counter" | "decline" } | null>(null);
  const [pending, start] = useTransition();
  const run = (work: () => Promise<QuickResult>, done: string) =>
    start(async () => {
      const res = await work();
      if (res.ok) {
        toast.success(done);
        setOpen(null);
      } else toast.error(res.error ?? "Could not save your answer.");
      router.refresh();
    });

  return (
    <ul className="divide-y rounded-xl border bg-card text-sm">
      {items.map((r) => (
        <li key={r.id} data-asked={r.id} className="space-y-3 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">{r.speaker} · {r.when}</p>
              <p className="text-muted-foreground">{[r.masjid, r.topic].filter(Boolean).join(" · ")}</p>
              {r.note && <p className="text-muted-foreground">“{r.note}”</p>}
              {r.suggested && <p className="text-xs text-muted-foreground">You suggested this date. Waiting for the speaker.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {!r.suggested && <Button size="sm" disabled={pending} onClick={() => run(() => answerDateRequest(r.id, "approve"), `Approved. ${r.masjid} is being asked to confirm.`)}>Approve</Button>}
              <Button size="sm" variant="outline" disabled={pending} aria-expanded={open?.id === r.id && open.what === "counter"} onClick={() => setOpen({ id: r.id, what: "counter" })}>Suggest another date</Button>
              <Button size="sm" variant="ghost" disabled={pending} aria-expanded={open?.id === r.id && open.what === "decline"} onClick={() => setOpen({ id: r.id, what: "decline" })}>Say no</Button>
            </div>
          </div>
          {open?.id === r.id && (
            <form
              data-dirty
              className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? "");
                if (open.what === "decline") run(() => answerDateRequest(r.id, "decline", v("note")), "The speaker will be told");
                else run(() => answerDateRequest(r.id, "counter", v("note"), { masjid_id: v("masjid_id"), date: v("date"), start: v("start"), end: v("end") }), "Suggestion sent to the speaker");
              }}
            >
              {open.what === "counter" && (
                <>
                  <select name="masjid_id" aria-label="Masjid" defaultValue={r.masjidId} className={selectClass}>
                    {masjids.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                  <Input name="date" type="date" aria-label="Date" min={today} required defaultValue={r.date} className="w-auto bg-card" />
                  <Input name="start" type="time" aria-label="From" required defaultValue={r.start} className="w-auto bg-card" />
                  <Input name="end" type="time" aria-label="Until" required defaultValue={r.end} className="w-auto bg-card" />
                </>
              )}
              <Input name="note" aria-label="Note to the speaker" placeholder="Note to the speaker (optional)" maxLength={500} className="min-w-48 flex-1 bg-card" />
              <Button type="submit" size="sm" variant={open.what === "decline" ? "destructive" : "default"} disabled={pending}>{open.what === "decline" ? "Send no" : "Send suggestion"}</Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(null)}>Cancel</Button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
