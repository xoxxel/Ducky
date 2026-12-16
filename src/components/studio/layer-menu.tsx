import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Group,
  Image as ImageIcon,
  LibraryBig,
  LogIn, LogOut,
  Palette,
  Pencil,
  Plus,
  Square,
  TextCursorInput,
  Trash2,
  Type,
  Ungroup,
} from "lucide-react";
import { cx } from "@/components/studio/controls";
import { useLibrary } from "@/studio/library";
import { findLayer, useStudio } from "@/studio/store";
import type { GroupLayer, Layer } from "@/studio/types";

type View = "main" | "blocks" | "new" | "rename" | "save";

const MENU_WIDTH = 248;

/** Long-press (touch) / right-click (mouse) menu for a layer on the canvas. */
export function LayerMenu({
  layerId,
  anchor,
  bounds,
  onClose,
}: {
  layerId: string;
  anchor: { x: number; y: number };
  bounds: { w: number; h: number };
  onClose: () => void;
}) {
  const doc = useStudio((state) => state.doc);
  const found = findLayer(doc, layerId);
  const [view, setView] = useState<View>("main");
  const panelRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const openedAt = useRef(Date.now());

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    setHeight(panelRef.current?.offsetHeight ?? 0);
  }, [view, found?.layer.id]);

  if (!doc || !found) return null;
  const { layer, parent } = found;
  const blocks = doc.layers.filter((item): item is GroupLayer => item.type === "group" && item.id !== parent?.id && item.id !== layer.id);
  const store = useStudio.getState;
  const blockCount = doc.layers.filter((item) => item.type === "group").length;

  const left = Math.min(Math.max(8, anchor.x - MENU_WIDTH / 2), Math.max(8, bounds.w - MENU_WIDTH - 8));
  const below = anchor.y + 16;
  const above = anchor.y - 16 - height;
  const preferred = below + height <= bounds.h - 8 || above < 8 ? Math.min(below, Math.max(8, bounds.h - height - 8)) : above;
  // Never let the menu run past the bottom edge (e.g. when opened from a row near the bottom of a list).
  const top = Math.max(8, Math.min(preferred, bounds.h - height - 8));

  function run(action: () => void) {
    action();
    onClose();
  }

  function editInPanel(id: string) {
    run(() => {
      store().select(id);
      store().setSheet("inspect");
    });
  }

  function addToBlock(groupId: string) {
    run(() => store().moveToGroup(layer.id, groupId));
  }

  function createBlock(name: string) {
    run(() => {
      if (parent) store().moveOutOfGroup(layer.id);
      store().wrapInGroup(layer.id, name);
      store().setSheet("inspect");
    });
  }

  return (
    <>
      {/*
        The menu opens while the finger is still down. Android then fires its own long-press
        `contextmenu` (and sometimes a click on release) at whatever is under the finger — this
        backdrop. So the backdrop only closes on a *new* press, never on those follow-up events.
      */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-30 touch-none"
        onPointerDown={(event) => {
          if (Date.now() - openedAt.current < 250) return;
          event.preventDefault();
          onClose();
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div
        ref={panelRef}
        role="menu"
        aria-label={`${layer.name} options`}
        onContextMenu={(event) => event.preventDefault()}
        className="absolute z-40 select-none overflow-hidden rounded-xl bg-surface p-1 shadow-pop [-webkit-touch-callout:none]"
        style={{ left, top, width: MENU_WIDTH }}
      >
        {view === "main" ? (
          <>
            <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-2 text-xs text-muted">
              <LayerIcon layer={layer} />
              <span className="min-w-0 truncate font-medium text-fg">{layer.name}</span>
              {parent ? <span className="ml-auto shrink-0 truncate text-faint">in {parent.name}</span> : null}
            </div>
            {layer.loose ? <MenuItem icon={<LogIn className="size-4 text-accent" />} label="Place in the design" onClick={() => run(() => store().placeLayer(layer.id))} /> : null}
            {layer.type === "group" ? (
              <>
                <MenuItem icon={<Palette className="size-4" />} label="Customize block" onClick={() => editInPanel(layer.id)} />
                <MenuItem icon={<Pencil className="size-4" />} label="Rename" onClick={() => setView("rename")} />
                <MenuItem icon={<Ungroup className="size-4" />} label="Ungroup" onClick={() => run(() => store().ungroup(layer.id))} />
              </>
            ) : (
              <>
                <MenuItem
                  icon={<Group className="size-4 text-accent" />}
                  label={parent ? "Move to another block" : "Add to block"}
                  trailing={<ChevronRight className="size-4 text-faint" />}
                  onClick={() => setView(blocks.length ? "blocks" : "new")}
                />
                {parent ? <MenuItem icon={<LogOut className="size-4" />} label="Take out of block" onClick={() => run(() => store().moveOutOfGroup(layer.id))} /> : null}
                <MenuItem icon={<Pencil className="size-4" />} label="Edit" onClick={() => editInPanel(layer.id)} />
                <MenuItem icon={<TextCursorInput className="size-4" />} label="Rename" onClick={() => setView("rename")} />
              </>
            )}
            <MenuItem icon={<Copy className="size-4" />} label="Duplicate" onClick={() => run(() => {
              store().select(layer.id);
              store().duplicateSelected();
            })} />
            {parent ? null : <MenuItem icon={<ArrowUpToLine className="size-4" />} label="Bring to front" onClick={() => run(() => {
              store().patchDoc((draft) => {
                const index = draft.layers.findIndex((item) => item.id === layer.id);
                const [moved] = index >= 0 ? draft.layers.splice(index, 1) : [];
                if (moved) draft.layers.push(moved);
              });
            })} />}
            <MenuItem icon={<LibraryBig className="size-4" />} label="Save to library" onClick={() => setView("save")} />
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={<Trash2 className="size-4" />} label="Delete" danger onClick={() => run(() => {
              store().select(layer.id);
              store().deleteSelected();
            })} />
          </>
        ) : null}

        {view === "blocks" ? (
          <>
            <SubHeader title={parent ? "Move to block" : "Add to block"} onBack={() => setView("main")} />
            <div className="max-h-56 overflow-y-auto">
              {blocks.map((block) => (
                <MenuItem
                  key={block.id}
                  icon={<Group className="size-4 text-accent" />}
                  label={block.name}
                  trailing={<span className="text-xs tabular-nums text-faint">{block.children.length}</span>}
                  onClick={() => addToBlock(block.id)}
                />
              ))}
            </div>
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={<Plus className="size-4" />} label="New block…" onClick={() => setView("new")} />
          </>
        ) : null}

        {view === "new" ? (
          <NameForm
            title="New block"
            initial={`Block ${blockCount + 1}`}
            submitLabel="Create block"
            hint={`“${layer.name}” goes inside. You can change the block’s color, padding and alignment next.`}
            onBack={() => setView(blocks.length ? "blocks" : "main")}
            onSubmit={createBlock}
          />
        ) : null}

        {view === "save" ? (
          <NameForm
            title="Save to library"
            initial={layer.name}
            submitLabel="Save component"
            hint="Saved components can be added to any design from Library → My components."
            onBack={() => setView("main")}
            onSubmit={(name) => run(() => void useLibrary.getState().saveLayer(layer.id, name))}
          />
        ) : null}

        {view === "rename" ? (
          <NameForm
            title={layer.type === "group" ? "Rename block" : "Rename"}
            initial={layer.name}
            submitLabel="Save"
            onBack={() => setView("main")}
            onSubmit={(name) => run(() => store().renameLayer(layer.id, name, true))}
          />
        ) : null}
      </div>
    </>
  );
}

function LayerIcon({ layer }: { layer: Layer }) {
  const className = "size-4 shrink-0 text-faint";
  if (layer.type === "text") return <Type className={className} />;
  if (layer.type === "image") return <ImageIcon className={className} />;
  if (layer.type === "group") return <Group className="size-4 shrink-0 text-accent" />;
  return <Square className={className} />;
}

function MenuItem({
  icon,
  label,
  onClick,
  trailing,
  danger,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  trailing?: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cx(
        "flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm hover:bg-elevated active:bg-elevated",
        danger ? "text-danger" : "text-fg",
      )}
    >
      <span className={cx("shrink-0", danger ? "text-danger" : "text-muted")}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </button>
  );
}

function SubHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-1 pb-1">
      <button type="button" aria-label="Back" onClick={onBack} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-fg">
        <ChevronLeft className="size-4" />
      </button>
      <span className="text-sm font-medium text-fg">{title}</span>
    </div>
  );
}

function NameForm({
  title,
  initial,
  submitLabel,
  hint,
  onBack,
  onSubmit,
}: {
  title: string;
  initial: string;
  submitLabel: string;
  hint?: string;
  onBack: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const trimmed = name.trim();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed) onSubmit(trimmed);
      }}
      className="flex flex-col gap-2 px-1.5 pb-1.5"
    >
      <SubHeader title={title} onBack={onBack} />
      <input
        autoFocus
        value={name}
        maxLength={48}
        aria-label={title}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setName(event.target.value)}
        className="h-11 rounded-lg bg-bg px-3 text-sm text-fg ring-1 ring-inset ring-line focus-visible:ring-accent"
      />
      {hint ? <p className="px-0.5 text-xs leading-relaxed text-muted">{hint}</p> : null}
      <button
        type="submit"
        disabled={!trimmed}
        className="flex h-11 items-center justify-center gap-2 rounded-lg bg-fg text-sm font-semibold text-bg disabled:opacity-40"
      >
        <Check className="size-4" aria-hidden="true" />
        {submitLabel}
      </button>
    </form>
  );
}
