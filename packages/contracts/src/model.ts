export type StructuredRequest = {
  timeoutMs?: number;
  /** What the model is, and the rules it follows. */
  instructions: string;
  prompt: string;
  /** A JSON Schema the answer must follow. */
  schema: Record<string, unknown>;
  /** An approved, metadata-free JPEG. Image requests require a vision-capable model. */
  jpegBase64?: string;
  /** How hard to think (`low`, `medium`, `high`). Omitted, the model's own default applies. */
  effort?: string;
};

export type StructuredResponse = {
  /** The parsed answer; still unchecked, so callers validate it. */
  value: unknown;
  durationMs: number;
  /** The model that answered, when the adapter knows it. */
  model?: string;
};

/**
 * A model that answers one question with typed data. Each call stands alone, with no memory of earlier
 * calls and no tools, so what it costs does not grow with the meeting. Used inside the agent package before
 * each role validates its reply.
 */
export interface StructuredModel {
  /** Rejects when the call fails, returns something that is not JSON, or `signal` aborts. */
  complete(request: StructuredRequest, signal?: AbortSignal): Promise<StructuredResponse>;
}

export type WriteRequest = {
  timeoutMs?: number;
  instructions: string;
  prompt: string;
  /** Called as the answer grows, with everything written so far. */
  onProgress?: (text: string) => void;
};
