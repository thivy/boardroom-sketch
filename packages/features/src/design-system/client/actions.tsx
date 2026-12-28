import { Avatar } from "@app/ui/components/avatar";
import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@app/ui/components/panel";
import { Progress } from "@app/ui/components/progress";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { Textarea } from "@app/ui/components/textarea";
import { CheckCheckIcon, ListPlusIcon, PlusIcon, StarIcon } from "@app/ui/components/icons";
import { createStore } from "@app/features/shared/client/create-store";
import { initials } from "@app/features/shared/client/format";

const owners = ["Maya Chen", "Leo Kim", "Ava Patel"];
const list = createStore({
  items: [
    { id: 1, title: "Share the brief", owner: owners[1], done: true, priority: false },
    { id: 2, title: "Review the prototype", owner: owners[0], done: false, priority: true },
    { id: 3, title: "Schedule a follow-up", owner: owners[2], done: false, priority: false },
  ],
});
const draft = createStore({ title: "", owner: owners[0], priority: false });

export function Actions() {
  const items = list.useStore((state) => state.items);
  const done = items.filter((item) => item.done).length;
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Action items</PanelTitle>
        <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
          {done === items.length && <CheckCheckIcon className="size-4 animate-check text-ok" />}
          {done} / {items.length}
        </span>
      </PanelHeader>
      <PanelBody>
        <Progress aria-label="Actions complete" value={done} max={items.length} />
        <ul className="grid gap-1">
          {items.map(({ title, id, owner, priority, done }) => (
            <li key={id}>
              <label className="group/item -mx-2 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted">
                <Checkbox
                  checked={done}
                  onCheckedChange={(checked) =>
                    list.set({
                      items: items.map((item) =>
                        item.id === id ? { ...item, done: checked === true } : item,
                      ),
                    })
                  }
                />
                <span className="min-w-0 flex-1 text-[13px] wrap-anywhere transition-colors group-has-data-checked/item:text-muted-foreground group-has-data-checked/item:line-through">
                  {title}
                </span>
                {priority && !done && (
                  <StarIcon className="size-3.5 fill-amber text-amber" aria-label="Important" />
                )}
                <span title={owner}>
                  <span className="sr-only">Assigned to {owner}</span>
                  <Avatar
                    className="size-6 bg-well text-[10px] text-muted-foreground"
                    initials={initials(owner)}
                  />
                </span>
              </label>
            </li>
          ))}
        </ul>
      </PanelBody>
    </Panel>
  );
}

export function NewAction() {
  const title = draft.useStore((state) => state.title);
  const owner = draft.useStore((state) => state.owner);
  const priority = draft.useStore((state) => state.priority);
  return (
    <Panel>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) return;
          list.set(({ items }) => ({
            items: [
              { id: items.length + 1, title: title.trim(), owner, priority, done: false },
              ...items,
            ],
          }));
          draft.set({ title: "", priority: false });
        }}
      >
        <PanelHeader>
          <PanelTitle className="flex items-center gap-2">
            <ListPlusIcon className="size-5 text-muted-foreground" /> New action
          </PanelTitle>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <Checkbox
              checked={priority}
              onCheckedChange={(next) => draft.set({ priority: next === true })}
            />{" "}
            Priority
          </label>
        </PanelHeader>
        <PanelBody>
          <Textarea
            aria-label="Action title"
            placeholder="What needs to happen?"
            rows={3}
            maxLength={120}
            value={title}
            onValueChange={(title) => draft.set({ title })}
            required
            className="resize-none p-3.5"
          />
          <div className="flex items-center gap-4">
            <span className="text-xs text-muted-foreground">Assign to</span>
            <Select
              items={owners}
              value={owner}
              onValueChange={(owner) => owner && draft.set({ owner })}
            >
              <SelectTrigger aria-label="Assignee" className="ms-auto w-40 text-[13px]" />
              <SelectContent>
                {owners.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </PanelBody>
        <PanelFooter className="justify-between">
          <span className="text-xs text-muted-foreground tabular-nums">{title.length} / 120</span>
          <Button type="submit" disabled={!title.trim()}>
            <PlusIcon /> Add action
          </Button>
        </PanelFooter>
      </form>
    </Panel>
  );
}
