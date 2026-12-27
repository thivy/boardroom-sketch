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
      {note && (
        <label className="grid gap-1">
          Title
          <Input required maxLength={200} name="title" defaultValue={note.title} />
        </label>
      )}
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

export function tagsFrom(data: FormData) {
  const tags = String(data.get("tags"))
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return [...new Set(tags)];
}
