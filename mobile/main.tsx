import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { EditorView } from "../src/components/studio/editor-view";
import { HomeView } from "../src/components/studio/home-view";
import { useStudio } from "../src/studio/store";
import "../src/styles.css";

export function DuckyApp() {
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
      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-44 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-md bg-fg px-3 py-2 text-center text-sm text-bg shadow-pop"
        >
          {toast}
        </div>
      ) : null}
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Ducky root element is missing.");

createRoot(root).render(<DuckyApp />);
