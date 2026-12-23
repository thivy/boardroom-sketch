export type PipelineEventKind =
  /** A triage verdict for a turn. */
  | "triage"
  /** One extraction run: what it was given and how many changes were accepted. */
  | "extract"
  /** One look across the whole graph for links and status changes. */
  | "connect"
  /** The review at the end of a meeting. */
  | "wrap_up"
  /** A change that was dropped, and why. */
  | "rejection"
  /** A model call or a step that failed. */
  | "error";

export const PIPELINE_EVENT_KINDS: readonly PipelineEventKind[] = [
  "triage",
  "extract",
  "connect",
  "wrap_up",
  "rejection",
  "error",
];

export type PipelineEvent = {
  id: number;
  occurrenceId: number;
  kind: PipelineEventKind;
  detail: Record<string, unknown>;
  /** Epoch milliseconds. */
  createdAt: number;
};

/**
 * What the graph pipeline did and decided, kept so its choices can be scored afterwards (did Triage
 * skip something that mattered? what did validation reject?). Deleted with the occurrence, and when a
 * line is removed, because it can repeat what was said.
 */
export interface PipelineLog {
  record(
    occurrenceId: number,
    kind: PipelineEventKind,
    detail: Record<string, unknown>,
  ): Promise<void>;
  list(
    occurrenceId: number,
    filter?: { kind?: PipelineEventKind; limit?: number },
  ): Promise<PipelineEvent[]>;
}
