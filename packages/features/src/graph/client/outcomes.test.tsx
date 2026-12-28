import type { GraphNode } from "@app/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, mock, test } from "bun:test";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("Brief counts match their sections, excluding dropped work and separating unassigned actions", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { Outcomes } = await import("@app/features/graph/client/outcomes");
  const base = {
    graphId: 1,
    rootId: "root",
    topicId: null,
    origin: "stated" as const,
    confidence: 1,
    createdAt: 0,
    updatedAt: 0,
    attrs: {},
    people: [],
  };
  const nodes: GraphNode[] = [
    { ...base, id: "a", type: "decision", title: "Ship the pilot", status: "decided" },
    {
      ...base,
      id: "b",
      type: "action",
      title: "Invite testers",
      status: "committed",
      people: [{ role: "owner", speaker: "Sam", speakerId: "s" }],
      attrs: { dueText: "Friday" },
    },
    { ...base, id: "c", type: "action", title: "Write notes", status: "requested" },
    { ...base, id: "d", type: "question", title: "Which region?", status: "open" },
    { ...base, id: "e", type: "action", title: "Old task", status: "dropped" },
  ];
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const client = new QueryClient();
  const select = mock((_id: string) => {});
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <Outcomes occurrenceId={1} nodes={nodes} speakers={[]} onSelect={select} />
        </QueryClientProvider>,
      ),
    );
    const metrics = [
      ...box.querySelectorAll<HTMLButtonElement>('nav[aria-label="Brief overview"] button'),
    ];
    expect(metrics.map((button) => button.getAttribute("aria-label"))).toEqual([
      "1 Decisions",
      "1 Assigned actions",
      "2 Still open",
    ]);
    expect(box.textContent).not.toContain("Old task");
    const heading = [...box.querySelectorAll("h3")].find((h) => h.textContent === "Still open")!;
    heading.scrollIntoView = mock(() => {});
    const agent = createAgent();
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: "2 Still open", action: "press" }] });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(document.activeElement).toBe(heading);
    expect(heading.parentElement?.textContent).toContain("Write notes");
    expect(heading.parentElement?.textContent).not.toContain("Invite testers");
    const task = [...box.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Invite testers"),
    )!;
    expect(task.textContent).toContain("Sam");
    expect(task.textContent).toContain("Friday");
    await act(() => task.click());
    expect(select).toHaveBeenCalledWith("b");
  } finally {
    await act(() => root.unmount());
    client.clear();
    leave();
  }
});
