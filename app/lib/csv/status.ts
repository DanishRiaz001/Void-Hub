const statusOrder = ["new", "contacted", "replied", "sample", "lost", "won", "stopped"] as const;

export type CompanyStatus = (typeof statusOrder)[number];

export function strongerStatus(a: CompanyStatus, b: CompanyStatus): CompanyStatus {
  return statusOrder.indexOf(a) >= statusOrder.indexOf(b) ? a : b;
}

export type ReadStatus = {
  status: CompanyStatus;
  question: "won_or_lost" | "status" | null;
  blockReason: string | null;
};

const oldStatuses: Record<string, Partial<ReadStatus> & { status: CompanyStatus }> = {
  "": { status: "new" },
  "email sent": { status: "contacted" },
  "meeting set": { status: "replied" },
  closed: { status: "replied", question: "won_or_lost" },
  bounced: { status: "contacted", blockReason: "bounced" },
  "opt out": { status: "stopped", blockReason: "asked to stop" },
  stopped: { status: "stopped", blockReason: "marked as stopped in the imported file" },
};

export function readStatus(text: string): ReadStatus {
  const words = text.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  const known = statusOrder.find((status) => status === words);
  const found = Object.hasOwn(oldStatuses, words) ? oldStatuses[words] : known ? { status: known } : null;
  return {
    question: found ? null : "status",
    blockReason: null,
    ...(found ?? { status: "contacted" }),
  };
}
