import type { VisualSceneStore } from "@app/contracts";
import { z } from "zod";
import { json, queryParam, readJson, rejectNonJson } from "@app/features/shared/server/http";

const key = z.string().regex(/^[\w-]{1,100}$/);
const drawing = z.object({
  type: z.literal("excalidraw"),
  elements: z
    .array(z.object({ id: z.string(), type: z.string(), x: z.number(), y: z.number() }))
    .max(20000),
  files: z
    .record(z.string(), z.object({ dataURL: z.string().startsWith("data:image/") }))
    .optional(),
});
const change = z.object({
  revision: z.int().nonnegative(),
  pinIds: z.array(key).max(10000),
  scene: z
    .string()
    .max(16_000_000)
    .refine((value) => {
      try {
        return drawing.safeParse(JSON.parse(value)).success;
      } catch (error) {
        if (error instanceof SyntaxError) return false;
        throw error;
      }
    }),
});

export function createSceneHandler(store: VisualSceneStore) {
  return async (request: Request) => {
    const id = key.safeParse(queryParam(request, "photo"));
    if (!id.success) return json({ error: "Missing photo" }, 400);
    if (request.method === "GET") {
      const scene = await store.scene(id.data);
      return scene === undefined ? json({ error: "Photo not found" }, 404) : json(scene);
    }
    const rejected = rejectNonJson(request);
    if (rejected) return rejected;
    if (Number(request.headers.get("content-length")) > 20_000_000)
      return json({ error: "Drawing too large to save." }, 413);
    const parsed = change.safeParse(await readJson(request));
    if (!parsed.success) return json({ error: "Invalid or oversized Excalidraw drawing." }, 400);
    const revision = await store.saveScene(id.data, parsed.data);
    return revision === undefined
      ? json(
          {
            error:
              "This drawing changed elsewhere or was deleted. Export your edits before reloading.",
          },
          409,
        )
      : json({ revision });
  };
}
