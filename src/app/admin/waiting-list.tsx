"use client";

import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { confirmByHand } from "./actions";

export type Waiting = { id: string; when: string; speaker: string; title: string; masjid: string; contact: string; asked: string; url: string | null };

/** Bookings the masjid has not answered yet. */
export function WaitingList({ items }: { items: Waiting[] }) {
  const [pending, start] = useTransition();
  return (
    <ul className="divide-y rounded-xl border bg-card text-sm">
      {items.map((w) => (
        <li key={w.id} data-waiting={w.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p><Link href={`/admin/talks/${w.id}`} className="font-medium hover:underline">{w.when} · {w.speaker}</Link></p>
            <p className="text-muted-foreground">{w.title} · {w.masjid}</p>
            <p className="text-xs text-muted-foreground">{[w.asked, w.contact].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {w.url && <CopyButton text={w.url} label="Copy link for the masjid" />}
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await confirmByHand(w.id);
                  if (res.ok) toast.success("Confirmed");
                  else toast.error(res.error ?? "Could not confirm.");
                })
              }
            >
              They said yes
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
