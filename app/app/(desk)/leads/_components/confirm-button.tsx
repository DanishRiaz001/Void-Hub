"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import type { LeadFormState } from "@/lib/leads/forms";

type ConfirmButtonProps = {
  action: () => Promise<LeadFormState>;
  label: string;
  question: string;
  explain: string;
  confirmLabel: string;
};

export function ConfirmButton({ action, label, question, explain, confirmLabel }: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState<LeadFormState>(action, {});
  if (!open) {
    return <Button look="outline" className="w-full" onClick={() => setOpen(true)}>{label}</Button>;
  }
  return (
    <form action={submit} aria-label={question} className="space-y-3 rounded-button bg-act-soft p-4">
      <p className="font-semibold">{question}</p>
      <p>{explain}</p>
      <p role="alert" className="font-semibold text-danger">{state.error}</p>
      <div className="flex flex-wrap gap-3">
        <Button autoFocus look="outline" onClick={() => setOpen(false)} disabled={pending}>No, go back</Button>
        <Button type="submit" look="act" disabled={pending}>{pending ? "Working" : confirmLabel}</Button>
      </div>
    </form>
  );
}
