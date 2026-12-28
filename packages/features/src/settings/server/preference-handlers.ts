import { SETTING_CHECKS, type AppSettings, type SettingsStore } from "@app/contracts";
import { json, readJson, rejectNonJson } from "@app/features/shared/server/http";

/** What the page may change here. The account and the live graph have endpoints of their own. */
const OPEN = ["autoPocs", "me", "signature"] as const satisfies (keyof AppSettings)[];

export type Preferences = Pick<AppSettings, (typeof OPEN)[number]>;

const only = ({ autoPocs, me, signature }: AppSettings): Preferences => ({
  autoPocs,
  me,
  signature,
});

/** `GET`: the person's preferences. */
export async function getPreferences(settings: SettingsStore): Promise<Response> {
  return json(only(await settings.get()));
}

/** `PATCH {autoPocs?, me?, signature?}` */
export async function updatePreferences(
  request: Request,
  settings: SettingsStore,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<Preferences>(request);
  const changes: Partial<Preferences> = {};
  for (const key of OPEN) {
    if (body[key] === undefined) continue;
    if (!SETTING_CHECKS[key](body[key])) return json({ error: `Bad ${key}` }, 400);
    Object.assign(changes, { [key]: body[key] });
  }
  return json(only(await settings.update(changes)));
}
