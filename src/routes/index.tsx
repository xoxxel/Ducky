import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { EditorView } from "@/components/studio/editor-view";
import { HomeView } from "@/components/studio/home-view";
import { AgentLauncher } from "@/features/ai-agent/launcher";
import { AgentPanel } from "@/features/ai-agent/panel";
import { useStudio } from "@/studio/store";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const mode = useStudio((state) => state.mode);
  const toast = useStudio((state) => state.toast);
  useEffect(() => {
    void useStudio.getState().boot();
    const flush = () => {
      if (document.visibilityState === "hidden") void useStudio.getState().flush();
    };
    const onHide = () => void useStudio.getState().flush();
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

  return (
    <>
      {mode === "edit" ? <EditorView /> : <HomeView />}
      <AgentLauncher />
      <AgentPanel />
      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-44 left-1/2 z-50 -translate-x-1/2 rounded-md bg-fg px-3 py-2 text-sm text-bg shadow-pop lg:bottom-6"
        >
          {toast}
        </div>
      ) : null}
    </>
  );
}
