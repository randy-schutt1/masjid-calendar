"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { requestDate, settleRequest, type RequestState } from "./speaking-actions";

export type RequestRow = {
  id: string;
  when: string;
  masjid: string;
  topic: string | null;
  status: "pending" | "countered" | "declined";
  /** What the organizer wrote back. */
  reply: string | null;
};

export function RequestList({ rows }: { rows: RequestRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const settle = (id: string, accept: boolean, done: string) =>
    start(async () => {
      const res = await settleRequest(id, accept);
      if (res.ok) toast.success(done);
      else toast.error(res.error);
      router.refresh();
    });
  return (
    <ul className="divide-y rounded-xl border bg-card text-sm">
      {rows.map((r) => (
        <li key={r.id} data-request={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            {r.status === "countered" && <p className="text-xs font-semibold text-primary">The organizers suggest</p>}
            <p className="font-medium">{r.when} · {r.masjid}</p>
            {r.topic && <p className="text-muted-foreground">{r.topic}</p>}
            {r.reply && <p className="text-muted-foreground">“{r.reply}”</p>}
            {r.status === "pending" && <p className="text-xs text-muted-foreground">Waiting for an organizer</p>}
            {r.status === "declined" && <p className="text-xs text-muted-foreground">Not possible this time</p>}
          </div>
          {r.status !== "declined" && (
            <div className="flex gap-2">
              {r.status === "countered" && <Button className="max-sm:h-11" disabled={pending} onClick={() => settle(r.id, true, "It’s yours. The masjid will be asked to confirm.")}>Accept</Button>}
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => settle(r.id, false, "Request withdrawn")}>{r.status === "countered" ? "No thanks" : "Withdraw"}</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Asks the organizers for a date that isn't open. */
export function RequestForm({ masjids, today }: { masjids: { value: string; label: string }[]; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<RequestState, FormData>(async (prev, data) => {
    const res = await requestDate(prev, data);
    if (res.ok) {
      setDirty(false);
      setOpen(false);
      toast.success("Asked. You’ll get an email when an organizer answers.");
      router.refresh();
    }
    return res;
  }, { ok: true });
  if (!open) return <Button variant="outline" className="max-sm:h-11" onClick={() => setOpen(true)}>Ask for a different date</Button>;

  const err = state.fieldErrors ?? {};
  const field = (name: string, label: string, control: React.ReactNode, wide = false) => (
    <div className={cn("space-y-1.5", wide && "sm:col-span-3")}>
      <Label htmlFor={`r-${name}`}>{label}</Label>
      {control}
      {err[name] && <p className="text-xs text-destructive">{err[name]}</p>}
    </div>
  );
  return (
    <form
      ref={ref}
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3"
    >
      {field("masjid_id", "Masjid",
        <select id="r-masjid_id" name="masjid_id" required defaultValue={masjids.length === 1 ? masjids[0].value : ""} className={cn(selectClass, "w-full")}>
          <option value="" disabled>Choose a masjid…</option>
          {masjids.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>, true)}
      {field("date", "Date", <Input id="r-date" name="date" type="date" required min={today} />)}
      {field("start", "From", <Input id="r-start" name="start" type="time" required defaultValue="19:00" />)}
      {field("end", "Until", <Input id="r-end" name="end" type="time" required defaultValue="20:00" />)}
      {field("topic", "Topic (optional)", <Input id="r-topic" name="topic" maxLength={200} />, true)}
      {field("note", "Note for the organizers (optional)", <Input id="r-note" name="note" maxLength={500} />, true)}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
        <Button type="submit" className="max-sm:h-11" disabled={pending}>{pending ? "Asking…" : "Ask the organizers"}</Button>
        <Button type="button" variant="ghost" className="max-sm:h-11" onClick={() => (setOpen(false), setDirty(false))}>Cancel</Button>
        {!state.ok && state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </div>
    </form>
  );
}
