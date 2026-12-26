import { expect, test } from "bun:test";
import type { NotePin, VisualNote } from "@app/contracts";
import { act } from "react";
import { enterBrowser } from "../../shared/client/test-browser";
import { arrow, copyBoard, differences, moveCard } from "./workshop-model";

function pin(id: string, text: string, x: number, next: string[] = []): NotePin {
  return {
    id,
    text,
    x,
    next,
    photoId: "wall",
    y: 0.1,
    w: 0.16,
    h: 0.12,
    origin: "human",
    state: "open",
    votes: 0,
  };
}

test("compare a cropped wall conservatively, even when a moved sticky leaves space for another", () => {
  const before = [
    pin("a", "Later", 0),
    pin("b", "Guest checkout?", 0.2),
    pin("c", "Saved cart", 0.4),
    pin("d", "Cut off", 0.8),
  ];
  const after = [
    pin("e", "Later", 0.005),
    pin("f", "New note", 0.2),
    pin("g", "Saved carts", 0.4),
    pin("h", "Guest checkout?", 0.6),
  ];
  expect(differences(before, after, false)).toEqual([
    { before: before[1], after: after[3], change: "Moved" },
    { before: before[2], after: after[2], change: "Wording changed" },
    { before: before[3], change: "Out of view" },
    { after: after[1], change: "Appeared" },
  ]);
  expect(differences(before, after, true)[2].change).toBe("Disappeared");
  expect(before[1].state).toBe("open");
  const repeated = pin("i", "Later", 0.8);
  expect(differences([repeated, before[0]], [after[0]], false)).toEqual([
    { before: repeated, change: "Out of view" },
  ]);
});

test("board copies keep layout, remap arrows and clamp moves without editing the wall", () => {
  const start = { ...pin("a", "Return", 0.1, ["b", "another-photo"]), paper: "#f3d192", angle: -4 };
  const [a, b] = copyBoard([start, pin("b", "Refund", 0.5)]);
  expect(a).toMatchObject({
    pinId: start.id,
    x: start.x,
    next: [b.id],
    paper: start.paper,
    angle: start.angle,
  });
  const moved = moveCard(a, -10, 10);
  expect(moved).toMatchObject({ x: 0, y: 1 - a.h, pinId: start.id });
  expect(arrow(moved, b)).not.toBeNull();
  expect(arrow(a, a)).toBeNull();
  expect(start).toMatchObject({ x: 0.1, y: 0.1, next: ["b", "another-photo"] });
});

test("rehearse a missing receipt, queue a question, then replay a proposed branch without editing the original", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { Workshop } = await import("./workshop");
  const photo = { id: "wall", width: 1000, height: 700, caption: "Returns", warnings: [] };
  const start = pin("start", "Customer requests a return", 0.1, ["check"]);
  const branch = pin("check", "Check receipt", 0.4, ["refund"]);
  const end = pin("refund", "Receipt verified", 0.7);
  let note: VisualNote = {
    id: "sample",
    title: "Returns",
    createdAt: 1,
    date: "2026-01-01",
    revision: 1,
    category: "Whiteboard",
    tags: [],
    photos: [photo, { ...photo, id: "later", caption: "Later" }],
    pins: [start, branch, end],
    cards: [],
    confidential: false,
    links: [],
    insights: [],
    agenda: [start.id],
    reviewing: start.id,
    retired: [],
  };
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const agent = createAgent();
  let opened = "";
  const render = () =>
    root.render(
      <Workshop
        note={note}
        photo={photo}
        pin={start}
        save={async (changes) => {
          note = { ...note, ...changes };
          render();
        }}
        select={(id) => {
          opened = id;
        }}
        close={() => {}}
      />,
    );
  const step = async (ref: string, value?: string | number) =>
    act(async () => {
      const result = await agent.act({
        steps: [
          value === undefined
            ? { ref, action: "press" }
            : { ref, action: "setValue", args: [value] },
        ],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
  try {
    await act(render);
    const labels = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more")
      .map((entry) => entry.label);
    expect(labels.every(Boolean)).toBe(true);
    expect(labels).toContain("Workshop view");
    expect(labels).toContain("Photo split");
    await step("Photo split", 75);
    const wipe = box.querySelector("img")?.closest<HTMLElement>("[style*='--split']");
    expect(wipe?.style.getPropertyValue("--split")).toBe("75%");
    await step("Workshop view", "Rehearse");
    await step("Scenario", "No receipt");
    await step("Check receipt");
    expect(box.textContent).toContain("Step 2");
    expect(box.querySelectorAll('line[stroke-width="4"]')).toHaveLength(1);
    await step("No matching branch");
    await step("Question at this branch", "How should we handle a missing receipt?");
    await step("Pin and add to next review");
    const question = note.pins.at(-1)!;
    expect(question).toMatchObject({
      x: branch.x,
      y: branch.y,
      state: "open",
      text: "How should we handle a missing receipt?",
    });
    expect(note.agenda).toEqual([start.id, question.id]);
    expect(note.reviewing).toBe(start.id);
    await step("Sketch a proposed path");
    await step("Continue on a board");
    const target = box.querySelector('[aria-label="Edit card 2: Check receipt"]')!;
    expect(target.getAttribute("aria-pressed")).toBe("true");
    target.parentElement!.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 700);
    const pointer = (type: string, x: number) =>
      new window.PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: 100,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        buttons: type === "pointerup" ? 0 : 1,
        button: 0,
      });
    await act(async () => {
      target.dispatchEvent(pointer("pointerdown", 410));
      target.dispatchEvent(pointer("pointermove", 460));
      target.dispatchEvent(pointer("pointerup", 460));
    });
    expect(note.cards[1].x).toBeCloseTo(0.45);
    await act(async () => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(note.cards[1].y).toBeGreaterThan(branch.y);
    await step("Open original Post-it");
    expect(opened).toBe(branch.id);
    await step("Card text", "Look for proof of purchase");
    await step("Save text");
    expect(note.cards[1].text).toBe("Look for proof of purchase");
    await step("New card", "Look up order by email");
    await step("Add branch");
    expect(note.cards.at(-1)?.pinId).toBeNull();
    await step("Rehearse this board");
    await step("Look for proof of purchase");
    await step("Look up order by email");
    expect(box.textContent).toContain("Step 3");
    expect(note.pins.slice(0, 3)).toEqual([start, branch, end]);
    expect(note.photos[0]).toEqual(photo);
  } finally {
    await act(() => root.unmount());
    leave();
  }
}, 30000);
