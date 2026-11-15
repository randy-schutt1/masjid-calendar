"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { TopicRepeatCallout } from "@/components/topic-repeat-callout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/filter-bar";
import type { RepeatNote } from "@/lib/topic-data";
import { cn } from "@/lib/utils";
import { chooseTopic } from "./actions";

const NEW = "__new__";

/** Lets a speaker choose (or type) the topic of one of their talks. */
export function TopicPicker({
  eventId,
  topics,
  initialTopicId,
  initialRepeats,
}: {
  eventId: string;
  topics: { value: string; label: string }[];
  initialTopicId: string | null;
  initialRepeats: RepeatNote[];
}) {
  const [list, setList] = useState(topics);
  const [saved, setSaved] = useState(initialTopicId ?? "");
  const [choice, setChoice] = useState(initialTopicId ?? "");
  const [title, setTitle] = useState("");
  const [repeats, setRepeats] = useState(initialRepeats);
  const [pending, start] = useTransition();
  const dirty = choice !== saved || (choice === NEW && title.trim() !== "");

  const save = () =>
    start(async () => {
      const res = await chooseTopic(eventId, choice === NEW ? null : choice || null, choice === NEW ? title.trim() : null);
      if (!res.ok) return void toast.error(res.error ?? "Could not save the topic");
      const id = res.topicId ?? "";
      if (id && !list.some((t) => t.value === id)) setList((l) => [...l, { value: id, label: res.topicTitle ?? title }].sort((a, b) => a.label.localeCompare(b.label)));
      setSaved(id);
      setChoice(id);
      setTitle("");
      setRepeats(res.repeats ?? []);
      toast.success(id ? "Topic saved" : "Topic cleared");
    });

  return (
    <div className="space-y-2" data-dirty={dirty}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`topic-${eventId}`}>Topic</label>
        <select id={`topic-${eventId}`} value={choice} onChange={(e) => setChoice(e.target.value)} className={cn(selectClass, "min-w-0 flex-1")}>
          <option value="">No topic chosen yet</option>
          {list.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          <option value={NEW}>+ A new topic…</option>
        </select>
        {choice === NEW && (
          <Input
            aria-label="New topic"
            autoFocus
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && title.trim() && (e.preventDefault(), save())}
            placeholder="e.g. Patience in hard times"
            className="min-w-0 flex-1"
          />
        )}
        <Button type="button" size="sm" disabled={pending || !dirty || (choice === NEW && !title.trim())} onClick={save}>
          {pending ? "Saving…" : "Save topic"}
        </Button>
      </div>
      <TopicRepeatCallout repeats={repeats} />
    </div>
  );
}
