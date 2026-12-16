/** What the canvas shows while a picture is being made, as it appears, and how it went. */
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { Sparkles, X } from "lucide-react";
import { cx } from "@/components/studio/controls";
import { imageLayer, type Area, type Target } from "@/features/ai-image/context";
import { Elapsed } from "@/features/ai-image/elapsed";
import { cancelPicture, dismissNotice, onBeforeInsert, openPanel, useAiImage } from "@/features/ai-image/job";
import "@/features/ai-image/stage.css";
import type { View } from "@/studio/geometry";
import { measure } from "@/studio/render";
import { childWorld, findLayer } from "@/studio/store";
import type { DesignDoc } from "@/studio/types";

type Frame = { x: number; y: number; w: number; h: number; rotation: number; radius: number };

const READY_FOR = 3200;
const REVEAL = 900;

function frameOf(doc: DesignDoc, target: Target): Frame | null {
  if (target.kind === "canvas") return { x: doc.width / 2, y: doc.height / 2, w: doc.width, h: doc.height, rotation: 0, radius: 0 };
  const layer = imageLayer(doc, target.id);
  if (!layer || layer.hidden) return null;
  const parent = findLayer(doc, layer.id)?.parent;
  const at = (parent && childWorld(parent, layer.id)) || layer;
  return { x: at.x, y: at.y, ...measure(layer), rotation: at.rotation, radius: layer.radius };
}

/** Keeps the moving dots off the text around the free part of a design. */
function fadeAbove({ y, h }: Area): string {
  const at = (value: number) => `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`;
  const top = y > 0.02 ? `transparent ${at(y - 0.02)}, #000 ${at(y + 0.12)}` : "#000 0%";
  const bottom = y + h < 0.98 ? `#000 ${at(y + h - 0.08)}, transparent ${at(y + h + 0.02)}` : "#000 100%";
  return `linear-gradient(to bottom, ${top}, ${bottom})`;
}

/** The artboard is centered in the stage, so percentages follow every resize by themselves. */
function placeFrame(frame: Frame, doc: DesignDoc, view: View): CSSProperties {
  const { zoom } = view;
  return {
    left: `calc(50% + ${view.panX + (frame.x - doc.width / 2 - frame.w / 2) * zoom}px)`,
    top: `calc(50% + ${view.panY + (frame.y - doc.height / 2 - frame.h / 2) * zoom}px)`,
    width: frame.w * zoom,
    height: frame.h * zoom,
    borderRadius: frame.radius * zoom,
    rotate: frame.rotation ? `${frame.rotation}rad` : undefined,
  };
}

export function AiImageStage({ doc, view }: { doc: DesignDoc; view: View }) {
  const job = useAiImage((state) => state.job);
  const notice = useAiImage((state) => state.notice);
  const before = useRef<HTMLCanvasElement>(null);
  const whole: Target = { kind: "canvas" };

  // Keeps the old drawing on top for a moment and wipes it away, so the new picture rises into place.
  useLayoutEffect(
    () =>
      onBeforeInsert(() => {
        const cover = before.current;
        const stage = cover?.parentElement?.querySelector<HTMLCanvasElement>("canvas[data-stage]");
        if (!cover || !stage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const from = cover.getBoundingClientRect();
        const all = stage.getBoundingClientRect();
        const scale = stage.width / all.width;
        cover.width = Math.max(1, Math.round(from.width * scale));
        cover.height = Math.max(1, Math.round(from.height * scale));
        cover.getContext("2d")?.drawImage(stage, (all.left - from.left) * scale, (all.top - from.top) * scale);
        cover.style.visibility = "visible";
        const wipe = cover.animate([{ maskPosition: "0 0" }, { maskPosition: "0 100%" }], {
          duration: REVEAL,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          fill: "forwards",
        });
        const done = () => {
          cover.style.visibility = "hidden";
          wipe.cancel();
        };
        wipe.onfinish = done;
      }),
    [],
  );

  useEffect(() => {
    if (notice?.kind !== "ready") return;
    const timer = setTimeout(dismissNotice, READY_FOR);
    return () => clearTimeout(timer);
  }, [notice]);

  const mine = job?.designId === doc.id ? job : null;
  const frame = mine && frameOf(doc, mine.target);
  const free = mine?.context.freeArea;
  const shown = notice?.designId === doc.id && !mine ? notice : null;

  return (
    <>
      <canvas
        ref={before}
        aria-hidden="true"
        className="pointer-events-none invisible absolute [mask-image:linear-gradient(to_top,transparent_33%,#000_60%)] [mask-size:100%_300%]"
        style={placeFrame(frameOf(doc, whole)!, doc, view)}
      />
      {mine && frame && free ? (
        <div className="ai-making ai-enter pointer-events-none absolute overflow-hidden" data-tone={mine.context.tone} style={placeFrame(frame, doc, view)}>
          <div className="absolute inset-0" style={{ maskImage: fadeAbove(free) }}>
            <div className="ai-sheen" />
            <div className="ai-dots" />
          </div>
          <div className="absolute inset-x-0 flex -translate-y-1/2 justify-center" style={{ top: `${(free.y + free.h * 0.82) * 100}%` }}>
            <div className="pointer-events-auto flex h-9 items-center gap-2 rounded-full bg-bg/85 pl-3 text-xs text-fg shadow-ring backdrop-blur-sm">
              <Sparkles className="ai-sparkle size-3.5 text-accent" aria-hidden="true" />
              {frame.w * view.zoom > 220 ? <span>Creating</span> : null}
              <span className="text-muted">
                <Elapsed since={mine.startedAt} />
              </span>
              <button
                type="button"
                aria-label="Cancel image"
                onClick={cancelPicture}
                className="relative flex size-9 items-center justify-center rounded-full text-muted after:absolute after:-inset-1 hover:text-fg focus-visible:-outline-offset-2"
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
