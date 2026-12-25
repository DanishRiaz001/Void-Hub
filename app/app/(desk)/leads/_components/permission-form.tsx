"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Textarea } from "@/components/ui/fields";
import { FormNotice, type LeadAction } from "./form-parts";

export function PermissionForm({ action, who }: { action: LeadAction; who: string }) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(action, {});
  if (!open) return <Button look="act" className="w-full" onClick={() => setOpen(true)}>Add permission</Button>;
  return (
    <form action={submit} noValidate aria-label={`Permission from ${who}`} className="space-y-3 rounded-button bg-act-soft p-4">
      <Checkbox
        key={state.values?.agreed}
        label={`${who} said yes to getting email from us.`}
        name="agreed"
        defaultChecked={state.values?.agreed === "on"}
        error={state.errors?.agreed}
      />
      <Textarea
        autoFocus
        label="How did they give permission?"
        name="permission_note"
        defaultValue={state.values?.permission_note}
        error={state.errors?.permission_note}
        placeholder="They asked for our catalogue at the trade fair on 3 May."
        maxLength={500}
        required
      />
      <FormNotice state={state} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving" : "Save permission"}</Button>
        <Button look="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
      </div>
    </form>
  );
}
