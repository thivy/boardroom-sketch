import type { OpenAgents } from "@app/agents";
import {
  captionKey,
  type GraphStore,
  type Poc,
  type PocBrief,
  type PocReference,
  type PocStore,
  type PocIdea,
  type SettingsStore,
  type TranscriptStore,
  type VisualNoteStore,
} from "@app/contracts";
import { sameTarget, sources } from "@app/features/pocs/note-idea";
import { accountProblem } from "@app/features/shared/server/account-problem";
import {
  errorMessage,
  idParam,
  json,
  queryParam,
  readJson,
  rejectNonJson,
} from "@app/features/shared/server/http";
import { exportFileName } from "@app/features/pocs/server/export-file-name";
import { VIEW_HEADERS } from "@app/features/pocs/server/policy";
import {
  WorkshopError,
  type Progress,
  type TestResult,
  type Workshop,
} from "@app/features/pocs/server/workshop";

const MAX_REQUEST = 1_000;

export type PocHandlerDeps = {
  pocs: PocStore;
  notes: VisualNoteStore;
  graph: GraphStore;
  transcripts: TranscriptStore;
  settings: SettingsStore;
  workshop: Workshop;
  openAgents: OpenAgents<"listen">;
};

export type PocView = Poc & { progress: Progress | null };

export type PocList = {
  pocs: PocView[];
  ideas: PocIdea[];
  capturing: boolean;
};

export const failure = (error: unknown): Response => {
  if (error instanceof WorkshopError) return json({ error: error.message }, error.status);
  const problem = accountProblem(error);
  if (problem) return problem;
  throw error;
};

/** `GET [?occurrence=<id>]`: the prototypes of one meeting, or of all of them, newest first. */
export async function listPocs(request: Request, deps: PocHandlerDeps): Promise<Response> {
  if (queryParam(request, "testing") === "1") return json(await deps.pocs.testQueue());
  const occurrenceId = idParam(request, "occurrence");
  if (queryParam(request, "occurrence") !== null && !occurrenceId)
    return json({ error: "Invalid meeting" }, 400);
  const found = await deps.pocs.list({ occurrenceId });
  const ideas = occurrenceId ? await deps.workshop.ideas(occurrenceId, found) : [];
  return json({
    pocs: found.map((poc) => ({
      ...poc,
      moved: ideas.find((idea) => idea.pocId === poc.id)?.changes.length ? true : poc.moved,
      progress: deps.workshop.progress(poc.id) ?? null,
    })),
    ideas,
    capturing: (await deps.settings.get()).autoPocs,
  } satisfies PocList);
}

/** `POST { occurrenceId, rootId }`: builds a prototype of an idea somebody chose. */
export async function buildPoc(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { occurrenceId, rootId, revision } = await readJson<{
    occurrenceId: number;
    rootId: string;
    revision: string;
  }>(request);
  if (!Number.isInteger(occurrenceId) || typeof rootId !== "string" || !rootId) {
    return json({ error: "Missing occurrenceId or rootId" }, 400);
  }
  try {
    return json(await deps.workshop.build(occurrenceId!, rootId, revision), 202);
  } catch (error) {
    return failure(error);
  }
}

/** `POST { id, action, request?, lines? }`: `change`, `update` (from the idea as it is now), `retry` or `cancel`. */
export async function actOnPoc(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<{
    id: number;
    action: string;
    request: string;
    lines: PocReference[];
    occurrenceId: number;
    rootId: string;
    revision: string;
    title: string;
    notes: string;
    target: string;
  }>(request);
  if (body.action === "editIdea" || body.action === "dismissIdea" || body.action === "linkIdea") {
    const { occurrenceId, rootId, revision, title, notes, target } = body;
    if (
      !Number.isSafeInteger(occurrenceId) ||
      !occurrenceId ||
      typeof rootId !== "string" ||
      !rootId ||
      typeof revision !== "string" ||
      !revision
    )
      return json({ error: "Missing idea or revision." }, 400);
    if (
      body.action === "editIdea" &&
      (typeof title !== "string" ||
        !title.trim() ||
        title.length > 300 ||
        typeof notes !== "string" ||
        notes.length > 2000)
    )
      return json({ error: "Check the idea title and notes." }, 400);
    if (body.action === "linkIdea" && (typeof target !== "string" || !target || target === rootId))
      return json({ error: "Choose another idea." }, 400);
    try {
      const edit =
        body.action === "editIdea"
          ? { title: title!.trim(), notes: notes!.trim() }
          : body.action === "linkIdea"
            ? { link: target }
            : { dismissed: true };
      await deps.workshop.editIdea(occurrenceId, rootId, revision, edit);
      return json({});
    } catch (error) {
      return failure(error);
    }
  }
  if (!Number.isInteger(body.id)) return json({ error: "Missing id" }, 400);
  const id = body.id!;
  try {
    switch (body.action) {
      case "change": {
        const wanted = typeof body.request === "string" ? body.request.trim() : "";
        if (!wanted) return json({ error: "Say what to change" }, 400);
        if (wanted.length > MAX_REQUEST) return json({ error: "That is too long" }, 413);
        await deps.workshop.change(id, wanted, Array.isArray(body.lines) ? body.lines : []);
        break;
      }
      case "update":
        if (typeof body.revision !== "string" || !body.revision)
          return json({ error: "Review the latest idea before building." }, 400);
        await deps.workshop.change(id, undefined, [], body.revision);
        break;
      case "retry":
        await deps.workshop.again(id);
        break;
      case "cancel":
        await deps.workshop.cancel(id);
        break;
      default:
        return json({ error: "Unknown action" }, 400);
    }
    const poc = await deps.pocs.get(id);
    return poc ? json(poc, 202) : json({ error: "No such prototype" }, 404);
  } catch (error) {
    return failure(error);
  }
}

/** `DELETE ?id=<id>` */
export async function removePoc(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const id = idParam(request, "id");
  if (id === undefined) return json({ error: "Missing id" }, 400);
  await deps.workshop.cancel(id);
  await deps.pocs.remove(id);
  return json({});
}

/** `POST { id, versionId, problems, dead, empty }`: what happened when the app opened a version. */
export async function reportTest(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const body = await readJson<TestResult & { id: number; versionId: number }>(request);
  if (!Number.isInteger(body.id) || !Number.isInteger(body.versionId)) {
    return json({ error: "Missing id or versionId" }, 400);
  }
  const strings = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  await deps.workshop.tested(body.versionId!, body.id!, {
    problems: strings(body.problems),
    dead: strings(body.dead),
    empty: body.empty === true,
  });
  return json({});
}

/** `GET ?version=<id>`: the page itself, locked down by its headers wherever it is opened. */
export async function viewPoc(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const versionId = idParam(request, "version");
  const html = versionId === undefined ? undefined : await deps.pocs.html(versionId);
  return html
    ? new Response(html, { headers: VIEW_HEADERS })
    : new Response("This prototype is gone.", { status: 404 });
}

/** `GET ?id=<id>&version=<id>`: the page as one file to share. It carries the same policy, and no names. */
export async function downloadPoc(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const id = idParam(request, "id");
  const versionId = idParam(request, "version");
  const poc = id === undefined ? undefined : await deps.pocs.get(id);
  if (!poc?.versions.some((version) => version.id === versionId && version.state === "ready"))
    return json({ error: "No such working version" }, 404);
  const html = versionId === undefined ? undefined : await deps.pocs.html(versionId);
  if (!poc || !html) return json({ error: "No such prototype" }, 404);
  const name = exportFileName({ title: poc.title, startedAt: poc.createdAt }, "html");
  return new Response(html, {
    headers: {
      ...VIEW_HEADERS,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}

export type BehindPoc = {
  brief: PocBrief | null;
  pins: (Poc["versions"][number]["pins"][number] & { label: string | null; lost: boolean })[];
  /** Look up the original words for each part without embedding them in the prototype. */
  quotes: (PocReference & { speakerId: string; speaker: string; text: string; saidAt: number })[];
};

/** `GET ?id=<id>[&version=<id>]`: who said what to inspire it, and what was assumed. */
export async function behindPoc(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const id = idParam(request, "id");
  const poc = id === undefined ? undefined : await deps.pocs.get(id);
  if (!poc) return json({ error: "No such prototype" }, 404);
  const transcript =
    poc.occurrenceId !== null ? await deps.transcripts.getOccurrence(poc.occurrenceId) : undefined;
  const wanted = idParam(request, "version");
  const version = poc.versions.find((item) => item.id === wanted) ?? poc.versions[0];
  const byKey = new Map(
    transcript?.captions.map((caption) => [captionKey(caption.sessionId, caption.id), caption]),
  );
  const notes = version?.pins.length ? await deps.notes.list() : [];
  return json({
    brief: version?.brief ?? null,
    pins: (version?.pins ?? []).map((reference) => {
      const note = notes.find((n) => n.id === reference.noteId);
      const pin = note?.pins.find((p) => p.id === reference.pinId);
      const current = note && pin ? sources(note, pin.id) : [];
      const evidence = reference.evidence.filter((target) =>
        current.some((item) => sameTarget(target, item)),
      );
      return {
        ...reference,
        evidence,
        label: pin?.text ?? null,
        lost: !pin || evidence.length < reference.evidence.length,
      };
    }),
    quotes: (version?.references ?? []).flatMap((reference) => {
      const line = byKey.get(captionKey(reference.sessionId, reference.captionId));
      return line
        ? [
            {
              ...reference,
              speakerId: line.speakerId,
              speaker: line.speaker,
              text: line.text,
              saidAt: line.startedAt,
            },
          ]
        : [];
    }),
  } satisfies BehindPoc);
}

export type Suggestion = PocReference & { text: string; speaker: string };

/**
 * `POST { id, since, already }`: what people have asked for since a prototype was put on screen. Only
 * lines said after `since` are read, and nothing changes until somebody picks from the answer.
 */
export async function listenForChanges(request: Request, deps: PocHandlerDeps): Promise<Response> {
  const rejected = rejectNonJson(request);
  if (rejected) return rejected;
  const { id, since, already } = await readJson<{
    id: number;
    since: number;
    already: string[];
  }>(request);
  if (!Number.isInteger(id) || typeof since !== "number") {
    return json({ error: "Missing id or since" }, 400);
  }
  if ((await deps.settings.get()).liveGraphConsentAt === null) {
    return json({ error: "Listening needs your consent first", code: "consent" }, 409);
  }
  const poc = await deps.pocs.get(id!);
  const transcript =
    poc && poc.occurrenceId !== null && (await deps.transcripts.getOccurrence(poc.occurrenceId));
  if (!poc || !transcript) return json({ error: "No such prototype" }, 404);
  const lines = transcript.captions.filter((caption) => caption.startedAt > since);
  if (lines.length === 0) return json({ suggestions: [], heard: since });

  try {
    const agents = await deps.openAgents(poc.occurrenceId!);
    const answer = await agents.listen(
      {
        title: poc.title,
        mainScreen: poc.versions[0]?.brief?.mainScreen ?? "",
        lines,
        already: Array.isArray(already) ? already.map(String) : [],
      },
      request.signal,
    );
    const suggestions = answer.value.suggestions.flatMap(({ text, line }): Suggestion[] => {
      // It is asked for the label, but now and then answers with the words themselves.
      const label = /^c(\d+)\b/.exec(line.trim());
      const caption = label
        ? lines[Number(label[1]) - 1]
        : lines.find((item) => line && (item.text.includes(line) || line.includes(item.text)));
      return text.trim() && caption
        ? [
            {
              ref: "",
              sessionId: caption.sessionId,
              captionId: caption.id,
              text: text.trim(),
              speaker: caption.speaker,
            },
          ]
        : [];
    });
    return json({ suggestions, heard: lines.at(-1)!.startedAt });
  } catch (error) {
    return (
      accountProblem(error) ??
      json({ error: errorMessage(error, "Copilot could not be reached") }, 502)
    );
  }
}
