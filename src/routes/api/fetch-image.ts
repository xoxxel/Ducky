import { createFileRoute } from "@tanstack/react-router";
import { handleFetchImage } from "@/lib/image-proxy.server";

export const Route = createFileRoute("/api/fetch-image")({
  server: {
    handlers: {
      POST: ({ request }) => handleFetchImage(request),
      OPTIONS: ({ request }) => handleFetchImage(request),
    },
  },
});
