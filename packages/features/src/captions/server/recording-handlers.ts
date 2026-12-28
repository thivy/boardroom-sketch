import type { RecordingEvent } from "@app/contracts";
import {
  SSE_HEADERS,
  errorMessage,
  json,
  queryParam,
  readJson,
  rejectNonJson,
  sseFrame,
  sseKeepAlive,
} from "@app/features/shared/server/http";
import type { Recorder } from "@app/features/captions/server/recorder";

const HEARTBEAT_MS = 15_000;

/** `GET`: the recordings running on the server. */
export function listRecordings(recorder: Recorder): Response {
  return json(recorder.active());
}

/** `POST {meetingId}`: starts recording a meeting (or returns the recording already running). */
export async function startRecording(request: Request, recorder: Recorder): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { meetingId, emptyId } = await readJson<{ meetingId: string; emptyId: number }>(request);
  if (!meetingId) return json({ error: "Missing meetingId" }, 400);
  try {
    return json(await recorder.start(meetingId, "meeting", emptyId));
  } catch (error) {
    return json({ error: errorMessage(error, "Could not start recording") }, 502);
  }
}

/** `PATCH {meetingId, paused}`: stops keeping what is said, or starts again. */
export async function pauseRecording(request: Request, recorder: Recorder): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { meetingId, paused } = await readJson<{ meetingId: string; paused: boolean }>(request);
  if (!meetingId || typeof paused !== "boolean") {
    return json({ error: "Missing meetingId or paused" }, 400);
  }
  const recording = paused ? recorder.pause(meetingId) : recorder.resume(meetingId);
  return recording ? json(recording) : json({ error: "Not recording" }, 404);
}

/** `DELETE ?meeting=<id>`: stops a recording; what was captured is kept. */
export async function stopRecording(request: Request, recorder: Recorder): Promise<Response> {
  const meetingId = queryParam(request, "meeting");
  if (!meetingId) return json({ error: "Missing meeting" }, 400);
  return (await recorder.stop(meetingId)) ? json({}) : json({ error: "Not recording" }, 404);
}

/**
 * `GET ?meeting=<id>`: a server-sent event stream of a running recording. It opens with `snapshot`
 * (everything saved in this occurrence), so a page that reconnects fills in what it missed.
 */
export async function streamRecording(request: Request, recorder: Recorder): Promise<Response> {
  const meetingId = queryParam(request, "meeting");
  if (!meetingId) return json({ error: "Missing meeting" }, 400);
  if (!recorder.active().some((recording) => recording.meetingId === meetingId)) {
    return json({ error: "Not recording" }, 404);
  }

  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | undefined;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (!closed) controller.enqueue(sseFrame(event, data));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe?.();
        controller.close();
      };

      request.signal.addEventListener("abort", close, { once: true });
      heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(sseKeepAlive());
      }, HEARTBEAT_MS);

      unsubscribe = await recorder.subscribe(
        meetingId,
        (recording, captions, gaps) => send("snapshot", { recording, captions, gaps }),
        (event: RecordingEvent) => {
          send(event.type, event);
          if (event.type === "closed") close();
        },
      );
      if (!unsubscribe) {
        send("closed", { type: "closed", reason: "ended", at: Date.now() });
        close();
      }
    },
    cancel() {
      closed = true;
      clearInterval(heartbeat);
      unsubscribe?.();
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
