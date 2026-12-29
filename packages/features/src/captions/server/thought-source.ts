import type { CaptionEvent, MeetingSource, Meeting } from "@app/contracts";

const PREFIX = "thought:";

export const isThought = (meetingId: string) => meetingId.startsWith(PREFIX);

type Thought = { meeting: Meeting; push?: (event: CaptionEvent) => void; lines: number };

/** Typed lines and final dictation results enter the same caption stream. */
export function createThoughtSource() {
  const thoughts = new Map<string, Thought>();

  const source: MeetingSource = {
    resolve(meetingId) {
      const thought = thoughts.get(meetingId);
      if (!thought) throw new Error("That page is closed.");
      return {
        meeting: thought.meeting,
        async watch(signal) {
          const queue: CaptionEvent[] = [];
          let wake: (() => void) | undefined;
          thought.push = (event) => {
            queue.push(event);
            wake?.();
          };
          signal.addEventListener(
            "abort",
            () => {
              thought.push = undefined;
              thoughts.delete(meetingId);
              wake?.();
            },
            { once: true },
          );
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
