"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/orders/types";

export type FormAction = (previous: FormState, form: FormData) => Promise<FormState>;

type ActionFormProps = {
  action: FormAction;
  button: string;
  look?: "primary" | "act" | "outline";
  children?: ReactNode;
};

export function ActionForm({ action, button, look = "primary", children }: ActionFormProps) {
  const [state, send, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      action={send}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => send(form));
      }}
      className="space-y-4"
    >
      {children}
      {state.error && <p role="alert" className="font-semibold text-danger">{state.error}</p>}
      <Button type="submit" look={look} disabled={pending} className="w-full sm:w-auto">
        {pending ? "Saving" : button}
      </Button>
    </form>
  );
}
