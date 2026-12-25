/** links holds only email, phone and social addresses. */
export type ReadPage = { url: string; text: string; links: string[] };

export type ReadProblemCode =
  | "bad_address"
  | "blocked_address"
  | "skipped_site"
  | "robots"
  | "not_found"
  | "refused"
  | "busy"
  | "timeout"
  | "too_large"
  | "too_many_redirects"
  | "not_text"
  | "unreachable"
  | "stopped";

const messages: Record<ReadProblemCode, string> = {
  bad_address: "This is not a normal website address.",
  blocked_address: "This address does not lead to a public website.",
  skipped_site: "The app does not read social networks, marketplaces or directories.",
  robots: "This website asks programs not to read it.",
  not_found: "The page does not exist.",
  refused: "The website did not allow the page to be read.",
  busy: "The website is busy. Try again later.",
  timeout: "The page took too long to open.",
  too_large: "The page is too large to read.",
  too_many_redirects: "The page kept sending the app to other addresses.",
  not_text: "The page is not a normal web page.",
  unreachable: "The website could not be opened.",
  stopped: "Reading was stopped.",
};

export class ReadError extends Error {
  readonly code: ReadProblemCode;

  constructor(code: ReadProblemCode) {
    super(messages[code]);
    this.name = "ReadError";
    this.code = code;
  }
}

export type SiteReading = {
  domain: string;
  pages: ReadPage[];
  skipped: { url: string; problem: ReadError }[];
  problem: ReadError | null;
};

export interface CompanyReader {
  readonly name: string;
  read(domain: string, options?: { signal?: AbortSignal }): Promise<SiteReading>;
}
