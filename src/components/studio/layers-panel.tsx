import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, Group, Image as ImageIcon, Lock, LockOpen, Pencil, Square, Type } from "lucide-react";
import { cx, useScrub } from "@/components/studio/controls";
import { LayerMenu } from "@/components/studio/layer-menu";
import { insideLayers, looseLayers } from "@/studio/board";
import { useStudio } from "@/studio/store";
import type { Layer } from "@/studio/types";

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE = 8;

type Menu = { id: string; x: number; y: number };

function Mark({ layer }: { layer: Layer }) {
  const className = "size-4 shrink-0 text-faint";
  if (layer.type === "text") return <Type className={className} />;
  if (layer.type === "image") return <ImageIcon className={className} />;
  if (layer.type === "group") return <Group className={cx(className, "text-accent")} />;
  return <Square className={className} />;
}

/** Touch screens: names are plain text (tapping shouldn't pop the keyboard); rename from the menu. */
function coarsePointer() {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
}

/** Selects a layer and opens its settings (on phones the inspector sheet replaces this list). */
function editLayer(id: string) {
  const state = useStudio.getState();
  state.select(id);
  state.setSheet("inspect");
}

/** `compact` is the tree in the corner of a phone: only the selected layer shows its actions. */
export function LayersPanel({ compact = false }: { compact?: boolean }) {
  const doc = useStudio((state) => state.doc);
  const selectedId = useStudio((state) => state.selectedId);
  const select = useStudio((state) => state.select);
  const [menu, setMenu] = useState<Menu | null>(null);
  if (!doc) return null;
  const rows = insideLayers(doc).reverse();
  const beside = looseLayers(doc).reverse();
  const openMenu = (id: string, x: number, y: number) => {
    select(id);
    setMenu({ id, x, y });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-xs font-medium uppercase tracking-widest text-faint">Layers</span>
        <span className="text-xs tabular-nums text-faint">{rows.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {compact ? null : (
          <button
            type="button"
            onClick={() => select(null)}
            className={
              selectedId
                ? "mb-1 flex h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-muted hover:bg-elevated"
                : "mb-1 flex h-10 w-full items-center gap-2 rounded-md bg-elevated px-2 text-left text-sm text-fg"
            }
          >
            <Square className="size-4 text-faint" />
            Canvas
          </button>
        )}
        {rows.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted">No layers yet</p>
        ) : (
          rows.map((layer) => <Branch key={layer.id} layer={layer} selectedId={selectedId} compact={compact} onMenu={openMenu} />)
        )}
        {beside.length > 0 ? (
          <>
            <p className="px-1 pb-1.5 pt-3 text-xs text-faint">Beside the design, not exported</p>
            {beside.map((layer) => (
              <Branch key={layer.id} layer={layer} selectedId={selectedId} compact={compact} onMenu={openMenu} />
            ))}
          </>
        ) : null}
        {rows.length > 0 && !compact ? (
          <p className="px-2 pt-2 text-xs leading-relaxed text-faint">
            {coarsePointer() ? "Tap the pencil to edit. Long-press a layer for more options." : "Right-click a layer for more options."}
          </p>
        ) : null}
      </div>
      {menu ? (
        // The menu positions itself inside this full-screen layer, next to the finger or cursor.
        <div className="pointer-events-none fixed inset-0 z-40 [&>*]:pointer-events-auto">
          <LayerMenu
            layerId={menu.id}
            anchor={{ x: menu.x, y: menu.y }}
            bounds={{ w: window.innerWidth, h: window.innerHeight }}
            onClose={() => setMenu(null)}
          />
        </div>
      ) : null}
    </div>
  );
}

type RowProps = { compact: boolean; onMenu: (id: string, x: number, y: number) => void };

/** A layer, and under a block the items in it. */
function Branch({ layer, selectedId, ...row }: { layer: Layer; selectedId: string | null } & RowProps) {
  return (
    <div>
      <LayerRow layer={layer} selected={layer.id === selectedId} {...row} />
      {layer.type === "group" && layer.children.length > 0 ? (
        <div className="mb-1 ml-4 border-l border-line pl-1">
          {layer.children.map((child) => (
            <LayerRow key={child.id} layer={child} selected={child.id === selectedId} nested {...row} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function LayerRow({
  layer,
  selected,
  nested = false,
  compact,
  onMenu,
}: {
  layer: Layer;
  selected: boolean;
  nested?: boolean;
} & RowProps) {
  const select = useStudio((state) => state.select);
  const reorder = useStudio((state) => state.reorder);
  const toggleHide = useStudio((state) => state.toggleHide);
  const toggleLock = useStudio((state) => state.toggleLock);
  const renameLayer = useStudio((state) => state.renameLayer);
  const scrub = useScrub();
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  const touch = coarsePointer();
  // Items inside a block are listed top-to-bottom in reading order, so "up" moves them earlier.
  const upDirection = nested ? -1 : 1;

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" || (event.target as HTMLElement).closest("button, input")) return;
    longPressed.current = false;
    const { clientX: x, clientY: y } = event;
    cancelPress();
    press.current = {
      x,
      y,
      timer: setTimeout(() => {
        press.current = null;
        longPressed.current = true;
        navigator.vibrate?.(12);
        onMenu(layer.id, x, y);
      }, LONG_PRESS_MS),
    };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = press.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) cancelPress();
  }

  const actions = (
    <>
      <button
        type="button"
        aria-label={`Edit ${layer.name}`}
        title="Edit"
        onClick={(event) => {
          event.stopPropagation();
          editLayer(layer.id);
        }}
        // On desktop the settings panel is always visible, so this is only for the phone sheet.
        className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:text-fg lg:hidden"
      >
        <Pencil className="size-4" />
      </button>
      <button
        type="button"
        aria-label={nested ? "Move up in block" : "Bring forward"}
        onClick={(event) => {
          event.stopPropagation();
          reorder(layer.id, upDirection);
        }}
        className="flex size-9 shrink-0 items-center justify-center text-faint hover:text-fg"
      >
        <ChevronUp className="size-4" />
      </button>
      <button
        type="button"
        aria-label={nested ? "Move down in block" : "Send backward"}
        onClick={(event) => {
          event.stopPropagation();
          reorder(layer.id, upDirection === 1 ? -1 : 1);
        }}
        className="flex size-9 shrink-0 items-center justify-center text-faint hover:text-fg"
      >
        <ChevronDown className="size-4" />
      </button>
      <button
        type="button"
        aria-label={layer.locked ? "Unlock layer" : "Lock layer"}
        aria-pressed={layer.locked}
        onClick={(event) => {
          event.stopPropagation();
          toggleLock(layer.id);
        }}
        className={cx("flex size-9 shrink-0 items-center justify-center", layer.locked ? "text-fg" : "text-faint hover:text-fg")}
      >
        {layer.locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
      </button>
    </>
  );

  return (
    <div
      onClick={() => {
        if (longPressed.current) {
          longPressed.current = false;
          return;
        }
        select(layer.id);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(event) => {
        event.preventDefault();
        // Android also fires contextmenu on long-press; the timer already opened the menu then.
        if (longPressed.current) return;
        cancelPress();
        onMenu(layer.id, event.clientX, event.clientY);
      }}
      className={cx(
        "mb-1 flex select-none items-center gap-1 rounded-md px-1 [-webkit-touch-callout:none]",
        compact && "flex-wrap",
        selected ? "bg-elevated" : "hover:bg-surface",
      )}
    >
      <button
        type="button"
        aria-label={layer.hidden ? "Show layer" : "Hide layer"}
        onClick={(event) => {
          event.stopPropagation();
          toggleHide(layer.id);
        }}
        className="flex size-9 shrink-0 items-center justify-center text-faint hover:text-fg"
      >
        {layer.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
      <Mark layer={layer} />
      {touch ? (
        <span className={cx("min-w-0 flex-1 truncate py-2.5 pr-2 text-sm", layer.hidden ? "text-faint" : "text-fg")}>{layer.name}</span>
      ) : (
        <input
          value={layer.name}
          aria-label="Layer name"
          onFocus={() => select(layer.id)}
          onChange={(event) => {
            const name = event.target.value;
            scrub.change(() => renameLayer(layer.id, name, false));
          }}
          onBlur={() => scrub.end()}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none"
        />
      )}
      {compact ? (
        layer.locked && !selected ? <Lock className="mr-2 size-3.5 shrink-0 text-faint" aria-label="Locked" /> : null
      ) : (
        actions
      )}
      {compact && selected ? <div className="flex w-full justify-between pb-0.5 pl-9 pr-1">{actions}</div> : null}
    </div>
  );
}
