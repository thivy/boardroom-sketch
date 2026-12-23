import type { GraphStore, LibraryStore, TranscriptStore } from "@app/contracts";
import { idParam, json, queryParam } from "../../shared/server/http";
import { exportFileName } from "../../shared/server/transcript-export";
import { meetingPage } from "./meeting-page";

const MAX_QUERY = 200;

export type LibraryDeps = {
  library: LibraryStore;
  transcripts: TranscriptStore;
  graph: GraphStore;
};

/** `GET`: every meeting as a page of the sketchbook, newest first. */
export async function listPages({ library }: LibraryDeps): Promise<Response> {
  return json(await library.pages());
}

/** `GET ?q=<text>`: meetings, people, topics, decisions, dates and lines that match. */
export async function search(request: Request, { library }: LibraryDeps): Promise<Response> {
  return json(await library.search((queryParam(request, "q") ?? "").slice(0, MAX_QUERY)));
}

/** `GET`: every action that is not finished, and everybody who could own one. */
export async function openActions({ library }: LibraryDeps): Promise<Response> {
  const [actions, speakers] = await Promise.all([library.openActions(), library.speakers()]);
  return json({ actions, speakers });
}

/** `GET ?id=<id>[&transcript=1][&inline=1]`: the picture and the outcomes as one file for somebody who was not there. */
export async function exportMeeting(request: Request, deps: LibraryDeps): Promise<Response> {
  const id = idParam(request, "id");
  const transcript = id === undefined ? undefined : await deps.transcripts.getOccurrence(id);
  if (!transcript) return json({ error: "No such meeting" }, 404);
  const version = (await deps.graph.listGraphs(id!)).find((item) => item.state === "current");
  const html = meetingPage({
    transcript,
    nodes: version ? (await deps.graph.getGraph(version.id)).nodes : [],
    quotes: version ? await deps.graph.quotes(version.id) : [],
    summary: version?.summary ?? null,
    withTranscript: queryParam(request, "transcript") !== null,
  });
  const name = exportFileName(transcript.occurrence, "html");
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      ...(queryParam(request, "inline") === null && {
        "Content-Disposition": `attachment; filename="${name}"`,
      }),
    },
  });
}
