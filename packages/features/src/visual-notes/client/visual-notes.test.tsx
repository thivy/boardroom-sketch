import { expect, test } from "bun:test";
import type { VisualNote } from "@app/contracts";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { enterBrowser } from "@app/features/shared/client/test-browser";
import { editPin, mergePins, newPin } from "@app/features/visual-notes/client/pin-actions";
import { checkPhoto } from "@app/features/visual-notes/client/photo";
import { vectorMark } from "@app/features/visual-notes/client/board-artwork";

test("Excalidraw paths retain the direction and intermediate vertices of the original drawing", () => {
  const mark = vectorMark(
    {
      id: "connector",
      type: "arrow",
      text: "",
      stroke: "#20285b",
      fill: "transparent",
      angle: 0,
      x: 0.25,
      y: 0.5,
      w: 0.5,
      h: 0.25,
      points: [
        { x: 1, y: 0 },
        { x: 0.5, y: 1 },
        { x: 0, y: 0 },
      ],
    },
    1000,
    600,
  );
  expect(mark).toMatchObject({
    type: "arrow",
    strokeColor: "#20285b",
    x: 750,
    y: 300,
    points: [
      [0, 0],
      [-250, 150],
      [-500, 0],
    ],
  });
});

function board(): VisualNote {
  const pins = ["Mobile checkout", "Sign in", "Cash"].map((text, i) =>
    newPin("photo", { x: i / 4, y: 0, w: 0.2, h: 0.2 }, text),
  );
  return {
    id: "board",
    revision: 1,
    createdAt: 0,
    title: "Shop",
    date: "2026-12-24",
    category: "Sketch",
    tags: ["checkout"],
    photos: [{ id: "photo", caption: "Wall", width: 640, height: 480, warnings: [] }],
    pins,
    insights: [{ text: "Test a new path", pinIds: [pins[0].id], stale: false }],
    retired: [],
    confidential: false,
    links: [],
  };
}

test("the session panel shows each attached note once, excluding other sessions and dismissed matches", async () => {
  const leave = enterBrowser();
  const { SessionNotes } = await import("@app/features/visual-notes/client/library");
  const { createRoot } = await import("react-dom/client");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const client = new QueryClient();
  const attached = board();
  attached.links = [
    { pinId: null, target: { occurrenceId: 3 }, dismissed: false },
    {
      pinId: attached.pins[0].id,
      target: { occurrenceId: 3, sessionId: 8, captionId: "x" },
      dismissed: false,
    },
  ];
  const unrelated: VisualNote = {
    ...board(),
    id: "other",
    links: [
      { pinId: null, target: { occurrenceId: 4 }, dismissed: false },
      { pinId: null, target: { occurrenceId: 3 }, dismissed: true },
    ],
  };
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <SessionNotes
            notes={[attached, unrelated, { ...board(), id: "unfiled" }]}
            occurrenceId={3}
            title="Review"
            open={(id) => <a href={`/notes/${id}`} />}
            onClose={() => {}}
          />
        </QueryClientProvider>,
      ),
    );
    expect([...box.querySelectorAll("a")].map((a) => a.pathname)).toEqual(["/notes/board"]);
    expect(box.textContent).toContain("Attach unfiled note");
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});

test("a selected source pin opens in photo coordinates; only a completed empty scan shows no notes", async () => {
  const leave = enterBrowser();
  const { PhotoCanvas } = await import("@app/features/visual-notes/client/canvas");
  const { createRoot } = await import("react-dom/client");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const photo = board().photos[0];
  const pin = newPin(photo.id, { x: 0.25, y: 0.5, w: 0.25, h: 0.25 }, "Buy tickets");
  try {
    await act(() =>
      root.render(
        <PhotoCanvas photo={{ ...photo, detection: "post-its" }} pins={[pin]} pin={pin} />,
      ),
    );
    expect(
      Array.from(box.querySelectorAll('[aria-label="Board view"] [role="radio"]'), (item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(["Board", "Photo"]);
    const sticky = box.querySelector("[data-pin]");
    expect(sticky?.textContent).toBe("Buy tickets");
    expect(["x", "y", "width", "height"].map((k) => sticky?.getAttribute(k))).toEqual([
      "160",
      "240",
      "160",
      "120",
    ]);
    expect(box.querySelector("image")?.getAttribute("href")).toContain("id=photo");
    await act(() =>
      root.render(<PhotoCanvas photo={{ ...photo, analysis: "failed" }} pins={[]} />),
    );
    expect(box.textContent).not.toContain("No Post-it notes found");
    await act(() => root.render(<PhotoCanvas photo={{ ...photo, detection: "none" }} pins={[]} />));
    expect(box.textContent).toContain("No Post-it notes found");
    expect(box.querySelector("image")?.getAttribute("href")).toContain("id=photo");
  } finally {
    await act(() => root.unmount());
    leave();
  }
});

test("high contrast along the photo edge does not trigger a writing warning", () => {
  const data = new Uint8ClampedArray(90 * 90 * 4).fill(150);
  for (let x = 0; x < 90; x += 2) data.fill(0, x * 4, (x + 1) * 4);
  expect(checkPhoto({ data, width: 90, height: 90 })).toEqual([]);
});

test("glare highlights only the affected board corner", () => {
  const data = new Uint8ClampedArray(90 * 90 * 4).fill(150);
  for (let y = 0; y < 30; y++) data.fill(255, (y * 90 + 60) * 4, (y + 1) * 90 * 4);
  expect(checkPhoto({ data, width: 90, height: 90 }).map((r) => r.message)).toEqual([
    "Top right: possible glare",
  ]);
});

test("a correction updates pin search and flags its interpretation; merging retains both sources", async () => {
  const { findNotes } = await import("@app/features/visual-notes/client/library");
  const note = board();
  const [first, second] = note.pins;
  const corrected = { ...note, ...editPin(note, { ...first, text: "Guest checkout" }) };
  expect(findNotes([corrected], "mobile")).toEqual([]);
  expect(findNotes([corrected], "guest")[0].pin?.id).toBe(first.id);
  expect(corrected.insights[0].stale).toBe(true);
  corrected.links = [first, second].map((p, i) => ({
    pinId: p.id,
    target: { occurrenceId: i + 1 },
    dismissed: false,
  }));
  const merged = mergePins(corrected, corrected.pins[0], second);
  expect(merged.links?.map((l) => l.pinId)).toEqual([first.id, first.id]);
});
