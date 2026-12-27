import { RecordPage } from "@app/features/captions/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/record")({
  validateSearch: (search): { item?: number } => {
    if (search.item === undefined) return {};
    const item = Number(search.item);
    if (!Number.isSafeInteger(item) || item < 1) throw new Error("Invalid workspace item.");
    return { item };
  },
  component: RecordRoute,
});

function RecordRoute() {
  const navigate = useNavigate();
  const { item } = Route.useSearch();
  return (
    <RecordPage
      emptyId={item}
      openLink={(id) => <Link to="/meetings/$meetingId" params={{ meetingId: String(id) }} />}
      onStarted={(id) =>
        void navigate({ to: "/meetings/$meetingId", params: { meetingId: String(id) } })
      }
      secondary={
        item ? (
          <Link to="/meetings/$meetingId" params={{ meetingId: String(item) }}>
            Back to your item
          </Link>
        ) : (
          <p className="text-sm text-muted-foreground">
            Not in a meeting?{" "}
            <Link
              to="/sample"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Watch a sample one
            </Link>
            , or choose{" "}
            <Link to="/" className="font-medium text-foreground hover:underline">
              Think aloud
            </Link>{" "}
            in your workspace to speak or type on your own.
          </p>
        )
      }
    />
  );
}
