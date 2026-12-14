import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { EditorView } from "../src/components/studio/editor-view";
import { HomeView } from "../src/components/studio/home-view";
import { useStudio } from "../src/studio/store";
import "../src/styles.css";

export function DuckyApp() {
  const mode = useStudio((state) => state.mode);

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

  return mode === "edit" ? <EditorView /> : <HomeView />;
}

const root = document.getElementById("root");
if (!root) throw new Error("Ducky root element is missing.");

createRoot(root).render(<DuckyApp />);
