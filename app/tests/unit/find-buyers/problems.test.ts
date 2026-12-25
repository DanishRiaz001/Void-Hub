import { expect, test } from "vitest";
import { AiError } from "@/lib/ai";
import { aiProblem, searchProblem } from "@/lib/find-buyers/problems";
import { mayOffer } from "@/lib/find-buyers/choices";
import { JobInterrupted, JobProblem } from "@/lib/jobs/types";
import { SearchError } from "@/lib/search";

test("a missing key and a used-up allowance are explained and not tried again", () => {
  const missing = searchProblem(new SearchError("missing_key")) as JobProblem;
  expect(missing.message).toMatch(/^Search is not connected yet\. Add/);
  expect(missing.retry).toBe(false);
  const used = searchProblem(new SearchError("quota_used")) as JobProblem;
  expect(used.message).toMatch(/^Your search allowance is used up\. /);
  expect(used.retry).toBe(false);
});

test("a busy service is tried again, and a stopped search is not a failure", () => {
  expect((searchProblem(new SearchError("rate_limited")) as JobProblem).retry).toBe(true);
  expect(searchProblem(new SearchError("stopped"))).toBeInstanceOf(JobInterrupted);
});

test("an AI problem keeps its code, its message and its problems, and follows retryable", () => {
  const problem = aiProblem(new AiError("invalid_output", "failed the checks", { problems: ["too long"], retryable: true })) as JobProblem;
  expect(problem.retry).toBe(true);
  expect(problem.technical).toBe("invalid_output: failed the checks\ntoo long");
  expect((aiProblem(new AiError("missing_setting", "Missing setting: X")) as JobProblem).retry).toBe(false);
  const other = new Error("other");
  expect(aiProblem(other)).toBe(other);
});

test("a product without its certificate cannot be offered", () => {
  const suit = { id: "1", name: "Suit", is_active: true, certificate_needed: true, certificate_path: null };
  expect(mayOffer(suit)).toBe(false);
  expect(mayOffer({ ...suit, certificate_path: "a/b.pdf" })).toBe(true);
  expect(mayOffer({ ...suit, certificate_path: "a/b.pdf", is_active: false })).toBe(false);
});
