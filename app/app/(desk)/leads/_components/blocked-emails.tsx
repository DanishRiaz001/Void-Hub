import { Panel } from "@/components/ui/panel";
import { shortDate } from "@/lib/leads/dates";
import { getBlockedEmails } from "@/lib/leads/records";

export async function BlockedEmails() {
  const { blocked, total } = await getBlockedEmails();
  const now = new Date();
  return (
    <Panel title="Blocked emails">
      <p className="text-quiet">
        {total === 0 ? "No email address is blocked yet." : "VOID HUB never sends to these addresses. A block cannot be undone."}
      </p>
      {total > 0 && (
        <ul aria-label="Blocked emails" className="mt-2">
          {blocked.map(({ email, reason, created_at }) => (
            <li key={email} className="flex flex-wrap justify-between gap-x-6 border-b border-line py-3 last:border-b-0">
              <span className="min-w-0 font-semibold">{email}</span>
              <span className="text-quiet">{reason}, {shortDate(created_at, now)}</span>
            </li>
          ))}
        </ul>
      )}
      {total > blocked.length && <p className="mt-3 text-quiet">Showing the newest {blocked.length} of {total}.</p>}
    </Panel>
  );
}
