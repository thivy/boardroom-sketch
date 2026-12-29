import { useMemo } from "react";
import type { PocIdea } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Input } from "@app/ui/components/input";
import { Panel } from "@app/ui/components/panel";
import { Textarea } from "@app/ui/components/textarea";
import { PrototypeIcon } from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { notePath } from "@app/features/pocs/note-idea";
import { useBuildPoc, usePocActions, type PocView } from "@app/features/pocs/client/use-pocs";

type Draft = { title: string; notes: string; revision: string };

export function IdeaCard({
  idea,
  occurrenceId,
  related,
  showPrototype,
}: {
  idea: PocIdea;
  occurrenceId: number;
  related?: PocIdea;
  showPrototype: (id: number) => void;
}) {
  const local = useMemo(
    () =>
      createStore<{ draft?: Draft; quotes: boolean; dismissing: boolean }>({
        draft: undefined,
        quotes: false,
        dismissing: false,
      }),
    [],
  );
  const draft = local.useStore((s) => s.draft);
  const quotes = local.useStore((s) => s.quotes);
  const dismissing = local.useStore((s) => s.dismissing);
  const { edit } = usePocActions();
  const build = useBuildPoc((poc) => showPrototype(poc.id));
  const { title, notes, requirements, open, conflicts } = idea.snapshot;
  const source = { occurrenceId, rootId: idea.rootId, revision: idea.revision };
  const busy = edit.isPending || build.pending;
  const error = edit.error ?? build.error;
  const extra = requirements.filter((text) => text !== title);
  return (
    <Panel
      render={<article aria-label={title} />}
      className="grid min-w-0 gap-3 p-4 text-[13px] wrap-anywhere"
    >
      <div>
        <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
        <p className="mt-1 text-muted-foreground">{idea.why}</p>
      </div>
      {extra.length > 0 && (
        <ul className="grid list-disc gap-1 pl-4">
          {extra.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      {notes && !draft && (
        <p className="whitespace-pre-wrap">
          <b>Your notes</b>
          <br />
          {notes}
        </p>
      )}
      {open.map((q) => (
        <p key={q}>
          <b>Still open:</b> {q}
        </p>
      ))}
      {conflicts.map((c) => (
        <p key={c} className="text-red-pencil">
          <b>Needs clarification:</b> {c}
        </p>
      ))}
      {idea.note && (
        <a
          className="underline underline-offset-4"
          href={notePath(idea.note.noteId, idea.note.pinId)}
        >
          View source Post-it
        </a>
      )}
      {idea.quotes.length > 0 && (
        <div>
          <Button
            size="xs"
            variant="link"
            className="px-0"
            aria-expanded={quotes}
            onClick={() => local.set({ quotes: !quotes })}
          >
            {quotes ? "Hide" : "Show"} evidence · {idea.quotes.length}
          </Button>
          {quotes &&
            idea.quotes.map((q) => (
              <blockquote
                key={`${q.sessionId}:${q.captionId}:${q.quote}`}
                className="mt-2 border-l-2 pl-3 text-muted-foreground"
              >
                “{q.quote}” <span className="font-medium">{q.speaker}</span>
              </blockquote>
            ))}
        </div>
      )}
      {draft ? (
        <div className="grid gap-2">
          <Input
            aria-label="Idea title"
            maxLength={300}
            value={draft.title}
            onValueChange={(title) => local.set({ draft: { ...draft, title } })}
          />
          <Textarea
            aria-label="Idea notes"
            placeholder="Describe the interaction or clarify an open question…"
            rows={4}
            maxLength={2000}
            value={draft.notes}
            onValueChange={(notes) => local.set({ draft: { ...draft, notes } })}
          />
          {draft.revision !== idea.revision && (
            <div role="alert">
              The idea changed. Check the latest details before saving.
              {notes && <p>Saved notes: {notes}</p>}
              <Button
                variant="link"
                size="xs"
                onClick={() => local.set({ draft: { ...draft, revision: idea.revision } })}
              >
                Keep my draft
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy || !draft.title.trim() || draft.revision !== idea.revision}
              onClick={() =>
                edit.mutate(
                  {
                    ...source,
                    action: "editIdea",
                    ...draft,
                  },
                  { onSuccess: local.reset },
                )
              }
            >
              Save idea
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                edit.reset();
                local.reset();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : dismissing ? (
        <div className="grid gap-2">
          <p>Dismiss this idea? Its original sources will stay.</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => edit.mutate({ ...source, action: "dismissIdea" })}
            >
              Dismiss idea
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={local.reset}>
              Keep
            </Button>
          </div>
        </div>
      ) : (
        <>
          {related && !idea.pocId && (
            <div className="grid justify-items-start gap-1">
              <p>
                Possibly related to <b>{related.snapshot.title}</b>
              </p>
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  edit.mutate({ ...source, action: "linkIdea", target: related.rootId })
                }
              >
                Add to that idea
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1">
            {idea.pocId ? (
              <Button size="sm" variant="outline" onClick={() => showPrototype(idea.pocId!)}>
                {idea.changes.length ? "Review changes" : "View prototype"}
              </Button>
            ) : (
              <Button size="sm" disabled={busy} onClick={() => build.start(source)}>
                <PrototypeIcon /> Build prototype
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => local.set({ draft: { title, notes, revision: idea.revision } })}
            >
              Edit
            </Button>
            {!idea.pocId && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => local.set({ dismissing: true })}
              >
                Dismiss
              </Button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error.message}
        </p>
      )}
    </Panel>
  );
}

export function ReviewChanges({
  idea,
  poc,
  defaultOpen = false,
}: {
  idea: PocIdea;
  poc: PocView;
  defaultOpen?: boolean;
}) {
  const review = useMemo(() => createStore({ open: defaultOpen }), [defaultOpen]);
  const open = review.useStore((s) => s.open);
  const { act } = usePocActions();
  if (!idea.changes.length) return null;
  return (
    <div className="grid min-w-0 justify-items-start gap-2 text-[13px] wrap-anywhere">
      <Button
        size="xs"
        variant="outline"
        aria-expanded={open}
        onClick={() => review.set({ open: !open })}
      >
        {open ? "Hide changes" : "Review changes"} · {idea.changes.length}
      </Button>
      {open && (
        <>
          <ul className="grid gap-1">
            {idea.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
          {poc.state === "ready" ? (
            <Button
              size="sm"
              disabled={act.isPending}
              onClick={() => act.mutate({ id: poc.id, action: "update", revision: idea.revision })}
            >
              Build v{(poc.versions[0]?.version ?? 0) + 1}
            </Button>
          ) : (
            <p>The current build won’t include these changes.</p>
          )}
          {act.error && (
            <p role="alert" className="text-destructive">
              {act.error.message}
            </p>
          )}
        </>
      )}
    </div>
  );
}
