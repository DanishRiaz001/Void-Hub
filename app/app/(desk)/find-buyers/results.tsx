"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { kindNames, signalNames, type CouldBuy } from "@/lib/find-buyers/business-kinds";
import type { Finding, FoundContact } from "@/lib/find-buyers/view";
import { saveGood, saveOne, setRepeat, type FindState } from "./actions";

export function KeepFresh({ everyMs = 2000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs]);
  return null;
}

function useSave() {
  const [state, setState] = useState<FindState>({});
  const [pending, start] = useTransition();
  const run = (action: () => Promise<FindState>) =>
    start(async () => {
      try {
        setState(await action());
      } catch {
        setState({ error: "This did not work. Check your internet and try again." });
      }
    });
  return { state, pending, run };
}

function Answer({ state }: { state: FindState }) {
  return (
    <div aria-live="polite">
      {state.error && <p className="mt-3 font-semibold text-danger">{state.error}</p>}
      {state.done && <p className="mt-3 rounded-button bg-brand-soft px-4 py-3">{state.done}</p>}
    </div>
  );
}

function Contact({ contact }: { contact: FoundContact }) {
  const { full_name, role, email, phone, social_url } = contact;
  const social = social_url && URL.canParse(social_url) && new URL(social_url).protocol === "https:" ? new URL(social_url) : null;
  return (
    <li className="mt-1 flex flex-wrap gap-x-4 text-note">
      {full_name && <span className="font-semibold">{role ? `${full_name}, ${role}` : full_name}</span>}
      {email && <span className="break-all select-all">{email}</span>}
      {phone && <span className="select-all">{phone}</span>}
      {social && (
        <a href={social.href} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand underline">
          {`${social.hostname.replace(/^www\./, "")}${social.pathname.replace(/\/$/, "")}`}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </li>
  );
}

const verdicts: Record<CouldBuy, { text: string; look: string }> = {
  yes: { text: "Could buy", look: "bg-brand-soft text-brand-dark" },
  maybe: { text: "May buy, check it", look: "bg-chip" },
  no: { text: "Not a buyer", look: "bg-chip" },
};

function Judgement({ finding: { kind, couldBuy } }: { finding: Finding }) {
  if (!kind || !couldBuy) return null;
  const { text, look } = verdicts[couldBuy];
  return (
    <p className="my-1.5 flex flex-wrap gap-2 text-note font-semibold">
      <span className="rounded-full bg-chip px-3 py-0.5">{kindNames[kind]}</span>
      <span className={`rounded-full px-3 py-0.5 ${look}`}>{text}</span>
    </p>
  );
}

function FindingRow({ finding, pending, save }: { finding: Finding; pending: boolean; save: () => void }) {
  const signs = finding.couldBuy === "no" ? [] : finding.signals.map((signal) => signalNames[signal]);
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line py-4.5">
      <div className="w-14 shrink-0 text-center">
        {finding.score === null ? (
          <span className="text-tab text-quiet">No score</span>
        ) : (
          <>
            <span className="block text-[28px] leading-none font-bold">{finding.score}</span>
            <span className="text-tab text-quiet">of 10</span>
          </>
        )}
      </div>
      <div className="min-w-0 flex-1 lg:basis-80">
        <h3 className="text-heading-phone font-semibold wrap-anywhere">{finding.name}</h3>
        <Judgement finding={finding} />
        <p className="text-quiet wrap-anywhere">{finding.reason}</p>
        {finding.evidence && <p className="mt-1 text-note text-quiet wrap-anywhere">{`From its website: “${finding.evidence}”`}</p>}
        {signs.length > 0 && <p className="mt-1 text-note text-quiet">{`Signs: ${signs.join(", ")}`}</p>}
        {finding.countryNote && <p className="mt-1 text-note font-semibold">{finding.countryNote}</p>}
        <a
          href={`https://${finding.domain}`}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="-mb-2 inline-flex min-h-11 items-center font-semibold break-all text-brand underline"
        >
          {finding.domain}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {finding.contacts.length > 0 && (
          <ul aria-label={`Contact details for ${finding.name}`} className="mt-1">
            {finding.contacts.map((contact) => (
              <Contact key={contact.id} contact={contact} />
            ))}
          </ul>
        )}
      </div>
      <p className="basis-full text-note text-quiet max-lg:pl-20 lg:basis-44">{finding.found}</p>
      {finding.saved ? (
        <span className="inline-flex min-h-11 min-w-28 items-center justify-center rounded-button bg-brand-soft px-4.5 font-semibold text-brand-dark max-md:w-full md:max-lg:ml-20">
          Saved
        </span>
      ) : (
        <Button
          look={finding.couldBuy === "no" ? "outline" : "primary"}
          aria-label={`Save ${finding.name}`}
          disabled={pending}
          onClick={save}
          className="min-w-28 max-md:w-full md:max-lg:ml-20"
        >
          Save
        </Button>
      )}
    </li>
  );
}

export function Results({ title, note, searchId, findings, notBuyers, notBuyersCount, goodToSave }: {
  title: string; note: ReactNode; searchId: string; findings: Finding[]; notBuyers: Finding[]; notBuyersCount: number; goodToSave: number;
}) {
  const { state, pending, run } = useSave();
  const rows = (list: Finding[]) =>
    list.map((finding) => <FindingRow key={finding.id} finding={finding} pending={pending} save={() => run(() => saveOne(finding.id))} />);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-heading-phone font-bold md:text-heading">{title}</h2>
          {note}
        </div>
        {findings.length > 0 && (
          <Button look="outline" disabled={pending || goodToSave === 0} onClick={() => run(() => saveGood(searchId))} className="max-md:w-full">
            Save all scoring 7 or more
          </Button>
        )}
      </div>
      <Answer state={state} />
      <ul className="mt-3">{rows(findings)}</ul>
      {notBuyers.length > 0 && (
        <details className="border-t border-line pt-2">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand hover:text-brand-dark">{`Not buyers (${notBuyersCount})`}</summary>
          <p className="text-note text-quiet">The app thinks these companies would not buy from you. If you know better, you can still save one.</p>
          <ul aria-label="Not buyers" className="mt-3">{rows(notBuyers)}</ul>
        </details>
      )}
    </>
  );
}

export function RepeatButton({ searchId, repeats, name }: { searchId: string; repeats: boolean; name: string }) {
  const { state, pending, run } = useSave();
  return (
    <div className="max-md:w-full">
      <Button
        look="outline"
        disabled={pending}
        aria-label={`${repeats ? "Stop repeating" : "Repeat every morning"}: ${name}`}
        onClick={() => run(() => setRepeat(searchId, !repeats))}
        className="max-md:w-full"
      >
        {repeats ? "Stop repeating" : "Repeat every morning"}
      </Button>
      <div aria-live="polite">{state.error && <p className="mt-2 font-semibold text-danger">{state.error}</p>}</div>
    </div>
  );
}
