# Meeting graph and recording

## Recording

Recording runs on the server (`packages/features/src/captions/server/recorder.ts`), independent of any browser. The page only follows it, over a stream that starts with everything saved so far. After it saves each caption, the recorder calls the `RecordingObserver` port.

- Lines already on screen when a recording starts or resumes are ignored. After a lost connection they are kept, and the ones already saved are dropped.
- What is missing is a gap with a reason (`paused`, `captions_off`, `lost`, `asleep`). A line that could not be saved is shown as unsaved and tried again.
- Thinking aloud is a second `CaptionSource` (`thought-source.ts`). Typed lines and final dictation results go through `sayThought` with the active session id. Interim speech stays in the client. Only the open page owns the microphone; pausing or leaving it discards pending recognition.

A Teams meeting id names a **series**. One sitting is an **occurrence**, which can hold several recordings; the graph, chat and prototypes belong to it. APIs take `occurrence`.

## The graph rules

The graph's vocabulary and rules live in `packages/contracts/src/graph-vocabulary.ts` and are described in `docs/graph-model.md`. Change the rules there, never in an adapter. `outcomeOf`, `isInInk` and `isInPencil` are there too; never decide in a component what counts as agreed.

## The pipeline

The pipeline is the `graph` feature's server. See `docs/graph-pipeline.md`.

- It follows recordings through the `RecordingObserver` port, once a person has agreed that meeting words go to Copilot. It asks `enabled()` on every caption, and the feature answers from memory.
- `createGraphBuilder` reads a saved occurrence on demand, into a new version.
- A model only ever proposes changes. Plain code checks quotes and statuses, and the store enforces the graph's rules. What a person changed is never overwritten.
- When the graph changes it tells `IdeaObserver`s: the series keeper and the prototypes. The app connects them in `apps/web/src/graph-handlers.ts`.

## Prototypes

The `pocs` feature. See `docs/prototypes.md`. A prototype is untrusted code: keep it in the locked frame, keep names out of it, and widen `policy.ts` only for a library with a fixed version.

## The drawing

`FlowView` (`graph/client/flow-view.tsx`) works out what is loose, what is understood and what a replay shows, and hands it to `FlowDrawing`. Loose pencil comes from captions; everything else from the graph.

- Pencil is `font-pencil` and the speaker's colour; ink is `font-ink` and `text-ink`; red means people disagree. Colour never carries the meaning alone.
- Save the drama for the first stroke, a decision turning to ink and a prototype coming to life.
- Never score people, total their talking or read their mood.
