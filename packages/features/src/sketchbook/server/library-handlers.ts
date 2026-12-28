import type { LibraryStore } from "@app/contracts";
import { json, queryParam } from "@app/features/shared/server/http";

const MAX_QUERY = 200;

export type LibraryDeps = {
  library: LibraryStore;
};

export async function listPages(request: Request, { library }: LibraryDeps): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const view = params.get("view") ?? "grid";
  if (view === "recent" || view === "connections") return json(await library.index(view));
  const kind = params.get("kind") ?? undefined;
  if (view !== "grid" && view !== "list") return json({ error: "Invalid library view" }, 400);
  if (kind !== undefined && kind !== "meeting" && kind !== "thought")
    return json({ error: "Invalid session type" }, 400);
  const cursor = params.get("before");
  const before =
    cursor === null
      ? undefined
      : {
          startedAt: Number(cursor.split(":")[0]),
          id: Number(cursor.split(":")[1]),
        };
  if (
    before &&
    (!Number.isSafeInteger(before.startedAt) ||
      !Number.isSafeInteger(before.id) ||
      before.id < 1 ||
      cursor !== `${before.startedAt}:${before.id}`)
  )
    return json({ error: "Invalid library cursor" }, 400);
  return json(await library.pages({ kind, list: view === "list", before }));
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
