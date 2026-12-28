import { vars } from "@app/ui/lib/utils";
import type { OccurrenceCaption } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Slider } from "@app/ui/components/slider";
import { PauseIcon, PlayIcon, RewindIcon } from "@app/ui/components/icons";
import { useMemo } from "react";
import { clockTime } from "@app/features/shared/client/format";
import {
  pausePlay,
  seekPlay,
  startDrift,
  startPlay,
  stopPlayback,
  usePlayback,
} from "@app/features/shared/client/playback-store";

const DRIFT_KEY = "d";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches("input, textarea") ||
    // Letters look for an option in a select, and Escape closes it.
    target.closest("[role=combobox], [role=listbox]") !== null);

/** Holding D plays the last five minutes; letting go returns to now. New lines are saved all along. */
export function listenForDrift({
  starts,
  live,
  onEscape,
}: {
  starts: () => number[];
  live: boolean;
  onEscape: () => void;
}) {
  const down = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      isTyping(event.target) ||
      (event.target instanceof Element &&
        event.target.closest('[role="dialog"], [role="alertdialog"]'))
    )
      return;
    if (event.key === "Escape") onEscape();
    if (!live || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.toLowerCase() === DRIFT_KEY) startDrift(starts());
  };
  const up = (event: KeyboardEvent) => {
    if (live && event.key.toLowerCase() === DRIFT_KEY) stopPlayback();
  };
  const leave = () => live && stopPlayback();
  document.addEventListener("keydown", down);
  document.addEventListener("keyup", up);
  window.addEventListener("blur", leave);
  return () => {
    document.removeEventListener("keydown", down);
    document.removeEventListener("keyup", up);
    window.removeEventListener("blur", leave);
  };
}

export function DriftButton({ starts }: { starts: () => number[] }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      title="Hold this, or the D key, to see the last five minutes again"
      className="touch-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        startDrift(starts());
      }}
      onPointerUp={stopPlayback}
      onPointerCancel={stopPlayback}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) startDrift(starts());
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") stopPlayback();
      }}
      onBlur={stopPlayback}
    >
      <RewindIcon />I drifted off
    </Button>
  );
}

/** What is on screen is not now, so it says so. */
export function DriftBanner() {
  const progress = usePlayback((state) => state.progress);
  const from = usePlayback((state) => state.from);
  const at = usePlayback((state) => state.at);
  return (
    <div
      role="status"
      className="relative mx-6 mt-2 overflow-hidden rounded-full border bg-popover px-4 py-1.5 text-[13px]"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-(--progress) bg-secondary"
        style={vars({ "--progress": `${progress * 100}%` })}
      />
      <span className="relative flex justify-between gap-4">
        <span>
          <b className="font-semibold">From {clockTime(from)}.</b> Still recording. Let go to return
          to now.
        </span>
        <span className="tabular-nums">{clockTime(Math.max(from, at))}</span>
      </span>
    </div>
  );
}

/** Draws the meeting again as it unfolded, timed by when things were said. */
export function ReplayBar({ captions }: { captions: readonly OccurrenceCaption[] }) {
  const mode = usePlayback((state) => state.mode);
  const playing = usePlayback((state) => state.playing);
  const progress = usePlayback((state) => state.progress);
  const at = usePlayback((state) => state.at);
  const starts = useMemo(() => captions.map((caption) => caption.startedAt), [captions]);
  if (starts.length < 4) return null;
  const on = mode === "play";
  return (
    <div className="flex shrink-0 items-center gap-3 border-t bg-shelf px-4 py-2.5 text-xs">
      <Button
        size="sm"
        variant={on ? "secondary" : "default"}
        onClick={() => (playing ? pausePlay() : startPlay(starts))}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
        {playing ? "Pause" : on && progress < 1 ? "Resume" : "Replay"}
      </Button>
      <Slider
        max={1000}
        largeStep={100}
        value={Math.round((on ? progress : 1) * 1000)}
        aria-label="Where in the meeting"
        format={() => (on ? clockTime(at) : "The end")}
        onValueChange={(value) => seekPlay(starts, Number(value) / 1000)}
        className="flex-1"
      />
      <span className="shrink-0 text-right whitespace-nowrap text-muted-foreground tabular-nums">
        {clockTime(on ? at : starts.at(-1)!)}
      </span>
      {on && (
        <Button size="sm" variant="ghost" onClick={stopPlayback}>
          Done
        </Button>
      )}
    </div>
  );
}
