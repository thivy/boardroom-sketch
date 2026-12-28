import { Avatar } from "@app/ui/components/avatar";
import { Button } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@app/ui/components/panel";
import { Slider } from "@app/ui/components/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@app/ui/components/tooltip";
import {
  GoBackward5SecIcon,
  GoForward5SecIcon,
  PauseIcon,
  PlayIcon,
} from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { elapsed } from "@app/features/shared/client/format";

const lines = [
  { name: "Leo Kim", initials: "LK", text: "Let’s look at the new dashboard." },
  { name: "Maya Chen", initials: "MC", text: "The team view is ready for review." },
  { name: "Ava Patel", initials: "AP", text: "I’ll share the prototype today." },
  { name: "Leo Kim", initials: "LK", text: "Let’s get feedback by Friday." },
];
const duration = 24;
const bars = [
  8, 14, 22, 10, 18, 32, 42, 30, 16, 24, 10, 6, 12, 8, 16, 28, 20, 40, 48, 36, 22, 30, 14, 8, 12,
  18, 30, 24, 16, 22, 10, 6, 14, 22, 32, 44, 28, 16, 20, 14, 8, 6, 12, 18, 28, 16, 24, 32, 18, 14,
  8, 12, 6, 10,
];
const replay = createStore({ position: 9, playing: false });
const seek = (position: number) =>
  replay.set({
    position: Math.max(0, Math.min(position, duration)),
    ...(position >= duration && { playing: false }),
  });

const clock = createStore(
  {},
  {
    whileUsed() {
      const timer = setInterval(() => seek(replay.get().position + 1), 1000);
      return () => clearInterval(timer);
    },
  },
);

function Playing() {
  clock.useStore((state) => state);
  return <PauseIcon className="fill-current" />;
}

const time = (seconds: number) => elapsed(seconds * 1000);

export function Replay() {
  const position = replay.useStore((state) => state.position);
  const playing = replay.useStore((state) => state.playing);
  const line = lines[Math.min(lines.length - 1, Math.floor((position / duration) * lines.length))];
  const enter = useEntrance("detail", line.text);
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Meeting replay</PanelTitle>
        <span className="text-xs text-muted-foreground tabular-nums">
          {time(position)} / {time(duration)}
        </span>
      </PanelHeader>
      <PanelBody className="gap-3">
        <div className="grid gap-2 rounded-xl bg-well px-4 pt-4 pb-2">
          <svg aria-hidden="true" viewBox="0 0 270 50" className="w-full">
            {bars.map((height, offset) => {
              const at = (duration * offset) / bars.length;
              return (
                <rect
                  key={at}
                  x={offset * 5 + 1}
                  y={(50 - height) / 2}
                  width="3"
                  height={height}
                  rx="1.5"
                  className={
                    at < position
                      ? "fill-highlight transition-colors"
                      : "fill-graphite/40 transition-colors"
                  }
                />
              );
            })}
          </svg>
          <Slider
            aria-label="Replay position"
            value={position}
            max={duration}
            format={time}
            onValueChange={(value) => seek(Number(value))}
          />
        </div>
        <div ref={enter} className="flex items-center gap-2.5">
          <Avatar initials={line.initials} className="size-8 bg-amber-200 text-amber-950" />
          <div className="text-[13px]">
            <p className="font-medium">{line.name}</p>
            <p className="text-xs text-muted-foreground">{line.text}</p>
          </div>
        </div>
      </PanelBody>
      <PanelFooter className="justify-center gap-5">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Back five seconds"
                onClick={() => seek(position - 5)}
              >
                <GoBackward5SecIcon />
              </Button>
            }
          />
          <TooltipContent>Back 5s</TooltipContent>
        </Tooltip>
        <Button
          size="icon-lg"
          aria-label={playing ? "Pause replay" : "Play replay"}
          onClick={() =>
            replay.set({ playing: !playing, position: position === duration ? 0 : position })
          }
        >
          {playing ? <Playing /> : <PlayIcon className="fill-current" />}
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Forward five seconds"
                onClick={() => seek(position + 5)}
              >
                <GoForward5SecIcon />
              </Button>
            }
          />
          <TooltipContent>Forward 5s</TooltipContent>
        </Tooltip>
      </PanelFooter>
    </Panel>
  );
}
