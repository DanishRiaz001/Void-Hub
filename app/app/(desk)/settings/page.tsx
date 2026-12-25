import type { Metadata } from "next";
import { AccountPanel } from "@/components/account-panel";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";
import { hasWorkspace } from "@/lib/leads/records";
import { requireWorkspace } from "@/lib/workspace";
import { listBlocked } from "@/lib/workspace-settings/blocked";
import { liveProblems } from "@/lib/workspace-settings/live";
import {
  hasTestInbox,
  listServices,
  mailboxIsConnected,
  practiceIsOn,
  stopLinkIsReady,
} from "@/lib/workspace-settings/services";
import { DomainGuide } from "./domain-guide";
import { BlockedEmails, BlockForm, LimitForm, LiveForm, ModeForm, SenderForm, StopButton, TestEmailButton } from "./forms";

export const metadata: Metadata = { title: "Settings" };

const modes = {
  off: { title: "Sending is off", text: "No email leaves VOID HUB.", tone: "plain" },
  test: { title: "Test sending is on", text: "Every email goes to the test inbox. No buyer gets anything.", tone: "done" },
  live: { title: "Live sending is on", text: "Messages you approve go to real buyers.", tone: "act" },
} as const;

export default async function SettingsPage() {
  const user = await requireUser();
  if (!(await hasWorkspace())) {
    return (
      <>
        <PageHeader title="Settings" />
        <EmptyState title="No workspace yet." action={<ButtonLink href="/">Back to Today</ButtonLink>}>
          Your account is not linked to a workspace, so there is nothing to set up.
        </EmptyState>
        <AccountPanel email={user.email} />
      </>
    );
  }

  const { supabase, workspace } = await requireWorkspace();
  const blocked = await listBlocked(supabase, workspace.id);
  const mode = modes[workspace.send_mode];
  const problems = liveProblems(workspace, {
    mailbox: mailboxIsConnected(),
    stopLink: stopLinkIsReady(),
    practice: practiceIsOn(),
  });

  return (
    <>
      <PageHeader title="Settings" description="Who the emails come from, how many go out, and who never gets one." />

      <Panel title={mode.title} tone={mode.tone}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="min-w-0 flex-[1_1_260px]">{mode.text}</p>
          <StopButton />
        </div>
      </Panel>

      <div className="grid items-start gap-3.5 md:gap-6 lg:grid-cols-2">
        <Panel title="Sender">
          <SenderForm name={workspace.sender_name ?? ""} address={workspace.postal_address ?? ""} />
        </Panel>
        <Panel title="Daily limit">
          <LimitForm limit={workspace.daily_cap} />
        </Panel>
        <Panel title="Test sending">
          <p className="mb-4">Every email goes to the test inbox, never to a buyer.</p>
          {workspace.send_mode === "test" ? (
            <p className="font-semibold text-brand">This is on now.</p>
          ) : hasTestInbox() ? (
            <ModeForm mode="test" button="Turn on test sending" />
          ) : (
            <p className="font-semibold">The test inbox is not set, so this cannot be turned on yet.</p>
          )}
        </Panel>
        <Panel title="Live sending">
          <p className="mb-4">Messages you approve go to real buyers.</p>
          {workspace.send_mode === "live" ? (
            <p className="font-semibold text-brand">This is on now.</p>
          ) : problems.length ? (
            <>
              <p className="font-semibold">This cannot be turned on yet:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {problems.map((problem) => <li key={problem}>{problem}</li>)}
              </ul>
            </>
          ) : (
            <LiveForm />
          )}
        </Panel>
        <Panel title="Blocked emails">
          <p className="mb-5">A block can never be removed, so that nobody who said stop is contacted again.</p>
          <div className="space-y-7">
            <BlockForm />
            <BlockedEmails first={blocked} />
          </div>
        </Panel>
        <div className="grid gap-3.5 md:gap-6">
          <Panel title="Connections">
            <ul className="divide-y divide-line">
              {listServices().map(({ name, connected }) => (
                <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span>{name}</span>
                  <span className={`rounded-full px-3 py-1 text-label font-semibold ${connected ? "bg-status-won" : "bg-status-stopped"}`}>
                    {connected ? "Connected" : "Not connected"}
                  </span>
                </li>
              ))}
            </ul>
            {practiceIsOn() && <p className="mt-3">Practice services are on. Search results and AI texts are made up.</p>}
            <p className="mt-3 text-note text-quiet">Connected means the details are filled in. They are kept on the server and never shown here.</p>
            <p className="mt-2 text-note text-quiet">Without Claude, the app reads websites and writes and checks emails by its own rules, for free.</p>
            {hasTestInbox() && (practiceIsOn() || mailboxIsConnected()) && (
              <div className="mt-4 space-y-3">
                <p>To prove that the mailbox works, send one email to the test inbox. This works even when sending is off.</p>
                <TestEmailButton />
              </div>
            )}
          </Panel>
          <Panel title="Help your emails arrive">
            <DomainGuide />
          </Panel>
        </div>
      </div>
      <AccountPanel email={user.email} />
    </>
  );
}
