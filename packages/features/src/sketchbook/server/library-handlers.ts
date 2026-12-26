import type { LibraryStore } from "@app/contracts";
import { json, queryParam } from "../../shared/server/http";

const MAX_QUERY = 200;

export type LibraryDeps = {
  library: LibraryStore;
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
