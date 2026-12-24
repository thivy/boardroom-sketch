import type { NoteImage, NotePhoto, NoteRect } from "@app/contracts";

export type Prepared = { photo: NotePhoto; image: NoteImage };
export const bounds = ({ x, y, w, h }: NoteRect) => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${w * 100}%`,
  height: `${h * 100}%`,
});

/** Compare nine local patches so a reflection on one corner doesn't condemn the whole board. */
export function checkPhoto({ data, width, height }: Pick<ImageData, "data" | "width" | "height">) {
  const warnings: NotePhoto["warnings"] = [];
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++)
    grey[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10;
  const patches = Array.from({ length: 9 }, (_, i) => {
    const x = i % 3,
      y = Math.floor(i / 3);
    let pixels = 0,
      white = 0,
      edges = 0,
      texture = 0,
      border = 0;
    for (let j = Math.floor((height * y) / 3); j < Math.floor((height * (y + 1)) / 3); j++) {
      for (let k = Math.floor((width * x) / 3); k < Math.floor((width * (x + 1)) / 3); k++) {
        const at = j * width + k;
        pixels++;
        if (grey[at] > 249) white++;
        const contrast = Math.max(
          k ? Math.abs(grey[at] - grey[at - 1]) : 0,
          j ? Math.abs(grey[at] - grey[at - width]) : 0,
        );
        if (contrast > 35) edges++;
        if (contrast > 4) texture++;
        if ((j === 0 || j === height - 1 || k === 0 || k === width - 1) && contrast > 35) border++;
      }
    }
    return {
      x: x / 3,
      y: y / 3,
      white: white / pixels,
      sharp: edges / Math.max(1, texture),
      texture: texture / pixels,
      border,
    };
  });
  const average = patches.reduce((n, p) => n + p.white, 0) / 9;
  for (const [i, p] of patches.entries()) {
    const issue =
      p.white > 0.4 && p.white > average + 0.24
        ? "possible glare"
        : p.border >= 4
          ? "check for cut-off writing"
          : p.texture > 0.05 && p.sharp < 0.035
            ? "possibly blurred"
            : "";
    const label = [
      "Top left",
      "Top",
      "Top right",
      "Left",
      "Centre",
      "Right",
      "Bottom left",
      "Bottom",
      "Bottom right",
    ][i];
    if (issue) warnings.push({ x: p.x, y: p.y, w: 1 / 3, h: 1 / 3, message: `${label}: ${issue}` });
  }
  if (!warnings.length && patches.every((p) => p.sharp < 0.02)) {
    warnings.push({
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      message: "Very little detail. Check that the writing is legible.",
    });
  }
  return warnings;
}

export async function preparePhoto(file: File): Promise<Prepared> {
  const bitmap = await createImageBitmap(file);
  try {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const { width, height } = bitmap;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser cannot preview photos.");
    const scale = Math.min(1, 560 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL("image/jpeg", 0.94);
    if (!encoded.startsWith("data:image/jpeg;base64,"))
      throw new Error("This photo is too large to process.");
    const thumbnail = encoded.split(",")[1];
    const warnings = checkPhoto(ctx.getImageData(0, 0, canvas.width, canvas.height));
    const id = crypto.randomUUID();
    return {
      photo: { id, caption: file.name, width, height, warnings },
      image: { id, data, thumbnail },
    };
  } finally {
    bitmap.close();
  }
}
