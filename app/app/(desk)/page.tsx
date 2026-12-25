import type { Metadata } from "next";
import { AccountPanel } from "@/components/account-panel";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";
import { hasWorkspace } from "@/lib/leads/records";
import { loadNumbers } from "@/lib/today/numbers";
import { headline, listDone, listJobs, listProblems } from "@/lib/today/words";
import { realText } from "@/lib/workspace-settings/forms";
import { listServices, practiceIsOn } from "@/lib/workspace-settings/services";
import { requireWorkspace } from "@/lib/workspace";
import { BuyerStages, DoneToday, JobList, ProblemList } from "./_today/panels";

export const metadata: Metadata = { title: "Today" };

const dayInPakistan = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Asia/Karachi",
});

export default async function TodayPage() {
  const user = await requireUser();
  const desk = (await hasWorkspace()) ? await requireWorkspace() : null;
  const numbers = desk && (await loadNumbers(desk.supabase, desk.workspace.id));
  const jobs = numbers ? listJobs(numbers) : [];
  const problems =
    desk && numbers
      ? listProblems(numbers, {
          hasSender: realText(desk.workspace.sender_name) && realText(desk.workspace.postal_address),
          practice: practiceIsOn(),
          missing: listServices().flatMap(({ name, connected, optional }) => (connected || optional ? [] : [name])),
        })
      : [];
  const isNew = !numbers || Object.keys(numbers.stages).length === 0;

  return (
    <>
      <header className="mb-2.5 flex flex-wrap items-end justify-between gap-4 md:mb-0">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-x-2 font-medium text-quiet">
            <h1>Today</h1>
            <p>{dayInPakistan.format(new Date())}</p>
          </div>
          <h2 className="text-title-phone font-bold md:text-title">
            {headline(jobs.filter(({ total }) => total > 0).length)}
          </h2>
        </div>
        {!isNew && (
          <div className="hidden md:block">
            <ButtonLink href="/find-buyers">Find new buyers</ButtonLink>
          </div>
        )}
      </header>
      {isNew ? (
        <EmptyState title="No buyers yet." action={<ButtonLink href="/find-buyers">Find new buyers</ButtonLink>}>
          Replies to answer, messages to check and quotes to price will show here.
        </EmptyState>
      ) : (
        <JobList jobs={jobs} />
      )}
      {problems.length > 0 && <ProblemList problems={problems} />}
      {!isNew && (
        <>
          <div className="grid gap-3.5 md:gap-6 lg:grid-cols-2">
            <BuyerStages stages={numbers.stages} />
            <DoneToday rows={listDone(numbers)} />
          </div>
          <ButtonLink href="/find-buyers" className="md:hidden">Find new buyers</ButtonLink>
        </>
      )}
      <AccountPanel email={user.email} />
    </>
  );
}
