"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import type { ReplyLabel } from "@/lib/ai";
import { labelNames, replyLabels } from "@/lib/messages/words";
import { changeLabel, setHandled, writeAnswer, writeFirstMessage } from "./actions";
import { ResultNote } from "./result-note";
import { useAction } from "./use-action";

type ReplyProps = { id: string; label: ReplyLabel | null; handled: boolean; href: string };

export function ReplyActions({ id, label, handled, href }: ReplyProps) {
  const { run, busy, result } = useAction(href);
  const [picked, setPicked] = useState<string>(label ?? "");
  const [shown, setShown] = useState(label);
  if (shown !== label) {
    setShown(label);
    setPicked(label ?? "");
  }
  const stopPicked = picked === "stop" && label !== "stop";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        {label !== "stop" && (
          <>
            <div className="w-52">
              <Select label="Label" value={picked} disabled={busy} onChange={(event) => setPicked(event.target.value)}>
                {label === null && <option value="">Not sorted</option>}
                {replyLabels.map((value) => <option key={value} value={value}>{labelNames[value]}</option>)}
              </Select>
            </div>
            {picked !== (label ?? "") && !stopPicked && (
              <Button look="outline" disabled={busy} onClick={() => run("label", () => changeLabel({ id, label: picked }))}>Change label</Button>
            )}
          </>
        )}
        <Button look="outline" disabled={busy} onClick={() => run("handled", () => setHandled({ id, handled: !handled }))}>
          {handled ? "Open again" : "Mark as handled"}
        </Button>
      </div>
      {stopPicked && (
        <section className="space-y-3 rounded-button bg-act-soft px-4.5 py-4">
          <p className="font-semibold">Stop writing to this buyer for good?</p>
          <p>We block the email address and cancel waiting messages. You cannot undo this.</p>
          <div className="flex flex-wrap gap-3">
            <Button look="act" disabled={busy} onClick={() => run("label", () => changeLabel({ id, label: "stop" }))}>Yes, stop for good</Button>
            <Button look="outline" disabled={busy} onClick={() => setPicked(label ?? "")}>No, keep the label</Button>
          </div>
        </section>
      )}
      <ResultNote result={result} />
    </div>
  );
}

type WriteProps = { label: string; href?: string } & ({ replyId: string } | { companyId: string });

export function WriteButton({ label, href, ...target }: WriteProps) {
  const { run, busy, result } = useAction(href);
  const write = () => ("replyId" in target ? writeAnswer({ id: target.replyId }) : writeFirstMessage(target));
  return (
    <div className="space-y-3">
      <Button disabled={busy} onClick={() => run("write", write)}>{busy ? "Writing" : label}</Button>
      <ResultNote result={result} />
    </div>
  );
}
