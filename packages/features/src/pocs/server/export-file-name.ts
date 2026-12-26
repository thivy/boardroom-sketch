/** A file name that is safe on every platform and in a header. */
export function exportFileName(
  { title, startedAt }: { title: string; startedAt: number },
  extension: string,
) {
  const slug = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  const started = new Date(startedAt);
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${started.getFullYear()}-${pad(started.getMonth() + 1)}-${pad(started.getDate())}-${pad(started.getHours())}${pad(started.getMinutes())}`;
  return `${slug || "meeting"}-${date}.${extension}`;
}
