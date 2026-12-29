# Choosing agent models and reasoning effort

Open **Workspace → Agent models** for defaults that new items copy when created. Inside a meeting or thought, use **Agent models** on the right for that item only. **Visual notes** is beside **Map**.

The **Triage**, **Compare topics** and **Assess idea** dropdowns include the selected account's
Copilot decision models. Default uses the account's default decision model when available, unless
an inherited role override applies. Choose a decision model to pin it or a chat model to bypass
decisions. Decision calls have no reasoning effort. The item or workspace chat default handles
Triage fallback, larger or uncertain topic comparisons and the final assessment after action
screening. **Last used** shows which model actually answered.

## A moment worth designing for

On Monday the team discussed "late deliveries". On Thursday they talked about "promises at checkout". I suspect both conversations were about whether we can promise a delivery date before we know the stock location.

I want to try a different model for **Find themes**. I don't want to slow down every live meeting, change the way the app reads sticky notes, or pay to reread six months of conversations.

I open Thursday's meeting, choose **Agent models**, search for "themes" and choose a model. Account selection stays in **Account & preferences**. Before I save, I see:

> **One agent will change.** Find themes will use Model B the next time it looks across a meeting series. The other 12 agents will keep their current choices. No previous meeting will be reread.

Back in the series, I can leave the existing themes alone or choose **Review themes again**. If I do, I see the proposed theme, the dated topics behind it and a sentence explaining the connection. I can keep the previous result. "No recurring theme found" is a valid answer, not a reason to try another model automatically.

The point is to change **one judgement** without changing everything around it.

## What belongs to each item

An **agent** has a job, such as finding themes. A **model** is what the agent uses to do that job. Choosing a different model doesn't change the job, its permissions or what counts as evidence.

- The choices belong to **this meeting or thought and the selected GitHub Copilot account**. A series review uses the choices of the item that starts it. Other meetings in the series keep their own choices.
- Switching accounts shows that account's own choices. A new account starts with Claude Sonnet 5.6. Switching back restores the previous choices after checking access again. Never borrow another account's allowance.
- Choices survive closing and reopening the workspace. They are not team-wide rules and do not travel with a downloaded prototype.
- Model selection does not turn on live analysis, automatic idea capture, microphone access or photo analysis. Recording, typing, replay, search, manual corrections and viewing saved work remain available without a model.

## The experience

The top of **Agent models** shows the item title, account and one sentence: **"10 following · 2 custom · 1 needs attention."** Each agent appears in just one count. Put problems first, with a way to show only the affected agents.

### 1. Choose how much control you want

| Choice | What it means |
| --- | --- |
| **Workspace defaults** | Claude Sonnet 5.6 initially. Each agent can have its own model and reasoning effort. |
| **Default** | Inherit the next applicable model. Reasoning buttons highlight the effective level directly. **Reset** clears an effort override. |
| **Custom choice** | Override a model or effort independently for one item or agent. |

For each field, precedence is: item agent override, item default, copied workspace agent override, copied workspace default. A blank item keeps the choices copied when it was created, even when a meeting is attached later. Effort levels come from Copilot. If no level is configured, Medium is used when supported, otherwise the model's own default. Models without effort settings receive no effort parameter.

### 2. Find the job, not just the agent name

Group agents by the work people recognise. Search by name or purpose, so "summary", "photo" and "code" lead to the right choices. Show when each job runs, particularly if it can run many times without another click.

| Area | Agent | What changes when I choose its model? |
| --- | --- | --- |
| Live meetings | Triage | How quickly each contribution needs attention. This happens frequently; it does not decide what was agreed. |
| Live meetings | Extract | How topics, proposals, decisions and actions are picked out of the conversation. |
| Live meetings | Connect | How the app spots relationships and missed connections as the meeting develops. |
| Meeting review | Wrap up | How the whole conversation is reviewed and summarised at the end. |
| Recurring meetings | Compare topics | Whether a subject from one meeting is the same subject discussed in another. |
| Recurring meetings | Find themes | Which concerns keep returning under different names, and why the topics belong together. |
| Ask | Ask | How the app answers questions using the meeting's own words. |
| Think aloud | Nudge | Which short question, if any, to offer when I pause to think. |
| Visual notes | Read Post-its | How sticky notes, handwriting and diagrams are recognised in a photo. Requires a model that can read images. |
| Prototypes | Assess idea | Whether an idea is worth trying as a clickable demonstration. |
| Prototypes | Write brief | How the idea and its constraints become a plan for the demo. This is not the meeting Brief. |
| Prototypes | Build demo | How the demo is created, revised and repaired. |
| Prototypes | Listen | Which reactions during a presentation are requests to change the demo. |

Changing **Find themes** does not change **Compare topics**. Changing **Nudge** does not change how a thought is summarised. Show these distinctions beside the choices, not just in help.

### 3. Compare models and review the impact

- Show models available to the selected account, with the full model name and version where known. Put suitable choices first. Explain unavailable saved choices rather than making them disappear.
- Show only the model name in each picker, falling back to its ID if unnamed. Keep incompatible choices disabled.
- Explain frequency alongside any known usage rate. A small charge repeated throughout a meeting may matter more than a larger charge for a single review. Warn when a change affects frequent or automatic work. Never promise an exact meeting cost.
- Let me change a whole group or select several agents. Keep existing custom choices unless I explicitly include them. Show every exception before applying a bulk change.
- If the default model cannot read images, choose a vision-capable model for **Read Post-its** before saving.
- **Save changes** applies valid choices directly. Optionally, **Review changes** lists old and new choices, unchanged exceptions, affected work and when the change starts. Closing with edits offers **Keep editing** or **Discard**. Browsing and saving never send meeting material or start a paid trial.
- **Default** clears one exception. **Restore defaults** resets the item to its original workspace choices, or Home to Claude Sonnet 5.6. Neither changes saved results or privacy settings.

On a phone, show one agent per row with its current choice below its name. Keep editing, review and confirmation in the same view, with the save controls reachable when the keyboard is open. Never rely on colour, hovering or a shortened model name to explain a difference.

## When a change takes effect

**New work uses the new choice. Work already accepted keeps the choices it started with.** Access and privacy restrictions always take priority.

| Situation | Expected behaviour |
| --- | --- |
| A meeting or thought is recording | Apply saved choices to its next analysis request. Finish requests already underway without interruption. |
| Two meetings are running | Changing one does not change the other. |
| A saved meeting is opened | Show the saved Brief and Map immediately. Opening, searching or replaying never pays for a fresh reading. An explicitly requested reread uses today's choices and preserves human corrections. |
| Ask is halfway through an answer | Finish the answer with the original model. Before the next question, offer **Continue with Model A** or **Start a new chat with Model B**. Keep the old conversation readable. Don't quietly pass chat history to the new model. |
| A prototype is waiting, building or being repaired | Keep the approved choices for the entire attempt, including repairs. A later revision requested by the person is new work. Keep the last working version available. |
| Several photos were submitted together | Finish the set with the same choice. A later upload or explicit re-analysis uses the new one. Keep original photos, placements and manual edits. |
| A series review is underway | Complete it with the original choices. A new theme review uses saved topics, not a fresh reading of every transcript. |
| A setting is changed and then changed back | Only new work started between the two saves uses the intermediate choice. Undoing a preference cannot undo usage already incurred. |

## When something goes wrong

**Never silently replace a named model.** Unavailable choices need attention. Model selection never permits switching accounts or weakening privacy controls.

| Edge case | What the person sees and can do |
| --- | --- |
| No account, signed out or offline | Show saved choices as **Not verified**, not **Unavailable**. Let me browse them. Offer **Choose account** or **Check again**. Don't block Workspace startup. |
| A model is retired, renamed or restricted by the organisation | Keep the saved choice visible. If the same model has a new display name, explain the rename. A replacement model needs approval. Show all affected agents together. |
| No suitable model exists for a job | Explain the missing ability. Let unaffected jobs continue. For a photo, keep the image and offer manual marking; never pretend no sticky notes were found. |
| A model becomes unavailable during a recording | Keep recording. Show one quiet notice, not one per line. Mark the affected analysis incomplete and offer **Review after recording**. Don't label missed decisions as "no decisions". |
| The allowance runs out, the service is busy or a reply takes too long | Distinguish the cases. Show what finished and what remains. Offer **Try again later** or **Review model choices**. No repeated paid attempts or automatic upgrades. |
| A meeting is too long or a photo cannot be read | Say what could not be considered. Never silently omit the end of a meeting or present a partial reading as complete. Offer a suitable model or a clearer photo. |
| One agent fails partway through a larger task | Keep useful completed work. If Extract fails, Wrap up must not imply the missing section was reviewed. If Write brief fails, don't build a demo from an empty brief. |
| The account changes or consent is withdrawn | Stop sending new material immediately. Pause affected queued work. Signing into a different account never resumes it. Require fresh approval before restarting under another account. |
| A note has Copilot disabled or an older item is restricted | Keep its existing restrictions even if every agent has a model. A model choice is never consent. |
| Two windows edit the same choices | Warn the second window that the setup changed. Let the person compare and reapply their edits rather than overwrite newer choices. |
| Access changes between review and save, or saving fails | Keep the last saved setup and the draft. Explain which choices need review. Never show a partial save as success. |
| A new agent appears after an update | It follows the item's default if suitable. Otherwise mark it **Needs attention**. New abilities that send additional material still require permission. |
| An agent is renamed, split or removed | A simple rename keeps its choice. Explain a split and let me review the new roles. Retired roles stop appearing in active counts. |

## How I know what happened

Keep model names out of the main reading experience. Offer **How this was made** on a result, showing the job, date, model actually used and whether the choice came from the workspace, a custom choice or a recommendation. For a multi-step result, show each contributing job separately. An older result with no recorded model says **Model not recorded**, never today's default.

If a result is incomplete, name the missing work and the next safe action. For example:

> **Themes couldn't be reviewed.** Model B is no longer available to this account. Your previous themes are still here. **Choose a model** · **Keep previous themes**

Changing the preference alone does not retry anything. A retry shows what will be read, which account and model will be used, and whether it may use more allowance. A completed result never replaces a person's correction or turns a suggestion into an agreement.

## What should ship first

**First release:** workspace and item defaults, individual exceptions for all 13 jobs, compatibility and usage guidance, optional review before saving, reset, clear recovery and a record of which model produced new work. Keep configuration out of the home screen's loading path.

**Next:** group changes and a side-by-side comparison using a fictional example before spending allowance on a real review. For Find themes, include two differently named topics that belong together and a third that only shares a word. Let the person judge the explanation, not a leaderboard. Show the usage warning before running either model.

**Not part of this proposal:** changing every meeting at once, changing what agents can access, adding providers outside the selected Copilot account, scoring participants, or rerunning the library in bulk.

## Acceptance walkthrough

1. Start with no preferences. Record and review a meeting without ever opening model settings.
2. Change only Find themes. Confirm the other 12 choices and existing themes stay untouched. Review the same series again and see which model did the work.
3. Choose a default that cannot read photos. Resolve the exception, reopen the item and verify the photo choice and the custom theme choice survived.
4. Change one item's model during a recording and a queued build. Confirm the queued build keeps its choices, the next live request uses the new model and a second item stays unchanged.
5. Make a named model unavailable. Confirm no substitute runs, no work disappears, unrelated jobs continue and one clear recovery action is offered.
6. Switch accounts, then switch back. Confirm choices stay separate, a confidential note remains protected and no old task resumes without approval.
7. Restore defaults from a small screen using only the keyboard. Confirm the previous results still identify their original models.
