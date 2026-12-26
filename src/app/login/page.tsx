import { Suspense } from "react";
import { one, type SearchParams } from "@/lib/params";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto mt-6 max-w-sm rounded-2xl border bg-card p-6 shadow-sm sm:mt-12">
      <h1 className="font-heading mb-1 text-2xl font-semibold">Sign in</h1>
      <p className="mb-5 text-sm text-muted-foreground">This calendar is private to its organizers, speakers and masjids. Use the email address the organizers have for you. There’s no password.</p>
      <Suspense>
        <Form searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const next = one(sp.next) ?? "/admin";
  const error = one(sp.error) === "link" ? "That sign-in link has expired or was already used. Send a new one." : undefined;
  return <LoginForm next={next.startsWith("/") ? next : "/admin"} error={error} />;
}
