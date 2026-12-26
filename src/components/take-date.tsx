"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { takeOpenDate } from "@/app/me/speaking-actions";
import { Button } from "@/components/ui/button";

/** "I'll take it": the first speaker to press gets the date. */
export function TakeDate({ dateKey, when, masjid, masjidSaidYes = false }: { dateKey: string; when: string; masjid: string; masjidSaidYes?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      className="max-sm:h-11"
      disabled={pending}
      aria-label={`I’ll take ${when} at ${masjid}`}
      onClick={() =>
        start(async () => {
          const res = await takeOpenDate(dateKey);
          if (res.ok) toast.success(masjidSaidYes ? `You’re speaking at ${masjid}` : `It’s yours. ${masjid} will be asked to confirm.`);
          else toast.error(res.error);
          router.refresh();
        })
      }
    >
      {pending ? "Taking it…" : "I’ll take it"}
    </Button>
  );
}
