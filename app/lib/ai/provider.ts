import type { z } from "zod";
import { builtInProvider } from "@/lib/analysis/provider";
import { createClaudeProvider } from "./claude";
import { AiError, type AiTask } from "./errors";
import { fakeAiProvider } from "./fake";

export type AiModel = "small" | "writing";

export interface AiRequest {
  task: AiTask;
  model: AiModel;
  system: string;
  prompt: string;
  schema: z.ZodType;
  /** The task's own input, for fakes. Real providers must send only system and prompt. */
  input: unknown;
}

export interface AiProvider {
  /** Returns parsed JSON, or throws UnusableOutputError when the answer cannot be used. */
  complete(request: AiRequest): Promise<unknown>;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new AiError("missing_setting", `Missing setting: ${name}`);
  return value;
}

export function getAiProvider(): AiProvider {
  if (process.env.USE_FAKES?.trim() === "true") {
    if (process.env.VERCEL_ENV === "production") {
      throw new AiError("fakes_refused", "USE_FAKES=true is not allowed in production");
    }
    return fakeAiProvider;
  }
  // Without the Claude key the app reads websites and writes and checks emails by its own rules.
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return builtInProvider;
  return createClaudeProvider({ apiKey, models: { small: required("AI_MODEL_SMALL"), writing: required("AI_MODEL_WRITING") } });
}
