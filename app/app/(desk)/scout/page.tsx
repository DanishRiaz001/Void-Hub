import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/states";
import { hasWorkspace } from "@/lib/leads/records";
import { loadScoutView, type NewBusiness, type ScoutView } from "@/lib/scout/view";
import { requireWorkspace } from "@/lib/workspace";
import { KeepFresh } from "../find-buyers/results";
import { AllowanceForm, ScoutSwitch } from "./forms";

export const metadata: Metadata = { title: "Scout" };
export const maxDuration = 300;

const freeSearches = 2500;
const dateAndTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });
const when = (at: string) => `${dateAndTime.format(new Date(at))}, Pakistan time`;

export default async function ScoutPage() {
  if (!(await hasWorkspace())) {
    return (
      <>
        <PageHeader title="Scout" />
        <EmptyState title="No workspace yet." action={<ButtonLink href="/">Back to Today</ButtonLink>}>
          Your account is not linked to a workspace, so there is nothing to show.
        </EmptyState>
      </>
    );
  }
  const { supabase, workspace } = await requireWorkspace();
  const view = await loadScoutView(supabase, workspace.id);

  return (
    <>
      <PageHeader
        title="Scout"
        description="The scout looks for buyers day and night. It searches where nobody looked yet and finds businesses that just started. It only finds and scores. You choose who becomes a lead."
      />
      {view.isOn && view.working && <KeepFresh everyMs={4000} />}
      {view.practice && (
        <Panel tone="act">
          <p><strong className="font-semibold">Practice mode is on.</strong> The businesses below are made up, and no real search is used.</p>
        </Panel>
      )}
      {!view.hasProducts && (
        <Panel tone="act" title="Add a product first.">
          <p className="mb-4">The scout looks for buyers of a product that you can offer. Some products need a certificate first.</p>
          <ButtonLink href="/products" look="outline">Open Products</ButtonLink>
        </Panel>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Status view={view} />
        <Panel title="Searches today">
          <p className="text-heading-phone font-semibold">{`${view.used} of ${view.allowance} used`}</p>
          {view.allowance > 0 && (
            <progress aria-label="Searches used today" value={Math.min(view.used, view.allowance)} max={view.allowance} className="mt-2 h-2.5 w-full accent-brand" />
          )}
          <p className="mt-2 mb-4 text-quiet">
            {`The free search plan has ${freeSearches.toLocaleString("en-US")} searches in total, not each month. ${
              view.allowance > 0 ? `At ${view.allowance} a day they last about ${Math.floor(freeSearches / view.allowance)} days. ` : ""
            }Your own searches use the same plan. One full search takes about 4.`}
          </p>
          <AllowanceForm key={view.allowance} allowance={view.allowance} />
        </Panel>
      </div>
      <Panel title="What it looks at next">
        {view.gaps.length === 0 ? (
          <p className="text-quiet">{view.hasProducts ? "There is no gap now. Every useful search was done a short time ago." : "This list appears when you have a product to offer."}</p>
        ) : (
          <ol>
            {view.gaps.map(({ buyerType, country, product, reason }) => (
              <li key={`${buyerType} ${country} ${product.id}`} className="border-t border-line py-3 first:border-t-0">
                <p className="font-semibold">{reason}</p>
                <p className="text-note text-quiet">{`Offer: ${product.name}`}</p>
              </li>
            ))}
          </ol>
        )}
      </Panel>
      <Panel title="New businesses">
        {view.finds.length === 0 ? (
          <p className="text-quiet">Nothing yet. Businesses that just started appear here when the scout finds them.</p>
        ) : (
          <ul>
            {view.finds.map((find) => <Business key={find.id} find={find} />)}
          </ul>
        )}
        {view.moreFinds > 0 && <p className="mt-3 text-quiet">{`The newest ${view.finds.length} are shown.`}</p>}
      </Panel>
    </>
  );
}

function Status({ view: { isOn, last, lastRunAt, asleep, working, resting, allowance } }: { view: ScoutView }) {
  return (
    <Panel title={isOn ? "The scout is on" : "The scout is off"} tone={isOn ? "done" : "plain"}>
      <ScoutSwitch isOn={isOn} />
      <div className="mt-4 space-y-3">
        {isOn && working && <p role="status" className="font-semibold">The scout is looking now.</p>}
        {isOn && resting && (
          <p className="font-semibold">{allowance === 0 ? "It rests, because it may use 0 searches a day." : "All searches of today are used. It rests until tomorrow, Pakistan time."}</p>
        )}
        {asleep && !resting && (
          <p className="font-semibold text-danger">
            {`${lastRunAt ? `It has not looked since ${when(lastRunAt)}.` : "It has not looked yet."} Check that this app is running and that the helper is started with: npm run agent`}
          </p>
        )}
        {last ? (
          <div>
            <h3 className="font-semibold">What it did last</h3>
            <p className="text-note text-quiet">{when(last.at)}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {last.did.map((text) => <li key={text}>{text}</li>)}
            </ul>
            {last.problem && <p className="mt-2 font-semibold text-danger">{last.problem}</p>}
          </div>
        ) : (
          !isOn && <p>Turn it on, and it looks once every hour.</p>
        )}
        <p className="text-note text-quiet">
          It works only while this Mac is on, awake and connected to the internet, and while the app and its helper are running. That changes when the app is online.
        </p>
      </div>
    </Panel>
  );
}

function Business({ find }: { find: NewBusiness }) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line py-4 first:border-t-0">
      <div className="w-14 shrink-0 text-center">
        {find.score !== null && <span className="block text-[28px] leading-none font-bold">{find.score}</span>}
        <span className="text-tab text-quiet">{find.scoreText}</span>
      </div>
      <div className="min-w-0 flex-1 basis-52">
        <h3 className="text-heading-phone font-semibold">{find.name}</h3>
        <a
          href={`https://${find.domain}`}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex min-h-11 items-center font-semibold text-brand underline"
        >
          {find.domain}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <p className="text-note text-quiet">{`${find.source}, first seen ${dateOnly.format(new Date(find.firstSeen))}. ${find.reason}`}</p>
      </div>
      {find.link && (
        <Link href={find.link.href} className="inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand-dark max-md:pl-20">
          {find.link.label}
          <span className="sr-only">{`: ${find.name}`}</span>
        </Link>
      )}
    </li>
  );
}
