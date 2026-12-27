# Agent Island: who's working on this item?

An expandable activity indicator at the top centre of each meeting and thought workspace
item. Inspired by Apple's Dynamic Island, it shows which agents are working without pulling
attention away from the conversation. The [Agent Board](agent-board.md) is where people go to
inspect the work in detail.

Select **Agent activity** in the header, then **Open Agent Board** for all five lanes.
The island follows graph work, including a saved rebuild while it runs. It does not count
separate chat, series comparisons or prototype sessions. It refreshes every 1.5 seconds
while live, busy or reconnecting and every eight seconds while idle.

## A moment in a meeting

Someone says the new service needs private networking. While I read the transcript, the island
shows **Find themes x 2** and **Risk x 1**. I expand it and see that Risk is checking the network
access topic. I collapse it without losing my place. A moment later, the island briefly says
**1 change accepted**. I can follow that discovery back to the words that support it.

If I switch to a thought, I see only the agents working on that thought. The meeting keeps
processing in the background. Returning to it shows current activity, not a replay of every
notification I missed.

## Three levels of detail

1. **Glance.** The collapsed island shows the active roles and total number of working instances.
   Give each role a consistent icon and name across the island and board. Group repeated instances
   rather than showing a row of identical icons. On narrow screens, show the total first.
2. **Explore.** Click or activate the island with the keyboard to see one row per role, what it is
   doing and how many instances are running. Select a role to inspect individual assignments,
   their source items, elapsed time, models (when reported) and results.
3. **Inspect.** Open the Agent Board filtered to this workspace item. From a failed assignment,
   go directly to its error and retry options rather than searching the entire board.

```text
                 ( Find themes x 2  |  Risk x 1  |  3 working )

                 +-------------------------------------------+
                 | Agent activity                  3 working |
                 |                                           |
                 | Find themes                           x 2 |
                 |   Looking for themes in recent turns      |
                 | Risk                                  x 1 |
                 |   Checking network access                 |
                 |                                           |
                 | 4 queued      18 completed       1 failed |
                 | Open Agent Board                        > |
                 +-------------------------------------------+
```

**Count running instances, not distinct roles.** If 20 theme assignments are ready and four
workers have started, show **4 working** and **16 queued**. Never count queued work as active.

## What the island shows

| State | Example | Behaviour |
| --- | --- | --- |
| Idle | Agent activity | Collapse to a quiet control. Keep recent activity accessible. |
| Queued only | 4 queued | Show that work is waiting without implying an agent is running. |
| One working | Connect: linking related topics | Name the role and describe the task in plain language. |
| Several working | 3 working | Group by role and show the total. Keep the full list in the expanded panel. |
| Discovery | 2 changes accepted | Group accepted changes for five seconds, then return to current activity. |
| Needs attention | 1 failed | Keep the issue visible alongside ongoing work until resolved or dismissed. Dismissal does not clear the failure from the board. |
| Activity unavailable | Reconnecting | Distinguish a lost connection from an idle workspace. Refresh counts when activity resumes. |

An accepted graph change is different from a completed model call. Don't announce rejected
proposals, retries or unchanged results as discoveries. A discovery must not hide a failure or
replace the contents of an expanded panel while someone is reading it.

## Scope and source of truth

Use the same assignment and result records as the Agent Board. Filter by the current workspace
item and, for a meeting graph, its active version. Switching tabs within an item keeps the same
activity. A series-wide comparison belongs to the series, not every meeting in it.

Use agent definitions for names, icons and activity wording, and assignment records for counts
and timing. Show the [model that actually ran](workspace-agent-models.md) in assignment details,
not just the current preference. The island does not start agents, request AI-written updates or
maintain a second work queue.

## Keep the meeting in focus

- Reserve space in the header so changing counts never move the transcript or cover navigation.
  Let the panel expand on request, not when a worker starts.
- Combine rapid updates. Use subtle size changes, respect reduced motion and avoid constant
  spinning or pulsing.
- Support keyboard and touch. Escape closes the panel and returns focus to the trigger.
  Background activity never takes focus.
- Give the control an accessible name and expanded state. Announce meaningful summaries, not
  every worker transition. Never rely on colour or icons alone to communicate a failure.

## Acceptance scenarios

- Two theme workers and one risk worker appear as three active instances in two role groups.
- Switching items with work in flight immediately removes the previous item's activity. Late
  updates from that item cannot change the new item's counts.
- When one assignment fails and another succeeds, the failure remains reachable while the
  discovery is shown. Opening the board takes the person to the relevant work.
- A burst of completions leaves the transcript scroll position, keyboard focus and open panel
  intact. The collapsed control settles back to idle when no work or alerts remain.
- After reconnecting, the island and the board agree on counts for the same item and version.
