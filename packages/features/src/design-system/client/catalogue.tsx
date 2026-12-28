import type { ReactNode } from "react";
import { Avatar } from "@app/ui/components/avatar";
import { Button, buttonVariants } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@app/ui/components/collapsible";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxList,
} from "@app/ui/components/combobox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@app/ui/components/empty";
import { Field, FieldLabel } from "@app/ui/components/field";
import { FileInput, FileInputDropzone, FileInputTrigger } from "@app/ui/components/file-input";
import * as icons from "@app/ui/components/icons";
import { Input } from "@app/ui/components/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
  InputGroupText,
} from "@app/ui/components/input-group";
import { Kbd } from "@app/ui/components/kbd";
import { Landscape } from "@app/ui/components/landscape";
import { Mark } from "@app/ui/components/mark";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@app/ui/components/panel";
import { Progress } from "@app/ui/components/progress";
import { RadioGroup, RadioRow } from "@app/ui/components/radio";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { Separator } from "@app/ui/components/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
} from "@app/ui/components/sidebar";
import { Skeleton } from "@app/ui/components/skeleton";
import { Slider } from "@app/ui/components/slider";
import { Switch } from "@app/ui/components/switch";
import { Textarea } from "@app/ui/components/textarea";
import { Toaster, toast } from "@app/ui/components/toast";
import { createStore } from "@app/features/shared/client/create-store";
import { overlayExamples } from "@app/features/design-system/client/overlays";

const samples = createStore({ level: 65, file: "", query: "", destination: "Library", note: "" });
const rooms = ["Atrium", "Garden", "Studio"].map((label) => ({ value: label, label }));
const layouts = ["Grid", "List"];
const glyphs = Object.entries(icons).sort(([a], [b]) => a.localeCompare(b));

export const sections = {
  examples: "Examples",
  controls: "Controls",
  forms: "Forms",
  overlays: "Overlays",
  display: "Display",
  icons: "Icons",
};

function Group({ id, children }: { id: keyof typeof sections; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-32">
      <h2 id={`${id}-title`} className="mb-4 text-xl font-semibold tracking-tight">
        {sections[id]}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}

function Example({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Panel data-example={name} className="flex flex-col gap-4 p-5">
      <h3 className="text-sm font-semibold">{name}</h3>
      <div className="grid min-w-0 grid-cols-1 content-start gap-3">{children}</div>
    </Panel>
  );
}

function Controls() {
  const level = samples.useStore((s) => s.level);
  return (
    <Group id="controls">
      <Example name="Button">
        <div className="flex flex-wrap items-center gap-2">
          {(
            ["default", "outline", "secondary", "ghost", "link", "destructive", "bare"] as const
          ).map((variant) => (
            <Button
              key={variant}
              variant={variant}
              className="capitalize"
              onClick={() => toast(`Selected ${variant}`)}
            >
              {variant}
            </Button>
          ))}
          <Button disabled>Disabled</Button>
        </div>
        <Separator />
        <div className="flex flex-wrap items-center gap-2">
          {(["xs", "sm", "default", "lg"] as const).map((size, i) => (
            <Button key={size} variant="outline" size={size} onClick={() => toast(`Size: ${size}`)}>
              {["XS", "S", "M", "L"][i]}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["icon-xs", "icon-sm", "icon", "icon-lg"] as const).map((size) => (
            <Button
              key={size}
              size={size}
              aria-label={`Preview ${size}`}
              onClick={() => toast(size)}
            >
              <icons.PlusIcon />
            </Button>
          ))}
        </div>
      </Example>
      <Example name="Segmented control">
        <SegmentedControl aria-label="Sample timescale" defaultValue="Week">
          {["Day", "Week", "Month"].map((label) => (
            <SegmentedControlItem key={label} value={label}>
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <SegmentedControl
          aria-label="Sample layout"
          defaultValue="Grid"
          className="justify-self-start"
        >
          {layouts.map((label) => (
            <SegmentedControlItem key={label} value={label} className="size-7 flex-none p-0">
              {label === "Grid" ? <icons.LayoutGridIcon /> : <icons.ListIcon />}
              <span className="sr-only">{label}</span>
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </Example>
      <Example name="Radio">
        <RadioGroup aria-label="Sample visibility" defaultValue="Private">
          <RadioRow value="Private">Private</RadioRow>
          <RadioRow value="Team">Team</RadioRow>
          <RadioRow value="Public" disabled>
            Public
          </RadioRow>
        </RadioGroup>
      </Example>
      <Example name="Checkbox">
        <label className="flex items-center gap-2">
          <Checkbox defaultChecked /> Include notes
        </label>
        <label className="flex items-center gap-2">
          <Checkbox /> Include transcript
        </label>
        <label className="flex items-center gap-2 text-muted-foreground">
          <Checkbox disabled /> Include recording
        </label>
      </Example>
      <Example name="Switch">
        <label className="flex items-center justify-between gap-3">
          Daily reminder <Switch defaultChecked />
        </label>
        <label className="flex items-center justify-between gap-3">
          Quiet hours <Switch />
        </label>
      </Example>
      <Example name="Slider">
        <div className="flex justify-between">
          Volume <span className="tabular-nums">{level}%</span>
        </div>
        <Slider
          aria-label="Volume"
          value={level}
          onValueChange={(value) => samples.set({ level: Number(value) })}
        />
      </Example>
    </Group>
  );
}

function Forms() {
  const file = samples.useStore((s) => s.file);
  const note = samples.useStore((s) => s.note);
  return (
    <Group id="forms">
      <Example name="Field">
        <Field>
          <FieldLabel>Meeting name</FieldLabel>
          <Input aria-label="Meeting name" placeholder="Planning session" />
        </Field>
      </Example>
      <Example name="Input">
        <Input aria-label="Project name" placeholder="Project name" />
        <Input aria-label="Read-only project" defaultValue="Boardroom Sketch" readOnly />
        <Input aria-label="Disabled project" placeholder="Unavailable" disabled />
      </Example>
      <Example name="Textarea">
        <Textarea aria-label="Sample agenda" placeholder="Add an agenda…" rows={3} />
      </Example>
      <Example name="Select">
        <Select items={layouts} defaultValue="Grid">
          <SelectTrigger aria-label="Default view" />
          <SelectContent>
            {layouts.map((label) => (
              <SelectItem key={label} value={label}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Example>
      <Example name="Combobox">
        <Combobox items={rooms}>
          <ComboboxInput aria-label="Meeting room" placeholder="Find a room…" showClear />
          <ComboboxContent>
            <ComboboxEmpty>No matching rooms</ComboboxEmpty>
            <ComboboxList items={rooms} />
          </ComboboxContent>
        </Combobox>
      </Example>
      <Example name="Input group">
        <InputGroup aria-label="Duration controls">
          <InputGroupAddon>
            <icons.Clock3Icon />
          </InputGroupAddon>
          <InputGroupInput aria-label="Duration in minutes" defaultValue="30" />
          <InputGroupAddon align="inline-end">
            <InputGroupText>min</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup aria-label="Note controls">
          <InputGroupTextarea
            aria-label="Sample note"
            placeholder="Write a note…"
            value={note}
            onValueChange={(note) => samples.set({ note })}
          />
          <InputGroupAddon align="block-end">
            <InputGroupText>{note.length} characters</InputGroupText>
            <InputGroupButton
              className="ms-auto"
              disabled={!note}
              onClick={() => samples.set({ note: "" })}
            >
              Clear note
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </Example>
      <Example name="File input">
        <FileInput
          aria-label="Sample attachment"
          onValueChange={(files) => samples.set({ file: files[0]?.name ?? "" })}
        >
          <FileInputDropzone className="rounded-panel border-0 bg-well p-5 data-dragging:bg-highlight/15">
            <p className="max-w-full truncate">{file || "Drop a file here"}</p>
            <p>Preview only. Nothing is uploaded.</p>
            <FileInputTrigger className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Choose a file
            </FileInputTrigger>
          </FileInputDropzone>
        </FileInput>
      </Example>
    </Group>
  );
}

function NavigationSample() {
  const selected = samples.useStore((s) => s.destination);
  return (
    <SidebarProvider className="min-h-0 overflow-hidden rounded-control">
      <Sidebar collapsible="none" className="w-full">
        <SidebarHeader className="px-4 pt-4 font-semibold">Workspace</SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Explore</SidebarGroupLabel>
            <SidebarMenu>
              {["Library", "My actions", "Prototypes"].map((label) => (
                <SidebarMenuItem key={label}>
                  <SidebarMenuButton
                    isActive={selected === label}
                    aria-pressed={selected === label}
                    onClick={() => samples.set({ destination: label })}
                  >
                    {label}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarSeparator />
        <SidebarFooter className="px-4 py-3 text-xs text-muted-foreground">
          Viewing {selected}
        </SidebarFooter>
      </Sidebar>
    </SidebarProvider>
  );
}

function Display() {
  const level = samples.useStore((s) => s.level);
  return (
    <Group id="display">
      <Example name="Avatar">
        <div className="flex items-center gap-3">
          <Avatar initials="LK" className="size-6" />
          <Avatar initials="MC" />
          <Avatar initials="AP" className="size-10" />
        </div>
      </Example>
      <Example name="Keyboard shortcut">
        <div className="flex items-center gap-2">
          <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> Search
        </div>
      </Example>
      <Example name="Separator">
        <div>Morning</div>
        <Separator />
        <div>Afternoon</div>
      </Example>
      <Example name="Progress">
        <span className="text-xs text-muted-foreground">
          Linked to the volume slider · {level}%
        </span>
        <Progress aria-label="Volume level" value={level} max={100} />
        <Progress aria-label="Pending upload" value={null} />
      </Example>
      <Example name="Skeleton">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-5/6" />
      </Example>
      <Example name="Collapsible">
        <Collapsible>
          <CollapsibleTrigger>Session details</CollapsibleTrigger>
          <CollapsiblePanel>
            <p className="pt-2 text-muted-foreground">Design review · Tuesday at 2:00 PM</p>
          </CollapsiblePanel>
        </Collapsible>
      </Example>
      <Example name="Panel">
        <Panel>
          <PanelHeader>
            <PanelTitle>Meeting notes</PanelTitle>
          </PanelHeader>
          <PanelBody>Three decisions recorded.</PanelBody>
          <PanelFooter>Updated today</PanelFooter>
        </Panel>
      </Example>
      <Example name="Sidebar">
        <NavigationSample />
      </Example>
      <Example name="Empty state">
        <Empty className="p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <icons.LibraryIcon />
            </EmptyMedia>
            <EmptyTitle>No sessions yet</EmptyTitle>
            <EmptyDescription>Saved sessions will appear here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Example>
      <Example name="Mark">
        <div className="flex items-center gap-2 font-semibold">
          <Mark />
          Boardroom Sketch
        </div>
      </Example>
      <Example name="Landscape">
        <div className="relative h-24 overflow-hidden rounded-control">
          <Landscape />
        </div>
      </Example>
    </Group>
  );
}

function Icons() {
  const query = samples.useStore((s) => s.query);
  const matches = glyphs.filter(([name]) =>
    name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <section id="icons" className="scroll-mt-32">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">
          Icons{" "}
          <span className="text-sm font-normal text-muted-foreground">
            · {matches.length} Hugeicons
          </span>
        </h2>
        <Input
          type="search"
          aria-label="Filter icons"
          placeholder="Filter icons…"
          className="max-w-xs"
          value={query}
          onValueChange={(query) => samples.set({ query })}
        />
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-2">
        {matches.map(([name, Icon]) => (
          <Panel
            render={<li />}
            key={name}
            className="grid justify-items-center gap-3 px-2 py-4 text-center"
          >
            <Icon className="size-5" />
            <span className="text-xs text-muted-foreground wrap-anywhere">
              {name.replace(/Icon$/, "")}
            </span>
          </Panel>
        ))}
      </ul>
      {!matches.length && <p role="status">No matching icons.</p>}
    </section>
  );
}

export function Catalogue() {
  return (
    <>
      <Controls />
      <Forms />
      <Group id="overlays">
        {Object.entries(overlayExamples()).map(([name, control]) => (
          <Example key={name} name={name}>
            <div className="flex items-center">{control}</div>
          </Example>
        ))}
      </Group>
      <Display />
      <Icons />
      <Toaster />
    </>
  );
}
