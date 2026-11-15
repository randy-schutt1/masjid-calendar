import "server-only";
import type { getSession } from "./auth";
import { ENTITIES, type EntityKey, type RefTable } from "./entities";

type Supabase = Awaited<ReturnType<typeof getSession>>["supabase"];

export async function refOptions(supabase: Supabase, tables: RefTable[]) {
  const out: Record<string, { value: string; label: string }[]> = {};
  await Promise.all(
    [...new Set(tables)].map(async (t) => {
      const label = t === "speakers" ? "full_name" : t === "masjids" ? "name" : "title";
      const { data } = await supabase.from(t).select(`id, ${label}`).order(label);
      out[t] = ((data ?? []) as unknown as Record<string, string>[]).map((r) => ({ value: r.id, label: r[label] }));
    }),
  );
  return out;
}

export function refsOf(entity: EntityKey): RefTable[] {
  return ENTITIES[entity].fields.flatMap((f) => (f.ref ? [f.ref] : []));
}
