# Meeting flow: the idea

> **Status: idea, not built.** This file collects the product description, the design for a new
> left-to-right view of a meeting, and what has to change to build it. The counts are from the one saved
> graph in the local database on 23 December 2026.

- [What the application does](#what-the-application-does)
- [The flow view](#the-flow-view)
- [Topics and themes](#topics-and-themes)
- [What exists today](#what-exists-today)
- [What has to change](#what-has-to-change)
- [Suggested order](#suggested-order)
- [Still to decide](#still-to-decide)

## What the application does

### One line

> An application that turns a live meeting into a knowledge graph, so you can see what was proposed,
> decided and left open.

### Short

> I'm building an application that captures live meeting captions and turns them into a graph. As the
> nodes and edges take shape, the application maps them to an ontology layer, allowing it to make sense of
> what's happening in the meeting.

### Full

> I'm building an application that converts live meeting captions into a knowledge graph as the
> conversation happens. As it extracts nodes and edges, it maps them to an ontology layer that defines what
> each item is (a topic, proposal, decision, action, question, risk, claim, constraint or entity) and how
> they relate, giving the system a structured understanding of the conversation.
>
> The graph is presented as a left-to-right flow, showing how the conversation turns into outcomes:
>
> 1. **Speakers:** everyone whose words contributed to the graph. The more they contributed, the taller
>    their bar.
> 2. **Topics:** the subjects extracted from the discussion. Transcript quotes stream from each speaker
>    into the topic they relate to, and anything without a topic goes to "Unsorted".
> 3. **What was said:** each topic splits into proposals, questions, claims, risks, constraints, decisions
>    and actions.
> 4. **Where it landed:** each item ends as settled, in play, contested or dropped. Contested items branch
>    off in red, so disagreements stand out.
>
> Each moving cell is a real quote from the transcript, and a ribbon's width shows how many quotes it
> carries. New quotes light up as they arrive, and an item moves to a different outcome when its status
> changes. Selecting a speaker, topic or item highlights its full path and shows the quotes behind it.
>
> As topics build up, the system will group related ones into broader themes, showing the concerns that run
> through the whole conversation.

### Why it is worded this way

- **"Captions", not "notes":** the input is Teams captions. Nobody types notes into the app.
- **"Maps to an ontology", not "builds its own":** the types and relationships are fixed in
  [`graph-vocabulary.ts`](../packages/contracts/src/graph-vocabulary.ts). Only the topics emerge from the
  meeting.

## The flow view

### The look

The inspiration is a dark "Semantic cache" dashboard card with these features:

- Solid vertical bars mark the stops, and each has a small icon and label.
- Wide ribbons curve between the bars. They are made of small dim cells rather than a solid fill.
- Bright cells travel along the ribbons, so you can see things moving.
- Problems split off into a thin red ribbon that ends at a red label.
- One headline number sits above the flow.

### The columns

```
 SPEAKERS          TOPICS             WHAT WAS SAID        WHERE IT LANDED

 Dana   █▒▒▒▒▒▒▒▒▒█ Launch date ▒▒▒▒▒█ Proposals  ▒▒▒▒▒▒▒▒█ Settled
        █▒▒▒▒╲                       █ Decisions  ▒▒▒▒▒▒▒▒█
 Raj    █▒▒▒▒▒▒╲▒▒█ Vendor      ▒▒▒▒▒█ Actions    ▒▒▒▒▒▒▒▒█ In play
                                     █ Questions  ▒▒▒▒▒▒▒▒█
 Priya  █▒▒▒▒▒▒▒▒▒█ Unsorted    ▒▒▒▒▒█ Risks      ░░░░░░░░█ Contested (red)
                                     █ Claims     ▒▒▒▒▒▒▒▒█ Dropped
                                     █ Constraints
```

| Column          | What it shows                                                        | Where it comes from                                                                                          |
| --------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Speakers        | Who said the quotes behind the graph                                 | Each quote's caption, which names its speaker                                                                |
| Topics          | What each item is about, plus "Unsorted"                             | The item's `topicId`                                                                                         |
| What was said   | Proposals, decisions, actions, questions, risks, claims, constraints | The item's `type`                                                                                            |
| Where it landed | Settled, in play, contested or dropped                               | The item's `status`, grouped by `toneOf` in [`visuals.ts`](../packages/features/src/graph/client/visuals.ts) |

Entities (systems, vendors, artefacts) are left out. They are things people mention, so they have no
outcome.

### How statuses map to outcomes

| Outcome   | Statuses                                                                            |
| --------- | ----------------------------------------------------------------------------------- |
| Settled   | adopted, decided, confirmed, done, answered, closed, accepted                       |
| Contested | challenged, contested, escalated, orphaned                                          |
| Dropped   | rejected, withdrawn, dropped, retracted, reversed, superseded, lifted               |
| In play   | Everything else, such as proposed, tentative, requested, committed, open and raised |

### How it behaves

- **One cell is one quote supporting one item.** A quote that supports two items is drawn twice, so every
  ribbon keeps the same total from left to right.
- **Bar height and ribbon width** both show the number of cells.
- **New quotes light up** and travel from the speaker to the outcome.
- **A status change moves the item's cells** to another outcome, for example from In play to Settled.
- **Selecting anything** highlights its full path and opens the quotes behind it.

### An example

Raj says "I'll write the release notes by Wednesday."

1. The quote leaves **Raj**.
2. It joins the **Launch** topic.
3. It becomes an **action**, "Write the release notes", owned by Raj.
4. It lands in **In play**. When the action is done, it moves to **Settled**.

### Why these columns

- **Actions sit in column 3, beside decisions,** because the interesting question is what happened to them.
  That is what column 4 answers.
- **The flow does not depend on edges.** The saved graph has only 3, so a flow from proposals to decisions
  to actions would look almost empty.
- **It sits beside the current graph view and does not replace it.** The current view is better at showing
  how items support, block or challenge each other. The flow shows who said what and where it ended up.

## Topics and themes

They are different, and the design uses both words on purpose.

|                      | Topic                                | Theme                                     |
| -------------------- | ------------------------------------ | ----------------------------------------- |
| **Answers**          | "What are we discussing?"            | "What does this keep coming back to?"     |
| **Example**          | Launch date, vendor contract, hiring | Delivery risk                             |
| **Comes from**       | What was said, backed by quotes      | A pattern the system infers across topics |
| **When you know it** | During the conversation              | Once there are several topics to compare  |

**Topics come first and themes later.** Themes are built from topics, and two topics are not enough to
group.

When themes are added:

- **Keep the flow at four columns.** Show a theme as a label or colour around related topics, or as a
  switch that collapses topics into themes. A fifth column would make the flow harder to read.
- **Mark every theme `inferred`,** and record why its topics belong together.
- **Consider themes across meetings.** That is where they would be most useful, but each graph covers one
  meeting today.

## What exists today

The [graph model](graph-model.md) and [pipeline](graph-pipeline.md) already provide most of what the flow
needs.

| Needed                    | State                | Detail                                                                                       |
| ------------------------- | -------------------- | -------------------------------------------------------------------------------------------- |
| Quotes linked to speakers | Ready                | All 45 nodes trace back to a speaker, through 83 quotes from 5 people                        |
| Item types                | Ready                | 18 proposals, 16 actions, 4 claims, 3 risks, 2 constraints; no decisions or questions        |
| Topics                    | **Too sparse**       | 2 topics, and only 6 of the 43 other nodes belong to one                                     |
| Outcomes                  | **No variety yet**   | Every node still has a starting status, so all of them would land in In play                 |
| Quotes for a whole graph  | **Missing**          | `GET /api/graph` has no quotes, and `/api/graph/history` returns them for one item at a time |
| Themes                    | **Not in the model** | No `theme` type, and a topic cannot sit under or be `about` another topic                    |

This is one meeting, so check the pattern against a few more before relying on it.

## What has to change

### 1. Give nearly every item a topic

This matters most: without it, most of the flow goes to Unsorted. The likely causes are all in
[`extract.ts`](../packages/features/src/graph/server/extract.ts) and
[`context.ts`](../packages/features/src/graph/server/context.ts):

- **The prompt barely mentions topics.** They are optional, no rule says when to create one, and the worked
  example has none.
- **The model often cannot see existing topics.** It is shown open threads, the nodes a turn touches, and
  nodes that share words with the turn. A topic called "Launch date" is missed when people say "ship it on
  the ninth".
- **An item cannot be given a topic later.** Extract's `update_node` accepts only a title and a due date.

Possible fixes:

- Always include the meeting's topics in the prompt.
- Add rules for when to reuse a topic and when to create one, and use a topic in the example.
- Let `update_node` set a topic. Storage already supports this, so only the extraction step changes.
- Keep topics few and broad, so the column stays readable.

### 2. Let statuses move

Column 4 needs items that get adopted, answered, challenged or done. The vocabulary allows all of these, but
the saved graph has no status changes. Find out whether that meeting had none or Extract missed them. The
planned **Connect** step, which finds links across the conversation, should help with challenges and answers.

### 3. Load all the quotes together

Add one read-only endpoint that returns every quote in a meeting with its speaker, its time and the item it
supports. Following the repo's structure:

| Part                   | Where                                                         |
| ---------------------- | ------------------------------------------------------------- |
| New method on the port | `packages/contracts/src/graph.ts` (`GraphStore`)              |
| Query                  | `packages/storage-sqlite/src/graph-queries.ts`                |
| Handler                | `packages/features/src/graph/server/graph-handlers.ts`        |
| Route                  | `apps/web/src/routes/api/`, wired through `graph-handlers.ts` |

### 4. Draw the flow

- Add it in `packages/features/src/graph/client/`, as a second view on the **Meeting graph** page.
- Work out the bars and ribbons in a plain function, separate from the drawing, so it can be tested.
- Reuse the colours and icons in `visuals.ts`, the item detail panel, and the existing polling, which already
  reports what just changed.
- Turn the moving cells off for people who prefer reduced motion.

The flow will not be instant. The pipeline was measured at roughly 25 to 35 seconds behind the conversation,
so quotes will arrive in small bursts.

### 5. Add themes, later

- Add a `theme` type, and a way to link topics to it, in `graph-vocabulary.ts`.
- Add a database migration that rebuilds the table, because SQLite cannot change the existing type check.
- Add a step that groups topics, run occasionally or at the end of the meeting rather than on every batch.

## Suggested order

1. **Fix topic extraction,** then generate graphs again for a few saved transcripts. Continue when most items
   have a sensible topic.
2. **Check status changes** on the same transcripts.
3. **Add the quotes endpoint.**
4. **Build the flow without animation,** using a saved meeting.
5. **Add live updates and moving cells.**
6. **Add themes** once meetings regularly produce enough topics to group.

Generating a graph again replaces the meeting's existing graph and its history, and each model call counts
against the signed-in Copilot account.

## Still to decide

- **The headline number.** The reference card has one. "Settled" as a share of all items is a good candidate.
- **Too many topics or speakers.** One option is to show the largest and group the rest as "Other".
- **The name of the view.** "Flow", beside "Graph", would be enough.
- **Themes across meetings.** This needs something above a single meeting to hold them. Workspaces may be the
  right place, but they hold only a title today.
