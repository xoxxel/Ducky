/** Image generation. The rest of the app imports only this file; see docs/ai-image.md. */
import { createElement, lazy, Suspense } from "react";
import { openPanel, useAiImage } from "@/features/ai-image/job";
import { useStudio } from "@/studio/store";

export { AiImageStage } from "@/features/ai-image/stage";

const loadPanel = () => import("@/features/ai-image/panel");
const Panel = lazy(loadPanel);

/** Loads the panel before showing it, so a lost connection gives a message instead of a crash. */
export function openAiImage() {
  loadPanel().then(openPanel, () => useStudio.getState().showToast("Couldn’t open this. Check your connection and try again."));
}

/** True while the panel is open or a picture is being made. */
export const useAiImageActive = (): boolean => useAiImage((state) => state.open || !!state.job);

/** Mounted once in the editor; renders nothing while closed. */
export function AiImage() {
  const open = useAiImage((state) => state.open);
  return open ? createElement(Suspense, { fallback: null }, createElement(Panel)) : null;
}
