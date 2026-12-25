import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AiError, UnusableOutputError } from "./errors";
import type { AiModel, AiProvider } from "./provider";

export interface ClaudeSettings {
  apiKey: string;
  models: Record<AiModel, string>;
  fetch?: typeof fetch;
}

export function createClaudeProvider({ apiKey, models, fetch }: ClaudeSettings): AiProvider {
  // logLevel and openTelemetry are fixed here so that ANTHROPIC_LOG=debug cannot print emails.
  const client = new Anthropic({
    apiKey,
    fetch,
    timeout: 60_000,
    maxRetries: 1,
    logLevel: "off",
    openTelemetry: false,
  });

  return {
    async complete({ task, model, system, prompt, schema }) {
      const { type, schema: jsonSchema } = zodOutputFormat(schema);
      let response: Anthropic.Message;
      try {
        response = await client.messages.create({
          model: models[model],
          max_tokens: 16_000,
          system,
          messages: [{ role: "user", content: prompt }],
          output_config: { format: { type, schema: jsonSchema } },
        });
      } catch (error) {
        throw providerError(error, task);
      }
      if (response.stop_reason !== "end_turn") {
        throw new UnusableOutputError(`the model stopped early (${response.stop_reason})`);
      }
      const text = response.content.filter((block) => block.type === "text").at(-1)?.text;
      try {
        return JSON.parse(text ?? "");
      } catch {
        throw new UnusableOutputError("the answer was not JSON");
      }
    },
  };
}

function providerError(error: unknown, task: AiError["task"]): AiError {
  const details = { task: task ?? undefined, attempts: 1 };
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiError("provider_failed", "Claude API could not be reached", { ...details, retryable: true });
  }
  if (error instanceof Anthropic.APIError) {
    const status = error.status ?? 0;
    return new AiError("provider_failed", `Claude API call failed (status ${status}, ${error.type ?? "unknown"})`, {
      ...details,
      retryable: status === 408 || status === 409 || status === 429 || status >= 500,
    });
  }
  return new AiError("provider_failed", "Claude API call failed", details);
}
