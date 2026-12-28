# Prototypes

How an idea from a meeting becomes a small app people can click, and what keeps that safe. The code is in
`packages/features/src/pocs`, stored by `packages/storage-sqlite/src/pocs.ts` and wired in
`apps/web/src/poc-handlers.ts`.

[Follow prototype discovery in the interactive agent guide](meeting-graph-flow.html#prototype-discovery).

```
graph changes ─▶ worth it? ─▶ settled for 45 s ─▶ brief ─▶ build ─▶ server check ─▶ opened unseen ─▶ ready
                                                             ▲            │                │
                                                             └────────── one repair ◀──────┘
```

- **Candidate selection.** With Automatic prototypes enabled and live analysis consent recorded, the app
  reviews the current graph four seconds after the last accepted live change. Older restricted meetings
  are excluded. New or changed proposals qualify. An action qualifies only if its title contains `mock`,
  `prototype`, `wireframe`, `sketch`, `demo`, `proof of concept` or `poc` (whole words, case-insensitive).
  Dropped items and ideas already linked to a prototype are excluded.
- **Assessment.** One Assess idea call receives the candidates together. For each, it gets the title,
  status and up to the first 14 caption lines from the combined windows around its quotes (three lines
  before through fourteen after). It also gets existing prototype titles and IDs. The server remembers
  the item revision it assessed in memory; more captions alone do not change that revision.
- **Result.** A concrete interaction with enough detail and either a request to see it or follow-up from
  others can earn `strong`. A thinner screen idea earns `possible` and can be built manually. `no` stays
  out of the suggestions list. A `strong` or `possible` match to an existing prototype links the idea
  there instead and marks it as changed.
- **Queue.** Every 15 seconds the app checks for strong ideas unchanged for at least 45 seconds.
  Successful Wrap up or a completed saved build triggers assessment and skips the wait. At most three
  prototypes per meeting are built automatically, including those from visual notes.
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

After photo analysis, **Automatic prototypes** can build one draft per visual note in its
linked meeting or thought. A concrete interaction takes priority over a named screen such as a
dashboard. The code model gets the selected Post-it text as a brief, not the image or meeting
transcript. The version links back to the Post-it. Find it in the session's **Prototypes** panel.

This uses the same three-per-session allowance as automatic meeting prototypes. Private,
ambiguous and duplicate sources are skipped. Opening an old note does not start a build.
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

`PREFERRED_FOR_CODE` in `packages/agents/src/build-demo/agent.ts`, best first. In testing, a page took 39 to 116 seconds to
write; `gpt-6-sol` was very good at about 50.
