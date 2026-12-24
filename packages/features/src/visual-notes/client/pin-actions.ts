import type { NoteChanges, NotePin, NoteRect, VisualNote } from "@app/contracts";

export function newPin(photoId: string, rect: NoteRect, text: string): NotePin {
  return {
    ...rect,
    photoId,
    paper: "#ffe88b",
    text,
    id: crypto.randomUUID(),
    votes: 0,
    next: [],
    origin: "human",
    state: "open",
  };
}

export function editPin(note: VisualNote, pin: NotePin): NoteChanges {
  return {
    pins: note.pins.map((p) => (p.id === pin.id ? { ...pin, origin: "human" } : p)),
    insights: note.insights.map((i) => (i.pinIds.includes(pin.id) ? { ...i, stale: true } : i)),
  };
}

export function removePin(note: VisualNote, pin: NotePin, into?: NotePin): NoteChanges {
  const remaining = note.pins.filter((p) => p.id !== pin.id);
  const replace = (ids: string[]) => [
    ...new Set(ids.flatMap((id) => (id !== pin.id ? [id] : into ? [into.id] : []))),
  ];
  const agenda = replace(note.agenda);
  return {
    pins: remaining.map((p) => {
      const base = p.id === into?.id ? into : p;
      return { ...base, next: replace(base.next).filter((id) => id !== p.id) };
    }),
    retired: [...note.retired, { photoId: pin.photoId, x: pin.x, y: pin.y, w: pin.w, h: pin.h }],
    links: note.links.flatMap((l) =>
      l.pinId !== pin.id ? [l] : into ? [{ ...l, pinId: into.id }] : [],
    ),
    agenda,
    reviewing: note.reviewing === pin.id ? (into?.id ?? agenda[0] ?? null) : note.reviewing,
    insights: note.insights
      .filter((i) => into || !i.pinIds.includes(pin.id))
      .map((i) =>
        i.pinIds.includes(pin.id) || i.pinIds.includes(into?.id ?? "")
          ? { ...i, stale: true, pinIds: replace(i.pinIds) }
          : i,
      ),
    cards: note.cards.map((c) => (c.pinId === pin.id ? { ...c, pinId: into?.id ?? null } : c)),
  };
}

export function mergePins(note: VisualNote, a: NotePin, b: NotePin) {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return removePin(note, b, {
    ...a,
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
    text: `${a.text} ${b.text}`,
    votes: a.votes + b.votes,
    origin: "human",
    next: [...a.next, ...b.next],
  });
}

export function agendaFor(note: VisualNote) {
  const pending = note.pins.filter((p) => p.state === "open").map((p) => p.id);
  return [...new Set([...note.agenda.filter((id) => pending.includes(id)), ...pending])];
}

export function advance(note: VisualNote, resolve: boolean): NoteChanges {
  const current = note.reviewing;
  const index = note.agenda.indexOf(current ?? "");
  return {
    reviewing: note.agenda[index + 1] ?? null,
    ...(resolve && {
      agenda: note.agenda.filter((id) => id !== current),
      pins: note.pins.map((p) =>
        p.id === current ? { ...p, state: "resolved", origin: "human" } : p,
      ),
    }),
  };
}
