import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { InviteForm, RevokeButton, RoleSwitch } from "./invite-form";

export const metadata = { title: "Organizers" };

export default function OrganizersPage() {
  return (
    <div className="max-w-3xl">
      <p className="mb-2"><Link href="/admin/settings" className="text-primary hover:underline">← Settings</Link></p>
      <PageHeader title="Organizers" subtitle="People who can add masjids, speakers and talks. Invite their address, then send them the sign-in page — they can use Continue with Google or an email link. Admins can also invite others." />
      <Suspense fallback={<ListSkeleton rows={2} />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  await connection();
  const { supabase, organizer } = await getSession();
  if (organizer?.role !== "admin") return <p className="text-muted-foreground">Only admins can manage organizers.</p>;
  const [{ data: organizers }, { data: invites }] = await Promise.all([
    supabase.from("organizers").select("*").order("email"),
    supabase.from("organizer_invites").select("*").order("email"),
  ]);
  const joined = new Set((organizers ?? []).map((o) => o.email));
  const pending = (invites ?? []).filter((i) => !joined.has(i.email));
  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card p-5">
        <InviteForm />
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {(organizers ?? []).map((o) => (
          <li key={o.user_id} className="flex items-center justify-between gap-3 p-3 text-sm">
            <span className="min-w-0 truncate font-medium">{o.email}</span>
            {o.user_id !== organizer.user_id ? (
              <span className="flex shrink-0 items-center gap-3">
                <RoleSwitch email={o.email} role={o.role} />
                <RevokeButton email={o.email} />
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">You · admin</span>
            )}
          </li>
        ))}
        {pending.map((i) => (
          <li key={i.email} className="flex items-center justify-between gap-3 p-3 text-sm">
            <span className="min-w-0">
              <span className="block truncate font-medium">{i.email}</span>
              <span className="text-xs text-muted-foreground">Invited — hasn’t signed in yet</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <RoleSwitch email={i.email} role={i.role} />
              <RevokeButton email={i.email} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
