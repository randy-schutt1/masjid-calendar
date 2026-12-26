import { one } from "@/lib/params";

/** What the last save did, from the address it came back to. */
export function SavedNote({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  if (!one(sp.saved)) return null;
  const moved = Number(one(sp.moved)) || 0, unlinked = Number(one(sp.unlinked)) || 0;
  return (
    <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">
      Saved.
      {moved > 0 && ` ${moved} booked talk${moved === 1 ? "" : "s"} moved to the new time.`}
      {unlinked > 0 && ` ${unlinked} booked talk${unlinked === 1 ? " no longer fits" : "s no longer fit"} these days and stayed on the schedule at the old date. Please check ${unlinked === 1 ? "it" : "them"}.`}
    </p>
  );
}
