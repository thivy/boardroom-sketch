import { Avatar } from "@app/ui/components/avatar";
import { Button } from "@app/ui/components/button";
import { Kbd } from "@app/ui/components/kbd";
import { Mark } from "@app/ui/components/mark";
import { useEntrance } from "@app/ui/components/motion";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@app/ui/components/panel";
import { RadioGroup, Swatch } from "@app/ui/components/radio";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { Switch } from "@app/ui/components/switch";
import { cn } from "@app/ui/lib/utils";
import {
  BellIcon,
  BellOffIcon,
  CalendarDaysIcon,
  CheckIcon,
  Clock3Icon,
  EclipseIcon,
  KeyboardIcon,
  MoonIcon,
  RotateCcwIcon,
  SunIcon,
  MeetingIcon,
} from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { Actions, NewAction } from "@app/features/design-system/client/actions";
import { Replay } from "@app/features/design-system/client/replay";
import { Catalogue, sections } from "@app/features/design-system/client/catalogue";

const accents = [
  {
    name: "Coral",
    dot: "bg-[#ff697c] text-zinc-950",
    theme: "[--accent:#bb304d] [--accent-fg:white] [--highlight:light-dark(#ad2441,#ff99a5)]",
  },
  {
    name: "Gold",
    dot: "bg-[#ffdc72] text-zinc-950",
    theme:
      "[--accent:light-dark(#896000,#ffdc72)] [--accent-fg:light-dark(white,#251e0a)] [--highlight:var(--amber)]",
  },
  {
    name: "Mint",
    dot: "bg-[#73d8ac] text-zinc-950",
    theme:
      "[--accent:light-dark(#107050,#73d8ac)] [--accent-fg:light-dark(white,#102b21)] [--highlight:light-dark(#107050,#73d8ac)]",
  },
  {
    name: "Default",
    dot: "bg-foreground text-background",
    theme: "",
  },
  {
    name: "Blue",
    dot: "bg-[#479aff] text-zinc-950",
    theme:
      "[--accent:light-dark(#245fc5,#aed1ff)] [--accent-fg:light-dark(white,#102542)] [--highlight:var(--accent)]",
  },
  {
    name: "Violet",
    dot: "bg-[#685bfc] text-white",
    theme: "[--accent:#6256e8] [--accent-fg:white] [--highlight:light-dark(#5142cc,#b3acff)]",
  },
];

const preview = createStore({ mode: "Dark", accent: "Default", generation: 0 });
const meeting = createStore({ tab: "Details", reply: "", reminders: true });

function Appearance() {
  const mode = preview.useStore((state) => state.mode);
  const accent = preview.useStore((state) => state.accent);
  const reminders = meeting.useStore((state) => state.reminders);
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Appearance</PanelTitle>
      </PanelHeader>
      <PanelBody className="gap-5">
        <div className="grid gap-2">
          <span className="text-xs text-muted-foreground">Color theme</span>
          <SegmentedControl
            aria-label="Color theme"
            value={mode}
            onValueChange={(value) => value && preview.set({ mode: value })}
            className="w-full p-1"
          >
            {[
              { label: "Light", Icon: SunIcon },
              { label: "Dark", Icon: MoonIcon },
              { label: "Black", Icon: EclipseIcon },
            ].map(({ label, Icon }) => (
              <SegmentedControlItem key={label} value={label} className="flex-1 px-1 text-xs">
                <Icon className="size-4" /> {label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </div>
        <div className="grid gap-2.5">
          <span className="text-xs text-muted-foreground">Accent color</span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <RadioGroup
              aria-label="Accent color"
              value={accent}
              onValueChange={(value) => value && preview.set({ accent: value })}
              className="flex flex-row flex-wrap gap-2"
            >
              {accents.map(({ name, dot }) => (
                <Swatch key={name} value={name} aria-label={name} className={dot} />
              ))}
            </RadioGroup>
            <span className="text-xs font-medium">{accent}</span>
          </div>
        </div>
      </PanelBody>
      <PanelFooter>
        <label className="flex w-full cursor-pointer items-center gap-2.5 text-[13px] font-medium">
          {reminders ? (
            <BellIcon className="size-4 animate-check" />
          ) : (
            <BellOffIcon className="size-4" />
          )}{" "}
          Meeting reminders
          <Switch
            checked={reminders}
            onCheckedChange={(reminders) => meeting.set({ reminders })}
            className="ms-auto"
          />
        </label>
      </PanelFooter>
    </Panel>
  );
}

const guests = [
  { name: "Leo", initials: "LK", tone: "bg-sky-300 text-sky-950" },
  { name: "Maya", initials: "MC", tone: "bg-emerald-200 text-emerald-950" },
  { name: "Ava", initials: "AP", tone: "bg-amber-200 text-amber-950" },
];

function Upcoming() {
  const tab = meeting.useStore((state) => state.tab);
  const details = useEntrance("detail", tab);
  const reply = meeting.useStore((state) => state.reply);
  const reminders = meeting.useStore((state) => state.reminders);
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Upcoming</PanelTitle>
        <span className="relative">
          <CalendarDaysIcon className="size-4.5 text-muted-foreground" />
          {reminders && (
            <span
              aria-label="Reminder on"
              role="img"
              className="absolute -top-0.5 -right-0.5 size-2 animate-check rounded-full bg-amber ring-2 ring-card"
            />
          )}
        </span>
      </PanelHeader>
      <PanelBody>
        <SegmentedControl
          aria-label="Meeting view"
          value={tab}
          onValueChange={(value) => value && meeting.set({ tab: value })}
          className="p-1"
        >
          {["Details", "Agenda", "People"].map((name) => (
            <SegmentedControlItem key={name} value={name} className="flex-1 px-1 text-xs">
              {name}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </PanelBody>
      <div className="flex items-center gap-2.5 bg-shelf px-6 py-3 text-xs font-medium">
        <MeetingIcon className="size-4 text-highlight" /> Product team
        <span className="ms-auto flex items-center gap-1.5 text-muted-foreground">
          <Clock3Icon className="size-3.5" /> 30 min
        </span>
      </div>
      <PanelBody className="gap-3">
        <h3 className="flex items-center gap-2.5 text-lg font-medium tracking-tight">
          <span className="size-3.5 rounded-full border-2 border-highlight" /> Design review
        </h3>
        <div ref={details} className="grid min-h-16 content-center gap-2 text-[13px]">
          {tab === "Details" ? (
            <>
              <p className="text-xs text-muted-foreground">Participants</p>
              <div className="flex flex-wrap gap-1.5">
                {guests.map(({ name, initials, tone }) => (
                  <span
                    key={name}
                    className={cn(
                      "flex items-center gap-1 rounded-full py-1 ps-1 pe-2 text-xs font-medium",
                      tone,
                    )}
                  >
                    <Avatar
                      className="size-4.5 bg-black/10 text-[9px] text-inherit"
                      initials={initials}
                    />
                    {name}
                  </span>
                ))}
              </div>
            </>
          ) : tab === "Agenda" ? (
            <ol className="grid gap-1 text-muted-foreground">
              <li>01 · Walk through the new dashboard</li>
              <li>02 · Review feedback and next steps</li>
            </ol>
          ) : (
            guests.map(({ name, tone, initials }) => (
              <div key={name} className="flex items-center gap-2">
                <Avatar initials={initials} className={tone} /> {name}
                {name === "Leo" && (
                  <span className="ms-auto text-xs text-muted-foreground">Host</span>
                )}
              </div>
            ))
          )}
        </div>
        <div className="flex items-center gap-2 rounded-control bg-well px-3 py-2.5 text-xs">
          <SunIcon className="size-4 text-amber" /> Today
          <span className="ms-auto tabular-nums">2:00 – 2:30 PM</span>
        </div>
      </PanelBody>
      <PanelFooter className="justify-end">
        {reply ? (
          <>
            <span role="status" className="me-auto flex items-center gap-2 text-[13px]">
              <CheckIcon className="size-4 text-ok" /> {reply}
            </span>
            <Button variant="secondary" onClick={() => meeting.set({ reply: "" })}>
              Change
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => meeting.set({ reply: "Declined" })}>
              Decline
            </Button>
            <Button onClick={() => meeting.set({ reply: "Accepted" })}>
              <CheckIcon /> Accept
            </Button>
          </>
        )}
      </PanelFooter>
    </Panel>
  );
}

function Shortcuts() {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Keyboard shortcuts</PanelTitle>
        <KeyboardIcon className="size-5 text-muted-foreground" />
      </PanelHeader>
      <PanelBody className="gap-3 text-[13px]">
        <div className="flex items-center justify-between">
          Toggle sidebar{" "}
          <span>
            <Kbd>Ctrl / ⌘</Kbd> + <Kbd>B</Kbd>
          </span>
        </div>
        <div className="flex items-center justify-between">
          Search library
          <span>
            <Kbd>Ctrl / ⌘</Kbd> + <Kbd>K</Kbd>
          </span>
        </div>
        <div className="flex items-center justify-between">
          Rewind live meeting{" "}
          <span className="text-xs text-muted-foreground">
            Hold &nbsp;<Kbd>D</Kbd>
          </span>
        </div>
      </PanelBody>
    </Panel>
  );
}

export function DesignSystem() {
  const mode = preview.useStore((state) => state.mode);
  const accent = preview.useStore((state) => state.accent);
  const generation = preview.useStore((state) => state.generation);
  return (
    <main
      data-theme={mode === "Light" ? "light" : "dark"}
      className={cn(
        "h-dvh bg-background text-foreground",
        accent !== "Default" &&
          "[--ui-primary:var(--accent)] [--ui-primary-foreground:var(--accent-fg)]",
        mode === "Black" && "[--bg:#09090b] [--shelf:#1b1b1e] [--surface:#262629] [--well:#141416]",
        accents.find((item) => item.name === accent)?.theme,
      )}
    >
      <ScrollArea
        className="h-full"
        contentClassName="px-4 pb-16 sm:px-8"
        aria-label="Design system"
      >
        <header className="sticky-surface sticky top-0 z-20 mx-auto max-w-[1120px] text-sm">
          <div className="flex items-center gap-3 py-3">
            <Mark />
            <span className="hidden font-semibold sm:inline">Boardroom Sketch</span>
            <span className="hidden text-muted-foreground sm:inline">/</span>
            <h1 className="font-serif text-base font-semibold whitespace-nowrap">Design system</h1>
            <Button
              className="ms-auto max-sm:px-1"
              variant="ghost"
              onClick={() =>
                preview.set({ generation: generation + 1, mode: "Dark", accent: "Default" })
              }
            >
              <RotateCcwIcon className="transition-transform motion-safe:group-hover/button:-rotate-45" />
              <span>
                Reset<span className="max-sm:sr-only"> preview</span>
              </span>
            </Button>
          </div>
          <nav
            aria-label="Design system sections"
            className="grid grid-cols-3 gap-1 pb-2 text-center sm:flex sm:flex-wrap"
          >
            {Object.entries(sections).map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className="rounded-control px-2 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:-outline-offset-2 sm:px-3"
              >
                {label}
              </a>
            ))}
          </nav>
        </header>
        <div key={generation} className="mx-auto grid max-w-[1120px] grid-cols-1 gap-10 pt-6">
          <section id="examples" aria-labelledby="examples-title" className="scroll-mt-32">
            <h2 id="examples-title" className="text-xl font-semibold tracking-tight">
              Examples
            </h2>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              Try the controls with sample data. Theme and accent changes apply only to this
              preview.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>[data-slot=panel]]:flex [&>[data-slot=panel]]:flex-col [&_form]:flex [&_form]:flex-1 [&_form]:flex-col [&_[data-slot=panel-footer]]:mt-auto">
              <Appearance />
              <Replay />
              <Upcoming />
              <Actions />
              <NewAction />
              <Shortcuts />
            </div>
          </section>
          <Catalogue />
        </div>
      </ScrollArea>
    </main>
  );
}
