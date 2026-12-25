export type AiTask = "readCompany" | "scoreFit" | "writeMessage" | "sortReply" | "draftAnswer" | "checkMessage" | "judgeBusiness";

export type AiErrorCode =
  | "missing_setting"
  | "fakes_refused"
  | "invalid_input"
  | "not_allowed"
  | "provider_failed"
  | "invalid_output";

export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly task: AiTask | null;
  readonly attempts: number;
  readonly problems: string[];
  readonly retryable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    details: { task?: AiTask; attempts?: number; problems?: string[]; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.task = details.task ?? null;
    this.attempts = details.attempts ?? 0;
    this.problems = details.problems ?? [];
    this.retryable = details.retryable ?? false;
  }
}

export class UnusableOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnusableOutputError";
  }
}
