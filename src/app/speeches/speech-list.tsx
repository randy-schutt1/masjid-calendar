"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteSpeech, shareSpeech } from "@/app/me/speaking-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fileSize } from "@/lib/speech-file";

export type SpeechRow = {
  id: string;
  title: string;
  by: string;
  topic: string | null;
  type: string;
  size: number;
  added: string;
  used: number;
  shared: boolean;
  canEdit: boolean;
};

export function SpeechList({ rows, search = false }: { rows: SpeechRow[]; search?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (work: Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const res = await work;
      if (res.ok) toast.success(done);
      else toast.error(res.error);
      setAsking(null);
      router.refresh();
    });
  const shown = rows.filter((r) => `${r.title} ${r.by} ${r.topic ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="space-y-3">
      {search && rows.length > 5 && <Input type="search" aria-label="Search speeches" placeholder="Search by title, topic or speaker" value={q} onChange={(e) => setQ(e.target.value)} />}
      {shown.length === 0 && <p className="text-sm text-muted-foreground">No speech matches.</p>}
      <ul className="divide-y rounded-xl border bg-card text-sm">
        {shown.map((r) => (
          <li key={r.id} data-speech={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium">{r.title}</p>
              <p className="text-muted-foreground">{[r.by, r.topic].filter(Boolean).join(" · ")}</p>
              <p className="text-xs text-muted-foreground">
                {r.type.toUpperCase()}, {fileSize(r.size)} · added {r.added}{r.used > 0 && ` · used for ${r.used} talk${r.used === 1 ? "" : "s"}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <a href={`/speeches/${r.id}/file`} className="inline-flex min-h-9 items-center text-primary hover:underline" aria-label={`Download ${r.title}`}>Download</a>
              {r.canEdit && <Shared id={r.id} shared={r.shared} />}
              {r.canEdit &&
                (asking === r.id ? (
                  <span className="flex items-center gap-2">
                    <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(deleteSpeech(r.id), "Speech deleted")}>Delete for good</Button>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(null)}>Keep</Button>
                  </span>
                ) : (
                  <button type="button" className="min-h-9 text-destructive hover:underline" aria-label={`Delete ${r.title}`} onClick={() => setAsking(r.id)}>Delete</button>
                ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Whether other speakers may open and reuse it. */
function Shared({ id, shared }: { id: string; shared: boolean }) {
  const [, start] = useTransition();
  const [on, setOn] = useOptimistic(shared);
  return (
    <label className="flex min-h-9 items-center gap-1.5">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          start(async () => {
            setOn(next);
            const res = await shareSpeech(id, next);
            if (res.ok) toast.success(next ? "Other speakers can reuse it" : "Only the speaker and the organizers can open it now");
            else toast.error(res.error);
          });
        }}
      />
      Shared
    </label>
  );
}
