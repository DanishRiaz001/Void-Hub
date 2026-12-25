import { AiError } from "@/lib/ai";
import { JobInterrupted, JobProblem } from "@/lib/jobs/types";
import { SearchError, type SearchErrorCode } from "@/lib/search";

const searchProblems: Record<Exclude<SearchErrorCode, "stopped">, { text: string; retry: boolean }> = {
  missing_key: { text: "Search is not connected yet. Add a search key to the settings as SERPER_API_KEY or BRAVE_API_KEY, then search again.", retry: false },
  bad_key: { text: "The search key was refused. Check the search key in the settings, then search again.", retry: false },
  quota_used: { text: "Your search allowance is used up. Check your account at the search service, then search again.", retry: false },
  bad_request: { text: "The search service did not accept this search. Change one of the three choices and search again.", retry: false },
  rate_limited: { text: "The search service is busy. The app tries again by itself in a few minutes.", retry: true },
  timeout: { text: "The search service took too long. The app tries again by itself in a few minutes.", retry: true },
  unavailable: { text: "The search service could not be reached. The app tries again by itself in a few minutes.", retry: true },
  bad_answer: { text: "The search service sent an answer the app could not read. The app tries again by itself in a few minutes.", retry: true },
};

export function searchProblem(error: SearchError): JobProblem | JobInterrupted {
  if (error.code === "stopped") return new JobInterrupted();
  const { text, retry } = searchProblems[error.code];
  return new JobProblem(text, { retry, technical: error.code });
}

export function aiProblem(error: unknown): unknown {
  if (!(error instanceof AiError)) return error;
  const text = {
    missing_setting: "This needs the Claude AI, which is optional and not connected. Write the words yourself in Messages, or add the Claude key and the two model names to the settings.",
    fakes_refused: "Practice mode is on, and the live website does not allow it. Remove USE_FAKES from the settings.",
    not_allowed: "This product cannot be offered. It is hidden or needs its certificate first.",
    invalid_input: "Something is missing that the AI needs.",
    provider_failed: "The AI could not be reached.",
    invalid_output: "The AI gave an answer that did not pass the checks.",
  }[error.code];
  return new JobProblem(text, {
    retry: error.retryable,
    technical: [`${error.code}: ${error.message}`, ...error.problems].join("\n"),
  });
}

export async function withAi<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw aiProblem(error);
  }
}
