import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EntityForm } from "@/components/entity-form";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { refOptions, refsOf } from "@/lib/admin-data";
import { getSession } from "@/lib/auth";
import { ENTITIES, isEntityKey } from "@/lib/entities";
import { isUuid } from "@/lib/params";
import { todayInZone } from "@/lib/time";
import { connection } from "next/server";

export default function EntityEdit({ params }: PageProps<"/admin/[entity]/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={2} />}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: Promise<{ entity: string; id: string }> }) {
  const { entity, id } = await params;
  if (!isEntityKey(entity) || (id !== "new" && !isUuid(id))) notFound();
  await connection();
  const def = ENTITIES[entity];
  const { supabase } = await getSession();
  const [values, options] = await Promise.all([
    id === "new" ? Promise.resolve(entity === "slots" ? { starts_on: todayInZone() } : null) : supabase.from(def.table).select("*").eq("id", id).maybeSingle().then((r) => r.data),
    refOptions(supabase, refsOf(entity)),
  ]);
  if (id !== "new" && !values) notFound();
  const name = values && id !== "new" ? String((values as Record<string, unknown>)[def.titleField]) : `New ${def.singular.toLowerCase()}`;
  return (
    <div className="max-w-2xl">
      <PageHeader
        title={name}
        subtitle={<Link href={`/admin/${entity}`} className="text-primary hover:underline">← {def.plural}</Link>}
        actions={id !== "new" && def.publicPath ? <Link href={def.publicPath(id)} className="text-sm text-primary hover:underline">Public page ↗</Link> : undefined}
      />
      <div className="rounded-xl border bg-card p-5">
        <EntityForm entity={entity} id={id === "new" ? null : id} fields={def.fields} values={values as Record<string, unknown> | null} refOptions={options} />
      </div>
    </div>
  );
}
