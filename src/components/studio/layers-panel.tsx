import { ChevronDown, ChevronUp, Eye, EyeOff, Group, Image as ImageIcon, Lock, LockOpen, Square, Type } from "lucide-react";
import { cx, useScrub } from "@/components/studio/controls";
import { useStudio } from "@/studio/store";
import type { Layer } from "@/studio/types";

function Mark({ layer }: { layer: Layer }) {
  const className = "size-4 shrink-0 text-faint";
  if (layer.type === "text") return <Type className={className} />;
  if (layer.type === "image") return <ImageIcon className={className} />;
  if (layer.type === "group") return <Group className={cx(className, "text-accent")} />;
  return <Square className={className} />;
}

export function LayersPanel() {
  const doc = useStudio((state) => state.doc);
  const selectedId = useStudio((state) => state.selectedId);
  const select = useStudio((state) => state.select);
  if (!doc) return null;
  const rows = [...doc.layers].reverse();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-xs font-medium uppercase tracking-widest text-faint">Layers</span>
        <span className="text-xs tabular-nums text-faint">{doc.layers.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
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
        {rows.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted">No layers yet</p>
        ) : (
          rows.map((layer) => (
            <div key={layer.id}>
              <LayerRow layer={layer} selected={layer.id === selectedId} />
              {layer.type === "group" && layer.children.length > 0 ? (
                <div className="mb-1 ml-4 border-l border-line pl-1">
                  {layer.children.map((child) => (
                    <LayerRow key={child.id} layer={child} selected={child.id === selectedId} nested />
                  ))}
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function LayerRow({ layer, selected, nested = false }: { layer: Layer; selected: boolean; nested?: boolean }) {
  const select = useStudio((state) => state.select);
  const reorder = useStudio((state) => state.reorder);
  const toggleHide = useStudio((state) => state.toggleHide);
  const toggleLock = useStudio((state) => state.toggleLock);
  const renameLayer = useStudio((state) => state.renameLayer);
  const scrub = useScrub();
  // Items inside a block are listed top-to-bottom in reading order, so "up" moves them earlier.
  const upDirection = nested ? -1 : 1;
  return (
    <div
      onClick={() => select(layer.id)}
      className={cx("mb-1 flex items-center gap-1 rounded-md px-1", selected ? "bg-elevated" : "hover:bg-surface")}
    >
      <button
        type="button"
        aria-label={layer.hidden ? "Show layer" : "Hide layer"}
        onClick={(event) => {
          event.stopPropagation();
          toggleHide(layer.id);
        }}
        className="flex size-9 items-center justify-center text-faint hover:text-fg"
      >
        {layer.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
      <Mark layer={layer} />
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
      <button
        type="button"
        aria-label={nested ? "Move up in block" : "Bring forward"}
        onClick={(event) => {
          event.stopPropagation();
          reorder(layer.id, upDirection);
        }}
        className="flex size-8 items-center justify-center text-faint hover:text-fg"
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
        className="flex size-8 items-center justify-center text-faint hover:text-fg"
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
        className={layer.locked ? "flex size-8 items-center justify-center text-fg" : "flex size-8 items-center justify-center text-faint hover:text-fg"}
      >
        {layer.locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
      </button>
    </div>
  );
}
