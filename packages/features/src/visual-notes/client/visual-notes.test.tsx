import { expect, test } from "bun:test";
import type { VisualNote } from "@app/contracts";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { enterBrowser } from "../../shared/client/test-browser";
import { advance, agendaFor, editPin, mergePins, newPin } from "./pin-actions";
import { checkPhoto } from "./photo";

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
    folderIds: [],
    pins,
    insights: [{ text: "Test a new path", pinIds: [pins[0].id], stale: false }],
    retired: [],
    cards: [],
    reviewing: pins[0].id,
    agenda: pins.map((p) => p.id),
    confidential: false,
    links: [],
  };
}

test("the session panel shows each attached note once, excluding other sessions and dismissed matches", async () => {
  const leave = enterBrowser();
  const { SessionNotes } = await import("./library");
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

test("a detected sticky opens as a digital note in photo coordinates; only a completed empty scan shows no notes", async () => {
  const leave = enterBrowser();
  const { PhotoCanvas } = await import("./canvas");
  const { createRoot } = await import("react-dom/client");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const photo = board().photos[0];
  const pin = newPin(photo.id, { x: 0.25, y: 0.5, w: 0.25, h: 0.25 }, "Buy tickets");
  try {
    await act(() =>
      root.render(<PhotoCanvas photo={{ ...photo, detection: "post-its" }} pins={[pin]} />),
    );
    const sticky = box.querySelector("foreignObject");
    expect(sticky?.textContent).toBe("Buy tickets");
    expect(["x", "y", "width", "height"].map((k) => sticky?.getAttribute(k))).toEqual([
      "160",
      "240",
      "160",
      "120",
    ]);
    expect(box.querySelector("image")).toBeNull();
    await act(() =>
      root.render(<PhotoCanvas photo={{ ...photo, analysis: "failed" }} pins={[]} />),
    );
    expect(box.textContent).not.toContain("No Post-it notes found");
    await act(() => root.render(<PhotoCanvas photo={{ ...photo, detection: "none" }} pins={[]} />));
    expect(box.textContent).toContain("No Post-it notes found");
    const original = [...box.querySelectorAll("button")].find(
      (b) => b.textContent === "View original photo",
    );
    await act(() => original!.click());
    expect(box.querySelector("image")?.getAttribute("href")).toContain("id=photo");
  } finally {
    await act(() => root.unmount());
    leave();
  }
});

test("glare highlights only the affected board corner", () => {
  const data = new Uint8ClampedArray(90 * 90 * 4).fill(150);
  for (let y = 0; y < 30; y++) data.fill(255, (y * 90 + 60) * 4, (y + 1) * 90 * 4);
  expect(checkPhoto({ data, width: 90, height: 90 }).map((r) => r.message)).toEqual([
    "Top right: possible glare",
  ]);
});

test("a correction updates pin search and flags its interpretation; merging retains both sources", async () => {
  const { findNotes } = await import("./library");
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
  expect(merged.agenda).toEqual([first.id, note.pins[2].id]);
});

test("review skips without resolving and resumes at the next open pin", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { Review } = await import("./inspector");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const note = board();
  let updated = note;
  try {
    await act(() =>
      root.render(
        <Review
          note={note}
          pin={note.pins[0]}
          safe={false}
          select={() => {}}
          save={async (changes) => {
            updated = { ...note, ...changes };
          }}
        />,
      ),
    );
    await act(async () => {
      const result = await createAgent().act({ steps: [{ ref: "Skip", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(updated.reviewing).toBe(note.pins[1].id);
    const resolved = { ...updated, ...advance(updated, true) };
    expect(resolved.reviewing).toBe(note.pins[2].id);
    expect(agendaFor(resolved)).toEqual([note.pins[0].id, note.pins[2].id]);
    await act(() =>
      root.render(
        <Review
          note={resolved}
          pin={resolved.pins[2]}
          safe
          select={() => {}}
          save={async () => {}}
        />,
      ),
    );
    expect(document.body.textContent).not.toContain("Cash");
  } finally {
    await act(() => root.unmount());
    leave();
  }
});
