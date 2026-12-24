import type { VisualNote } from "@app/contracts";
import { Input } from "@app/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";

export function Choice({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  change: (value: string) => void;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(v) => {
        if (v !== null) change(v);
      }}
    >
      <SelectTrigger aria-label={label} />
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function NoteFields({ note }: { note?: VisualNote }) {
  return (
    <div className="grid gap-3 text-sm">
      <label className="grid gap-1">
        Title
        <Input
          required
          maxLength={200}
          name="title"
          placeholder="Workshop wall"
          defaultValue={note?.title}
        />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid flex-1 gap-1">
          Date
          <Input
            name="date"
            type="date"
            required
            defaultValue={note?.date ?? new Date().toLocaleDateString("sv-SE")}
          />
        </label>
      </div>
      <label className="grid gap-1">
        Tags
        <Input
          name="tags"
          placeholder="Checkout, mobile, research"
          defaultValue={note?.tags.join(", ")}
        />
      </label>
    </div>
  );
}

export function details(form: HTMLFormElement) {
  const data = new FormData(form);
  const tags = String(data.get("tags"))
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    title: String(data.get("title")).trim(),
    date: String(data.get("date")),
    tags: [...new Set(tags)],
  };
}
