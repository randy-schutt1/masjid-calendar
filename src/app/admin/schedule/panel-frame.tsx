"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Details beside the schedule; a sheet from the bottom on a phone. Esc closes it. */
export function PanelFrame({ title, close, children }: { title: string; close: string; children: React.ReactNode }) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) router.push(close, { scroll: false });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [router, close]);
  return (
    <>
      <Link href={close} scroll={false} aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 bg-black/30 lg:hidden" />
      <aside
        aria-label="Details"
        data-panel
        className="fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] overflow-y-auto rounded-t-2xl border bg-card p-5 pb-10 shadow-2xl lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-2rem)] lg:rounded-xl lg:shadow-none"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 ref={heading} tabIndex={-1} className="font-heading text-2xl font-semibold outline-none wrap-anywhere">{title}</h2>
          <Link href={close} scroll={false} aria-label="Close" className="-mt-1.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-muted"><X aria-hidden="true" className="size-5" /></Link>
        </div>
        {children}
      </aside>
    </>
  );
}
