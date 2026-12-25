"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import type { FormState } from "@/lib/workspace-settings/forms";
import { saveAllowance, turnScout } from "./actions";

function Result({ done, error }: FormState) {
  return (
    <div aria-live="polite">
      {error && <p className="font-semibold text-danger">{error}</p>}
      {done && <p className="font-semibold text-brand">{done}</p>}
    </div>
  );
}

export function ScoutSwitch({ isOn }: { isOn: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(turnScout, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="on" value={isOn ? "no" : "yes"} />
      <Button type="submit" look={isOn ? "outline" : "primary"} disabled={pending} className="max-md:w-full">
        {pending ? "Changing" : isOn ? "Turn the scout off" : "Turn the scout on"}
      </Button>
      <Result {...state} />
    </form>
  );
}

export function AllowanceForm({ allowance }: { allowance: number }) {
  const [{ errors, values, ...state }, action, pending] = useActionState<FormState, FormData>(saveAllowance, {});
  return (
    <form action={action} className="space-y-4">
      <Input
        label="Searches a day"
        name="daily_searches"
        hint="From 0 to 100. With 0 the scout rests."
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        defaultValue={values?.daily_searches ?? allowance}
        error={errors?.daily_searches}
        required
      />
      <Button type="submit" look="outline" disabled={pending} className="max-md:w-full">{pending ? "Saving" : "Save"}</Button>
      <Result {...state} />
    </form>
  );
}
