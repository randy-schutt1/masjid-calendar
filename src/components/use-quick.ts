"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { QuickResult } from "@/app/admin/actions";
import { formatTime } from "@/lib/time";

/** Runs a one-tap change to the schedule, says what happened (and what it overlaps), then reloads the page's data. */
export function useQuick() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  function run(key: string, done: string, action: () => Promise<QuickResult | QuickResult[]>, goTo?: (r: QuickResult) => string | undefined) {
    setBusy(key);
    start(async () => {
      const results = [await action()].flat();
      const failed = results.find((r) => !r.ok);
      if (failed) toast.error(failed.error ?? "Could not save that change.");
      else {
        const conflicts = results.flatMap((r) => r.conflicts ?? []);
        if (conflicts.length) {
          toast.warning(`${done}. But it overlaps:`, {
            description: conflicts
              .map((c) => (c.reason === "speaker" ? `${c.speaker} is also at ${c.masjid} (${formatTime(c.starts_at)})` : `${c.masjid} already has “${c.title}” then`))
              .join("\n"),
            duration: 8000,
          });
        } else toast.success(done);
      }
      const next = failed ? undefined : goTo?.(results[0]);
      if (next) router.replace(next, { scroll: false });
      router.refresh();
      setBusy(null);
    });
  }
  return { run, pending, busy: pending ? busy : null };
}
