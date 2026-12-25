export type SearchResult = { title: string; url: string; description: string };

export type SearchRequest = {
  phrase: string;
  country: string;
  /** Only pages that the search service saw for the first time in this period. */
  freshness?: "day" | "week" | "month";
  signal?: AbortSignal;
};

export interface SearchProvider {
  readonly name: string;
  search(request: SearchRequest): Promise<SearchResult[]>;
}

export type SearchErrorCode =
  | "missing_key"
  | "bad_key"
  | "rate_limited"
  | "quota_used"
  | "timeout"
  | "unavailable"
  | "bad_request"
  | "bad_answer"
  | "stopped";

const messages: Record<SearchErrorCode, string> = {
  missing_key: "Web search is not set up yet. Add SERPER_API_KEY or BRAVE_API_KEY to the settings file.",
  bad_key: "The search service did not accept the key. Check the search key in the settings file.",
  rate_limited: "The search service is busy. Wait a minute and search again.",
  quota_used: "The search allowance is used up. Check the account of the search service.",
  timeout: "The search service took too long to answer. Try again.",
  unavailable: "The search service could not be reached. Try again later.",
  bad_request: "The search service did not accept this search. Change the choices and try again.",
  bad_answer: "The search service sent an answer the app could not read. Try again later.",
  stopped: "The search was stopped.",
};

export class SearchError extends Error {
  readonly code: SearchErrorCode;

  constructor(code: SearchErrorCode) {
    super(messages[code]);
    this.name = "SearchError";
    this.code = code;
  }
}
