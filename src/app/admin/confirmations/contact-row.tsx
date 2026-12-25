"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetMasjidLink, saveContactEmail, type FormState } from "../actions";

export function ContactRow({ id, name, color, contact, email, url }: { id: string; name: string; color: string; contact: string; email: string; url: string | null }) {
  const [state, action, saving] = useActionState<FormState, FormData>(saveContactEmail.bind(null, id), {});
  const [resetting, start] = useTransition();
  return (
    <li className="space-y-3 p-4">
      <div>
        <p className="flex items-center gap-2 font-medium"><span className="size-2.5 rounded-full" style={{ background: color }} />{name}</p>
        {contact && <p className="text-sm text-muted-foreground">{contact}</p>}
      </div>
      <form action={action} className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1 space-y-1.5">
          <Label htmlFor={`email-${id}`}>Contact’s email</Label>
          <Input id={`email-${id}`} name="email" type="email" defaultValue={email} key={email} placeholder="Who confirms bookings" />
        </div>
        <Button type="submit" variant="outline" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
      </form>
      {(state.error || state.message) && <p aria-live="polite" className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state.error ?? state.message}</p>}
      {url && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <CopyButton text={url} label="Copy their link" />
          <button
            type="button"
            disabled={resetting}
            className="text-primary underline-offset-2 hover:underline disabled:opacity-50"
            onClick={() => {
              if (!confirm(`Make a new link for ${name}? The one they have will stop working.`)) return;
              start(async () => {
                const res = await resetMasjidLink(id);
                if (res.ok) toast.success("New link made. Send it to them.");
                else toast.error(res.error ?? "Could not make a new link.");
              });
            }}
          >
            {resetting ? "Making a new link…" : "Make a new link"}
          </button>
        </div>
      )}
    </li>
  );
}
