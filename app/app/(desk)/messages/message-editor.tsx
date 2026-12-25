"use client";

import { useEffect, useId, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/fields";
import { isWeak, type Check } from "@/lib/messages/check";
import type { WaitingReason } from "@/lib/messages/waiting";
import {
  cleanWords, maxBody, maxSubject, placeholdersIn, placeholderText, sameWords, type MessageStatus, type Words,
} from "@/lib/messages/words";
import { answerSentCheck, approve, checkAgain, rewrite, saveWords, skip, takeBack } from "./actions";
import { CheckPanel } from "./check-panel";
import { ResultNote } from "./result-note";
import { useAction } from "./use-action";

export type EditorMessage = Words & { id: string; hash: string; status: MessageStatus; error: string | null; sentText: string | null };

type Props = {
  message: EditorMessage;
  label: string;
  href: string;
  footer: string | null;
  check: Check | null;
  reasons: WaitingReason[];
  next: string | null;
};

// Unsaved words stay here when the person opens another message and comes back.
const unsaved = new Map<string, Words & { hash: string }>();
const wordsOf = ({ subject, body }: Words): Words => ({ subject, body });

const deadEnds = ["stopped", "country_blocked"];

function Reasons({ reasons, approved }: { reasons: WaitingReason[]; approved: boolean }) {
  if (reasons.length === 0) {
    return approved ? <p>Nothing is holding it. It leaves with the next emails.</p> : null;
  }
  const onlyTest = reasons.every(({ key }) => key === "test_mode");
  const never = reasons.some(({ key }) => deadEnds.includes(key));
  const title = never ? "It cannot be sent:" : approved ? "Why it is still here:" : "After you approve, it waits:";
  return (
    <div>
      {!onlyTest && <p className="font-semibold">{title}</p>}
      <ul className={onlyTest ? "" : "mt-1 list-disc space-y-1 pl-5"}>
        {reasons.map(({ key, text }) => <li key={key}>{text}</li>)}
      </ul>
    </div>
  );
}

function FixedWords({ subject, body }: Words) {
  return (
    <div className="rounded-button bg-page px-4.5 py-4">
      <p className="font-semibold">{subject}</p>
      <p className="mt-3 whitespace-pre-wrap">{body}</p>
    </div>
  );
}

export function MessageEditor({ message, label, href, footer, check, reasons, next }: Props) {
  const { run, busy, running, result } = useAction(href);
  const noteId = useId();
  const weakId = useId();
  const [base, setBase] = useState(message);
  const [words, setWords] = useState<Words>(() => {
    const kept = unsaved.get(message.id);
    return kept?.hash === message.hash ? wordsOf(kept) : wordsOf(message);
  });
  const [lost, setLost] = useState<Words | null>(() => {
    const kept = unsaved.get(message.id);
    return kept && kept.hash !== message.hash && !sameWords(kept, message) ? wordsOf(kept) : null;
  });

  // New words arrived from the database. What is on the screen and what can be approved always change together.
  if (base.hash !== message.hash) {
    if (!sameWords(words, base) && !sameWords(words, message)) setLost(words);
    setBase(message);
    setWords(wordsOf(message));
  }

  const { id, status } = message;
  const changedHere = !sameWords(words, base);
  useEffect(() => {
    if (changedHere) unsaved.set(id, { ...words, hash: base.hash });
    else unsaved.delete(id);
  }, [id, words, base.hash, changedHere]);
  useEffect(() => {
    if (!changedHere) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changedHere]);

  const seen = { id, seen: base.hash };
  const canEdit = status === "draft" || status === "approved";
  const missing = placeholdersIn(words);
  const cleaned = cleanWords(words);
  const blocked = changedHere
    ? "You changed the words. Save them first, then approve."
    : missing.length
      ? placeholderText(missing)
      : null;
  const weak = status === "draft" && !changedHere && check?.state === "done" && isWeak(check.score) ? check.score : null;
  const notes = [blocked && noteId, weak !== null && weakId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-4.5">
      {status === "needs_check" && (
        <section className="space-y-3 rounded-button bg-act-soft px-4.5 py-4">
          <p className="font-semibold">We do not know if this was sent. Look in your mailbox.</p>
          <p>We will not send it again by ourselves.</p>
          <div className="flex flex-wrap gap-3">
            <Button look="act" disabled={busy} onClick={() => run("sent", () => answerSentCheck({ id, wasSent: true }))}>It was sent</Button>
            <Button look="outline" disabled={busy} onClick={() => run("not", () => answerSentCheck({ id, wasSent: false }))}>It was not sent</Button>
          </div>
        </section>
      )}
      {status === "failed" && (
        <section className="space-y-3 rounded-button bg-act-soft px-4.5 py-4">
          <p className="font-semibold">This message was not sent.</p>
          {message.error && <p>{message.error}</p>}
          <p>It is not tried again by itself. Put it back to draft if you want to send it.</p>
          <Button look="act" disabled={busy} onClick={() => run("back", () => takeBack(seen))}>Put back to draft</Button>
        </section>
      )}
      {status === "approved" && (
        <section className="space-y-3 rounded-button bg-brand-soft px-4.5 py-4">
          <p className="font-semibold">You approved these words.</p>
          <Reasons reasons={reasons} approved />
          <Button look="outline" disabled={busy} onClick={() => run("back", () => takeBack(seen))}>Take back to draft</Button>
        </section>
      )}
      {status === "sending" && <p className="rounded-button bg-brand-soft px-4.5 py-4 font-semibold">This message is being sent now.</p>}
      {status === "sent" && <p className="rounded-button bg-brand-soft px-4.5 py-4 font-semibold">{message.sentText}</p>}
      {status === "cancelled" && (
        <p className="rounded-button bg-page px-4.5 py-4 font-semibold">
          This message will not be sent. {message.error ?? "It was skipped, or the buyer replied or asked us to stop."}
        </p>
      )}

      {lost && (
        <section className="space-y-3 rounded-button bg-act-soft px-4.5 py-4">
          <h3 className="font-semibold">Your words were not saved</h3>
          <p>The message changed somewhere else. The saved words are in the box. These are yours, so you can copy them:</p>
          <p className="font-semibold">{lost.subject}</p>
          <p className="whitespace-pre-wrap">{lost.body}</p>
          <Button look="outline" onClick={() => setLost(null)}>Hide my words</Button>
        </section>
      )}

      {check && (
        <CheckPanel
          check={check}
          changedHere={changedHere}
          busy={busy}
          checking={running === "check"}
          onCheck={() => run("check", () => checkAgain(seen))}
        />
      )}

      {canEdit ? (
        <>
          <Input
            label="Subject"
            value={words.subject}
            maxLength={maxSubject}
            readOnly={busy}
            autoComplete="off"
            onChange={(event) => setWords({ ...words, subject: event.target.value })}
          />
          <Textarea
            label={label}
            value={words.body}
            maxLength={maxBody}
            readOnly={busy}
            rows={12}
            onChange={(event) => setWords({ ...words, body: event.target.value })}
          />
        </>
      ) : (
        <FixedWords {...message} />
      )}

      {(canEdit || status === "failed") && (
        <div className="text-note text-quiet">
          {footer ? (
            <>
              <p className="font-semibold">Added at the end:</p>
              <p className="mt-1 whitespace-pre-wrap">{footer}</p>
            </>
          ) : (
            <p>Your sender name, postal address and a stop link are added at the end. Write the name and address in Settings first.</p>
          )}
        </div>
      )}

      {status === "draft" && reasons.length > 0 && (
        <div className="rounded-button bg-page px-4.5 py-4"><Reasons reasons={reasons} approved={false} /></div>
      )}

      {canEdit && (
        <>
          {(status === "draft" || changedHere) && blocked && <p id={noteId} className="font-semibold text-danger">{blocked}</p>}
          {weak !== null && (
            <p id={weakId} className="font-semibold">This message scores {weak} of 10. You can still approve it, but it may win fewer replies.</p>
          )}
          <div className="flex flex-wrap gap-3">
            {changedHere && (
              <>
                <Button disabled={busy || !cleaned.subject || !cleaned.body} onClick={() => run("save", () => saveWords({ ...seen, ...words }))}>
                  {running === "save" ? "Saving" : "Save changes"}
                </Button>
                <Button look="outline" disabled={busy} onClick={() => setWords(wordsOf(base))}>Undo changes</Button>
              </>
            )}
            {status === "draft" && (
              <Button
                look={changedHere ? "outline" : "primary"}
                disabled={busy || blocked !== null}
                aria-describedby={notes}
                onClick={() => run("approve", () => approve(seen))}
              >
                {running === "approve" ? "Approving" : "Approve"}
              </Button>
            )}
            <Button look="outline" disabled={busy || changedHere} onClick={() => run("rewrite", () => rewrite(seen))}>
              {running === "rewrite" ? "Writing" : "Rewrite with AI"}
            </Button>
            <Button look="outline" disabled={busy} onClick={() => run("skip", () => skip(seen))}>Skip</Button>
          </div>
        </>
      )}
      <ResultNote result={result} />
      {!busy && next && !["draft", "needs_check", "failed"].includes(status) && (
        <ButtonLink look="outline" href={next}>Next message to check</ButtonLink>
      )}
    </div>
  );
}
