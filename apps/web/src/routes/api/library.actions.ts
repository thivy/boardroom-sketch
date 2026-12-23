import { createFileRoute } from "@tanstack/react-router";
import { libraryHandlers } from "../../library-handlers";

export const Route = createFileRoute("/api/library/actions")({
  server: {
    handlers: {
      GET: () => libraryHandlers.actions(),
    },
  },
});
