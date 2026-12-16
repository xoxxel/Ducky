/** What the canvas shows while a picture is being made beside the design, and how it went. */
import { useEffect, type CSSProperties } from "react";
import { Sparkles, X } from "lucide-react";
import { cx } from "@/components/studio/controls";
import { Elapsed } from "@/features/ai-image/elapsed";
import { cancelPicture, dismissNotice, endArrival, openPanel, useAiImage } from "@/features/ai-image/job";
import "@/features/ai-image/stage.css";
import type { Bounds } from "@/studio/board";
import type { View } from "@/studio/geometry";
import type { DesignDoc } from "@/studio/types";

const READY_FOR = 3200;
const ARRIVAL = 950;

/** The design is centered in the stage, so percentages follow every resize by themselves. */
function placeOf(place: Bounds, doc: DesignDoc, { zoom, panX, panY }: View): CSSProperties {
  return {
    left: `calc(50% + ${panX + (place.x - doc.width / 2) * zoom}px)`,
    top: `calc(50% + ${panY + (place.y - doc.height / 2) * zoom}px)`,
    width: place.w * zoom,
    height: place.h * zoom,
  };
}

/** `onPlace` lets the stage bring the new picture's place into view; null once it is settled. */
export function AiImageStage({ doc, view, onPlace }: { doc: DesignDoc; view: View; onPlace: (place: Bounds | null) => void }) {
  const job = useAiImage((state) => state.job);
  const notice = useAiImage((state) => state.notice);
  const arrived = useAiImage((state) => state.arrived);
  const mine = job?.designId === doc.id ? job : null;

  useEffect(() => {
    if (!mine) return;
    onPlace(mine.place);
    return () => onPlace(null);
    // Only when a picture is started, not on every change of the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine?.startedAt]);

  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(endArrival, ARRIVAL);
    return () => clearTimeout(timer);
  }, [arrived]);

  useEffect(() => {
    if (notice?.kind !== "ready") return;
    const timer = setTimeout(dismissNotice, READY_FOR);
    return () => clearTimeout(timer);
  }, [notice]);

  const shown = notice?.designId === doc.id && !mine ? notice : null;

  return (
    <>
      {arrived?.designId === doc.id ? (
        <div aria-hidden="true" className="ai-arrival pointer-events-none absolute" style={{ ...placeOf(arrived.place, doc, view), background: arrived.color }} />
      ) : null}
      {mine ? (
        <div className="ai-enter pointer-events-none absolute" style={placeOf(mine.place, doc, view)}>
          <p dir="auto" className="absolute inset-x-0 bottom-full truncate pb-1.5 text-xs text-faint">
            {mine.subject}
          </p>
          <div className="ai-making absolute inset-0 overflow-hidden" data-tone={mine.cutout ? "dark" : mine.context.tone} style={{ background: mine.cutout ? "var(--color-surface)" : mine.context.mainColor }}>
            <div className="ai-sheen" />
            <div className="ai-dots" />
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="pointer-events-auto flex h-9 shrink-0 items-center gap-2 rounded-full bg-bg/85 pl-3 text-xs text-muted shadow-ring backdrop-blur-sm">
              <Sparkles className="ai-sparkle size-3.5 text-accent" aria-hidden="true" />
              <Elapsed since={mine.startedAt} />
              <button
                type="button"
                aria-label="Cancel image"
                onClick={cancelPicture}
                className="relative flex size-9 items-center justify-center rounded-full after:absolute after:-inset-1 hover:text-fg focus-visible:-outline-offset-2"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div aria-live="polite" className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center lg:bottom-16">
        {mine ? <span className="sr-only">Creating the image</span> : null}
        {shown ? (
          <div
            key={shown.kind}
            className={cx(
              "ai-pill pointer-events-auto flex min-h-9 max-w-sm items-center gap-2 bg-bg/90 pl-3 text-xs text-fg shadow-ring backdrop-blur-sm",
              shown.kind === "ready" ? "rounded-full pr-3.5" : "rounded-xl",
            )}
          >
            <Sparkles className={cx("size-3.5 shrink-0", shown.kind === "ready" ? "text-accent" : "text-danger")} aria-hidden="true" />
            <span className={shown.kind === "error" ? "py-2 leading-relaxed" : undefined}>{shown.text}</span>
            {shown.kind === "error" ? (
              <span className="flex shrink-0">
                <button type="button" onClick={openPanel} className="h-11 px-2 font-medium text-accent">
                  Edit
                </button>
                <button type="button" aria-label="Dismiss" onClick={dismissNotice} className="flex h-11 w-9 items-center justify-center text-muted hover:text-fg">
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
