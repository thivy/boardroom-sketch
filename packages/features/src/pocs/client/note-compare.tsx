import type { NotePin, Poc, PocVersion } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { createStore } from "../../shared/client/create-store";
import { sameTarget, sources, type Comparison } from "../note-idea";
import { EvidenceLink } from "./note-evidence";
import type { Inspector } from "./note-prototypes";
import { readyVersions, useNotePocs } from "./use-pocs";
import { hearFrame, tellFrame } from "./viewer-store";

type Props = Inspector & {
  pocs: Poc[];
  checks: Comparison[];
  versionId?: number;
  choose: (id: number) => void;
  revise: (pin: NotePin, poc: Poc, request: string) => void;
};

const labels = {
  works: "Verified working",
  missing: "May be missing",
  accepted: "Difference accepted",
  review: "On the review agenda",
};

export function CompareNote(props: Props) {
  if (!props.note.pins.length) return <p>The source pins are no longer available.</p>;
  const versions = props.pocs.flatMap((poc) =>
    readyVersions(poc).map((v) => ({
      value: String(v.id),
      label: `${poc.title} · #${poc.id} v${v.version}`,
      version: v,
      poc,
    })),
  );
  const selected = versions.find((item) => item.version.id === props.versionId) ?? versions[0];
  if (!selected) return <p>No working version to compare.</p>;
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <Select
        items={versions}
        value={selected.value}
        onValueChange={(v) => props.choose(Number(v))}
      >
        <SelectTrigger aria-label="Prototype version" />
        <SelectContent>
          {versions.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <SideBySide {...props} key={selected.value} version={selected.version} poc={selected.poc} />
    </div>
  );
}

function SideBySide({
  note,
  pin,
  version,
  poc,
  checks,
  save,
  revise,
}: Props & { version: PocVersion; poc: Poc }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const state = useMemo(
    () =>
      createStore({
        pinId: undefined as string | undefined,
        found: undefined as boolean | undefined,
        signIn: false,
        discussion: "",
        run: 0,
      }),
    [],
  );
  const chosen = state.useStore((s) => s.pinId);
  const found = state.useStore((s) => s.found);
  const signIn = state.useStore((s) => s.signIn);
  const run = state.useStore((s) => s.run);
  const discussion = state.useStore((s) => s.discussion);
  const active = note.pins.find((p) => p.id === chosen) ?? pin ?? note.pins[0];
  const photo = note.photos.find((item) => item.id === active.photoId);
  const refOf = (p: NotePin) =>
    version.pins.find((item) => item.noteId === note.id && item.pinId === p.id)?.ref ?? "p0";
  const locate = (p: NotePin) => {
    state.set({ pinId: p.id, found: undefined, signIn: false, discussion: "" });
    tellFrame(frame.current ?? undefined, "locate", { ref: refOf(p) });
  };
  const verdict = (p: NotePin) =>
    checks.find((c) => c.pinId === p.id && c.versionId === version.id);
  const result = verdict(active);
  const links = sources(note, active.id).flatMap((target) =>
    "occurrenceId" in target && target.captionId ? [target] : [],
  );
  const evidence = links.find((item) => result?.discussion && sameTarget(item, result.discussion));
  const guest = /\bguest\b/i.test(`${active.text} ${version.brief?.does.join(" ")}`);
  const { submit } = useNotePocs(note);
  const record = useMutation({
    mutationFn: async (status: Comparison["verdict"]) => {
      await submit.mutateAsync({
        action: "compare",
        pinId: active.id,
        pocId: poc.id,
        versionId: version.id,
        verdict: status,
        discussion:
          status === "accepted"
            ? links.find((item) => JSON.stringify(item) === discussion)
            : undefined,
      });
      if (status === "review" && !note.agenda.includes(active.id))
        await save({ agenda: [...note.agenda, active.id] });
    },
  });
  const request =
    signIn && guest
      ? "Continue as guest must go straight to checkout without requiring sign-in."
      : `Change ${active.text} to `;
  return (
    <>
      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        <div className="grid h-[48vh] min-w-0 content-start gap-2 overflow-auto rounded-xl border p-2">
          {photo && (
            <div className="relative">
              <img
                src={`/api/visual-notes/image?id=${encodeURIComponent(photo.id)}`}
                alt={photo.caption || "Original sketch"}
                className="w-full"
              />
              {note.pins
                .filter((p) => p.photoId === photo.id)
                .map((p) => (
                  <Button
                    variant="bare"
                    size="auto"
                    key={p.id}
                    aria-label={`Highlight ${p.text}`}
                    aria-pressed={active.id === p.id}
                    className="absolute rounded-sm border-2 border-white bg-highlight/10 ring-1 ring-ink aria-pressed:bg-highlight/30 aria-pressed:ring-4 aria-pressed:ring-highlight"
                    style={{
                      left: `${100 * p.x}%`,
                      top: `${100 * p.y}%`,
                      width: `${100 * p.w}%`,
                      height: `${100 * p.h}%`,
                    }}
                    onClick={() => locate(p)}
                  />
                ))}
            </div>
          )}
          {note.pins.map((p) => {
            const check = verdict(p);
            return (
              <Button
                key={p.id}
                size="auto"
                variant={active.id === p.id ? "secondary" : "ghost"}
                className="justify-start p-2 text-left whitespace-normal wrap-anywhere"
                onClick={() => locate(p)}
              >
                {p.text} · {check ? labels[check.verdict] : "Not checked"}
              </Button>
            );
          })}
        </div>
        <iframe
          key={run}
          title={`Try ${poc.title} version ${version.version}`}
          className="h-[48vh] w-full rounded-xl border bg-white"
          sandbox="allow-scripts"
          src={`/api/pocs/view?version=${version.id}`}
          onLoad={() => locate(active)}
          ref={(element) => {
            frame.current = element;
            if (!element) return;
            return hearFrame(element, (message) => {
              if (message.ref !== refOf(active)) return;
              if (message.kind === "located") state.set({ found: message.found === true });
              if (
                message.kind === "tried" &&
                message.signIn === true &&
                (guest || message.guest === true)
              )
                state.set({ signIn: true });
            });
          }}
        />
      </div>
      <div role="status" className="grid gap-1">
        <p className="font-semibold">
          {active.text} · {result ? labels[result.verdict] : "Not verified"}
        </p>
        {signIn ? (
          <p className="text-red-pencil">
            Possible mismatch: sign-in appeared on the guest path. Can a guest continue without it?
          </p>
        ) : (
          <p>
            {found === false
              ? "No linked control visible. It may be missing or on a later screen."
              : found
                ? "Counterpart highlighted."
                : "Select a control on the sketch."}{" "}
            Try the interaction before marking it working.
          </p>
        )}
        {result?.verdict === "accepted" &&
          (evidence ? (
            <EvidenceLink target={evidence} />
          ) : (
            <p>Why was this different? Link the discussion or ask at review.</p>
          ))}
      </div>
      {links.length > 0 && (
        <Select
          value={discussion}
          items={[
            { value: "", label: "No explanation linked" },
            ...links.map((link) => ({
              value: JSON.stringify(link),
              label: `Discussion ${link.occurrenceId} · ${link.sessionId}:${link.captionId}`,
            })),
          ]}
          onValueChange={(v) => state.set({ discussion: v ?? "" })}
        >
          <SelectTrigger aria-label="Discussion explaining the difference" />
          <SelectContent>
            <SelectItem value="">No explanation linked</SelectItem>
            {links.map((link) => (
              <SelectItem value={JSON.stringify(link)} key={JSON.stringify(link)}>
                Discussion {link.occurrenceId} · {link.sessionId}:{link.captionId}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={record.isPending}
          data-agent-confirm="Confirm the interaction was personally verified"
          onClick={() => record.mutate("works")}
        >
          I tried it · works
        </Button>
        <Button
          variant="outline"
          disabled={record.isPending}
          onClick={() => record.mutate("missing")}
        >
          May be missing
        </Button>
        <Button
          variant="outline"
          disabled={record.isPending}
          onClick={() => record.mutate("accepted")}
        >
          Accept difference
        </Button>
        <Button
          variant="outline"
          disabled={record.isPending}
          onClick={() => record.mutate("review")}
        >
          Send to Start review
        </Button>
        <Button variant="ghost" onClick={() => state.set(({ run }) => ({ run: run + 1 }))}>
          Restart demo
        </Button>
        <Button onClick={() => revise(active, poc, request)}>Propose revision</Button>
      </div>
      {record.error && <p role="alert">{record.error.message}</p>}
    </>
  );
}
