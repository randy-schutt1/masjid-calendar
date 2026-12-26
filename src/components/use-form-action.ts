"use client";

import { useState, useTransition } from "react";

/**
 * Runs a form's Server Action. Unlike `<form action>`, which empties the form
 * every time, this keeps what was typed when the action answers with an error.
 */
export function useFormAction<S extends { error?: string }>(action: (prev: S, data: FormData) => Promise<S>, onDone?: () => void) {
  const [state, setState] = useState({} as S);
  const [pending, start] = useTransition();
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form);
    start(async () => {
      const next = await action(state, data);
      start(() => {
        setState(next);
        if (next.error) return;
        form.reset();
        onDone?.();
      });
    });
  };
  return { state, pending, onSubmit };
}
