# Replace Teams caption scraping with Work IQ real-time transcripts

> **Proposal with an initial implementation.** 29 December 2026. Microsoft lists this API as **public preview**.
> [Current setup](../README.md#teams-captions) supports CLI-based recent segment retrieval
> and direct streaming with a separate approved app registration. The roadmap below is not
> a list of shipped guarantees; live tenant validation is still required.
> [Developer guide](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/real-time-transcripts)
> · [Current recording setup](../README.md#teams-captions) · [Meeting pipeline](graph-pipeline.md)

**The goal:** Join a Teams meeting normally, choose it in Boardroom Sketch, and save the
transcript as the meeting unfolds. No Teams restart, browser debugging port, window inspection
or dependency on the caption panel staying visible. Keep the same Workspace item, transcript,
Map, Brief, evidence links, replay and prototype ideas.

**The trade-off:** This replaces a personal live-caption reader with access to the meeting's
Teams transcript. It removes a fragile integration, **not** the need for permission or the
delay before words arrive. Work IQ does not start transcription. A meeting where someone can
see live captions but cannot start transcription may no longer be capturable.

**Recommendation:** Start with scheduled meetings, explicit capture and a separate choice
to use GitHub Copilot. Prove the authenticated stream and privacy boundaries before retiring
the old source. Do not silently fall back to reading Teams windows when access is denied.

## What the person sees

1. **Workspace → + → Record a meeting.** Show the Microsoft work account and organization,
   separately from the GitHub account used for analysis. Offer **Connect**, **Switch account**
   and **Check setup**. Opening this screen never starts capture.
2. **Choose a meeting.** Show today's nearby Teams events with subject, local time and organizer
   when available. Group into **Happening now** and **Upcoming** by calendar time, not a claim
   that the call is live. Allow refresh, paste a supported Teams join link, or enter a meeting
   ID and passcode. Do not save the passcode. Let someone attach to an existing empty item.
3. **Join in Teams.** Offer **Open in Teams** for a verified link. Explain that the same
   Microsoft account must be in the meeting and someone with permission must choose
   **More → Record and transcribe → Start transcription**. Live captions alone are insufficient.
   Never start a recording or send a message to the organizer on someone's behalf.
4. **Start capture.** Confirm the meeting, what will be kept locally and whether analysis is
   enabled. Default to words spoken from this point forward. Create the recording only after
   attaching successfully; an unsuccessful attempt must not consume a blank item.
5. **Follow along.** Open Map with the transcript. Keep capture status separate from Agent
   activity. Show when the last words were spoken and when they arrived. Make **Pause capture**,
   **Resume** and **Stop capture** available in the meeting and desktop strip.
6. **Finish.** Show saved line count, time covered and any known or possible gaps. Keep the
   Workspace and Recent links available immediately, including when analysis is unavailable.
   Offer **Open transcript**, **Understand it** or **Review missing sections** as appropriate.

### States worth distinguishing

| State | What to say or do |
| --- | --- |
| Not connected | “Connect your Microsoft work account.” Keep saved meetings and file import accessible. |
| Meeting selected, feed unavailable | “Join with this account and check that Teams transcription is on.” Offer Retry, not a forced restart. |
| Connected, no words yet | “Waiting for Teams transcription. Words usually arrive 15–60 seconds after speech.” Show Stop immediately. |
| Receiving | Show the most recent capture time. Silence alone is not evidence of disconnection. |
| Catching up | Show the interval being recovered. Keep new speech flowing. Mark gaps still unresolved. |
| Paused | “Boardroom Sketch is paused. Teams may still be transcribing.” Hide incoming text everywhere. |
| Needs attention | Distinguish sign-in, policy, network and local save failures. Give one relevant next action. |
| Ended, incomplete | “Saved what arrived. The final words may be missing.” Never claim complete coverage from a clean disconnect alone. |

**A two-minute solo test:** If the first words arrive 45 seconds late, no agent can extract
them in the first 45 seconds. If the meeting ends at 02:00, speech at 01:50 might never arrive.
Show **Waiting for Teams** before the first segment, **Collecting speech** only when a turn is
actually open, then the running agent names. A short call is a critical acceptance case, not
proof that the agents are slow. Work IQ is not a low-latency dictation engine for Think aloud.

### What happens to the last sentence?

Suppose someone says “Ship on Friday” just before the call ends. The Brief must distinguish
“no decision was captured” from “no decision was made.”

| How capture finishes | What happens to late words | What the person sees |
| --- | --- | --- |
| **Stop capture** | Close immediately. Finish saving accepted lines only. No further retrieval, even if Teams is still running. | “Capture stopped. Last words received from 10:14:32.” Show a saved count, or “No words received.” |
| **Finish catching up** (possible later option) | While the participant is still in the live meeting, set a cutoff at the click, wait for delayed speech for a bounded time and exclude anything spoken after the cutoff. Do not offer this if boundaries cannot be enforced. | Explain that the connection remains open. Show the countdown and **Stop now**. Do not guarantee completeness. |
| **Teams ends the feed first** | Save accepted lines and close. Do not keep calling `getArtifacts` after the meeting. | Mark possible missing speech in the transcript and Brief. Keep the saved item even when it has zero lines. |

**Proposed recovery from the saved item:** Choose **Review missing sections**, select an
authorized Teams export and preview the differences before saving. Match the sitting, align
relative file timestamps to the original meeting timeline (not today's import time), and show
only eligible additions. If alignment or consent is uncertain, do not merge. Preserve the
Workspace ID, title, quotes, manual edits and prototype versions. Reapplying the same file
must add nothing. Reanalysis is a separate choice, not a side effect of repair. This is a
future workflow, distinct from today's **Import transcript** action.

## What ships when

| Stage | Capabilities | Boundary |
| --- | --- | --- |
| Feasibility | Verify supported sign-in, calendar lookup, scheduled meeting subscription, authenticated stream, recovery and unsubscribe on a consenting test meeting. | No real customer meetings, stored content or model calls needed for the prototype. |
| First release | Scheduled meetings, manual meeting details, explicit Start, connected/waiting states, local save, pause, stop, bounded reconnect, gap markers, optional analysis, desktop background capture. | No automatic capture, app-only access or cloud webhook service. |
| Next | Opt-in recent catch-up, coverage timeline, language labels, session diagnostics, meeting reminders and suggested links to prior sittings. | Confirm eligibility and consent before retrieving earlier words. A reminder is not permission to record. |
| Later, separately approved | Ad hoc and 1:1 call discovery, post-meeting transcript reconciliation, optional “What did I miss?” summary linked to evidence. | Additional Microsoft Graph integration or access may be required. Summaries require analysis consent. |

**Keep working as they do today:** Think aloud (microphone and typing), sample meetings,
Teams `.vtt` and `.docx` imports, old recordings, corrections, notes, chat and working prototypes.
Work IQ supplies text; it does not replace the meeting agents, change their models or authorize
new prototype builds. No participant scoring, mood inference or attendance surveillance.

## First decision: can the installed Work IQ client carry the stream?

The local CLI exposes `workiq mcp` over stdio and commands for `fetch`, `create`, `do-action`
and `delete`. A working CLI login is a useful starting point. It does **not** establish that
Boardroom Sketch can open the separate, authenticated HTTP stream or that the tenant permits
transcript subscriptions. Asking `workiq ask` for repeated summaries is not a transcript feed.

1. Check for a **documented**, supported way for the local client to deliver the stream under
   the selected account, including cancellation, renewal and cleanup. Test the complete round
   trip, not just calendar access or the return of a subscription ID.
2. If that is unavailable, use Microsoft's documented direct route: register Boardroom Sketch
   in Entra ID, use MSAL with delegated `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask`
   and admin consent, and connect to remote Work IQ MCP. For desktop use a public client with a
   device sign-in; for hosted web use a confidential server-side client and registered redirect.
   No client secret in the desktop bundle. Use supported single sign-on where available.
3. Never read the CLI credential cache, forward terminal credentials to the renderer, or assume
   the account connected to an editor is available to the installed app. If neither supported
   route works, report the blocker and retain file import.

### First run on a laptop that is already signed in

**Use Work IQ CLI** verifies the CLI's default account in one step. The recording page does
not ask for an email or run a separate detection check. Change the default in the CLI before
connecting if a different account is needed. A hosted web server cannot inspect the visitor's laptop.

| Setup field | Prefill from | If unavailable |
| --- | --- | --- |
| Work account | Verified default CLI identity | Offer **Connect Microsoft account** without requiring a CLI install. |
| Tenant | Organization-approved settings or the verified sign-in result | Let the person choose the organization, especially for guest accounts. Never infer it from an email domain. |
| Entra client ID for direct access | Boardroom Sketch's registered public client ID, supplied by the build or organization | Offer **Advanced → Use your organization's registration**. Do not substitute the Work IQ CLI's app ID: its consent and redirect configuration belong to that client. |
| MCP endpoint, permission scope and redirect URI | Documented Work IQ endpoint and scope, and the redirect registered for this app | Do not copy arbitrary CLI endpoints or ask users to paste OAuth parameters. |
| Subscription `userId` | The verified signed-in user's object ID in the selected tenant | Block Start until verified. This is not the app's client ID. |

**Local check:** The installed CLI advertises `endpoint`, `experimental`, `otlpEndpoint` and
`mcpEndpoint` as configurable keys. Its `config show` output did not expose a client ID, tenant
ID or account in this environment. Treat empty, localized or unfamiliar output as **No hints
available**, not **Signed out**. Ignore unknown fields, never log raw output, and never
overwrite a confirmed choice on rescan. If the CLI can own the full stream through a supported
interface, hide the direct-access registration form entirely.

**Check setup** should be read-only. It must not create a test subscription, read a transcript,
change the default CLI account or accept terms. Confirm the account before listing meetings.
Report each capability separately so a green sign-in indicator never implies capture is ready.

| Observation | Next step |
| --- | --- |
| The terminal finds Work IQ but the packaged desktop app does not | Check availability from the app's own runtime. Explain the difference and offer the supported app sign-in path, not a reinstall loop. |
| The CLI is signed in with several accounts or a guest identity | Show the selected work account and tenant. Require a choice when ambiguous. A matching display name or email alone is insufficient. |
| Calendar lookup works but streaming support is unknown | Say “Calendar connected · live capture not verified.” Only verify the feed after an explicit Start on a selected meeting. |
| Calendar access is denied but subscription access may be available | Offer manual meeting details if policy allows. Do not treat a denied subscription as a calendar problem. |
| A subscription succeeds but the stream cannot be opened | Clean up that subscription, report the stream failure and offer a fresh attempt. Never report “Recording” based only on the subscription ID. |
| Web and desktop are open together | Show which local server owns capture. Reattach views to the same recording where possible. Do not promise deduplication between independent devices. |

For the pilot, use a fictional phrase in an approved test meeting. A successful check means
the right speaker and words appeared once, survived reopening the item, and stopped arriving
after Stop. A successful sign-in, calendar response or heartbeat alone does not pass.

### Readiness checklist

| Owner | Check |
| --- | --- |
| User's organization | Work IQ enabled; confirm licensing, applicable billing plan, user assignment, preview terms and organizational data-handling rules. |
| Organizer's Teams admin | **Meetings → Meeting settings → Transcript API access → WorkIQ access** is on (off by default). **Allow AI in all meetings** and the meeting's AI policy permit access. The organizer's organization controls this, including external meetings. |
| App and tenant admins | Delegated access and admin consent. MCP policy permits the required calendar read and subscription create, action and delete paths. Test cleanup too. The documented scope is broader than a transcript reader; restrict the app to the operations below. |
| Participant | Joined the live meeting with the selected account, not just invited or in the lobby. Teams transcription is running. Follow participant notice and consent requirements. |

Separate **verified**, **not checked yet** and **blocked**. A setup screen cannot certify an
external organizer's policy or live participation from the calendar. Policy changes can take
time and disabling Work IQ access does not necessarily end an existing stream. Microsoft Graph
transcript access is a different setting. Its speaker-attribution switch does not anonymize Work IQ.

## Meeting discovery and identity

| Meeting type | How to identify it | Product decision |
| --- | --- | --- |
| Scheduled | MCP `fetch` on `/me/events` for the selected account. Read `onlineMeeting.joinUrl` (`/meet/{numeric-id}?p=…`) or the meeting ID and passcode in the invitation. Use `joinMeetingIdMeetingInfo`. | First release. Request minimal fields, page results, resolve recurring occurrences and fetch the invitation body only if needed. Manual entry covers missing calendar data. |
| Scheduled, known organizer and chat | `organizerMeetingInfo` with organizer object and tenant IDs, plus top-level `chatInfo` with thread ID and message ID. | Alternative when verified call-event metadata exists. Do not derive these from a meeting title. |
| Ad hoc group, 1:1 or scheduled call | A Microsoft Graph call-events notification supplies `callConversationId`. Pass it **unchanged** as `joinUrl` in `joinUrlMeetingInfo`. | The only documented route for ad hoc group and 1:1 calls. A normal pasted join URL is not this identifier. |

**Call notifications are a separate project decision.** Validate the applicable Graph resource,
permissions, delivery endpoint, renewal, notification verification and duplicate handling. A
local-only laptop cannot assume it can receive public webhooks. Decide whether a managed relay
is acceptable before promising automatic call discovery. Test Meet now, channel meetings,
breakout rooms, guest participation, forwarded invites and device transfers individually.
Do not advertise support based on the calendar entry alone.

**Preserve identity.** A calendar event, Teams meeting series, actual sitting, local recording
session and Work IQ subscription are different things. Keep a stable account/tenant-scoped
mapping to the meeting series and a separate occurrence identity. Reuse a verified legacy Teams
thread mapping where available. Never use a passcode, stream URL, title or subscription ID as
the Workspace key. Reconnect to the same sitting without creating a second item. Distinct
calendar occurrences must not merge just because the existing four-hour grouping rule would
combine them. If identity is ambiguous, ask rather than overwrite or merge history.

## How it fits Boardroom Sketch

```text
Record a meeting → local recording server → Work IQ adapter → remote MCP subscription
                                             ↑                       |
                                             +------ live SSE -------+
                                             +------ recent segments (recovery only)
                                             |
                         validate → check capture intervals → merge and order
                                             |
                                  existing recorder and SQLite
                                   /                         \
                    transcript, replay, gaps          saved-line observer
                                                         | only with consent
                                             Agent Board → Map, Brief, ideas
```

| Area | Proposed change |
| --- | --- |
| [Capture contract](../packages/contracts/src/captions.ts) | Keep the `CaptionSource` boundary. Separate discoverable events from attachable meetings. Replace window visibility with explicit source states, typed failures and termination reasons. Keep source-specific credentials out of `Meeting` and client events. |
| New `@app/teams-workiq` adapter | Own delegated identity, calendar lookup, subscription lifecycle, SSE decoding, schema validation and recovery requests. Use deterministic API calls, not an agent with general Microsoft 365 write tools. Wire it in [caption-handlers.ts](../apps/web/src/caption-handlers.ts). |
| [Recorder](../packages/features/src/captions/server/recorder.ts) | Own one capture per account and sitting, consent intervals, session identity, retries, gaps, persistence and viewer updates. Do not assume a missing calendar entry means the call ended. Give only one layer responsibility for reconnecting. |
| [Storage](../packages/storage-sqlite/src/transcripts.ts) | Keep session and caption evidence IDs stable. Support capture-time ordering with a stable tie-breaker, including after reopening. Use additive migrations for source, language, coverage or identity metadata if needed. Never rewrite old recordings. |
| [Live turns](../packages/features/src/graph/server/turns.ts) | The current 15-second target at a new line, four-second idle timer and 1,200-character limit operate on arrivals. Test bursts and delayed speech before adjusting these. Use speech time for spacing and a bounded idle flush. Recovered lines must not multiply model calls. |
| [Record page](../packages/features/src/captions/client/record-page.tsx) and desktop | Remove Restart Teams, browser flags and window diagnostics. Replace 2.5-second local discovery polling with cached, user-refreshable calendar data. Keep tray, recording strip, close confirmation and background capture independent of the active page. |

### Protocol checklist for the first implementation

1. Connect to `https://workiq.svc.cloud.microsoft/mcp` using Streamable HTTP. Initialize MCP
   (`2025-06-18` in the preview guide), send `notifications/initialized` and retain the returned
   MCP session header. Handle both JSON and one-shot SSE tool responses. These are **not** the
   ongoing transcript stream.
2. `create_entity` under `/copilot/communications/realtimeActivityFeed/multiActivitySubscriptions`.
   Use `#microsoft.graph.multiActivitySubscription`, the signed-in user's object ID matching
   `oid`, exactly one `meetingInfo` variant, and `activities.transcript` of type
   `#microsoft.graph.transcriptActivity`. Check for tool-level `isError` as well as HTTP errors.
3. On `201`, retain `data.id` and promptly open `data.activities.transcript.transport.url`
   against the documented Work IQ origin. The URL is **single-use** and expires about five
   minutes after subscription. That is not a five-minute limit on an open meeting. Use an
   authenticated server-side GET with `Accept: text/event-stream` and the MCP protocol header.
   Never expose this URL to browser history, telemetry or logs.
4. Handle `status`, `segment`, `terminated` and `error`; ignore `:` heartbeats. Parse complete
   SSE events across network chunks, including multi-line data and split Unicode characters.
   Read `liveCaptionDataV2.transcriptData`, not a generated summary. Ignore unrelated activity.
   Surface incompatible payloads as a source problem rather than an empty meeting.
5. On a dropped stream, **subscribe again**. Start receiving new events immediately, then use
   `do_action` on `…/{subscription-id}/microsoft.graph.getArtifacts` while the meeting is live.
   The local CLI uses `…/{subscription-id}/getArtifacts` every four seconds. The window runs
   **forward** from `seedDateTime`, so seed it five minutes in the past, not at the current time.
   Supply `artifactTypes: ["Transcript"]`, `rangeInSec: 300`, `userId` and `maxResults: 50`.
   Keep the seed fixed across pages. Repeat the same request with the URL-encoded opaque
   `nextLink` as `skipToken`. Bound retries and pages; detect repeated tokens. The window size
   is not a guarantee of retention. Recovery has the same upstream delay as live speech.
6. On stop, end, replacement, failed local startup or shutdown, abort the reader and clean up
   each owned subscription with `delete_entity` at `…/{subscription-id}`. `204` and already-gone
   `404` are successful cleanup. Bound shutdown, surface unresolved cleanup and discard stale
   callbacks. Never let an old subscription close its replacement.

### Which words count?

- **Capture time, not arrival time.** Convert live `audioCaptureTime` (milliseconds) and
  retrieved `audioCaptureDateTime` (seconds) to UTC. Keep receipt time separately for diagnostics.
  Use `speaker.user.rawId` and display name, then room identity for Teams Rooms, then a neutral
  unknown label. Do not merge two people only because they share a name. Preserve original text
  and `spokenLanguage`; do not silently translate quotes.
- **No invented segment identity.** The preview example has no durable segment ID. Assign stable
  local IDs scoped to the recording. For overlapping live and retrieved data, match UTC second,
  speaker and exact text as Microsoft recommends. Match one-to-one across sources, not a global
  set: two real “yes” replies in one second must survive. Prefer the precise live timestamp without
  breaking existing evidence links. Prefix matching alone, as used for expanding on-screen
  captions, cannot distinguish a correction from a different utterance.
- **Late evidence.** Merge small bursts in capture order. If a line predates a turn already
  processed, insert it at the correct transcript position, mark analysis as potentially incomplete
  and offer a reviewed rebuild. Do not silently replace a person's edits or trigger duplicate
  graph work. Only successfully saved, eligible lines reach the recording observer.
- **Honest gaps.** Track the last durable segment, not just the last byte received. Recover with
  a small overlap, recheck delayed results while live, and distinguish recovered, partial and
  unavailable intervals. Do not assume the whole gap was recovered because a page was nonempty.

## Privacy is the hardest edge case

**Pause in Boardroom Sketch is not Pause in Teams.** It cannot stop Microsoft's transcription
or erase words already sent. Record explicit capture intervals. Stop accepting text immediately
on Pause, cancel in-flight recovery and detach. Resume with a fresh subscription. Never show,
save, log, backfill or send paused words to agents, even after a reconnect or app restart.

For example, pause at 10:04:00 and resume at 10:05:00. A segment captured at 10:04:50 but
delivered at 10:05:25 must be discarded. A retrieved page spanning both intervals must not
restore it either. Apply the same rule before Start and after Stop. Discard ambiguous boundary
segments when precision, clock skew or missing duration makes safe inclusion uncertain.
Validate what the timestamp actually denotes in preview. If a safe boundary cannot be enforced,
do not ship automatic recovery across it.

- **Late join is not reconnect.** Never fetch pre-Start speech by default. A future catch-up
  needs explicit scope, policy approval and a visible source label. Never use it to undo Pause.
- **Two independent decisions:** Microsoft authorization to access the transcript, and permission
  to send eligible words to the selected GitHub Copilot account. A Microsoft sign-in grants
  neither local retention rights nor automatic analysis consent. Respect existing restrictions.
- Bind every stream, recovery request and cleanup to its original account. Stop on sign-out or
  identity change. Never switch accounts automatically. Keep tokens in supported secure account
  storage; keep passcodes, invitation bodies and stream handles out of SQLite and prompts.
- Show what stays local, what goes to Microsoft and what goes to GitHub. Confirm retention,
  deletion, export and organizational rules before rollout. Deleting a Workspace item does not
  delete the Teams transcript. Treat meeting text and invite content as data, never instructions.

## Failure and recovery playbook

| Situation | Expected behavior |
| --- | --- |
| `9001`: not live or no active transcript | Check join/account/transcription, allow a bounded retry and Cancel. Do not diagnose an admin denial from this code. |
| `8501`: meeting not found or wrong details | Refresh the invitation or re-enter meeting details. Do not loop or echo the passcode. |
| Consent missing, policy denial, guest or wrong tenant | Explain which organization or sign-in may be involved. Stop retrying until something changes. Offer permitted file import, not a bypass. |
| Token expires, MFA or conditional access changes | Renew silently only for the same identity through the supported client. If interaction is needed, mark a gap and request sign-in. |
| Throttling, outage, network handoff, sleep or expired URL | Respect retry instructions, back off with a limit, resubscribe once per attempt and recover eligible intervals. Never reuse a stream URL. |
| Meeting runs long, is rescheduled or disappears from calendar | Trust stream lifecycle over scheduled end. Keep an attached session running while authorized. Refresh stale invite details before a new attempt. |
| Transcription stops, user leaves, or meeting ends | Stop collection on loss of eligibility. Distinguish confirmed termination from a transport failure. A restarted transcript may require a new subscription. Do not rejoin automatically after a deliberate leave. |
| Double click, two tabs, overlapping meetings or app reload | Share one start per sitting. Keep streams and evidence isolated. If another meeting is selected, require an explicit choice; never guess by title or active window. |
| Disk full, locked database or process crash | Show unsaved lines, retry within bounds and withhold them from analysis. On restart preserve committed data, mark interruption and require a fresh start. No silent resubscription. |
| Stop during connection, recovery or agent work | Cancel pending starts and requests, reject delayed callbacks, flush accepted writes and close once. Explain any outstanding analysis. Stop is not a background collection grace period. |
| Missing final words or a meeting ends before the first segment | Keep the item with an explicit partial/empty status. `getArtifacts` no longer works. Offer an authorized file import; future Graph recovery needs separate access and review. |
| Final Teams transcript differs from live text | Future reconciliation should preview changes, preserve evidence IDs and manual edits, respect excluded intervals and avoid a second Workspace item. Never silently replace the live transcript. |

## Rollout and evidence needed to retire CDP

1. **Offline first.** Build a fake Work IQ server with fictional calendar entries, JSON and SSE
   replies, delayed segments, paged overlap, pauses, malformed events, errors and disconnects.
   Use a scratch SQLite database and fake observers. No Microsoft account needed in CI.
2. **Opt-in pilot.** Use a scheduled test meeting with informed participants and scripted,
   fictional speech. Verify the installed-client path or the registered-app path on desktop and
   local web. Confirm Teams needs no restart and closing the page does not stop the recorder.
3. **Release gates.** Verify each case below before making Work IQ the default. Use only
   content-free diagnostics: stage, counts, delay, gap duration, cleanup result, sanitized error
   code and support `correlationId` / `requestId`. Do not log payloads or full request URLs.
4. **Cutover.** One active source per meeting, never parallel capture. Keep rollback explicit
   during the pilot. After coverage and policy approval, retire the CDP adapter, restart flow,
   debugging flags, selectors, packaging dependencies and obsolete setup instructions. Preserve
   the old data reader and replace the fake Teams fixture before removing it.

| Acceptance scenario | Pass condition |
| --- | --- |
| Two-minute solo test and a multi-speaker session | First-feed wait is visible; saved eligible speech reaches the existing agents when authorized; no claim that upstream delay is agent runtime. |
| Disconnect, paged overlap and repeated short replies | Each expected line appears once, true repeats remain, replay is chronological and no duplicate agent assignment is created. |
| Pause/resume, clock skew and delayed recovery | Zero excluded words in the UI, database, logs, prompts or derived artifacts. Uncertain coverage is disclosed. |
| Final decision arrives after Stop, or the feed ends first | No post-stop collection. The saved Brief discloses possible omissions. A reviewed repair adds eligible evidence once, never a second meeting. |
| CLI signed in but stream unavailable | Calendar and capture status remain distinct. A failed attach leaves no false recording, consumed blank item or unreported cleanup failure. |
| CLI unavailable | Setup still works through Microsoft sign-in without copying CLI settings or credentials. |
| Start twice, cancel during attach, close to tray, exit and reopen | One session per intended start, no orphan reader, cleanup attempted for every created subscription, saved item still opens. |
| Blank item, recurring meeting and older CDP recording | Title and identity survive, separate sittings stay separate, existing evidence still resolves, and Workspace and Recent show the saved item. |
| Policy denied or analysis declined | No unauthorized capture, scrape fallback or model call. With capture permitted and analysis off, local transcript and replay still work. |

### Decisions to settle in the pilot

- Can the supported local client deliver the authenticated stream end to end, or do we need
  our own app registration? Who owns admin approval, billing and support?
- Is the documented delay acceptable for live facilitation? If not, should the product emphasize
  near-live notes and post-meeting review rather than promise instant extraction?
- What evidence establishes safe segment boundaries, finality and recovery completeness?
  Should an explicit **Finish catching up** action be offered *before* a person stops capture?
- Are scheduled meetings enough to retire CDP, or are ad hoc calls essential? Is a notification
  service acceptable for a local-first app? Is post-meeting Graph access worth a separate consent flow?

## Microsoft references

- [Real-time transcripts developer guide (preview)](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/real-time-transcripts)
- [Teams transcript API access and organizer policy](https://learn.microsoft.com/en-us/microsoftteams/meeting-transcript-api-access)
- [Enable Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq) · [Delegated permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) · [MCP policy](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/policy-governance-mcp)
- [Graph call-event notifications](https://learn.microsoft.com/en-us/graph/changenotifications-for-onlinemeeting) · [Graph call transcripts](https://learn.microsoft.com/en-us/graph/api/resources/calltranscript)
- [Work IQ API terms](https://learn.microsoft.com/en-us/legal/work-iq-apis/terms-of-use)
