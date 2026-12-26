import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { LoginForm } from "@/app/login/login-form";
import { ListSkeleton } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { RegisterButton } from "./register-button";

// The address is the key, so it must not travel to other sites.
export const metadata: Metadata = { title: "Register", referrer: "no-referrer" };

export default function RegisterPage({ params }: PageProps<"/register/[token]">) {
  return (
    <div className="mx-auto mt-6 max-w-sm rounded-2xl border bg-card p-6 shadow-sm sm:mt-12">
      <Suspense fallback={<ListSkeleton rows={2} />}>
        <Register params={params} />
      </Suspense>
    </div>
  );
}

async function Register({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection();
  const { supabase, email } = await getSession();
  const { data: name, error } = await supabase.rpc("register_page", { p_token: token });
  if (error) throw new Error(`Could not open the link: ${error.message}`);
  if (!name) {
    return (
      <>
        <h1 className="font-heading text-2xl font-semibold">This link no longer works</h1>
        <p className="mt-2 text-muted-foreground">If you already registered, just <a href="/login" className="underline underline-offset-4">sign in</a>. Otherwise ask the calendar’s organizers for help.</p>
      </>
    );
  }
  return (
    <>
      <h1 className="font-heading mb-1 text-2xl font-semibold">Welcome, {name}</h1>
      <p className="mb-5 text-sm text-muted-foreground">Sign in once with your own email. Your talks then go to your calendar, and you’re reminded before each one.</p>
      {email && (
        <>
          <div className="mb-6 space-y-3 border-b pb-6">
            <p className="text-sm">You’re signed in as <strong>{email}</strong>.</p>
            <RegisterButton token={token} name={name as string} />
          </div>
          <p className="mb-3 text-sm text-muted-foreground">Not your address? Sign in with another one:</p>
        </>
      )}
      <LoginForm next={`/register/${token}`} />
    </>
  );
}
