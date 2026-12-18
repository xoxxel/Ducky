import { createFileRoute } from "@tanstack/react-router";
import { handleAiAgent } from "@/features/ai-agent/handler.server";

export const Route = createFileRoute("/api/ai/agent")({
  server: {
    handlers: {
      GET: ({ request }) => handleAiAgent(request),
      POST: ({ request }) => handleAiAgent(request),
      OPTIONS: ({ request }) => handleAiAgent(request),
    },
  },
});
