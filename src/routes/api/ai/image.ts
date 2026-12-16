import { createFileRoute } from "@tanstack/react-router";
import { handleAiImage } from "@/features/ai-image/handler.server";

export const Route = createFileRoute("/api/ai/image")({
  server: {
    handlers: {
      GET: ({ request }) => handleAiImage(request),
      POST: ({ request }) => handleAiImage(request),
      OPTIONS: ({ request }) => handleAiImage(request),
    },
  },
});
