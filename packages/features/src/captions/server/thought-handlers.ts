import type { SettingsStore } from "@app/contracts";
import { errorMessage, json, readJson, rejectNonJson } from "../../shared/server/http";
import type { Recorder } from "./recorder";
import { isThought, type ThoughtSource } from "./thought-source";

const MAX_TEXT = 2_000;
const MAX_TITLE = 80;

const titleFrom = (text: string) =>
  text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1).trimEnd()}…` : text;

/**
 * `POST {text?, meetingId?}`: says a line on a page of thoughts. Without a `meetingId` a new page is
 * opened, named after its first line; with one from before, that page goes on.
 */
export async function sayThought(
  request: Request,
  thoughts: ThoughtSource,
  recorder: Recorder,
  settings: SettingsStore,
): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<{ text: string; meetingId: string; title: string }>(request);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text.length > MAX_TEXT) return json({ error: "That is too long for one line" }, 413);
  if (body.meetingId !== undefined && !isThought(body.meetingId)) {
    return json({ error: "That is not a page of thoughts" }, 400);
  }
  try {
    const running = recorder.active().find((item) => item.meetingId === body.meetingId);
    const title = body.title?.trim() || titleFrom(text) || "Thinking aloud";
    const meeting = running
      ? { id: running.meetingId, title: running.title }
      : thoughts.begin(title, body.meetingId);
    const recording = await recorder.start(meeting.id, "thought");
    const speaker = (await settings.get()).signature ?? "You";
    if (text) thoughts.say(meeting.id, speaker, text);
    return json(recording);
  } catch (error) {
    return json({ error: errorMessage(error, "Could not keep that") }, 502);
  }
}
