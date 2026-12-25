import { bindStructured } from "@app/agents/testing";
import { expect, test } from "bun:test";
import type { ActiveRecording, StructuredModel, StructuredRequest } from "@app/contracts";
import { createGraphPipeline } from "@app/features/graph/server";
import {
  graphSqlite,
  openDatabase,
  pipelineLogSqlite,
  transcriptsSqlite,
} from "@app/storage-sqlite";

async function waitFor(done: () => boolean) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (done()) return;
    await Bun.sleep(5);
  }
  throw new Error("Live analysis did not finish in time");
}

test.each(["meeting", "thought"] as const)(
  "%s analysis updates existing items and revisits early words before recording ends",
  async (kind) => {
    const db = openDatabase({ path: ":memory:" });
    const transcripts = transcriptsSqlite(db);
    const graph = graphSqlite(db);
    const log = pipelineLogSqlite(db);
    const session = await transcripts.startSession(
      { id: `test-${kind}`, title: "Synthetic pilot planning" },
      Date.now(),
      kind,
    );
    const recording: ActiveRecording = {
      meetingId: session.meetingId,
      title: "Synthetic pilot planning",
      kind,
      session,
      state: "recording",
      unsaved: 0,
    };
    const extractions: StructuredRequest[] = [];
    const triages: StructuredRequest[] = [];
    const connections: StructuredRequest[] = [];
    const changes: boolean[] = [];
    const model: StructuredModel = {
      async complete(request) {
        const answer = (value: unknown) => ({ value, durationMs: 1, model: "test-model" });
        if (request.instructions.startsWith("You triage")) {
          triages.push(request);
          return answer({ route: "batch", expects: [], touches: [], wakeConnect: false });
        }
        if (request.instructions.startsWith("You look across")) {
          connections.push(request);
          return answer({ changes: [] });
        }
        if (request.instructions.startsWith("A meeting has ended")) {
          return answer({ changes: [], summary: "" });
        }
        extractions.push(request);
        if (extractions.length === 1) {
          return answer({
            changes: [
              {
                op: "add_node",
                ref: "$topic",
                nodeType: "topic",
                title: "Pilot planning",
                evidence: [{ line: "c1", quote: "Who will run the pilot?" }],
              },
              {
                op: "add_node",
                ref: "$question",
                nodeType: "question",
                title: "Who will run the pilot?",
                topic: "$topic",
                evidence: [{ line: "c1", quote: "Who will run the pilot?" }],
              },
            ],
          });
        }
        if (extractions.length === 2) {
          const question = request.prompt.match(/(n\d+) question\/open/);
          const topic = request.prompt.match(/(n\d+) topic\/active/);
          const reply = request.prompt.match(/\[(c\d+)\] You: Dana will run the pilot/);
          expect(question).not.toBeNull();
          expect(topic).not.toBeNull();
          expect(reply).not.toBeNull();
          const evidence = [{ line: reply![1], quote: "Dana will run the pilot" }];
          return answer({
            changes: [
              { op: "set_status", target: question![1], status: "answered", evidence },
              { op: "update_node", target: topic![1], title: "Pilot ownership", evidence },
            ],
          });
        }
        return answer({ changes: [] });
      },
    };
    const pipeline = createGraphPipeline({
      graph,
      log,
      transcripts,
      openAgents: async () => bindStructured(model),
      enabled: () => true,
      ideas: [
        {
          changed: ({ live }) => changes.push(live),
          settled: () => {},
        },
      ],
    });
    const say = async (index: number) => {
      const start =
        index === 0
          ? "Who will run the pilot?"
          : index === 8
            ? "Dana will run the pilot."
            : index === 30
              ? "Who will run it?"
              : `Synthetic discussion part ${index}.`;
      const caption = {
        id: `line-${index}`,
        speaker: "You",
        speakerId: "you",
        text: `${start} ${"Additional synthetic context. ".repeat(24)}`,
        at: Date.now(),
      };
      await transcripts.saveCaption(session.id, caption);
      pipeline.observer.caption(recording, caption);
    };
    try {
      await say(0);
      for (let batch = 0; batch < 4; batch++) {
        for (let index = batch * 8 + 1; index <= (batch + 1) * 8; index++) await say(index);
        await waitFor(
          () => (pipeline.status(session.occurrenceId)?.read.length ?? 0) >= (batch + 1) * 8,
        );
      }
      await waitFor(() => connections.length > 0);
      const { id } = await graph.ensureGraph(session.occurrenceId);
      const current = await graph.getGraph(id);
      expect(current.nodes.filter((node) => node.type === "question")).toMatchObject([
        { title: "Who will run the pilot?", status: "answered" },
      ]);
      expect(current.nodes.filter((node) => node.type === "topic")).toMatchObject([
        { title: "Pilot ownership" },
      ]);
      expect(extractions[1].prompt).toContain("Earlier turns");
      const hint = 'topic/active "Pilot ownership" (related words: run)';
      const followUp = triages.find((request) =>
        request.prompt.includes("New turn:\nYou: Who will run it?"),
      );
      expect(followUp?.prompt).toContain(hint);
      expect(extractions[3].prompt).toContain(hint);
      expect(connections[0].prompt).toContain(hint);
      expect(connections[0].prompt).toContain("[c1] You: Who will run the pilot?");
      expect(connections[0].prompt).toContain("[c32] You: Synthetic discussion part 31.");
      expect(changes).toEqual([true, true]);
      expect(pipeline.status(session.occurrenceId)?.state).toBe("following");
      expect(
        (await transcripts.getOccurrence(session.occurrenceId))?.occurrence.endedAt,
      ).toBeNull();
      expect(await log.list(session.occurrenceId, { kind: "rejection" })).toEqual([]);
    } finally {
      pipeline.observer.ended(recording);
      await waitFor(() => pipeline.status(session.occurrenceId) === undefined);
      db.close();
    }
  },
);
