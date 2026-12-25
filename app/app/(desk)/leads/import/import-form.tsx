"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/fields";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table } from "@/components/ui/table";
import { type ColumnMatch, importFields } from "@/lib/csv/columns";
import type { OwnerAnswers, OwnerQuestion, SkippedRow } from "@/lib/csv/preview";
import type { CompanyStatus } from "@/lib/csv/status";
import type { CheckAnswer, PreviewResult, SaveAnswer } from "@/lib/import/types";

const maxBytes = 5 * 1024 * 1024;
const someAtOnce = 50;

type Checked = Extract<CheckAnswer, { ok: true }>;
type Saved = Extract<SaveAnswer, { ok: true }>;
type Choices = { match?: ColumnMatch; answers?: OwnerAnswers };

const neverChanges = () => () => {};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

async function send<Answer>(step: "check" | "save", file: File, choices: Choices): Promise<Answer | { ok: false; problem: string }> {
  const form = new FormData();
  form.set("file", file);
  if (choices.match) form.set("match", JSON.stringify(choices.match));
  if (choices.answers) form.set("answers", JSON.stringify(choices.answers));
  try {
    const response = await fetch(`/leads/import/${step}`, { method: "POST", body: form });
    if (response.redirected) return { ok: false, problem: "You are signed out. Sign in, then choose the file again." };
    return (await response.json()) as Answer;
  } catch {
    return {
      ok: false,
      problem:
        step === "save"
          ? "We could not tell if this was saved. Choose the same file again. Nothing is added twice."
          : "We could not read this file. Check your internet, then choose the file again.",
    };
  }
}

export function ImportForm() {
  const input = useRef<HTMLInputElement>(null);
  // A file chosen before the page is ready would be ignored without a word.
  const ready = useSyncExternalStore(neverChanges, () => true, () => false);
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [match, setMatch] = useState<ColumnMatch>({});
  const [asked, setAsked] = useState<OwnerQuestion[]>([]);
  const [answers, setAnswers] = useState<OwnerAnswers>({});
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);

  function startAgain() {
    setFile(null);
    setChecked(null);
    setAsked([]);
    setAnswers({});
    setChanged(false);
    setProblem("");
    setSaved(null);
    if (input.current) input.current.value = "";
  }

  async function check(nextFile: File, choices: Choices, earlier: OwnerQuestion[]) {
    setBusy("check");
    setProblem("");
    const answer = await send<CheckAnswer>("check", nextFile, choices);
    setBusy(null);
    if (!answer.ok) {
      setProblem(answer.problem);
      setChecked(null);
      return;
    }
    const known = new Set(earlier.map(({ row, question }) => `${row} ${question}`));
    setChecked(answer);
    setMatch(answer.match);
    setAsked([...earlier, ...(answer.preview?.askOwner ?? []).filter(({ row, question }) => !known.has(`${row} ${question}`))]);
    setChanged(false);
  }

  function choose(nextFile: File | undefined) {
    if (!nextFile) return;
    setChecked(null);
    setAsked([]);
    setAnswers({});
    setFile(nextFile);
    if (nextFile.size > maxBytes) {
      setProblem("This file is too big. The limit is 5 MB. Split it into smaller files.");
      return;
    }
    void check(nextFile, {}, []);
  }

  function changeMatch(key: keyof ColumnMatch, value: string) {
    const next = { ...match };
    if (value === "") delete next[key];
    else next[key] = Number(value);
    setMatch(next);
    setAsked([]);
    setAnswers({});
    setChanged(true);
  }

  function answer(row: number, part: { website?: string; status?: CompanyStatus }) {
    setAnswers({ ...answers, [row]: { ...answers[row], ...part } });
    setChanged(true);
  }

  async function save() {
    if (!file) return;
    setBusy("save");
    setProblem("");
    const result = await send<SaveAnswer>("save", file, { match, answers });
    setBusy(null);
    if (result.ok) setSaved(result);
    else setProblem(result.problem);
  }

  if (saved) return <SavedResult saved={saved} onAgain={startAgain} />;

  const preview = checked?.preview;
  const nothingToDo = preview && preview.total + preview.toBlock + preview.toRaise === 0;

  return (
    <>
      <Panel title="1. Choose a file">
        <label htmlFor="import-file" className="mb-2 block font-semibold">CSV file</label>
        <input
          ref={input}
          id="import-file"
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          disabled={!ready || busy !== null}
          aria-describedby="import-file-hint"
          onChange={(event) => choose(event.target.files?.[0])}
          className="block w-full max-w-xl rounded-button border-[1.5px] border-field bg-white p-2 file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-menu file:border-0 file:bg-chip file:px-4 file:font-semibold file:text-ink"
        />
        <p id="import-file-hint" className="mt-2 text-note text-quiet">Up to 5 MB and 5000 rows. Nothing is saved until you press Save.</p>
      </Panel>

      <p role="status" className={busy ? "font-semibold text-quiet" : "sr-only"}>
        {busy === "check" && "Reading the file"}
        {busy === "save" && "Saving"}
      </p>
      {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}

      {checked && file && (
        <>
          <Columns checked={checked} match={match} disabled={busy !== null} onChange={changeMatch} />
          {preview && !(changed && asked.length === 0) && (
            <>
              <Summary preview={preview} />
              {asked.length > 0 && (
                <Questions asked={asked} open={preview.askOwner} answers={answers} disabled={busy !== null} onAnswer={answer} />
              )}
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {changed ? (
              <Button look="act" disabled={busy !== null} onClick={() => check(file, { match, answers }, asked)}>
                Update the preview
              </Button>
            ) : (
              preview && !nothingToDo && (
                <Button disabled={busy !== null} onClick={save}>
                  {preview.total > 0 ? `Save ${plural(preview.total, "row", "rows")}` : "Save the changes"}
                </Button>
              )
            )}
            <Button look="outline" disabled={busy !== null} onClick={startAgain}>Start again</Button>
          </div>
          {preview && !changed && (
            <>
              {preview.total > 0 && <Rows preview={preview} />}
              <Skipped rows={preview.skipped} />
            </>
          )}
        </>
      )}
    </>
  );
}

type ColumnsProps = {
  checked: Checked;
  match: ColumnMatch;
  disabled: boolean;
  onChange: (key: keyof ColumnMatch, value: string) => void;
};

function Columns({ checked, match, disabled, onChange }: ColumnsProps) {
  const used = Object.keys(match).length;
  return (
    <Panel title="2. Match the columns">
      {checked.problem && <p role="alert" className="mb-3 font-semibold text-danger">{checked.problem}</p>}
      {checked.warning && !checked.problem && <p className="mb-3 font-semibold">{checked.warning}</p>}
      <details open={checked.problem !== null}>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand underline underline-offset-4">
          {plural(used, "column is", "columns are")} matched. Check or change them
        </summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {importFields.map(({ key, label }) => (
            <Select key={key} label={label} value={match[key] ?? ""} disabled={disabled} onChange={(event) => onChange(key, event.target.value)}>
              <option value="">Not in this file</option>
              {checked.columns.map(({ name, sample }, index) => (
                <option key={index} value={index}>
                  {name || `Column ${index + 1}`}{sample && ` (such as ${sample})`}
                </option>
              ))}
            </Select>
          ))}
        </div>
      </details>
    </Panel>
  );
}

function Summary({ preview }: { preview: PreviewResult }) {
  const { total, skipped, askOwner, toBlock, toRaise } = preview;
  const nothing = total + askOwner.length + toBlock + toRaise === 0;
  return (
    <Panel title="3. Check what will happen" tone={nothing ? "plain" : "done"}>
      <ul role="status" className="space-y-1">
        <li className="font-semibold">{nothing ? "Nothing new to save." : `${plural(total, "row", "rows")} will be saved.`}</li>
        {skipped.length > 0 && <li>{plural(skipped.length, "row", "rows")} will be skipped. The reasons are below.</li>}
        {askOwner.length > 0 && <li>{plural(askOwner.length, "row needs", "rows need")} your answer first. Without an answer they are left out.</li>}
        {toBlock > 0 && <li>{plural(toBlock, "email address", "email addresses")} will be blocked, because they said stop or the email came back.</li>}
        {toRaise > 0 && <li>People you already wrote to keep that status, so nobody gets a first message twice.</li>}
      </ul>
    </Panel>
  );
}

type QuestionsProps = {
  asked: OwnerQuestion[];
  open: OwnerQuestion[];
  answers: OwnerAnswers;
  disabled: boolean;
  onAnswer: (row: number, part: { website?: string; status?: CompanyStatus }) => void;
};

function Questions({ asked, open, answers, disabled, onAnswer }: QuestionsProps) {
  const waiting = new Set(open.map(({ row, question }) => `${row} ${question}`));
  return (
    <Panel title="Your answer is needed" tone="act">
      <ShowSome items={asked}>
        {(shown) => (
          <ul className="space-y-5">
            {shown.map(({ row, question, company, reason }) => {
              const key = `${row} ${question}`;
              return (
                <li key={key} className="max-w-xl">
                  {question === "website" ? (
                    <Input
                      label={`Row ${row}: website of ${company}`}
                      hint={waiting.has(key) ? reason : "Answered."}
                      inputMode="url"
                      autoCapitalize="none"
                      maxLength={300}
                      disabled={disabled}
                      value={answers[row]?.website ?? ""}
                      onChange={(event) => onAnswer(row, { website: event.target.value })}
                    />
                  ) : (
                    <Select
                      label={`Row ${row}: status of ${company}`}
                      hint={waiting.has(key) ? reason : "Answered."}
                      disabled={disabled}
                      value={answers[row]?.status ?? ""}
                      onChange={(event) => onAnswer(row, { status: (event.target.value || undefined) as CompanyStatus | undefined })}
                    >
                      <option value="">Choose</option>
                      {question === "status" && (
                        <>
                          <option value="new">New: nobody has written to them</option>
                          <option value="contacted">Contacted</option>
                          <option value="replied">Replied</option>
                          <option value="sample">Sample</option>
                        </>
                      )}
                      <option value="won">Won</option>
                      <option value="lost">Lost</option>
                      {question === "status" && <option value="stopped">Stopped: never write to them</option>}
                    </Select>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </ShowSome>
    </Panel>
  );
}

function Rows({ preview }: { preview: PreviewResult }) {
  return (
    <section>
      <h2 className="mb-3 text-heading-phone font-bold md:text-heading">Rows to save</h2>
      <Table
        caption="Rows to save"
        columns={[{ title: "Company", width: "32%" }, { title: "Person", width: "36%" }, { title: "Country" }, { title: "Status" }]}
        rows={preview.rows.map(({ row, company, domain, person, email, country, status, isNewCompany }) => ({
          key: String(row),
          cells: [
            <div key="company">
              <p className="font-semibold">{company}</p>
              <p className="text-note text-quiet">{domain}{!isNewCompany && ", already saved"}</p>
            </div>,
            <div key="person">
              <p>{person ?? "No name"}</p>
              <p className="text-note text-quiet">{email ?? "No email"}</p>
            </div>,
            country ?? "Not known",
            <StatusBadge key="status" status={status} />,
          ],
        }))}
      />
      {preview.total > preview.rows.length && (
        <p className="mt-3 text-quiet">These are the first {preview.rows.length} of {preview.total} rows. All of them will be saved.</p>
      )}
    </section>
  );
}

function Skipped({ rows }: { rows: SkippedRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Panel title={`Skipped: ${plural(rows.length, "row", "rows")}`}>
      <ShowSome items={rows}>
        {(shown) => (
          <ul aria-label="Skipped rows" className="divide-y divide-line">
            {shown.map(({ row, reason }) => (
              <li key={row} className="py-2.5"><span className="font-semibold">Row {row}.</span> {reason}</li>
            ))}
          </ul>
        )}
      </ShowSome>
    </Panel>
  );
}

function ShowSome<Item>({ items, children }: { items: Item[]; children: (shown: Item[]) => ReactNode }) {
  const [limit, setLimit] = useState(someAtOnce);
  return (
    <>
      {children(items.slice(0, limit))}
      {items.length > limit && (
        <Button look="outline" className="mt-4" onClick={() => setLimit(limit + someAtOnce)}>
          Show more ({items.length - limit} left)
        </Button>
      )}
    </>
  );
}

function SavedResult({ saved: { saved, skipped, askOwner }, onAgain }: { saved: Saved; onAgain: () => void }) {
  const nothing = Object.values(saved).every((count) => count === 0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => top.current?.focus(), []);
  return (
    <div ref={top} tabIndex={-1} className="flex flex-col gap-3.5 rounded-panel outline-none md:gap-6">
      <Panel title={nothing ? "Nothing new was added" : "Saved"} tone="done">
        <ul role="status" className="space-y-1">
          <li className="font-semibold">
            {plural(saved.companies, "new company", "new companies")} and {plural(saved.people, "new person", "new people")}.
          </li>
          {saved.blocked > 0 && <li>{plural(saved.blocked, "email address", "email addresses")} blocked for good.</li>}
          {saved.raised > 0 && <li>{plural(saved.raised, "saved company has", "saved companies have")} a newer status.</li>}
          {saved.cancelled > 0 && (
            <li>{plural(saved.cancelled, "waiting message was", "waiting messages were")} cancelled, because the old app already wrote to them.</li>
          )}
          {askOwner.length > 0 && (
            <li>{plural(askOwner.length, "row was", "rows were")} left out without your answer. Import the same file again to answer. Nothing is added twice.</li>
          )}
        </ul>
        <div className="mt-5 flex flex-wrap gap-3">
          <ButtonLink href="/leads">See your leads</ButtonLink>
          <Button look="outline" onClick={onAgain}>Import another file</Button>
        </div>
      </Panel>
      <Skipped rows={skipped} />
    </div>
  );
}
