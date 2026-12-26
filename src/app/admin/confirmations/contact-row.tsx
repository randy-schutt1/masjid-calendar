"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addMasjidPerson, removeMasjidPerson, resetMasjidLink, setPersonConfirms, type FormState, type QuickResult } from "../actions";

export type Person = { id: string; name: string; email: string; confirms: boolean };

const check = "size-4 accent-[var(--primary)]";

export function ContactRow({ id, name, color, contact, people, url }: { id: string; name: string; color: string; contact: string; people: Person[]; url: string | null }) {
  const [state, action, saving] = useActionState<FormState, FormData>(addMasjidPerson.bind(null, id), {});
  const [pending, start] = useTransition();
  const run = (change: () => Promise<QuickResult>, done: string) =>
    start(async () => {
      const res = await change();
      if (res.ok) toast.success(done);
      else toast.error(res.error ?? "Could not save that.");
    });
  return (
    <li data-masjid={id} className="space-y-3 p-4">
      <div>
        <p className="flex items-center gap-2 font-medium"><span className="size-2.5 rounded-full" style={{ background: color }} />{name}</p>
        {contact && <p className="text-sm text-muted-foreground">{contact}</p>}
      </div>
      {people.length > 0 && (
        <ul className="divide-y rounded-lg border text-sm">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
              <span className="min-w-0 wrap-anywhere"><span className="font-medium">{p.name}</span> <span className="text-muted-foreground">{p.email}</span></span>
              <span className="flex items-center gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className={check}
                    checked={p.confirms}
                    disabled={pending}
                    onChange={(e) => {
                      const on = e.target.checked;
                      run(() => setPersonConfirms(p.id, on), on ? `${p.name} can confirm bookings` : `${p.name} only gets the news`);
                    }}
                  />
                  Can confirm bookings
                </label>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove ${p.name}`}
                  className="text-destructive hover:underline disabled:opacity-50"
                  onClick={() => confirm(`Stop emailing ${p.name} about ${name}?`) && run(() => removeMasjidPerson(p.id), `${p.name} removed`)}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="flex flex-wrap items-end gap-3">
        <div className="min-w-36 flex-1 space-y-1.5">
          <Label htmlFor={`name-${id}`}>Name</Label>
          <Input id={`name-${id}`} name="name" required maxLength={100} />
        </div>
        <div className="min-w-52 flex-2 space-y-1.5">
          <Label htmlFor={`email-${id}`}>Email</Label>
          <Input id={`email-${id}`} name="email" type="email" required maxLength={200} />
        </div>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="confirms" className={check} />
          Can confirm bookings
        </label>
        <Button type="submit" variant="outline" disabled={saving}>{saving ? "Adding…" : "Add"}</Button>
      </form>
      {(state.error || state.message) && <p aria-live="polite" className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state.error ?? state.message}</p>}
      {url && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <CopyButton text={url} label="Copy this masjid’s link" />
          <button
            type="button"
            disabled={pending}
            className="text-primary underline-offset-2 hover:underline disabled:opacity-50"
            onClick={() =>
              confirm(`Make a new link for ${name}? The one they have will stop working.`) && run(() => resetMasjidLink(id), "New link made. Send it to them.")
            }
          >
            Make a new link
          </button>
        </div>
      )}
    </li>
  );
}
