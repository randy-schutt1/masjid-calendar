"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendMagicLink, signInWithGoogle, type LoginState } from "./actions";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

export function LoginForm({ next, error }: { next: string; error?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, { error });
  const [googleState, googleAction, googlePending] = useActionState<LoginState, FormData>(signInWithGoogle, {});
  if (state.sentTo) {
    return (
      <div className="space-y-2 text-center">
        <p className="font-heading text-xl font-semibold">Check your email</p>
        <p className="text-muted-foreground">
          We sent a sign-in link to <strong className="text-foreground">{state.sentTo}</strong>. Open it on this device.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <form action={googleAction}>
        <input type="hidden" name="next" value={next} />
        <Button type="submit" variant="outline" className="w-full gap-2" disabled={googlePending}>
          <GoogleMark />
          {googlePending ? "Opening Google…" : "Continue with Google"}
        </Button>
        {googleState.error && <p className="mt-2 text-sm text-destructive">{googleState.error}</p>}
      </form>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or get an email link <span className="h-px flex-1 bg-border" />
      </div>
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </div>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>
    </div>
  );
}
