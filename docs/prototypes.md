# Prototypes

How an idea from a meeting becomes a small app people can click, and what keeps that safe. The code is in
`packages/features/src/pocs`, stored by `packages/storage-sqlite/src/pocs.ts` and wired in
`apps/web/src/poc-handlers.ts`.

```
graph changes ─▶ worth it? ─▶ settled for 45 s ─▶ brief ─▶ build ─▶ server check ─▶ opened unseen ─▶ ready
                                                             ▲            │                │
                                                             └────────── one repair ◀──────┘
```

- **Worth it?** A small call judges new and changed proposals, and actions such as "let's mock that up", from the
  conversation around them. `strong` ones are built by themselves, up to three a meeting. `possible` ones get a
  button. Automatic building needs the live graph's consent and the automatic building setting.
  Items restricted in earlier versions remain excluded.
- **The same idea again** becomes part of the prototype there is, which then says the idea has moved on.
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

A prototype can also start from one or more pins without creating a meeting. A version stores
references to pins and discussions, not a copy of the photos. The author reviews the audience,
goal and constraints before building. Copilot receives the brief, relative positions and flow,
and the existing demo for a revision. Remove names and quotes from the brief before sending.
The same checks and version history apply. Missing evidence is marked unavailable.

**Compare with sketch** places a ready version beside the source. Select a pin and test the
corresponding control. The app can point out a possible mismatch, but a person verifies behaviour,
accepts a difference, proposes a revision or sends the pin to review.

**Auto-build from visual notes** is separate from automatic meeting prototypes. Turning it on
allows Copilot to use text from future notes with one clear interaction. At most one automatic
draft is claimed per import. Linked, confidential, ambiguous and duplicate ideas are skipped.
Revisions always require an explicit request.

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
