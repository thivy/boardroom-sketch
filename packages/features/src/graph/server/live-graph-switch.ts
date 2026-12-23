import { DEFAULT_SETTINGS, type AppSettings, type SettingsStore } from "@app/contracts";

export type LiveGraphChoice = {
  enabled: boolean;
  /** Whether the person has agreed that meeting words go to Copilot. */
  consented: boolean;
};

const choiceOf = ({ liveGraph, liveGraphConsentAt }: AppSettings): LiveGraphChoice => ({
  enabled: liveGraph && liveGraphConsentAt !== null,
  consented: liveGraphConsentAt !== null,
});

/**
 * Whether the live graph is on. It needs a person's consent once, whatever the switch says. The pipeline
 * asks on every caption, so the answer is kept in memory and the store is only read once, at the start.
 */
export function createLiveGraphSwitch(store: SettingsStore) {
  let choice = choiceOf(DEFAULT_SETTINGS);
  const loaded = store.get().then(
    (settings) => {
      choice = choiceOf(settings);
    },
    () => {},
  );

  return {
    enabled: () => choice.enabled,

    async get(): Promise<LiveGraphChoice> {
      await loaded;
      return choice;
    },

    /** Turning it on without consent, now or earlier, changes nothing. */
    async set(enabled: boolean, consent: boolean): Promise<LiveGraphChoice> {
      await loaded;
      if (enabled && !consent && !choice.consented) return choice;
      choice = choiceOf(
        await store.update({
          liveGraph: enabled,
          ...(consent && !choice.consented && { liveGraphConsentAt: Date.now() }),
        }),
      );
      return choice;
    },
  };
}

export type LiveGraphSwitch = ReturnType<typeof createLiveGraphSwitch>;
