import type { BoardCard, NotePin, NoteRect, VisualNote } from "@app/contracts";
import { newPin } from "./pin-actions";

export type Step = NotePin | BoardCard;

export type Difference = {
  before?: NotePin;
  after?: NotePin;
  change:
    "Moved" | "Wording changed" | "Moved and reworded" | "Appeared" | "Disappeared" | "Out of view";
};

const center = (r: NoteRect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function distance(a: NoteRect, b: NoteRect) {
  const from = center(a);
  const to = center(b);
  return Math.hypot(from.x - to.x, from.y - to.y);
}

function overlap(a: NoteRect, b: NoteRect) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / Math.max(a.w * a.h, b.w * b.h);
}

const words = (pin: NotePin) => pin.text.trim().replace(/\s+/g, " ").toLowerCase();

// Match unchanged labels first so a note in a newly vacated space can't steal the move.
export function differences(before: NotePin[], after: NotePin[], fullView: boolean): Difference[] {
  const changes: Difference[] = [];
  const left = new Set(before);
  const right = new Set(after);
  const pair = (a: NotePin, b: NotePin) => {
    left.delete(a);
    right.delete(b);
    const moved = distance(a, b) > 0.035 && overlap(a, b) < 0.65;
    if (a.text.trim() !== b.text.trim()) {
      changes.push({
        before: a,
        after: b,
        change: moved ? "Moved and reworded" : "Wording changed",
      });
    } else if (moved) changes.push({ before: a, after: b, change: "Moved" });
  };
  const byLabel = new Map<string, NotePin[]>();
  for (const pin of after) {
    const key = words(pin);
    const matches = byLabel.get(key) ?? [];
    matches.push(pin);
    byLabel.set(key, matches);
  }
  // Reserve stationary duplicates before assigning the remaining moves.
  for (const nearby of [true, false]) {
    for (const pin of left) {
      const matches = byLabel.get(words(pin))?.filter((other) => right.has(other));
      if (!matches?.length) continue;
      const best = matches.reduce((a, b) => (distance(pin, a) <= distance(pin, b) ? a : b));
      if (!nearby || distance(pin, best) <= 0.035) pair(pin, best);
    }
  }
  for (const pin of left) {
    let best: NotePin | undefined;
    let score = 0.5;
    for (const other of right) {
      const common = overlap(pin, other);
      if (common > score) {
        best = other;
        score = common;
      }
    }
    if (best) pair(pin, best);
  }
  // A missing match isn't evidence that someone took a sticky down.
  for (const pin of left)
    changes.push({ before: pin, change: fullView ? "Disappeared" : "Out of view" });
  for (const pin of right) changes.push({ after: pin, change: "Appeared" });
  return changes;
}

export function copyBoard(pins: NotePin[]): BoardCard[] {
  const ids = new Map(pins.map((pin) => [pin.id, crypto.randomUUID()]));
  return pins.map(({ id, photoId, x, y, w, h, text, next, paper, angle }) => ({
    id: ids.get(id)!,
    photoId,
    x,
    y,
    w,
    h,
    paper,
    angle,
    text,
    pinId: id,
    next: next.flatMap((dest) => ids.get(dest) ?? []),
  }));
}

export function moveCard(card: BoardCard, dx: number, dy: number): BoardCard {
  return {
    ...card,
    x: Math.max(0, Math.min(card.x + dx, 1 - card.w)),
    y: Math.max(0, Math.min(card.y + dy, 1 - card.h)),
  };
}

export function addCard(cards: BoardCard[], photoId: string, text: string, from?: BoardCard) {
  const card: BoardCard = {
    id: crypto.randomUUID(),
    pinId: null,
    photoId,
    text,
    next: [],
    w: 0.18,
    h: 0.13,
    x: 0.04,
    y: 0.05,
  };
  const here = cards.filter((c) => c.photoId === photoId);
  const positions = Array.from({ length: 30 }, (_, i) =>
    moveCard(card, (i % 5) * 0.19, Math.floor(i / 5) * 0.15),
  );
  if (from) positions.sort((a, b) => distance(from, a) - distance(from, b));
  const free = positions.find((pos) => here.every((c) => !overlap(pos, c)));
  return [
    ...cards.map((c) => (c.id === from?.id ? { ...c, next: [...c.next, card.id] } : c)),
    free ?? card,
  ];
}

// End the line at the destination's edge, not behind its label.
export function arrow(from: NoteRect, to: NoteRect) {
  const start = center(from);
  const end = center(to);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const inset = (r: NoteRect) => 0.5 / Math.max(Math.abs(dx) / r.w, Math.abs(dy) / r.h);
  if (inset(from) + inset(to) >= 1) return null;
  return {
    x1: `${(start.x + dx * inset(from)) * 100}%`,
    y1: `${(start.y + dy * inset(from)) * 100}%`,
    x2: `${(end.x - dx * inset(to)) * 100}%`,
    y2: `${(end.y - dy * inset(to)) * 100}%`,
  };
}

export function originalPin(note: VisualNote, step: Step) {
  return "pinId" in step ? note.pins.find((pin) => pin.id === step.pinId) : step;
}

export function reviewQuestion(note: VisualNote, branch: NotePin, text: string) {
  const { photoId, x, y, w, h } = branch;
  const question = newPin(photoId, { x, y, w, h }, text.trim());
  return { pins: [...note.pins, question], agenda: [...note.agenda, question.id] };
}
