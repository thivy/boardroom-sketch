import type { NoteRect } from "@app/contracts";
import { imageUrl } from "@app/features/visual-notes/client/notes";

export type Preview = { photoId: string; area: NoteRect; jpegBase64: string };
export const whole = { x: 0, y: 0, w: 1, h: 1 };

export async function preparePreview(
  photoId: string,
  crop: NoteRect,
  masks: NoteRect[],
  signal: AbortSignal,
): Promise<Preview> {
  const source = new Image();
  source.src = imageUrl(photoId);
  await source.decode();
  signal.throwIfAborted();
  const { naturalWidth: width, naturalHeight: height } = source;
  const x = Math.ceil(crop.x * width),
    y = Math.ceil(crop.y * height);
  const right = Math.floor((crop.x + crop.w) * width);
  const bottom = Math.floor((crop.y + crop.h) * height);
  if (right <= x || bottom <= y) throw new Error("This area is too small to read.");
  const copy = document.createElement("canvas");
  copy.width = right - x;
  copy.height = bottom - y;
  const ctx = copy.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Cannot prepare a preview.");
  // Crop and cover whole pixels before resampling, so a filter cannot blend private edges back in.
  ctx.drawImage(source, -x, -y);
  ctx.fillStyle = "#000";
  for (const mask of masks) {
    const left = Math.floor(mask.x * copy.width),
      top = Math.floor(mask.y * copy.height);
    ctx.fillRect(
      left,
      top,
      Math.ceil((mask.x + mask.w) * copy.width) - left,
      Math.ceil((mask.y + mask.h) * copy.height) - top,
    );
  }
  const area = { x: x / width, y: y / height, w: copy.width / width, h: copy.height / height };
  const scale = Math.min(1, 2400 / Math.max(copy.width, copy.height));
  const preview = document.createElement("canvas");
  preview.width = Math.max(1, Math.round(copy.width * scale));
  preview.height = Math.max(1, Math.round(copy.height * scale));
  const output = preview.getContext("2d", { alpha: false });
  if (!output) throw new Error("Cannot prepare a preview.");
  output.drawImage(copy, 0, 0, preview.width, preview.height);
  copy.width = 0;
  const url = preview.toDataURL("image/jpeg", 0.9);
  const prefix = "data:image/jpeg;base64,";
  if (!url.startsWith(prefix)) throw new Error("Cannot prepare a JPEG.");
  return { photoId, area, jpegBase64: url.slice(prefix.length) };
}
