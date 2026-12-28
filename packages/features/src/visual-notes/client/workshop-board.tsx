"use client";

import type { BoardCard } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Field, FieldLabel } from "@app/ui/components/field";
import { Input } from "@app/ui/components/input";
import { Textarea } from "@app/ui/components/textarea";
import { GitBranchIcon, ImageIcon, PlusIcon, RouteIcon } from "@app/ui/components/icons";
import type { WorkshopProps } from "@app/features/visual-notes/client/workshop";
import { Inspector, Picker } from "@app/features/visual-notes/client/workshop-layout";
import { addCard, copyBoard, originalPin } from "@app/features/visual-notes/client/workshop-model";
import { Scene } from "@app/features/visual-notes/client/workshop-scene";
import {
  persist,
  updateWorkshop,
  useWorkshop,
} from "@app/features/visual-notes/client/workshop-store";

function Addition({ note, photo, save, from }: WorkshopProps & { from?: BoardCard }) {
  const addition = useWorkshop((s) => s.addition);
  const busy = useWorkshop((s) => !!s.pending);
  function add(branch?: BoardCard) {
    if (!addition.trim()) return;
    const cards = addCard(note.cards, photo.id, addition.trim(), branch);
    return persist(save, { cards }, { selected: cards.at(-1)!.id, addition: "" });
  }
  return (
    <div className="space-y-2">
      <Field>
        <FieldLabel>New card</FieldLabel>
        <Input
          disabled={busy}
          placeholder="Write a new idea…"
          value={addition}
          maxLength={8000}
          onValueChange={(value) => updateWorkshop({ addition: value })}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || !addition.trim()} onClick={() => add()}>
          <PlusIcon />
          Add card
        </Button>
        {from ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !addition.trim()}
            onClick={() => add(from)}
          >
            <GitBranchIcon />
            Add branch
          </Button>
        ) : null}
      </div>
      {from ? (
        <p className="text-xs text-muted-foreground">
          Add a branch to draw an arrow from the selected card to the new one.
        </p>
      ) : null}
    </div>
  );
}

export function WorkingBoard(props: WorkshopProps) {
  const { note, photo, pin, save, select, close } = props;
  const selected = useWorkshop((s) => s.selected);
  const draft = useWorkshop((s) => s.draft);
  const busy = useWorkshop((s) => !!s.pending);
  const path = useWorkshop((s) => s.path);
  const cards = note.cards.filter((c) => c.photoId === photo.id);
  const pins = note.pins.filter((p) => p.photoId === photo.id && (!photo.detection || p.paper));
  const focus =
    cards.find((c) => c.id === selected) ?? cards.find((c) => c.pinId === pin?.id) ?? cards[0];
  if (!focus)
    return (
      <>
        <Scene photo={photo} steps={pins} path={pin ? [pin.id] : []} />
        <Inspector title="Keep working on this wall">
          {pins.length ? (
            <>
              <p>
                Copy this photo’s {pins.length} notes and their arrows. Moving or rewriting a card
                won’t change the original layout.
              </p>
              <Button
                disabled={busy}
                onClick={() => {
                  const copy = copyBoard(pins);
                  const anchor =
                    copy.find((c) => c.pinId === selected) ?? copy.find((c) => c.pinId === pin?.id);
                  return persist(
                    save,
                    { cards: [...note.cards, ...copy] },
                    { selected: anchor?.id ?? copy[0].id },
                  );
                }}
              >
                Continue on a board
              </Button>
            </>
          ) : (
            <>
              <p>
                {photo.detection === "none"
                  ? "No Post-it notes found."
                  : "Detect or mark the Post-its in this photo first."}
              </p>
              <Button onClick={close}>Return to photo</Button>
            </>
          )}
        </Inspector>
      </>
    );
  const source = originalPin(note, focus);
  const text = draft?.id === focus.id ? draft.text : focus.text;
  const update = (card: BoardCard, done?: Parameters<typeof persist>[2]) =>
    persist(
      save,
      {
        cards: note.cards.map((c) => (c.id === card.id ? card : c)),
      },
      done,
    );
  const start = cards.find((c) => c.id === path[0] || c.pinId === path[0]) ?? focus;
  return (
    <>
      <Scene
        photo={photo}
        steps={cards}
        path={[focus.id]}
        move={(card) => void update(card, { drag: null, selected: card.id })}
      />
      <Inspector title="Working board">
        <p className="text-xs leading-5 text-muted-foreground">
          Drag a card or use the arrow keys to move it. Dashed cards are additions, not notes from
          the room.
        </p>
        <Picker
          label="Selected card"
          value={focus.id}
          choose={(selected) => updateWorkshop({ selected })}
          items={cards.map((c, i) => ({ value: c.id, label: `${i + 1} · ${c.text}` }))}
        />
        <div className="space-y-2">
          <Field>
            <FieldLabel>Card text</FieldLabel>
            <Textarea
              rows={2}
              maxLength={8000}
              value={text}
              disabled={busy}
              onValueChange={(value) => updateWorkshop({ draft: { id: focus.id, text: value } })}
            />
          </Field>
          <div className="flex flex-wrap gap-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !text.trim() || text.trim() === focus.text}
              onClick={() => update({ ...focus, text: text.trim() }, { draft: null })}
            >
              Save text
            </Button>
            {source ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  select(source.id);
                  close();
                }}
              >
                <ImageIcon />
                Open original Post-it
              </Button>
            ) : null}
          </div>
        </div>
        <Addition {...props} from={focus} />
        {cards.length > 1 ? (
          <div className="space-y-1 border-t pt-3">
            <h3 className="section-label">Arrows from this card</h3>
            {cards.map((dest, index) => {
              if (dest.id === focus.id) return null;
              const linked = focus.next.includes(dest.id);
              return (
                <Button
                  key={dest.id}
                  className="flex h-auto w-full justify-between gap-2 px-2 py-1.5 text-left"
                  size="auto"
                  variant={linked ? "secondary" : "ghost"}
                  aria-pressed={linked}
                  disabled={busy}
                  aria-label={`${linked ? "Remove" : "Draw"} arrow to ${index + 1}: ${dest.text}`}
                  onClick={() =>
                    update({
                      ...focus,
                      next: linked
                        ? focus.next.filter((id) => id !== dest.id)
                        : [...focus.next, dest.id],
                    })
                  }
                >
                  <span className="truncate">
                    {index + 1} · {dest.text}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {linked ? "Disconnect" : "Connect"}
                  </span>
                </Button>
              );
            })}
          </div>
        ) : null}
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            updateWorkshop({
              mode: "rehearse",
              working: true,
              path: [start.id],
              question: null,
              status: "",
            })
          }
        >
          <RouteIcon />
          Rehearse this board
        </Button>
      </Inspector>
    </>
  );
}
