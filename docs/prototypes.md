# Prototypes

How an idea from a meeting becomes a small app people can click, and what keeps that safe. The code is in
`packages/features/src/pocs`, stored by `packages/storage-sqlite/src/pocs.ts` and wired in
`apps/web/src/poc-handlers.ts`.

[Follow prototype discovery in the interactive agent guide](meeting-graph-flow.html#prototype-discovery).

```
discussion → assess → Ideas → Build prototype → frozen input → brief → build → check → test → ready
                       ↑                                                                     │
                       └── more context → Review changes → Build next version ←───────────────┘
```

- **Candidate selection.** With Automatic idea capture enabled and live analysis consent recorded, the app
  groups updates for half a second before reviewing the current graph. Older restricted meetings
  are excluded. New or changed proposals qualify. An action qualifies directly if its title contains `mock`,
  `prototype`, `wireframe`, `sketch`, `demo`, `proof of concept` or `poc` (whole words, case-insensitive).
  Dropped items and ideas already linked to a prototype are excluded.
- **Decision screening.** The default or explicitly selected Assess idea decision model can recognise
  an interactive screen or feature from other action titles. Selecting a chat model skips this screen.
  Questions are batched up to the model's limit. A probability of at least 0.8 admits the action to
  assessment, never directly to a build. If unavailable, the original candidate rules still apply.
  Screening spends from the same prototype allowance, reserving a call for assessment.
- **Assessment.** One Assess idea call receives the candidates together. For each, it gets the title,
  status and up to the first 14 caption lines from the combined windows around its quotes (three lines
  before through fourteen after). It also gets local labels and descriptions of captured ideas from
  this meeting or thought, including ones that already have a prototype.
- **Result.** A concrete interaction with enough detail and either a request to see it or follow-up from
  others can earn `strong`. A thinner screen idea earns `possible`. Both appear in **Ideas**; neither
  authorises a build. `no` stays out of the list. Refinements of the same interaction add evidence and
  requirements to the card. Conflicts are called out separately. Related interactions stay separate
  unless somebody chooses **Add to that idea**.
- **Ideas.** Inspect quotes, open questions and conflicts. **Edit** saves a title and notes separately
  from the graph; **Dismiss** hides an unbuilt idea without removing its sources. Neither sends a build.
- **Prototypes.** **Build prototype** freezes the reviewed requirements and evidence before queueing.
  A stale approval is rejected. Later details are compared with the queued or working version and
  appear under **Review changes**. Only **Build v2** (or the next available version) revises the
  working page. A failed revision leaves the previous version available and the changes pending.
- **View build.** Open the card while it is queued or building. The right panel shows the brief as
  soon as it is available, without waiting for code generation or making another model call.
  Until a version passes its checks, the viewer shows progress rather than untested HTML.
  During a revision, the previous working preview remains available beside the new brief.
- **Built one at a time,** with its own limit of 60 model calls a meeting, so it never slows down a recording or
  uses up the graph's share.
- **One approved account per job.** The queue keeps the account identity, not its token. Before each brief,
  build or repair, the workshop verifies the selection again. A different or unavailable account stops the
  job and leaves any working version in place. A manual retry checks the selected account afresh.
- **Checked twice.** The server refuses a page that is cut short, uses an address that is not approved or something
  that cannot work in the locked frame. Then the app opens it in a frame nobody sees, has it press its own buttons
  and listens for errors. Only a page that passes is announced. That needs the window to be in sight; until then it
  waits.
- **A change is a new version.** The one on screen stays until the new one works, and earlier ones can be reopened.
- **The meeting becomes the prompt.** While a prototype is presented from a meeting that is being recorded, only the
  lines said since are read for requests. They collect in a list, and nothing is built until somebody chooses.

## From a visual note

After photo analysis, **Automatic idea capture** can collect one idea per visual note in its
linked meeting or thought. A concrete interaction takes priority over a named screen such as a
dashboard. When you request a build, the code model gets the Post-it and your edits as a brief,
not the image or meeting transcript. The version links back to the Post-it.

Private, ambiguous and duplicate sources are skipped. Opening an old note does not start a build.
The usual locked-frame tests and version history apply.

## Safety

A prototype is code a model wrote from what people said, so it is treated as untrusted.

- It runs in an `iframe` with `sandbox="allow-scripts"` and without `allow-same-origin`, so it cannot reach this app,
  its API or its data. The same rule is sent as a header, for anyone who opens the address directly.
- Its policy (`policy.ts`) blocks every connection. Scripts, styles and fonts load only from approved, fixed
  versions; images only from inside the file. A downloaded copy carries the same policy.
- The app's own pages send `frame-src 'self'`, so a prototype cannot be led somewhere else.
- It holds no names and no quotes, only reference numbers (`data-ref`). **Who asked for this?** looks the words up
  when somebody points, rather than storing a copy in the prototype.
- The page and the app talk through `postMessage`, and the app only listens to the frame it opened. **Restart** and
  **Close** belong to the app, so they work when the prototype does not.

## Models

See [Agent models](workspace-agent-models.md) for action screening, assessment and generation.
