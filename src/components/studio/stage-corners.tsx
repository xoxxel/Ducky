/** Phones only: the canvas settings and the layer tree, in the top corners of the stage. */
import { useEffect, useRef, useState } from "react";
import { Frame, Layers } from "lucide-react";
import { cx } from "@/components/studio/controls";
import { LayersPanel } from "@/components/studio/layers-panel";
import { useStudio } from "@/studio/store";

const CORNER = "flex size-11 items-center justify-center rounded-xl bg-surface/90 shadow-ring backdrop-blur-sm active:bg-elevated";

export function StageCorners() {
  const sheet = useStudio((state) => state.sheet);
  const designId = useStudio((state) => state.doc?.id);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // Editing a layer from the tree opens its settings instead.
  useEffect(() => {
    if (sheet !== "none") setOpen(false);
  }, [sheet]);
  useEffect(() => setOpen(false), [designId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (sheet !== "none") return null;
  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label="Canvas settings"
        onClick={() => {
          const state = useStudio.getState();
          state.select(null);
          state.setSheet("inspect");
        }}
        className={cx(CORNER, "absolute left-3 top-3 z-20 text-muted")}
      >
        <Frame className="size-5" aria-hidden="true" />
      </button>
      {open ? <button type="button" aria-label="Close layers" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} /> : null}
      <button
        ref={button}
        type="button"
        aria-label="Layers"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cx(CORNER, "absolute right-3 top-3 z-30", open ? "text-accent" : "text-muted")}
      >
        <Layers className="size-5" aria-hidden="true" />
      </button>
      {open ? (
        <div className="absolute right-3 top-[3.875rem] z-30 flex max-h-[calc(100%-4.75rem)] w-64 max-w-[calc(100%-1.5rem)] touch-pan-y flex-col overflow-hidden rounded-2xl bg-surface shadow-pop">
          <LayersPanel compact />
        </div>
      ) : null}
    </div>
  );
}
