import type { z } from "zod";
import { AiError, UnusableOutputError, type AiTask } from "./errors";
import { getAiProvider, type AiModel, type AiProvider } from "./provider";
import { wrapUntrusted } from "./untrusted";

export type Checked<T> = { ok: true; value: T } | { ok: false; problems: string[] };

interface TaskRun<S extends z.ZodType, T> {
  task: AiTask;
  model: AiModel;
  instructions: string;
  /** Our own facts, such as the product record. */
  record?: unknown;
  /** Website text, emails, and anything derived from them. */
  untrusted: unknown;
  input: unknown;
  schema: S;
  check: (output: z.infer<S>) => Checked<T>;
  provider?: AiProvider;
}

const MAX_ATTEMPTS = 2;

export async function runTask<S extends z.ZodType, T>(run: TaskRun<S, T>): Promise<T> {
  const provider = run.provider ?? getAiProvider();
  let problems: string[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const { rule, block } = wrapUntrusted(run.untrusted);
    const prompt = [
      run.record === undefined ? "" : `Our record:\n${JSON.stringify(run.record, null, 1)}`,
      block,
      problems.length ? `Your last answer was refused:\n- ${problems.join("\n- ")}\nFix this.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    let output: unknown;
    try {
      output = await provider.complete({
        task: run.task,
        model: run.model,
        system: `${run.instructions}\n\n${rule}`,
        prompt,
        schema: run.schema,
        input: run.input,
      });
    } catch (error) {
      if (!(error instanceof UnusableOutputError)) throw error;
      problems = [error.message];
      continue;
    }

    const parsed = run.schema.safeParse(output);
    if (!parsed.success) {
      problems = [...new Set(parsed.error.issues.map((issue) => `wrong format at ${fieldPath(issue.path)}`))];
      continue;
    }
    const checked = run.check(parsed.data);
    if (checked.ok) return checked.value;
    problems = checked.problems;
  }

  throw new AiError("invalid_output", `${run.task}: the AI answer failed the checks ${MAX_ATTEMPTS} times`, {
    task: run.task,
    attempts: MAX_ATTEMPTS,
    problems,
    retryable: true,
  });
}

function fieldPath(path: PropertyKey[]): string {
  return path.filter((part) => typeof part === "string").join(".") || "the top level";
}
