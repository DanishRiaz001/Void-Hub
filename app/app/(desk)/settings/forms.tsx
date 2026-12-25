"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/fields";
import type { BlockedList } from "@/lib/workspace-settings/blocked";
import type { FormState } from "@/lib/workspace-settings/forms";
import { blockEmail, changeMode, saveLimit, saveSender, searchBlocked, sendTest, stopSending } from "./actions";

function Result({ done, error }: FormState) {
  return (
    <div aria-live="polite">
      {error && <p className="font-semibold text-danger">{error}</p>}
      {done && <p className="font-semibold text-brand">{done}</p>}
    </div>
  );
}

export function StopButton() {
  const [state, action, pending] = useActionState<FormState>(stopSending, {});
  return (
    <form action={action} className="space-y-2">
      <Button type="submit" look="outline" disabled={pending} className="border-danger! text-danger!">
        {pending ? "Stopping" : "Stop all sending"}
      </Button>
      <Result {...state} />
    </form>
  );
}

export function TestEmailButton() {
  const [state, action, pending] = useActionState<FormState>(sendTest, {});
  return (
    <form action={action} className="space-y-2">
      <Button type="submit" look="outline" disabled={pending}>{pending ? "Sending" : "Send one test email"}</Button>
      <Result {...state} />
    </form>
  );
}

export function SenderForm({ name, address }: { name: string; address: string }) {
  const [{ errors, values, ...state }, action, pending] = useActionState<FormState, FormData>(saveSender, {});
  return (
    <form action={action} className="space-y-5">
      <Input
        label="Sender name"
        name="sender_name"
        hint="Your real name or your company name. Buyers see it."
        autoComplete="off"
        maxLength={80}
        defaultValue={values?.sender_name ?? name}
        error={errors?.sender_name}
        required
      />
      <Textarea
        label="Postal address"
        name="postal_address"
        hint="Your real address. It goes at the end of every first message and follow-up."
        rows={3}
        maxLength={300}
        defaultValue={values?.postal_address ?? address}
        error={errors?.postal_address}
        required
      />
      <Button type="submit" disabled={pending}>{pending ? "Saving" : "Save sender"}</Button>
      <Result {...state} />
    </form>
  );
}

export function LimitForm({ limit }: { limit: number }) {
  const [{ errors, values, ...state }, action, pending] = useActionState<FormState, FormData>(saveLimit, {});
  return (
    <form action={action} className="space-y-5">
      <Input
        label="Emails in 24 hours"
        name="daily_cap"
        hint="10 is right for the start. Raise it slowly. The most is 50."
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        defaultValue={values?.daily_cap ?? limit}
        error={errors?.daily_cap}
        required
      />
      <Button type="submit" disabled={pending}>{pending ? "Saving" : "Save limit"}</Button>
      <Result {...state} />
    </form>
  );
}

export function ModeForm({ mode, button, children }: { mode: "test" | "live"; button: string; children?: ReactNode }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changeMode, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="mode" value={mode} />
      {children}
      <Button type="submit" look={mode === "live" ? "act" : "outline"} disabled={pending}>
        {pending ? "Changing" : button}
      </Button>
      <Result {...state} />
    </form>
  );
}

export function LiveForm() {
  return (
    <ModeForm mode="live" button="Send to real buyers">
      <Input label="Type LIVE to turn it on" name="word" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={20} />
    </ModeForm>
  );
}

export function BlockForm() {
  const [{ errors, values, ...state }, action, pending] = useActionState<FormState, FormData>(blockEmail, {});
  return (
    <form action={action} noValidate className="space-y-4">
      <Input
        label="Email to block"
        name="email"
        type="email"
        hint="The company it belongs to is stopped too."
        autoComplete="off"
        maxLength={254}
        defaultValue={values?.email}
        error={errors?.email}
        required
      />
      <Button type="submit" disabled={pending}>{pending ? "Blocking" : "Block an email"}</Button>
      <Result {...state} />
    </form>
  );
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

export function BlockedEmails({ first }: { first: BlockedList }) {
  const [state, action, pending] = useActionState(searchBlocked, { list: first });
  const { rows, total, search } = state.list.search ? state.list : first;
  return (
    <div className="space-y-4">
      <form action={action} role="search" className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-[1_1_220px]">
          <Input label="Search blocked emails" name="search" type="search" autoComplete="off" maxLength={254} defaultValue={search} />
        </div>
        <Button type="submit" look="outline" disabled={pending}>{pending ? "Searching" : "Search"}</Button>
      </form>
      <p aria-live="polite" className="text-quiet">
        {total === 0
          ? search ? "No blocked email matches." : "No email is blocked yet."
          : rows.length < total ? `Showing ${rows.length} of ${total}. Search to find the others.` : `${total} blocked.`}
      </p>
      {rows.length > 0 && (
        <ul aria-label="Blocked emails" className="divide-y divide-line">
          {rows.map(({ email, reason, created_at }) => (
            <li key={email} className="py-3">
              <p className="font-semibold">{email}</p>
              <p className="text-note text-quiet first-letter:capitalize">{reason}, {day.format(new Date(created_at))}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
