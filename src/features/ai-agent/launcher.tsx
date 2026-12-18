/**
 * The assistant's floating button, on every screen. It opens the assistant on what is in front of
 * the user: the design in the editor, else the open folder. Drag it to move it (it settles on the
 * nearer side); hold it to hide it until Ducky is opened again.
 */
import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useStudio } from "@/studio/store";
import { openAgent, scopeHere, useAgent } from "./session";

const PLACE_KEY = "ducky.ai.button";
const HIDDEN_KEY = "ducky.ai.button.hidden";
const SIZE = 52;
const HOLD_MS = 650;
const MOVE_PX = 8;

type Place = { side: "left" | "right"; lift: number };

function readPlace(): Place {
  try {
    const raw = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "null") as Partial<Place> | null;
    return { side: raw?.side === "left" ? "left" : "right", lift: Math.max(0, Number(raw?.lift) || 0) };
  } catch {
    return { side: "right", lift: 0 };
  }
}

export function AgentLauncher() {
  const open = useAgent((state) => !!state.scope);
  const busy = useAgent((state) => state.busy);
  const waiting = useAgent((state) => !!state.pending);
  const editing = useStudio((state) => state.mode === "edit");
  const [place, setPlace] = useState<Place>({ side: "right", lift: 0 });
  const [hidden, setHidden] = useState(true);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const gesture = useRef<{ startX: number; startY: number; moved: boolean; timer: number; held: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPlace(readPlace());
    setHidden(sessionStorage.getItem(HIDDEN_KEY) === "1");
  }, []);

  if (hidden || open) return null;

  const activate = () => {
    const scope = busy ? useAgent.getState().topic : scopeHere();
    if (scope) openAgent(scope);
    else useStudio.getState().showToast("Open a folder or a design, then ask the assistant.");
  };

  const onDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    button.current?.setPointerCapture(event.pointerId);
    const timer = window.setTimeout(() => {
      if (!gesture.current || gesture.current.moved) return;
      gesture.current.held = true;
      sessionStorage.setItem(HIDDEN_KEY, "1");
      setHidden(true);
      useStudio.getState().showToast("Assistant hidden until Ducky is opened again. A folder’s Assistant button still opens it.");
    }, HOLD_MS);
    gesture.current = { startX: event.clientX, startY: event.clientY, moved: false, timer, held: false };
  };

  const onMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = gesture.current;
    if (!state) return;
    if (!state.moved && Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < MOVE_PX) return;
    state.moved = true;
    window.clearTimeout(state.timer);
    setDrag({ x: event.clientX, y: event.clientY });
  };

  const onUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = gesture.current;
    gesture.current = null;
    if (!state) return;
    window.clearTimeout(state.timer);
    if (state.held) return;
    if (!state.moved) {
      activate();
      return;
    }
    const bottomGap = window.innerHeight - (event.clientY + SIZE / 2);
    const next: Place = { side: event.clientX < window.innerWidth / 2 ? "left" : "right", lift: Math.max(0, Math.min(window.innerHeight - 220, bottomGap - restingGap(editing))) };
    setPlace(next);
    setDrag(null);
    localStorage.setItem(PLACE_KEY, JSON.stringify(next));
  };

  const style = drag
    ? { left: drag.x - SIZE / 2, top: drag.y - SIZE / 2, transition: "none" }
    : { [place.side]: 16, bottom: `calc(${restingGap(editing)}px + ${place.lift}px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))` };

  return (
    <button
      ref={button}
      type="button"
      aria-label={waiting ? "Assistant: changes are waiting for your OK" : busy ? "Assistant: working" : "Ask the assistant"}
      title="Ask the assistant (drag to move, hold to hide)"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        if (gesture.current) window.clearTimeout(gesture.current.timer);
        gesture.current = null;
        setDrag(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      }}
      style={{ width: SIZE, height: SIZE, touchAction: "none", ...style }}
      className={`agent-launcher fixed z-30 flex select-none items-center justify-center rounded-full bg-elevated text-accent shadow-pop ring-1 ring-inset ring-line transition-[left,right,bottom,transform] duration-300 ease-out hover:ring-line-strong active:scale-95 ${drag ? "scale-105" : ""}`}
    >
      {busy && !waiting ? <span className="agent-orbit" aria-hidden="true" /> : null}
      <Sparkles className={`size-5 ${busy ? "ai-sparkle" : ""}`} aria-hidden="true" />
      {waiting ? <span className="absolute right-1 top-1 size-2.5 rounded-full bg-accent ring-2 ring-elevated" aria-hidden="true" /> : null}
    </button>
  );
}

/** Space under the button at rest: above the editor's bottom bar on phones. */
function restingGap(editing: boolean): number {
  if (typeof window === "undefined") return 24;
  const phone = window.innerWidth < 1024;
  return editing && phone ? 104 : 24;
}
