"use client";

import { Button } from "@app/ui/components/button";
import { Field, FieldLabel } from "@app/ui/components/field";
import { Input } from "@app/ui/components/input";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { Textarea } from "@app/ui/components/textarea";
import {
  ArrowRightIcon,
  CornerDownLeftIcon,
  GitBranchIcon,
  RotateCcwIcon,
} from "@app/ui/components/icons";
import type { WorkshopProps } from "@app/features/visual-notes/client/workshop";
import { Inspector, Picker } from "@app/features/visual-notes/client/workshop-layout";
import {
  originalPin,
  pinQuestion,
  type Step,
} from "@app/features/visual-notes/client/workshop-model";
import { Scene } from "@app/features/visual-notes/client/workshop-scene";
import {
  chooseStep,
  persist,
  updateWorkshop,
  useWorkshop,
} from "@app/features/visual-notes/client/workshop-store";

export function Rehearse({ note, photo, pin, save, close }: WorkshopProps) {
  const working = useWorkshop((s) => s.working);
  const path = useWorkshop((s) => s.path);
  const scenario = useWorkshop((s) => s.scenario);
  const question = useWorkshop((s) => s.question);
  const busy = useWorkshop((s) => !!s.pending);
  const cards = note.cards.filter((c) => c.photoId === photo.id);
  const pins = note.pins.filter((p) => p.photoId === photo.id);
  const board = working && cards.length > 0;
  const steps: Step[] = board ? cards : pins;
  const ids = new Map(steps.map((step) => [step.id, step]));
  const incoming = new Set(steps.flatMap((s) => s.next));
  const start =
    ids.get(path[0]) ??
    steps.find((s) => ("pinId" in s ? s.pinId === pin?.id : s.id === pin?.id)) ??
    steps.find((s) => s.next.length && !incoming.has(s.id)) ??
    steps[0];
  if (!start)
    return (
      <>
        <Scene photo={photo} steps={steps} path={[]} />
        <Inspector title="Rehearse a process">
          <p>Pin the steps on your photo and link them with arrows first.</p>
          <Button onClick={close}>Return to notes</Button>
          {cards.length ? (
            <Button variant="outline" onClick={() => updateWorkshop({ working: true, path: [] })}>
              Use working board
            </Button>
          ) : null}
        </Inspector>
      </>
    );
  const route = [start];
  for (const id of path.slice(1)) {
    const next = ids.get(id);
    if (!next || !route.at(-1)!.next.includes(id)) break;
    route.push(next);
  }
  const current = route.at(-1)!;
  const options = current.next.flatMap((id) => ids.get(id) ?? []);
  const branch = originalPin(note, current);
  const boardStep = board ? current : cards.find((c) => c.pinId === current.id);
  return (
    <>
      <Scene photo={photo} steps={steps} path={route.map((step) => step.id)} />
      <Inspector title="Rehearse a process">
        {cards.length > 0 ? (
          <SegmentedControl
            className="shrink-0 self-start"
            aria-label="Rehearsal source"
            value={board ? "board" : "photo"}
            onValueChange={(value) => {
              const working = value === "board";
              const id = working
                ? cards.find((c) => c.pinId === start.id)?.id
                : originalPin(note, start)?.id;
              updateWorkshop({ working, path: id ? [id] : [], question: null, status: "" });
            }}
          >
            <SegmentedControlItem value="photo">Photo</SegmentedControlItem>
            <SegmentedControlItem value="board">Working board</SegmentedControlItem>
          </SegmentedControl>
        ) : null}
        <Field>
          <FieldLabel>Scenario</FieldLabel>
          <Textarea
            rows={2}
            value={scenario}
            placeholder="What if the customer has no receipt?"
            maxLength={8000}
            onValueChange={(scenario) => updateWorkshop({ scenario })}
          />
        </Field>
        <Picker
          label="Starting step"
          items={steps.map((step, i) => ({ value: step.id, label: `${i + 1} · ${step.text}` }))}
          value={start.id}
          choose={chooseStep}
        />
        <div className="space-y-2 rounded-panel bg-well p-3" aria-live="polite">
          <div className="section-label">
            Step {route.length} · {board ? "Working board" : "Original photo"}
          </div>
          {route.length > 1 ? (
            <p className="text-xs text-muted-foreground">
              {route
                .slice(0, -1)
                .map((step) => step.text)
                .join(" → ")}{" "}
              →
            </p>
          ) : null}
          <p className="font-semibold">{current.text}</p>
          <div className="flex gap-2">
            <Button
              size="xs"
              variant="secondary"
              disabled={route.length === 1}
              onClick={() =>
                updateWorkshop({
                  path: route.slice(0, -1).map((s) => s.id),
                  question: null,
                  status: "",
                })
              }
            >
              <CornerDownLeftIcon />
              Step back
            </Button>
            <Button size="xs" variant="ghost" onClick={() => chooseStep(start.id)}>
              <RotateCcwIcon />
              Replay
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {options.length
              ? "Follow an arrow only if it fits the scenario."
              : "No outgoing arrow. Does the scenario end here?"}
          </p>
          {options.map((step) => (
            <Button
              key={step.id}
              size="auto"
              className="w-full justify-start gap-2 px-3 py-2 text-left whitespace-normal"
              variant="secondary"
              onClick={() =>
                updateWorkshop({
                  path: [...route.map((s) => s.id), step.id],
                  question: null,
                  status: "",
                })
              }
            >
              <ArrowRightIcon />
              {step.text}
            </Button>
          ))}
        </div>
        {branch && question === null ? (
          <Button variant="outline" onClick={() => updateWorkshop({ question: scenario.trim() })}>
            No matching branch
          </Button>
        ) : null}
        {branch && question !== null ? (
          <div className="space-y-2">
            <Field>
              <FieldLabel>Question at this branch</FieldLabel>
              <Input
                maxLength={8000}
                value={question}
                disabled={busy}
                placeholder="How do we handle a missing receipt?"
                onValueChange={(question) => updateWorkshop({ question })}
              />
            </Field>
            <Button
              disabled={!question.trim() || busy}
              onClick={() =>
                persist(save, pinQuestion(note, branch, question), {
                  question: null,
                  status: "Question pinned.",
                })
              }
            >
              Pin question
            </Button>
          </div>
        ) : null}
        {!branch ? (
          <p className="text-xs text-muted-foreground">
            This step has no original pin. Go back to an imported step to pin a question on the
            photo.
          </p>
        ) : null}
        {boardStep || !cards.length ? (
          <Button
            variant="outline"
            onClick={() =>
              updateWorkshop({
                mode: "board",
                selected: boardStep?.id ?? current.id,
                path: route.map((s) => s.id),
                status: "",
              })
            }
          >
            <GitBranchIcon />
            Sketch a proposed path
          </Button>
        ) : null}
      </Inspector>
    </>
  );
}
