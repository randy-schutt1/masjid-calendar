"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { register, type RegisterState } from "../actions";

export function RegisterButton({ token, name }: { token: string; name: string }) {
  const [state, action, pending] = useActionState<RegisterState>(() => register(token), {});
  return (
    <form action={action}>
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Saving…" : `I’m ${name}, use this address`}</Button>
      {state.error && <p role="alert" className="mt-2 text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
