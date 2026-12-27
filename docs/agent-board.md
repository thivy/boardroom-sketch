# Agent Board: multiplayer meeting agents

**Status: feature proposal.** The [current pipeline](graph-pipeline.md) remains the reference for
shipped behaviour.

During a meeting, agents should start work as soon as the information they need is available.
If Triage identifies 20 independent items, 20 instances of the same extractor can take one each.
As soon as the first topic appears, the Action, Decision and Risk agents can all read it, even if
the other 19 items are still waiting.

**Agents claim work, not cards.** A card stays available to every interested agent. An agent
publishes what it discovered rather than calling the next agent directly.

## What someone sees

Open **Agent Board** alongside the meeting graph to see which discoveries are ready, which agents
are working and where something failed. Each lane holds a kind of information, not a queue that
only one agent can consume.

| Triaged items | Theme candidates | Topics | Discoveries | Outputs |
| --- | --- | --- | --- | --- |
| Turn 42: move to Azure | Cloud migration | Hosting the application | Decision: use Container Apps | Prototype proposal |
| Turn 43: private networking required | Security | Network access | Constraint: private networking | Updated connections |
| Turn 44: John will investigate | | Network access, revised | Action: John to investigate | |

Selecting **Network access** shows the source turns, the revision each agent read, elapsed time,
proposals, accepted changes and rejection reasons. Follow a result back to its evidence or forward
to the cards it produced. If Risk fails, retry that assignment without rerunning Action or Decision.
Show queued, running, completed and failed counts separately from the number of cards.

## How work spreads

```text
Finished turn -> Triage -> eligible items
                              |-- Theme extractors -> theme candidates -> Topic agents
                              |-- Entity extractors                          |
                              `-- Signal extractors                          v
                                                                      Topic ready
                                                                       |-- Action
                                                                       |-- Decision
                                                                       |-- Question
                                                                       |-- Risk
                                                                       `-- Idea

Graph proposals -> evidence and rule checks -> committed graph changes
                                               |-- Connect
                                               |-- Prototype review
                                               `-- Wrap up (after recording and pending work finish)
```

The arrows describe subscriptions, not a requirement to finish a whole lane. A topic agent can
use the first available theme candidate and its source turns. A later discovery can revise that
topic. Independent agents do not need to wait for theme reconciliation.

Today Triage already runs concurrently and only advises; Extract writes serially per recording.
Keep the existing fallback: if Triage is late, fails or gives an invalid answer, eligible turns
still reach extraction. Recording never waits for the board.

### Two kinds of parallelism

- **Many instances, different items.** A card with 20 independent items produces 20 separately
  claimable theme assignments. Each gets its own item, evidence and relevant meeting context.
  With four available workers, four run and sixteen wait. With capacity for twenty, all can run.
- **Many agents, same item.** One topic revision produces a separate assignment for every
  interested agent. Completing one assignment does not mark the topic consumed for anyone else.

### A topic changes mid-meeting

1. Someone proposes moving to Azure. A topic appears and the Idea and Question agents start.
2. The team chooses Container Apps. The Decision agent proposes a decision with the exact quote.
3. Someone adds a private networking requirement. The Risk agent and prototype reviewer receive
   the revised topic, not a request to reprocess the whole meeting.
4. John offers to investigate. The Action agent proposes the owner. An older result arriving
   afterwards cannot undo the ownership change.

## Execution model

Use a local SQLite work board and an in-process Bun scheduler. The graph feature owns scheduling
and validation; the storage adapter persists work. The board is not a second authoritative graph.

| Concept | Responsibility |
| --- | --- |
| Card | A discovery with a stable ID, revision, meeting occurrence, graph version, source evidence and parent references. Items within a card have stable IDs. |
| Subscription | Declares which changes an agent consumes, what it can produce and how many instances can run at once. |
| Assignment | One agent's work on one item of one card revision, including attempts, status and result. For whole-card work the card itself is the item. |
| Worker | Claims an assignment for a limited time, runs the agent and returns a proposal. |

For example, Decision and Risk both subscribe to topic creation and meaningful topic changes.
Decision produces decision proposals; Risk produces risk proposals. Neither needs to know the
other exists. A new subscriber should not require changes to the publisher.

### Scheduling and recovery

1. Persist a card revision and its matching assignments together. Within an occurrence and graph
   version, deduplicate by **agent + card + revision + item**. Replaying a notification must not
   create more work for the same subscriber.
2. Claim assignments atomically, respecting per-agent and overall concurrency limits and the
   recording's model-call budget. Reserve capacity for live turns so background work cannot
   starve them. Twenty assignments do not require twenty simultaneous model calls.
3. Perform model calls outside database transactions. Verify the claim and input revision before
   accepting a result. Supersede stale work and ensure the current revision has an assignment.
4. Persist accepted results and downstream work atomically. After a crash, reclaim expired
   assignments. Retries may repeat a model call but must not duplicate committed discoveries.
   Bound retries and expose exhausted failures on the board.
5. Publish only meaningful changes to subscribed inputs. Status updates, retries and unchanged
   results must not wake subscribers. Bound repeated revisions to stop feedback loops.

## Where shared context matters

Parallel extraction produces **candidates**, not final classifications. Three workers might call
the same theme "Azure migration", "Move to cloud" and "Cloud migration". A reconciliation pass
compares candidates against existing topics, preserves their evidence and proposes merges where
justified. Live candidates must not replace the existing cross-meeting series themes.

Connect still needs a wider view to find duplicates, contradictions and answers to earlier
questions. Wrap up runs against a settled graph after recording ends. If work failed or the
budget ran out, show what is incomplete rather than presenting the result as complete.

Keep the [graph rules](graph-model.md): agents propose, code checks quotes and transitions, and
the store commits valid changes. Never overwrite a person's edits. Preserve recording consent,
the selected recording account and graph-version boundaries, including on retries and recovery.

## Rollout and acceptance

Start with persisted assignments for existing agents. Pilot parallel theme candidates and topic
subscribers before splitting the rest of Extract. Add the live board and individual retries, then
enable revision-driven reprocessing. Compare each stage with the existing pipeline using the same
synthetic meeting replays.

| Scenario | Expected result |
| --- | --- |
| One card contains 20 items | 20 distinct theme assignments; active calls respect the configured limits. |
| One item stalls | Subscribers start on the first ready topic before the stalled item finishes. |
| Three agents read one topic | All three can run concurrently; retrying one leaves the other two results intact. |
| A worker crashes or a notification repeats | Work resumes without duplicate committed results. |
| A person edits a topic while an agent runs | The late result cannot overwrite the edit or trigger an endless loop. |
| Recording ends with failed work | Wrap up reports incomplete coverage and the failed assignments remain visible. |

Measure time to first validated discovery, time to settle after recording, missed and duplicate
discoveries, model calls and token use. Faster results are only an improvement if the graph stays
faithful to what people said.
