const statuses = {
  new: ["New", "bg-status-new"],
  contacted: ["Contacted", "bg-status-contacted"],
  replied: ["Replied", "bg-status-replied"],
  sample: ["Sample", "bg-status-sample"],
  won: ["Won", "bg-status-won"],
  lost: ["Lost", "bg-status-lost"],
  stopped: ["Stopped", "bg-status-stopped"],
} as const;

export type LeadStatus = keyof typeof statuses;
export const leadStatuses = Object.keys(statuses) as LeadStatus[];

export function StatusBadge({ status }: { status: LeadStatus }) {
  const [label, colour] = statuses[status];
  return <span className={`inline-block rounded-full whitespace-nowrap px-3 py-1 text-label font-semibold ${colour}`}>{label}</span>;
}
