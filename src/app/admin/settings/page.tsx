import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { SettingsForm, type Settings } from "./settings-form";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" subtitle="Emails about dates that need a speaker." />
      <Suspense fallback={<ListSkeleton rows={1} />}>
        <Load />
      </Suspense>
    </div>
  );
}

async function Load() {
  await connection();
  const { supabase } = await getSession();
  const { data } = await supabase.from("settings").select("tell_speakers, tell_speakers_days, tell_leaders, tell_leaders_days").maybeSingle();
  if (!data) return <p className="text-muted-foreground">These settings aren’t available yet.</p>;
  return <SettingsForm settings={data as Settings} />;
}
