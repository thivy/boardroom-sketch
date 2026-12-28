import type { AgentResult } from "@app/agents";
import type { BoardMark, NotePin, NoteRect, VisualNote } from "@app/contracts";
import { measurePaper, previewPixels } from "@app/features/visual-notes/server/paper";

function overlaps(a: NoteRect, b: NoteRect) {
  const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return width * height >= 0.6 * Math.min(a.w * a.h, b.w * b.h);
}

function readMarks(
  note: VisualNote,
  photoId: string,
  area: NoteRect,
  result: AgentResult<"readPostIts">,
  replace: boolean,
) {
  const previous = new Set(note.photos.find((p) => p.id === photoId)?.marks);
  const marks: BoardMark[] = [];
  for (const mark of result.marks) {
    // A masked preview never grants permission to take a cutout from the original.
    if (!replace && mark.type === "illustration") continue;
    if (mark.type === "text" && !mark.text) continue;
    if ((mark.type === "line" || mark.type === "arrow") && mark.points.length < 2) continue;
    const rect = {
      x: area.x + mark.x * area.w,
      y: area.y + mark.y * area.h,
      w: mark.w * area.w,
      h: mark.h * area.h,
    };
    const prior = [...previous].find(
      (p) =>
        p.type === mark.type &&
        overlaps(p, rect) &&
        Math.min(p.w, rect.w) > 0.5 * Math.max(p.w, rect.w) &&
        Math.min(p.h, rect.h) > 0.5 * Math.max(p.h, rect.h),
    );
    if (prior) {
      previous.delete(prior);
      if (!replace) continue;
    }
    marks.push({ ...mark, ...rect, id: prior?.id ?? crypto.randomUUID() });
  }
  return marks;
}

export function readResult(
  note: VisualNote,
  photoId: string,
  area: NoteRect,
  result: AgentResult<"readPostIts">,
  jpegBase64: string,
  replace = false,
) {
  const marks = readMarks(note, photoId, area, result, replace);
  const pins: NotePin[] = [];
  const insights: VisualNote["insights"] = [];
  if (result.kind === "none" || !result.pins.length) return { pins, insights, marks };
  const pixels = previewPixels(jpegBase64);
  const known = note.pins.filter((pin) => pin.photoId === photoId);
  const retired = note.retired.filter((pin) => pin.photoId === photoId);
  function suggest(text: string, pinIds: string[]) {
    const duplicate = (item: VisualNote["insights"][number]) =>
      item.text === text &&
      item.pinIds.length === pinIds.length &&
      item.pinIds.every((id) => pinIds.includes(id));
    if (!note.insights.some(duplicate) && !insights.some(duplicate))
      insights.push({ text, pinIds, stale: false });
  }
  const ids = result.pins.map((item) => {
    const { angle, text, votes } = item;
    const { x, y, w, h, paper } = measurePaper(pixels, item, angle);
    const rect = { x: area.x + x * area.w, y: area.y + y * area.h, w: w * area.w, h: h * area.h };
    if (retired.some((pin) => overlaps(pin, rect))) return;
    const prior = known.find((pin) => overlaps(pin, rect) && pin.w * pin.h < 4 * rect.w * rect.h);
    // A conflicting reading must not become evidence attributed to the person's correction.
    if (prior) {
      if (prior.text === text && prior.votes === votes) return prior.id;
      suggest(`Alternative reading, not applied: “${text}” · ${votes} vote dots`, [prior.id]);
      return;
    }
    const pin: NotePin = {
      ...rect,
      text,
      paper,
      angle,
      votes,
      photoId,
      id: crypto.randomUUID(),
      origin: "model",
      state: "open",
      next: [],
    };
    // Two different Post-its can overlap. Only suppress matches against earlier readings.
    pins.push(pin);
    return pin.id;
  });
  // Resolve arrow numbers after reading the whole board, without revising existing paths.
  for (const pin of pins) {
    const next = result.pins[ids.indexOf(pin.id)].next;
    pin.next = [
      ...new Set(
        next.flatMap((n) => {
          const id = ids[n - 1];
          return id && id !== pin.id ? [id] : [];
        }),
      ),
    ];
  }
  for (const { text, citations } of result.insights) {
    const pinIds = [...new Set(citations.map((index) => ids[index - 1]))];
    if (!pinIds.length || !pinIds.every((id): id is string => id !== undefined)) continue;
    suggest(text, pinIds);
  }
  return { pins, insights, marks };
}

/** Replace one full reading. Reuse region identities so links survive. */
export function replaceReading(
  note: VisualNote,
  photoId: string,
  value: AgentResult<"readPostIts">,
  jpegBase64: string,
  model?: string,
): VisualNote {
  const here = note.pins.filter((p) => p.photoId === photoId);
  const ids = new Set(here.map((p) => p.id));
  const old = here.filter((p) => p.origin === "model");
  const keep = note.pins.filter((p) => p.photoId !== photoId || p.origin === "human");
  const insights = note.insights.filter((i) => !i.pinIds.some((id) => ids.has(id)));
  const fresh = readResult(
    { ...note, pins: keep, insights },
    photoId,
    { x: 0, y: 0, w: 1, h: 1 },
    value,
    jpegBase64,
    true,
  );
  const unused = new Set(old);
  const remap = new Map<string, string>();
  for (const pin of fresh.pins) {
    const candidates = old.filter((p) => unused.has(p) && overlaps(p, pin));
    const prior =
      candidates.find((p) => p.text === pin.text) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    if (!prior) continue;
    unused.delete(prior);
    remap.set(pin.id, prior.id);
    pin.id = prior.id;
    pin.state = prior.state;
  }
  const mapped = (id: string) => remap.get(id) ?? id;
  // A person may have linked or used a region that the new reading missed.
  const referenced = new Set([
    ...note.links.map((l) => l.pinId),
    ...note.cards.map((c) => c.pinId),
    ...keep.flatMap((p) => p.next),
  ]);
  const savedAnnotations = [...unused]
    .filter((p) => referenced.has(p.id))
    .map((p) => ({ ...p, paper: undefined, angle: undefined }));
  const pins = [...keep, ...savedAnnotations, ...fresh.pins];
  const remaining = new Set(pins.map((p) => p.id));
  const title =
    note.autoTitle && (fresh.pins.length || fresh.marks.length)
      ? value.title.replace(/\s+/g, " ").slice(0, 200).trim()
      : "";
  return {
    ...note,
    ...(title && { title, autoTitle: false }),
    photos: note.photos.map((p) =>
      p.id === photoId
        ? {
            ...p,
            analysedAt: Date.now(),
            model,
            marks: fresh.marks,
            detection: fresh.pins.length ? "post-its" : fresh.marks.length ? "drawing" : "none",
          }
        : p,
    ),
    pins: pins.map((p) => ({ ...p, next: p.next.map(mapped).filter((id) => remaining.has(id)) })),
    insights: [...insights, ...fresh.insights.map((i) => ({ ...i, pinIds: i.pinIds.map(mapped) }))],
  };
}
