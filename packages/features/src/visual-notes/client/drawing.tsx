import type { NotePhoto, NotePin, VisualScene } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { request } from "@app/features/shared/client/api-request";

export function Drawing({
  photo,
  pins,
  pinId,
}: {
  photo: NotePhoto;
  pins: NotePin[];
  pinId?: string;
}) {
  const url = `/api/visual-notes/scene?photo=${encodeURIComponent(photo.id)}`;
  const scene = useQuery({
    queryKey: [
      "visual-scene",
      photo.id,
      photo.analysedAt,
      photo.marks?.map((m) => m.id),
      pins.map((p) => p.id),
    ],
    queryFn: async ({ signal }) => {
      const [library, saved] = await Promise.all([
        import("@app/features/visual-notes/client/excalidraw-board"),
        request<VisualScene | null>(url, { signal }),
      ]);
      return {
        Board: library.ExcalidrawBoard,
        initial: await library.prepareBoard(photo, pins, saved),
      };
    },
    enabled: typeof window !== "undefined",
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  if (scene.isError)
    return (
      <div role="alert" className="grid flex-1 place-content-center gap-2 p-4 text-sm">
        Could not open this board. {scene.error.message}
        <Button onClick={() => void scene.refetch()}>Try again</Button>
      </div>
    );
  if (!scene.data)
    return (
      <p role="status" className="grid flex-1 place-content-center text-sm">
        Opening board…
      </p>
    );
  const { Board, initial } = scene.data;
  return <Board url={url} initial={initial} pinId={pinId} />;
}
