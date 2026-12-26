"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteEntity, saveEntity, type FormState } from "@/app/admin/actions";
import type { EntityKey, Field } from "@/lib/entities";
import { cn } from "@/lib/utils";
import { selectClass } from "./filter-bar";

type Values = Record<string, unknown>;

function initial(field: Field, values: Values | null): string {
  const v = values?.[field.name];
  if (v === null || v === undefined) return field.default === undefined ? "" : String(field.default);
  if (Array.isArray(v)) return v.join(", ");
  if (field.type === "time") return String(v).slice(0, 5);
  return String(v);
}

export function EntityForm({
  entity,
  id,
  fields,
  values,
  refOptions,
}: {
  entity: EntityKey;
  id: string | null;
  fields: Field[];
  values: Values | null;
  refOptions: Record<string, { value: string; label: string }[]>;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveEntity.bind(null, entity, id), {});
  const [dirty, setDirty] = useState(false);
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string>();
  const err = state.fieldErrors ?? {};

  return (
    <form action={action} onChange={() => setDirty(true)} data-dirty={dirty} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `f-${f.name}`;
          const value = initial(f, values);
          const options = f.ref ? refOptions[f.ref] ?? [] : f.options ?? [];
          if (f.type === "checkbox") {
            return (
              <label key={f.name} className={cn("flex items-start gap-2 text-sm", f.wide && "sm:col-span-2")}>
                <input type="checkbox" name={f.name} defaultChecked={value === "true"} className="mt-0.5 size-4 accent-[var(--primary)]" />
                <span>
                  <span className="font-medium">{f.label}</span>
                  {f.hint && <span className="block text-muted-foreground">{f.hint}</span>}
                </span>
              </label>
            );
          }
          return (
            <div key={f.name} className={cn("space-y-1.5", (f.wide || f.type === "textarea") && "sm:col-span-2")}>
              <Label htmlFor={id}>
                {f.label}
                {f.required && <span className="text-destructive">*</span>}
              </Label>
              {f.type === "textarea" ? (
                <Textarea id={id} name={f.name} defaultValue={value} rows={4} placeholder={f.placeholder} />
              ) : f.type === "select" ? (
                <select id={id} name={f.name} defaultValue={value} required={f.required} className={cn(selectClass, "w-full")}>
                  <option value="">{f.placeholder ?? (f.required ? "Choose…" : "—")}</option>
                  {options.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              ) : f.type === "color" ? (
                <input id={id} type="color" name={f.name} defaultValue={value || "#0f766e"} className="h-9 w-20 cursor-pointer rounded-lg border bg-card p-1" />
              ) : (
                <Input
                  id={id}
                  name={f.name}
                  type={f.type === "tags" ? "text" : f.type}
                  defaultValue={value}
                  required={f.required}
                  placeholder={f.placeholder}
                  aria-invalid={!!err[f.name]}
                />
              )}
              {err[f.name] ? <p className="text-xs text-destructive">{err[f.name]}</p> : f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            </div>
          );
        })}
      </div>
      {(state.error || deleteError) && <p className="text-sm text-destructive">{state.error ?? deleteError}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : id ? "Save changes" : "Add"}</Button>
        {id && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={deleting}
            onClick={() => {
              if (!confirm("Delete this permanently? This cannot be undone.")) return;
              startDelete(async () => {
                const res = await deleteEntity(entity, id);
                if (res?.error) setDeleteError(res.error);
              });
            }}
          >
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        )}
      </div>
    </form>
  );
}
