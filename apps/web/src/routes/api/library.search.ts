import { createFileRoute } from "@tanstack/react-router";
import { libraryHandlers } from "../../library-handlers";

export const Route = createFileRoute("/api/library/search")({
  server: {
    handlers: {
      GET: ({ request }) => libraryHandlers.search(request),
    },
  },
});
