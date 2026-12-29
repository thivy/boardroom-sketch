# Meeting graph pipeline

How a live meeting becomes a graph (see [graph-model.md](graph-model.md) for what the graph holds). The
recording never depends on it.

```
caption lines → turns → Triage → known topic or theme discovery → selected specialists
                               → unclear or mixed evidence → general Extract
                 checked graph changes → periodic Connect → final Wrap up and summary
```

The [Agent Board](agent-board.md) schedules live work and tracks saved builds. See the
[agent flow diagram](meeting-graph-flow.html#agent-flow) and [parallel timing example](meeting-graph-flow.html#schedule). The
[Agent activity dropdown](agent-island.md) counts running agents by role without making extra model calls.
`GET /api/agent-board?occurrence=<id>` returns the active snapshot. `POST` to that same URL
with JSON `{ "id": <assignment id> }` retries one failed assignment after account and consent checks.

| What                                                       | Where                                                                 |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| The steps, the pipeline, the builder and the HTTP handlers | `packages/features/src/graph/server/`                                 |
| Comparing the meetings of a series                         | `graph/server/series.ts`                                              |
| Agent catalogue, instructions and response schemas         | [Catalogue](../packages/agents/src/copilot/index.ts) and one folder per agent, e.g. [Triage](../packages/agents/src/triage) and [Extract](../packages/agents/src/extract) |
| Account, permissions and tool restrictions                 | [Shared session settings](../packages/agents/src/copilot/session-settings.ts) |
| Pipeline log (verdicts, runs, rejections)                  | `contracts/src/pipeline-log.ts`, `storage-sqlite/src/pipeline-log.ts` |
| Wiring                                                     | `apps/web/src/graph-handlers.ts`, `storage.ts`                        |
| Consent and the live switch                                | `contracts/src/settings.ts`, `graph/server/live-graph-switch.ts`      |

**Nothing said in a meeting is sent to a model until a person agreed to that once** (`liveGraphConsentAt`).
The account is checked in the same step, so a missing one is said then and not half a minute later.

- Turned on part-way, the graph follows from that moment. The page marks where, and offers to read the part
  before afterwards. Turned off part-way, what was already read is still finished.
- A recording keeps the account it started with.
- `GET /api/graph?occurrence=<id>` answers everything the page draws, and how the work is going: `following`,
  `behind` (words older than 75 seconds are waiting), `failing`, `limit` or `finishing`.

## Turns

Teams gives no end-of-turn marker and rewrites a line while it is spoken, so a turn ends when someone
else starts, after 4 seconds without caption updates, or (for a long monologue) at the next new caption
line after 15 seconds or 1,200 characters. A revision to the current line never forces a split.
The live status reports `collecting` while a turn is open. Only finished turns go on, and a line
that has been handed on is never handed on again. Saved transcript grouping is unchanged.

## Shared meeting context

Features supply approved turns and graph records, not formatted prompts. Each agent builds its request
and returns local labels for verification. The SDK timeouts are 30 seconds for Triage, 120 for Extract
and 180 for Connect and Wrap up. The live board gives Triage a shorter 12-second deadline before
falling back to general Extract. This is not a timer to collect a batch.

Chat Triage, Extract, Connect and Wrap up use fresh Copilot sessions. Each call looks up the current graph
version for this sitting, not other meetings or chat history. Words in recent turns are matched against
item titles and their saved quotes. For example, if someone called mobile checkout "the pilot", the word
"pilot" can bring back the current item even after a rename. A match is a hint, not proof of a definition
or a new quote. The app adds no model call or separate memory store.

Items touched by Triage and word matches come first, followed by human edits, direct links, open threads,
agreed items, entities and recent updates. The prompt shows current statuses, owners and due wording
where available. Connect and Wrap up also consider the remaining items within their larger budget.

## Triage

Normally runs once per finished turn. Its checked verdict routes that turn, not the entire queue. Input: the turn, the two before
it, up to 1,500 characters of background without item IDs, and one line for each open thread (open questions, tentative or challenged decisions, pending actions,
contested claims). Output: `route` (`extract_now` | `batch` | `skip`), `expects`, `touches` (only threads it
was shown) and `wakeConnect`.

- On the first live attempt the selected decision model can answer 13 yes/no questions
  plus one per open thread in a single sessionless request. Signals are independent. Probabilities
  between 0.2 and 0.8 are inconclusive; skipping requires at least 0.95 and no other positive answer.
  An inconclusive result, refusal or recoverable decision error requeues the assignment once for
  chat Triage. Both attempts count against the live budget. The decision request has a 3-second deadline.
- No decision capability, an explicit chat model selection or too many questions goes straight to
  chat. A decision model selection uses the item or workspace chat default for fallback.
- Code holds it to rules: a reply to a question, or a turn touching an open thread, is never skipped.
- A timeout or malformed verdict falls back to general Extract. An account failure does not authorise another call.
- Two Triage slots are shared across the board. When a graph already has eight queued or running
  Triage assignments, its next turn goes directly to general Extract.
- Every verdict is logged with the model and the time it took.
- Both `extract_now` and `batch` can start immediately; `skip` removes the turn from Extract (it stays in the
  transcript); `wakeConnect` brings the next Connect forward.

## Extract

Live turns run independently. Triage's `expects` selects one or two specialist roles. When
all `touches` resolve to one topic, skip theme discovery. Otherwise an unlinked turn with clear
signals gets a theme call. Ambiguous turns use general Extract rather than waking every role.
See [routing examples](agent-board.md#how-work-spreads). Model calls can overlap; final
validation and writes are serial. Saved builds still use general Extract in batches of up to eight
turns. The prompt is the turns (each line labelled `c1`...), the
people (`s1`...), open threads,
**every topic so far**, what the turns touch plus nodes sharing words with them (labelled `n1`...), and the
vocabulary written from the same constants the store enforces, with one worked example. The two preceding
turns are included as context for replies such as "yes, that one", not as new material to extract again.
The model can only name what it was shown.

Topics are few and broad, and nearly every item gets one, because the drawing depends on it. The prompt says
when to reuse a topic and when to make one, and `update_node` can move an item later.

It answers `{ changes: [...] }` in a strict schema: `add_node`, `add_edge`, `set_status`, `update_node`,
`link_person`, `add_evidence`, each with quotes. Plain code then:

- **Checks every quote** against the line it names: same words, same order, ignoring case and
  punctuation, at least three words unless it is the whole line. No quote, no change.
- **Holds statuses to the words.** A decision is `decided` only if the line has a decision marker
  (`DECISION_MARKERS`: "decision", "we've decided", "let's go with"...; English only), otherwise it stays
  `tentative`. An action with no owner becomes `requested` (if it has a date) or `intent`. The owner link is
  folded into the node's creation so a committed action has its owner from the start.
- **Refuses** `contradicts` (inferred, so Connect's job), unknown ids, reused refs and unknown ops.
- **Applies** what is left with the same rules as `graph.apply` in the transaction that finishes the
  assignment and publishes its children. The store rejects anything
  that breaks its own rules (transitions, edge endpoints, owner, stale ids) and says why.
- **Logs** the run and every rejection, with the model.

Transient extraction failures get two attempts; failed assignments remain on the board. A recording is capped at
400 model calls; past that the page says the live graph has paused and can be finished afterwards.

## Connect

Once a turn's jobs settle, Connect can run after four turns with work beyond Triage or on an early Triage request.
Two specialists on one turn count once. Only one Connect runs per recording at a time, while other turns
can continue. It looks across the conversation followed so far and the whole graph for
what each part missed by itself: answers to earlier questions, objections, changes of mind, owners named
later, duplicates and items without a topic. It proposes the same kinds of change through the same checks.
What it works out by itself is
`inferred` and carries a rationale. Long conversations use the same transcript budget as Wrap up: keep
quoted turns and then the newest turns, rather than always forgetting everything before the last 30.

Teams meetings and thinking-aloud recordings both feed this pipeline as saved captions arrive. Once the
live switch is enabled with consent, neither needs a manual build or the recording to end: the graph
accumulates context and existing topics and items can change while the person is still speaking.

## Wrap up

Reads the whole meeting once it is over, next to the graph, and leaves an honest record: statuses that never
moved, owners, duplicates, and a summary of a sentence or two. The lists under the summary come from the graph,
not from the model.

## Reading a saved meeting

Teams imports use this path too. The browser reads the VTT cues or timestamped paragraphs from
the Word export. The app saves the speakers, words and offsets together as one finished session.
**Import and analyse** starts a fresh build after the save succeeds, without changing the live
analysis switch or waiting for playback. **Import only** makes no model calls.

**Understand it** builds the graph of an occurrence that has none, and **Read it again** builds a new version. Both
run only when pressed.

- Every recording in the occurrence is read in order, and lines Teams repeated after a restart are dropped.
- Turns go through general Extract one batch at a time (up to 8 turns, targeting 6,000 characters).
  Connect runs after every sixth batch if at least two batches remain. Wrap up runs last. There is no Triage.
- The previous version stays in use during the build. A stopped or failed build preserves a populated
  previous graph; otherwise the app can keep partial results.
- What a person changed, confirmed or removed goes into the new version first. The model sees those items as
  already there, and nothing it does can change them.
- `POST /api/graph/build { occurrenceId }` starts one, `DELETE ?occurrence=<id>` stops it, `PUT /api/graph
{ graphId }` goes back to a version.

## People's edits

`POST /api/graph/edit` takes `ink` (press to ink), `correct`, `remove`, `add` and `undo`. They are saved as `human`,
which ranks above anything a model does. Inking an action nobody owns answers 409 `needs_owner`.

## A series

When a topic appears, it is compared with the topics of earlier occurrences: the same words link at once.
When all remaining pairs fit one decision request, probabilities at or above 0.9 match and those at or
below 0.1 do not. Any uncertain pair sends the set to the regular chat comparison, as do larger sets.
After a meeting, topics across the series are grouped into themes. Neither
is written to the graph.

## Models

Each chat agent opens a fresh session directly and disconnects it after the call, including on failure.
Each step uses the [item's model and reasoning settings](workspace-agent-models.md) under the selected
account and shared tool restrictions. The initial workspace model is Claude Sonnet 5.6.
**Do not rely on the runtime's own choice (`auto`)**: it answered the typed prompts with placeholders. The
schema is the strict form (every property required, optional ones nullable) because OpenAI-style models
reject anything looser.

A model is asked for labels such as `n3`, but now and then answers with the words themselves. Steps that match an
answer to a list accept both.

## What was measured before decision models

A scripted 11-turn meeting through the real pipeline, with `gpt-5.6-luna`:

- Triage took 5 to 8 seconds a turn; Extract took 10 to 16 seconds a batch. The graph therefore trails the
  conversation by roughly 25 to 35 seconds. The design's "under 1 second" and "on screen in 3 to 5 seconds"
  are not reachable through the Copilot SDK.
- Result: 13 nodes, 3 edges, 17 ops. Correct: the decision (with its marker), the owned and dated action,
  the open question, the assumption. One invalid edge was refused by the store and logged.
- `claude-haiku-5.5` returned empty placeholders for the same prompt, and `auto` picked a weak model;
  `gpt-5.6-luna` and `mai-code-2-flash` were consistently good.

Effects of reasoning effort, `gpt-5.6-luna`, a 7-turn extraction and a Triage call, a few runs each (the
spread between runs is large, so treat these as rough):

| Effort  | Triage       | Extract        | Answer                                                                      |
| ------- | ------------ | -------------- | --------------------------------------------------------------------------- |
| `none`  | 4.2 to 5.5 s | 7.8 to 13 s    | Same quality; once 7 of 17 changes were rejected, then 0 in the next 3 runs |
| `low`   | 4.0 to 4.6 s | 12.6 to 13.3 s | Same quality                                                                |
| default | 4.5 to 6.0 s | 13.7 to 17.9 s | Same quality                                                                |
| `high`  |              | 35 s           | Same quality, nearly 3 times slower                                         |

Triage does not speed up, because a trivial call ("reply with ok") already costs 4 to 5 seconds whatever
the effort: that is the fixed price of a session through the Copilot SDK. Extract gains roughly a third.

A scripted 47-turn meeting (`packages/teams-cdp/scripts/sample-script.ts`), read in one go with `gpt-5.6-luna`, took
about 110 seconds. Every item had a topic, the reversed decision, the settled disagreement and the owners were
right, and 2 changes were refused.

## Known gaps

- Decision markers and wrap-up phrases are English only. In another language more stays in pencil, and the page
  says so.
- The model sometimes makes two items of one ("Launch on the ninth" as a proposal and as a decision). Both are
  true, but the drawing shows them twice.
- There is no cap in credits, because the SDK exposes no billing unit.
