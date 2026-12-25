import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { leadStatuses } from "@/components/ui/status-badge";
import { showNumber, type Job, type listDone, type Problem } from "@/lib/today/words";

export function JobList({ jobs }: { jobs: Job[] }) {
  return (
    <section aria-label="Jobs for you" className="md:rounded-panel md:bg-white md:px-7 md:py-2">
      <ul className="space-y-3.5 md:space-y-0 md:divide-y md:divide-line">
        {jobs.map(({ key, total, title, detail, href, button }) => (
          <li key={key}>
            <Link
              href={href}
              className="group flex items-center gap-4 rounded-panel-phone bg-white p-4.5 md:gap-6 md:rounded-none md:px-0 md:py-5.5"
            >
              <span
                data-count={key}
                className="min-w-11.5 shrink-0 text-[32px] leading-none font-bold tracking-[-0.03em] md:min-w-18 md:text-[44px]"
              >
                {showNumber(total)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-heading-phone font-semibold">{title}</span>
                <span className="block text-quiet">{detail}</span>
              </span>
              <span
                className={`hidden min-h-12 min-w-39 items-center justify-center rounded-button px-5 font-semibold md:inline-flex ${
                  total ? "bg-act group-hover:bg-act-dark" : "border-[1.5px] border-outline group-hover:bg-page"
                }`}
              >
                {button}
              </span>
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0 text-quiet md:hidden"
              >
                <path d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProblemList({ problems }: { problems: Problem[] }) {
  return (
    <Panel title="Needs attention" tone="act">
      <ul className="divide-y divide-act">
        {problems.map(({ key, text, href, button }) => (
          <li key={key} data-problem={key} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
            <p className="min-w-0 flex-[1_1_260px]">{text}</p>
            <ButtonLink href={href} look="outline">{button}</ButtonLink>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function BuyerStages({ stages }: { stages: Record<string, number> }) {
  const most = Math.max(1, ...Object.values(stages));
  return (
    <Panel title="Where your buyers are">
      <ul>
        {leadStatuses.map((status) => {
          const total = stages[status] ?? 0;
          return (
            <li key={status}>
              <Link
                href={`/leads?status=${status}`}
                className="grid min-h-11 grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3.5 rounded-menu hover:bg-page"
              >
                <span className="capitalize">{status}</span>
                <span
                  aria-hidden="true"
                  className={`h-4.5 rounded-[5px] ${status === "won" ? "bg-act" : "bg-brand"}`}
                  style={{ width: `${(total / most) * 100}%`, minWidth: total ? 5 : 0 }}
                />
                <strong data-count={`stage-${status}`} className="min-w-10 text-right">{showNumber(total)}</strong>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function DoneToday({ rows }: { rows: ReturnType<typeof listDone> }) {
  return (
    <Panel title="Done today">
      {rows.length === 0 ? (
        <p className="text-quiet">Nothing yet today.</p>
      ) : (
        <ul className="space-y-3.5">
          {rows.map(({ kind, time, text }) => (
            <li key={kind} data-done={kind} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-3.5">
              <span className="text-quiet">{time}</span>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
