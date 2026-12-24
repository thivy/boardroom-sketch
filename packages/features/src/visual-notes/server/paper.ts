import type { NoteRect } from "@app/contracts";
import { decode, type RawImageData } from "jpeg-js";

type Pixels = RawImageData<Uint8Array>;
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const samples = Array.from({ length: 13 }, (_, i) => 0.2 + i * 0.05);

export function previewPixels(jpegBase64: string) {
  return decode(Buffer.from(jpegBase64, "base64"), { useTArray: true, maxResolutionInMP: 6 });
}

/** Snap a proposed rectangle to local paper edges. Median samples ignore writing and vote dots. */
export function measurePaper({ data, width, height }: Pixels, rect: NoteRect, angle: number) {
  const pixel = (x: number, y: number) =>
    4 *
    (Math.min(height - 1, Math.max(0, Math.floor(y))) * width +
      Math.min(width - 1, Math.max(0, Math.floor(x))));
  const x = rect.x * width,
    y = rect.y * height,
    w = rect.w * width,
    h = rect.h * height;
  const points = samples.flatMap((u) => samples.map((v) => pixel(x + w * u, y + h * v)));
  const rgb = [0, 1, 2].map((channel) => median(points.map((i) => data[i + channel])));
  const paper = `#${rgb.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  if (Math.abs(angle) > 3 || Math.min(w, h) < 12) return { ...rect, paper };

  function edge(vertical: boolean, start: boolean) {
    const size = vertical ? w : h;
    const predicted = (vertical ? x : y) + (start ? 0 : size);
    const direction = start ? 1 : -1;
    const limit = vertical ? width : height;
    const radius = Math.round(size * 0.3);
    const at = (along: number, across: number) =>
      vertical ? pixel(along, y + across * h) : pixel(x + across * w, along);
    const distance = (i: number) =>
      Math.max(
        Math.abs(data[i] - rgb[0]),
        Math.abs(data[i + 1] - rgb[1]),
        Math.abs(data[i + 2] - rgb[2]),
      );
    const positions: number[] = [];
    for (const across of samples) {
      for (let offset = radius; offset >= -radius; offset--) {
        const pos = Math.round(predicted) + offset * direction;
        if (pos <= 0 || pos >= limit) continue;
        if (
          distance(at(pos + direction * 1.5, across)) < 30 &&
          distance(at(pos - direction * 0.5, across)) > 40
        ) {
          positions.push(pos);
          break;
        }
      }
    }
    return positions.length >= 8 ? median(positions) : predicted;
  }
  const left = edge(true, true),
    right = edge(true, false),
    top = edge(false, true),
    bottom = edge(false, false);
  return {
    x: left / width,
    y: top / height,
    w: (right - left) / width,
    h: (bottom - top) / height,
    paper,
  };
}
