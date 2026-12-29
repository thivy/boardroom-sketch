import type { AccountChoice, AccountRef } from "@app/contracts/accounts";

/** What the person using the app has chosen. */
export type AppSettings = {
  /** Build the meeting graph while a meeting is recorded. It calls a model, so it starts off. */
  liveGraph: boolean;
  /** When the person agreed that meeting words go to Copilot; until then nothing is sent live. */
  liveGraphConsentAt: number | null;
  /** Which GitHub account Copilot runs as; null until the person has said. */
  account: AccountChoice | null;
  /** The CLI account that was last agreed to, so the app knows when to ask again. */
  agreedCliAccount: AccountRef | null;
  /** Capture prototype ideas. Generation always requires a person's request. */
  autoPocs: boolean;
  /** Which speaker the person is (a `speakerKey`), for "my actions". */
  me: string | null;
  /** What the person signs with when they ink something. */
  signature: string | null;
};

export const DEFAULT_SETTINGS: AppSettings = {
  liveGraph: false,
  liveGraphConsentAt: null,
  account: null,
  agreedCliAccount: null,
  autoPocs: true,
  me: null,
  signature: null,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string" && value !== "";
const isRef = (value: unknown) => isObject(value) && isText(value.host) && isText(value.login);

/** Whether a stored or submitted value is one the setting can hold. */
export const SETTING_CHECKS: { [K in keyof AppSettings]: (value: unknown) => boolean } = {
  liveGraph: (value) => typeof value === "boolean",
  liveGraphConsentAt: (value) => value === null || typeof value === "number",
  account: (value) =>
    value === null ||
    (isObject(value) && (value.mode === "cli" || (value.mode === "specific" && isRef(value)))),
  agreedCliAccount: (value) => value === null || isRef(value),
  autoPocs: (value) => typeof value === "boolean",
  me: (value) => value === null || isText(value),
  signature: (value) => value === null || isText(value),
};

/**
 * Where the app's settings are kept. Anything not set yet reads as its default, and `update` changes
 * only the keys it is given.
 */
export interface SettingsStore {
  get(): Promise<AppSettings>;
  update(changes: Partial<AppSettings>): Promise<AppSettings>;
}
