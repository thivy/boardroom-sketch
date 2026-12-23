import type { Caption } from "@app/contracts";

type SaverOptions = {
  save: (caption: Caption) => Promise<void>;
  /** The line is in the database. */
  onSaved: (caption: Caption) => void;
  /** The line could not be saved yet. It is tried again until it is. */
  onFailed: (caption: Caption) => void;
  retryMs: number;
};

/**
 * Saves lines one after another, always the newest text of each. A line that cannot be saved is kept
 * and tried again, and never stops the ones after it.
 */
export function createCaptionSaver({ save, onSaved, onFailed, retryMs }: SaverOptions) {
  const waiting = new Map<string, Caption>();
  let pumping: Promise<void> | undefined;
  let wake: (() => void) | undefined;
  let hurry = false;

  async function pump() {
    while (waiting.size > 0) {
      let failed = 0;
      for (const [id, caption] of waiting) {
        try {
          await save(caption);
          if (waiting.get(id) === caption) waiting.delete(id);
          onSaved(caption);
        } catch {
          failed++;
          onFailed(caption);
        }
      }
      if (failed === 0) continue;
      if (hurry) return;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, retryMs);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  }

  const run = () => {
    pumping ??= pump().finally(() => {
      pumping = undefined;
      if (waiting.size > 0 && !hurry) run();
    });
    return pumping;
  };

  return {
    add(caption: Caption) {
      waiting.set(caption.id, caption);
      void run();
    },
    drop: (id: string) => waiting.delete(id),
    unsaved: () => waiting.size,
    /** Settles once nothing is being written right now. */
    idle: async () => {
      if (waiting.size > 0)
        await Promise.race([run(), new Promise((done) => setTimeout(done, 50))]);
    },
    /** One last try at whatever is left. */
    async finish() {
      hurry = true;
      wake?.();
      await pumping;
      if (waiting.size > 0) await pump();
    },
  };
}
