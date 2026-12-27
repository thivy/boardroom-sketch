import type { BoardMark } from "@app/contracts";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";

export function vectorMark(mark: BoardMark, w: number, h: number): ExcalidrawElementSkeleton {
  const x = mark.x * w,
    y = mark.y * h,
    width = mark.w * w,
    height = mark.h * h;
  const common = {
    id: `mark-${mark.id}`,
    strokeColor: mark.stroke,
    roughness: 0,
    customData: { markId: mark.id },
  };
  const angle = (mark.angle * Math.PI) / 180;
  switch (mark.type) {
    case "text": {
      const lines = mark.text.split("\n");
      const longest = Math.max(1, ...lines.map((line) => line.length));
      const fontSize = Math.max(
        6,
        Math.min(height / (1.15 * lines.length), width / (longest * 0.52)),
      );
      return {
        ...common,
        type: "text",
        text: mark.text,
        fontFamily: 2,
        fontSize,
        x,
        y,
        width,
        height,
        angle,
      };
    }
    case "line":
    case "arrow": {
      const [first] = mark.points;
      const points: [number, number][] = mark.points.map((p) => [
        (p.x - first.x) * width,
        (p.y - first.y) * height,
      ]);
      return {
        ...common,
        type: mark.type,
        x: x + first.x * width,
        y: y + first.y * height,
        points,
        strokeWidth: 3,
      };
    }
    case "illustration":
      return {
        ...common,
        type: "image",
        x,
        y,
        width,
        height,
        fileId: common.id as BinaryFileData["id"],
        status: "saved",
        scale: [1, 1],
      };
    default:
      return {
        ...common,
        type: mark.type,
        x,
        y,
        width,
        height,
        angle,
        strokeWidth: 3,
        backgroundColor: mark.fill,
        fillStyle: "solid",
      };
  }
}

export function cutout(image: HTMLImageElement, mark: BoardMark) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1200 / Math.max(w * mark.w, h * mark.h));
  canvas.width = Math.max(1, Math.round(w * mark.w * scale));
  canvas.height = Math.max(1, Math.round(h * mark.h * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot prepare the illustration.");
  context.drawImage(
    image,
    mark.x * w,
    mark.y * h,
    mark.w * w,
    mark.h * h,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Cannot save the illustration."));
      },
      "image/jpeg",
      0.95,
    ),
  );
}
