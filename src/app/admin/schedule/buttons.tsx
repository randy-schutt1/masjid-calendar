"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useQuick } from "@/components/use-quick";
import type { Candidate } from "@/lib/candidates";
import { cn } from "@/lib/utils";
import { assignSpeaker, confirmByHand, deleteTalk, fillSlot, setTalkCancelled, swapSpeakers } from "../actions";

const link = "min-h-11 font-medium text-primary underline underline-offset-3 disabled:opacity-50";

/** Everyone who could take a date, free speakers first. One tap books. */
export function BookList({ free, notFree, target, label, base }: { free: Candidate[]; notFree: Candidate[]; target: { talk: string } | { slot: string; date: string }; label: string; base: string }) {
  const { run, busy } = useQuick();
  const book = (c: Candidate) =>
    "talk" in target
      ? run(c.id, `${c.name} is now on “${label}”`, () => assignSpeaker(target.talk, c.id), () => `${base}talk=${target.talk}`)
      : run(c.id, `${c.name} is on hold for ${label} until the masjid confirms`, () => fillSlot(target.slot, target.date, c.id), (r) => r.id && `${base}talk=${r.id}`);
  const list = (people: Candidate[], sure: boolean) => (
    <ul className="divide-y">
      {people.map((c) => (
        <li key={c.id} data-candidate={c.id} className="flex items-center justify-between gap-3 py-2.5">
          <span className="min-w-0"><span className="block font-medium">{c.name}</span><span className="block text-sm text-muted-foreground">{c.why}</span></span>
          {sure ? (
            <Button className="h-10 px-4" disabled={!!busy} aria-label={`Book ${c.name}`} onClick={() => book(c)}>{busy === c.id ? "Booking…" : "Book"}</Button>
          ) : (
            <button type="button" className={`${link} shrink-0 text-sm`} disabled={!!busy} aria-label={`Book ${c.name} anyway`} onClick={() => book(c)}>{busy === c.id ? "Booking…" : "Book anyway"}</button>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Free then</h3>
        {free.length ? list(free, true) : <p className="py-2 text-sm text-muted-foreground">Nobody has said they are free then.</p>}
      </div>
      {notFree.length > 0 && <div><h3 className="font-semibold">Everyone else</h3>{list(notFree, false)}</div>}
    </div>
  );
}

export function SwapList({ talk, others, base }: { talk: string; others: { id: string; who: string; at: string }[]; base: string }) {
  const { run, busy } = useQuick();
  if (!others.length) return null;
  return (
    <div>
      <h3 className="font-semibold">Or swap with another talk</h3>
      <ul className="divide-y">
        {others.map((o) => (
          <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0"><span className="block font-medium">{o.who}</span><span className="block text-sm text-muted-foreground">{o.at}</span></span>
            <button type="button" className={`${link} shrink-0 text-sm`} disabled={!!busy} aria-label={`Swap with ${o.who}, ${o.at}`} onClick={() => run(o.id, `Swapped with ${o.who}`, () => swapSpeakers(talk, o.id), () => `${base}talk=${talk}`)}>Swap</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SaidYes({ id }: { id: string }) {
  const { run, busy } = useQuick();
  return <Button className="h-11 px-4" disabled={!!busy} onClick={() => run(id, "Confirmed", () => confirmByHand(id))}>They said yes</Button>;
}

export function CancelTalk({ id, cancelled, told }: { id: string; cancelled: boolean; told: boolean }) {
  const { run, busy } = useQuick();
  const [deleting, start] = useTransition();
  const [error, setError] = useState<string>();
  if (!cancelled)
    return (
      <button
        type="button"
        className={cn(link, "text-destructive")}
        disabled={!!busy}
        onClick={() => confirm(told ? "Cancel this talk? The speaker and the masjid will be told." : "Cancel this talk?") && run(id, "Cancelled", () => setTalkCancelled(id, true))}
      >
        Cancel talk
      </button>
    );
  return (
    <>
      <button type="button" className={link} disabled={!!busy || deleting} onClick={() => run(id, "Back on the schedule", () => setTalkCancelled(id, false))}>Put it back</button>
      <button
        type="button"
        className={cn(link, "text-destructive")}
        disabled={!!busy || deleting}
        onClick={() => confirm("Delete this talk permanently? This cannot be undone.") && start(async () => setError((await deleteTalk(id))?.error))}
      >
        Delete
      </button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </>
  );
}
