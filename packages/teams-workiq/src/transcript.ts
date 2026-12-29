import type { CaptionEvent } from "@app/contracts";
import { EventSourceParserStream } from "eventsource-parser/stream";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { Identity } from "@app/teams-workiq/auth";
import {
  origin,
  MeetingNotFound,
  TranscriptUnavailable,
  WorkIqError,
  type Connection,
} from "@app/teams-workiq/mcp";

const collection = "/copilot/communications/realtimeActivityFeed/multiActivitySubscriptions";
const WINDOW_SECONDS = 300;
const POLL_MS = 4_000;
const segment = z.object({
  audioCaptureTime: z.string().optional(),
  audioCaptureDateTime: z.string().optional(),
  text: z.string(),
  speaker: z
    .object({
      user: z.object({ rawId: z.string().nullish(), displayName: z.string().nullish() }).nullish(),
      room: z.object({ rawId: z.string().nullish() }).nullish(),
    })
    .nullish(),
});
const page = z.object({ payloads: z.array(segment), nextLink: z.string().nullish() });
const running = z.object({
  activities: z.object({ transcript: z.object({ status: z.literal("running") }) }),
});
const subscription = z.object({
  id: z.string().min(1),
  activities: z
    .object({
      transcript: z.object({ transport: z.object({ url: z.string() }).optional() }),
    })
    .optional(),
});
const live = z.union([
  z
    .object({ liveCaptionDataV2: z.object({ transcriptData: segment }) })
    .transform((frame) => frame.liveCaptionDataV2.transcriptData),
  segment,
]);

export type Details =
  { id: string; passcode: string } | { id: string; eventId: string; joinUrl: string };

export function joinLinkDetails(input: string, suppliedPasscode = "") {
  let url = URL.parse(input.replaceAll("&amp;", "&"));
  if (url?.hostname.endsWith(".safelinks.protection.outlook.com"))
    url = URL.parse(url.searchParams.get("url") ?? "");
  if (
    !url ||
    url.protocol !== "https:" ||
    !["teams.microsoft.com", "teams.cloud.microsoft", "teams.live.com"].includes(url.hostname)
  )
    return;
  const id = url.pathname.match(/^\/meet\/(\d{6,32})\/?$/)?.[1];
  const passcode = (url.searchParams.get("p") || suppliedPasscode).trim();
  if (id && passcode && passcode.length <= 128) return { id, passcode };
}

function byId(id: string, passcode?: string) {
  return {
    meetingInfo: {
      "@odata.type": "#microsoft.graph.joinMeetingIdMeetingInfo",
      joinMeetingId: id,
      ...(passcode && { passcode }),
    },
  };
}

function organizerTarget(link: string) {
  const url = URL.parse(link);
  const match = url?.pathname.match(/^\/l\/meetup-join\/([^/]+)\/\d+/);
  if (!match || !url) return;
  try {
    const context = z
      .object({ Tid: z.string().min(1), Oid: z.string().min(1) })
      .safeParse(JSON.parse(url.searchParams.get("context") ?? "null"));
    if (!context.success) return;
    return {
      meetingInfo: {
        "@odata.type": "#microsoft.graph.organizerMeetingInfo",
        organizer: {
          "@odata.type": "#microsoft.graph.identitySet",
          user: {
            "@odata.type": "#microsoft.graph.identity",
            id: context.data.Oid,
            tenantId: context.data.Tid,
          },
        },
      },
      chatInfo: {
        "@odata.type": "#microsoft.graph.chatInfo",
        threadId: decodeURIComponent(match[1]),
        messageId: "0",
      },
    };
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof URIError)) throw error;
    return undefined;
  }
}

async function subscriptionTargets(client: Connection, details: Details, signal: AbortSignal) {
  if ("passcode" in details) return { primary: byId(details.id, details.passcode) };
  const fallback = organizerTarget(details.joinUrl);
  const event = await client
    .call(
      "fetch",
      { entityUrls: [`/me/events/${encodeURIComponent(details.eventId)}?$select=body`] },
      signal,
    )
    .catch((error) => {
      if (
        signal.aborted ||
        !fallback ||
        !(error instanceof WorkIqError) ||
        error.status === 401 ||
        error.status === 403
      )
        throw error;
      return null;
    });
  const invite = z.object({ body: z.object({ content: z.string() }) }).safeParse(event);
  if (invite.success) {
    const html = invite.data.body.content;
    const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/gi, " ");
    const id = text.match(/Meeting ID:\s*(\d[\d ]{4,30}\d)/i)?.[1].replaceAll(" ", "");
    // The printed passcode can differ from the join link's p parameter.
    const links = new Map<string, string>();
    for (const [candidate] of html.matchAll(/https:\/\/[^\s"'<>]+/gi)) {
      const link = joinLinkDetails(candidate);
      if (link && (!id || id === link.id)) links.set(link.id, link.passcode);
    }
    if (links.size === 1) {
      const [[meetingId, passcode]] = links;
      return { primary: byId(meetingId, passcode), fallback };
    }
    if (id) return { primary: byId(id, text.match(/Passcode:\s*([^\s<]+)/i)?.[1]), fallback };
  }
  if (fallback) return { primary: fallback };
  throw new WorkIqError("No usable Teams details in this invitation. Use Link or ID instead.");
}

async function recent(client: Connection, path: string, identity: Identity, signal: AbortSignal) {
  // The CLI catalog registers the short action name; the remote MCP guide uses its OData name.
  const action = identity.token ? "microsoft.graph.getArtifacts" : "getArtifacts";
  const jsonBody = {
    userId: identity.id,
    artifactTypes: ["Transcript"],
    // getArtifacts reads forward from the seed. Re-read the preceding window for delayed speech.
    seedDateTime: new Date(Date.now() - WINDOW_SECONDS * 1000).toISOString(),
    rangeInSec: WINDOW_SECONDS,
    maxResults: 50,
  };
  const items: z.infer<typeof segment>[] = [];
  let next = "";
  for (let n = 0; n < 20; n++) {
    let response: unknown;
    try {
      response = await client.call(
        "do_action",
        { actionUrl: `${path}/${action}${next}`, jsonBody },
        signal,
      );
    } catch (error) {
      // 9001 can mean an empty window or a stopped feed. Only keep waiting on a running subscription.
      if (!(error instanceof TranscriptUnavailable) || next) throw error;
      const state = await client.call("fetch", { entityUrls: [path] }, signal);
      if (!running.safeParse(state).success) throw error;
      return [];
    }
    const result = page.safeParse(response);
    if (!result.success) throw new WorkIqError("Work IQ returned an unexpected transcript format.");
    items.push(...result.data.payloads);
    if (!result.data.nextLink) return items;
    next = `?skipToken=${encodeURIComponent(result.data.nextLink)}`;
  }
  throw new WorkIqError("Work IQ returned too many transcript pages.");
}

async function stream(path: string, token: () => Promise<string>, signal: AbortSignal) {
  const url = new URL(path, origin);
  if (url.origin !== origin || url.pathname !== "/mcp/streams")
    throw new WorkIqError("Invalid Work IQ stream address.");
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${await token()}`,
      Accept: "text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    },
    signal,
    redirect: "error",
  });
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get("content-type")?.includes("text/event-stream")
  )
    throw new WorkIqError("Could not open the Work IQ transcript stream.", response.status);
  return response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream());
}

export function transcript(
  identity: Identity,
  details: Details,
  open: (identity: Identity, signal: AbortSignal) => Promise<Connection>,
) {
  let reconnect = false;
  const seen = new Map<string, { count: number; at: number }>();
  let serial = 0;
  function* lines(
    rows: z.infer<typeof segment>[],
    from: number,
    counts = new Map<string, number>(),
  ): Generator<CaptionEvent> {
    const cutoff = Math.max(from, Date.now() - 600000);
    for (const [key, value] of seen) if (value.at < cutoff) seen.delete(key);
    const ordered = rows
      .map((row) => ({
        row,
        at: Date.parse(row.audioCaptureTime ?? row.audioCaptureDateTime ?? ""),
      }))
      .sort((a, b) => a.at - b.at);
    for (const { row, at } of ordered) {
      if (!Number.isFinite(at)) throw new WorkIqError("Work IQ returned an invalid capture time.");
      if (at < from || !row.text.trim()) continue;
      const user = row.speaker?.user;
      const room = row.speaker?.room?.rawId;
      const speaker = user?.displayName || (room ? "Teams room" : "Unknown speaker");
      const speakerId = user?.rawId || room || "";
      // Count matching replies per page set: two identical words in one second can both be real.
      const key = JSON.stringify([Math.floor(at / 1000), speakerId || speaker, row.text]);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      if (count <= (seen.get(key)?.count ?? 0)) continue;
      seen.set(key, { count, at });
      yield {
        type: "caption",
        caption: { id: `workiq-${++serial}`, text: row.text, speaker, speakerId, at },
      };
    }
  }

  return async (signal: AbortSignal, start: number) => {
    const client = await open(identity, signal);
    let path: string | undefined;
    const release = async () => {
      try {
        if (path)
          await client.call("delete_entity", { entityUrl: path }, AbortSignal.timeout(5000));
      } catch {
        console.warn("Work IQ subscription cleanup could not be confirmed.");
      } finally {
        await client.close();
      }
    };
    try {
      const { primary, fallback } = await subscriptionTargets(client, details, signal);
      const subscribe = (target: typeof primary) =>
        client.call(
          "create_entity",
          {
            parentUrl: collection,
            jsonBody: {
              "@odata.type": "#microsoft.graph.multiActivitySubscription",
              userId: identity.id,
              ...target,
              activities: { transcript: { "@odata.type": "#microsoft.graph.transcriptActivity" } },
            },
          },
          signal,
        );
      const result = subscription.safeParse(
        await subscribe(primary).catch((error) => {
          if (signal.aborted || !fallback || !(error instanceof MeetingNotFound)) throw error;
          return subscribe(fallback);
        }),
      );
      if (!result.success)
        throw new WorkIqError("Work IQ did not confirm a transcript subscription.");
      const resource = `${collection}/${encodeURIComponent(result.data.id)}`;
      path = resource;
      const transport = result.data.activities?.transcript.transport;
      if (identity.token && !transport) throw new WorkIqError("Work IQ did not provide a stream.");
      const events =
        identity.token && transport
          ? await stream(transport.url, identity.token, signal)
          : undefined;
      // A CLI subscription alone doesn't prove this account may read artifacts.
      const initial = events ? undefined : await recent(client, resource, identity, signal);
      const catchUp = reconnect;
      reconnect = true;
      return (async function* (): AsyncGenerator<CaptionEvent> {
        try {
          if (signal.aborted) return;
          if (initial) {
            yield* lines(initial, start);
            while (!signal.aborted) {
              await delay(POLL_MS, undefined, { signal });
              const rows = await recent(client, resource, identity, signal);
              if (!signal.aborted) yield* lines(rows, start);
            }
            return;
          }
          if (!events) throw new WorkIqError("No Work IQ transcript feed is available.");
          if (catchUp) yield* lines(await recent(client, resource, identity, signal), start);
          let second = -1;
          const liveCounts = new Map<string, number>();
          for await (const event of events) {
            if (event.event === "terminated") {
              yield { type: "ended" };
              return;
            }
            if (event.event === "error") throw new WorkIqError("The Work IQ stream failed.");
            if (event.event !== "segment") continue;
            const data = live.safeParse(JSON.parse(event.data));
            if (!data.success) throw new WorkIqError("Work IQ returned an unexpected segment.");
            const row = data.data;
            const bucket = Math.floor(
              Date.parse(row.audioCaptureTime ?? row.audioCaptureDateTime ?? "") / 1000,
            );
            if (second !== bucket) liveCounts.clear();
            second = bucket;
            yield* lines([row], start, liveCounts);
          }
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof WorkIqError && error.status === 404) {
            yield { type: "ended" };
            return;
          }
          throw error;
        } finally {
          await release();
        }
      })();
    } catch (error) {
      await release();
      if (error instanceof WorkIqError) throw error;
      throw new WorkIqError(
        "Could not open the Work IQ transcript. Check your connection and sign-in.",
      );
    }
  };
}
