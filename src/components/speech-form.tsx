"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_SPEECH_BYTES, SPEECH_ACCEPT } from "@/lib/speech-file";
import { selectClass } from "./filter-bar";

/** Stores a speech: a file or pasted text. With `eventId` it also goes on that talk. */
export function SpeechForm({ eventId, topics, onDone }: { eventId?: string; topics?: { value: string; label: string }[]; onDone?: () => void }) {
  const router = useRouter();
  const [paste, setPaste] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = eventId ?? "library";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (file instanceof File && file.size > MAX_SPEECH_BYTES) return setError("That file is over 4 MB. Save it as a smaller PDF, or paste the text.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/speeches/upload", { method: "POST", body: data });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.id) return setError(body.error ?? "Could not save that speech. Please try again.");
      toast.success("Speech saved");
      form.reset();
      setDirty(false);
      setPaste(false);
      onDone?.();
      router.refresh();
    } catch {
      setError("Could not reach the calendar. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-dirty={dirty} onChange={() => setDirty(true)} onSubmit={submit} className="space-y-3 rounded-lg border bg-background p-3">
      {eventId && <input type="hidden" name="event" value={eventId} />}
      {paste ? (
        <div className="space-y-1.5">
          <Label htmlFor={`text-${id}`}>Your speech</Label>
          <Textarea id={`text-${id}`} name="text" required rows={8} />
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`file-${id}`}>PDF, Word or text file, up to 4 MB</Label>
          <Input id={`file-${id}`} name="file" type="file" required accept={SPEECH_ACCEPT} className="h-auto py-2" />
        </div>
      )}
      <button type="button" className="min-h-9 text-sm text-primary hover:underline" onClick={() => setPaste(!paste)}>{paste ? "Upload a file instead" : "Paste the text instead"}</button>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`title-${id}`}>Title{paste ? "" : " (or the file’s name is used)"}</Label>
          <Input id={`title-${id}`} name="title" maxLength={200} required={paste} />
        </div>
        {topics && (
          <div className="space-y-1.5">
            <Label htmlFor={`topic-${id}`}>Topic (optional)</Label>
            <select id={`topic-${id}`} name="topic" defaultValue="" className={`${selectClass} w-full`}>
              <option value="">No topic</option>
              {topics.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        )}
      </div>
      <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="shared" defaultChecked className="size-4 accent-primary" /> Let other speakers reuse it</label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="max-sm:h-11" disabled={busy}>{busy ? "Saving…" : "Save speech"}</Button>
    </form>
  );
}
