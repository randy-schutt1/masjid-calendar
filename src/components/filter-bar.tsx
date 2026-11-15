"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";

export type FilterOption = { value: string; label: string };
export type FilterDef = { name: string; label: string; options: FilterOption[] };

export const selectClass =
  "h-9 rounded-lg border border-input bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/40";

/** Dropdown filters that live in the URL, so a filtered view can be shared or bookmarked. */
export function FilterBar({ filters }: { filters: FilterDef[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  function set(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  const active = filters.some((f) => params.get(f.name));
  return (
    <div data-tour="filters" className={cn("flex flex-wrap items-center gap-2 transition-opacity", pending && "opacity-60")}>
      {filters.map((f) => (
        <label key={f.name} className="contents">
          <span className="sr-only">{f.label}</span>
          <select className={selectClass} value={params.get(f.name) ?? ""} onChange={(e) => set(f.name, e.target.value)}>
            <option value="">All {f.label.toLowerCase()}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {active && (
        <button
          type="button"
          className="text-sm text-primary underline-offset-2 hover:underline"
          onClick={() => {
            const next = new URLSearchParams(params);
            filters.forEach((f) => next.delete(f.name));
            start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}
