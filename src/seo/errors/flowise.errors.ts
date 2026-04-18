/**
 * Thrown when Flowise does not respond within the configured timeout.
 */
export class FlowiseTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Flowise request timed out after ${timeoutMs}ms`);
    this.name = 'FlowiseTimeoutError';
  }
}

/**
 * Thrown when Flowise returns an empty or whitespace-only body.
 */
export class FlowiseEmptyResponseError extends Error {
  constructor() {
    super('Flowise returned an empty response');
    this.name = 'FlowiseEmptyResponseError';
  }
}

/**
 * Thrown when the LLM output cannot be parsed as valid JSON
 * or does not contain the expected SEO fields.
 */
export class FlowiseInvalidJsonError extends Error {
  readonly raw: string;

  constructor(raw: string, cause?: unknown) {
    const preview = raw.length > 120 ? raw.slice(0, 120) + '…' : raw;
    super(`LLM returned invalid / incomplete JSON: ${preview}`);
    this.name = 'FlowiseInvalidJsonError';
    this.raw = raw;
    if (cause instanceof Error) {
      this.cause = cause;
    }
  }
}
