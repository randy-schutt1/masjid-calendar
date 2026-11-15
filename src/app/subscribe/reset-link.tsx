"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { resetFeedLink } from "./actions";

export function ResetLink() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="text-primary underline-offset-2 hover:underline disabled:opacity-50"
      onClick={() => {
        if (!confirm("Make new links? Calendars subscribed with your current links will stop updating until you subscribe again.")) return;
        start(async () => {
          const res = await resetFeedLink();
          if (!res.ok) return void toast.error(res.error ?? "Could not make new links");
          toast.success("New links made");
          router.refresh();
        });
      }}
    >
      {pending ? "Making new links…" : "Make new links"}
    </button>
  );
}
