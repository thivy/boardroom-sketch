import type { SettingsStore } from "@app/contracts";
import { errorMessage, json, readJson, rejectNonJson } from "@app/features/shared/server/http";
import type { Recorder } from "@app/features/captions/server/recorder";
import { isThought, type ThoughtSource } from "@app/features/captions/server/thought-source";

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
  const body = await readJson<{
    text: string;
    meetingId: string;
    title: string;
    sessionId: number;
    emptyId: number;
  }>(request);
  if (
    body.emptyId !== undefined &&
    (body.meetingId !== undefined ||
      body.sessionId !== undefined ||
      !Number.isSafeInteger(body.emptyId) ||
      body.emptyId < 1)
  )
    return json({ error: "Invalid empty workspace item" }, 400);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text.length > MAX_TEXT) return json({ error: "That is too long for one line" }, 413);
  if (
    body.meetingId !== undefined &&
    (typeof body.meetingId !== "string" || !isThought(body.meetingId))
  ) {
    return json({ error: "That is not a page of thoughts" }, 400);
  }
  try {
    const speaker = (await settings.get()).signature ?? "You";
    const running = recorder.active().find((item) => item.meetingId === body.meetingId);
    // A late recognition result must never reopen a finished thought or enter a new session.
    if (body.sessionId !== undefined && (!running || running.session.id !== body.sessionId)) {
      return json({ error: "This recording has ended. The line was not saved." }, 409);
    }
    if (text && running && running.state !== "recording") {
      return json({ error: "Recording is paused. Resume before adding a line." }, 409);
    }
    const title = body.title?.trim() || titleFrom(text) || "Thinking aloud";
    const meeting = running
      ? { id: running.meetingId, title: running.title }
      : thoughts.begin(title, body.meetingId);
    const recording = running ?? (await recorder.start(meeting.id, "thought", body.emptyId));
    if (text && !thoughts.say(meeting.id, speaker, text)) {
      return json({ error: "This page closed before the line could be saved." }, 409);
    }
    return json(recording);
  } catch (error) {
    return json({ error: errorMessage(error, "Could not keep that") }, 502);
  }
}
