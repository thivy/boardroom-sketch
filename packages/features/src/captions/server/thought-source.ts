import type { CaptionEvent, CaptionSource, Meeting } from "@app/contracts";

const PREFIX = "thought:";

export const isThought = (meetingId: string) => meetingId.startsWith(PREFIX);

type Thought = { meeting: Meeting; push?: (event: CaptionEvent) => void; lines: number };

/**
 * Thinking aloud without a meeting: what a person types arrives as captions, so it is recorded,
 * understood and drawn exactly like speech. A microphone would be another source like this one.
 */
export function createThoughtSource() {
  const thoughts = new Map<string, Thought>();

  const source: CaptionSource = {
    async listMeetings() {
      return [...thoughts.values()].map((thought) => thought.meeting);
    },

    async watch(meetingId, signal) {
      const thought = thoughts.get(meetingId);
      if (!thought) throw new Error("That page is closed.");
      const queue: CaptionEvent[] = [{ type: "status", captionsVisible: true }];
      let wake: (() => void) | undefined;
      thought.push = (event) => {
        queue.push(event);
        wake?.();
      };
      signal.addEventListener("abort", () => wake?.(), { once: true });
      return (async function* () {
        try {
          while (true) {
            const next = queue.shift();
            if (next) yield next;
            else if (signal.aborted) return;
            else await new Promise<void>((resolve) => (wake = resolve));
          }
        } finally {
          thoughts.delete(meetingId);
        }
      })();
    },
  };

  return {
    source,

    /** Opens a page to think on; `meetingId` goes on with one from before. */
    begin(title: string, meetingId = `${PREFIX}${crypto.randomUUID()}`): Meeting {
      const meeting = { id: meetingId, title };
      if (!thoughts.has(meetingId)) thoughts.set(meetingId, { meeting, lines: 0 });
      return meeting;
    },

    /** Says one line; false when the page is not open. */
    say(meetingId: string, speaker: string, text: string): boolean {
      const thought = thoughts.get(meetingId);
      if (!thought?.push) return false;
      const id = `said-${Date.now().toString(36)}-${++thought.lines}`;
      const caption = { id, speaker, speakerId: "local:me", text, at: Date.now() };
      thought.push({ type: "caption", caption });
      return true;
    },
  };
}

export type ThoughtSource = ReturnType<typeof createThoughtSource>;
