"use client";

import { Button } from "@/components/ui/button";
import { isWeak, scoreText, type Check } from "@/lib/messages/check";

type Props = { check: Check; changedHere: boolean; busy: boolean; checking: boolean; onCheck: () => void };

export function CheckPanel({ check, changedHere, busy, checking, onCheck }: Props) {
  if (changedHere || check.state !== "done") {
    const old = changedHere || check.state === "old";
    return (
      <section aria-label="Email check" className="space-y-3 rounded-button bg-page px-4.5 py-4">
        <p className="font-semibold">{old ? "Not checked since you changed it" : "Not checked yet"}</p>
        {changedHere
          ? <p>Save your changes first, then check the message again.</p>
          : <Button look="outline" disabled={busy} onClick={onCheck}>{checking ? "Checking" : old ? "Check again" : "Check this message"}</Button>}
      </section>
    );
  }
  const { score, tips, improved } = check;
  return (
    <section aria-label="Email check" className={`space-y-2 rounded-button px-4.5 py-4 ${isWeak(score) ? "bg-act-soft" : "bg-brand-soft"}`}>
      <p className="font-semibold">Email check: {scoreText(score)}</p>
      {tips.length > 0 && <ul className="list-disc space-y-1 pl-5">{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>}
      {improved && <p className="text-note text-quiet">AI improved this message once, because the first version was weak.</p>}
    </section>
  );
}
