import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EntityForm } from "@/components/entity-form";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { refOptions, refsOf } from "@/lib/admin-data";
import { getSession } from "@/lib/auth";
import { ENTITIES, isEntityKey } from "@/lib/entities";
import { isUuid, uuidParam, type SearchParams } from "@/lib/params";
import { todayInZone } from "@/lib/time";
import { connection } from "next/server";

export default function EntityEdit({ params, searchParams }: PageProps<"/admin/[entity]/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={2} />}>
      <Edit params={params} searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

async function Edit({ params, searchParams }: { params: Promise<{ entity: string; id: string }>; searchParams: SearchParams }) {
  const [{ entity, id }, sp] = await Promise.all([params, searchParams]);
  if (!isEntityKey(entity) || (id !== "new" && !isUuid(id))) notFound();
  await connection();
  const def = ENTITIES[entity];
  const { supabase } = await getSession();
  const [values, options] = await Promise.all([
    id === "new" ? Promise.resolve(entity === "slots" ? { starts_on: todayInZone(), masjid_id: uuidParam(sp.masjid) } : null) : supabase.from(def.table).select("*").eq("id", id).maybeSingle().then((r) => r.data),
    refOptions(supabase, refsOf(entity)),
  ]);
  if (id !== "new" && !values) notFound();
  const name = values && id !== "new" ? String((values as Record<string, unknown>)[def.titleField]) : `New ${def.singular.toLowerCase()}`;
  // A weekly time belongs to its masjid.
  const masjid = entity === "slots" ? (values as { masjid_id?: string } | null)?.masjid_id : undefined;
  const back = entity === "slots" ? { href: masjid ? `/admin/masjids/${masjid}` : "/admin/masjids", label: "Masjid" } : { href: `/admin/${entity}`, label: def.plural };
  return (
    <div className="max-w-2xl">
      <PageHeader
        title={name}
        subtitle={<Link href={back.href} className="text-primary hover:underline">← {back.label}</Link>}
        actions={id !== "new" && def.publicPath ? <Link href={def.publicPath(id)} className="text-sm text-primary hover:underline">Public page ↗</Link> : undefined}
      />
      <div className="rounded-xl border bg-card p-5">
        <EntityForm entity={entity} id={id === "new" ? null : id} fields={def.fields} values={values as Record<string, unknown> | null} refOptions={options} />
      </div>
    </div>
  );
}
