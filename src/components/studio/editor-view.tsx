import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  ChevronLeft,
  Circle,
  Copy,
  Download,
  GripHorizontal,
  ImagePlus,
  Layers,
  Minus,
  MoreHorizontal,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import { IconButton, cx, useScrub } from "@/components/studio/controls";
import { ColorSamplerProvider } from "@/components/studio/color-sampler";
import { ComponentLibrary } from "@/components/studio/component-library";
import { ImageRequestContext, type ImageTarget } from "@/components/studio/image-request";
import { Inspector } from "@/components/studio/inspector";
import { LayersPanel } from "@/components/studio/layers-panel";
import { Stage } from "@/components/studio/stage";
import { downloadBlob, exportPng, fileName } from "@/studio/export";
import { readImageFile } from "@/studio/images";
import { useStudio, type Sheet } from "@/studio/store";
import type { ShapeKind } from "@/studio/types";

export function EditorView() {
  const doc = useStudio((state) => state.doc);
  const selectedId = useStudio((state) => state.selectedId);
  const sheet = useStudio((state) => state.sheet);
  const past = useStudio((state) => state.past.length);
  const future = useStudio((state) => state.future.length);
  const fileRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<ImageTarget>("layer");
  const [exportOpen, setExportOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [componentsOpen, setComponentsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(55);
  const sheetDrag = useRef<{ pointerId: number; startY: number; startHeight: number; moved: boolean } | null>(null);
  const sheetWasDragged = useRef(false);
  const scrub = useScrub();
  const layer = doc?.layers.find((item) => item.id === selectedId) ?? null;
  const maxSheetHeight = typeof window === "undefined" ? 78 : Math.max(48, Math.min(92, ((window.innerHeight - 300) / window.innerHeight) * 100));

  useEffect(() => {
    if (sheet !== "none") setSheetHeight(55);
  }, [sheet]);

  useEffect(() => {
    setSheetHeight((height) => Math.min(height, maxSheetHeight));
  }, [maxSheetHeight]);

  function onSheetPointerDown(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    sheetDrag.current = { pointerId: event.pointerId, startY: event.clientY, startHeight: sheetHeight, moved: false };
  }

  function onSheetPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = sheetDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = ((drag.startY - event.clientY) / Math.max(1, window.innerHeight)) * 100;
    if (Math.abs(delta) > 1) drag.moved = true;
    setSheetHeight(Math.min(maxSheetHeight, Math.max(22, drag.startHeight + delta)));
  }

  function onSheetPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const drag = sheetDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    sheetDrag.current = null;
    if (!drag.moved) return;
    sheetWasDragged.current = true;
    const currentHeight = Math.min(maxSheetHeight, Math.max(22, drag.startHeight + ((drag.startY - event.clientY) / Math.max(1, window.innerHeight)) * 100));
    const snaps = [24, 55, maxSheetHeight];
    setSheetHeight(snaps.reduce((nearest, point) => Math.abs(point - currentHeight) < Math.abs(nearest - currentHeight) ? point : nearest, snaps[0]!));
  }

  function resizeSheetByKeyboard(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setSheetHeight((height) => Math.min(maxSheetHeight, Math.max(22, height + (event.key === "ArrowUp" ? 8 : -8))));
    } else if (event.key === "Home") {
      event.preventDefault();
      setSheetHeight(24);
    } else if (event.key === "End") {
      event.preventDefault();
      setSheetHeight(maxSheetHeight);
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target?.closest("input, textarea, select");
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) useStudio.getState().redo();
        else useStudio.getState().undo();
        return;
      }
      if (typing) return;
      if (meta && event.key.toLowerCase() === "d") {
        event.preventDefault();
        useStudio.getState().duplicateSelected();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && useStudio.getState().selectedId) {
        event.preventDefault();
        useStudio.getState().deleteSelected();
        return;
      }
      if (event.key === "Escape") {
        useStudio.getState().stopEditing();
        useStudio.getState().select(null);
        useStudio.getState().setSheet("none");
        setExportOpen(false);
        setQuickActionsOpen(false);
        setComponentsOpen(false);
        return;
      }
      if ((event.key === "[" || event.key === "]") && useStudio.getState().selectedId) {
        useStudio.getState().reorder(useStudio.getState().selectedId!, event.key === "]" ? 1 : -1);
        return;
      }
      const step = event.shiftKey ? 10 : 1;
      const delta =
        event.key === "ArrowLeft"
          ? [-step, 0]
          : event.key === "ArrowRight"
            ? [step, 0]
            : event.key === "ArrowUp"
              ? [0, -step]
              : event.key === "ArrowDown"
                ? [0, step]
                : null;
      if (!delta || !useStudio.getState().selectedId) return;
      const current = useStudio.getState().doc?.layers.find((item) => item.id === useStudio.getState().selectedId);
      if (!current || current.locked) return;
      event.preventDefault();
      if (!event.repeat) useStudio.getState().beginGesture();
      useStudio.getState().nudgeSelected(delta[0], delta[1]);
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.key.startsWith("Arrow")) useStudio.getState().endGesture();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, []);

  function requestImage(target: ImageTarget) {
    targetRef.current = target;
    if (fileRef.current) {
      fileRef.current.value = "";
      fileRef.current.click();
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      const src = await readImageFile(file);
      const target = targetRef.current;
      if (target === "background") useStudio.getState().setBackgroundImage(src);
      else if (target === "replace") useStudio.getState().replaceImage(src);
      else useStudio.getState().addImage(src);
    } catch {
      useStudio.getState().showToast("Couldn’t read that image.");
    }
  }

  async function runExport(mode: "1" | "2" | "copy" | "share") {
    if (!doc || busy) return;
    setBusy(true);
    setExportOpen(false);
    try {
      const scale = mode === "2" ? 2 : 1;
      const blob = await exportPng(doc, scale);
      const name = fileName(doc, scale);
      if (mode === "copy") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        useStudio.getState().showToast("Copied to clipboard");
        return;
      }
      if (mode === "share" && typeof navigator.share === "function") {
        const file = new File([blob], name, { type: "image/png" });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: doc.title });
          return;
        }
      }
      downloadBlob(blob, name);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      useStudio.getState().showToast("Couldn’t export that design.");
    } finally {
      setBusy(false);
    }
  }

  function addShape(shape: ShapeKind) {
    setQuickActionsOpen(false);
    useStudio.getState().addShape(shape);
  }

  function addComponent(src: string, color: string) {
    useStudio.getState().addImage(src);
    const id = useStudio.getState().selectedId;
    if (id) {
      useStudio.getState().patchDoc((draft) => {
        const inserted = draft.layers.find((item) => item.id === id);
        if (inserted?.type === "image") inserted.tint = color;
      }, false);
    }
    setComponentsOpen(false);
  }

  function openSheet(next: Sheet) {
    setQuickActionsOpen(false);
    if (next === "inspect" && useStudio.getState().selectedId) {
      useStudio.getState().setSheet("inspect");
      return;
    }
    if (next === "inspect") useStudio.getState().select(null);
    useStudio.getState().setSheet(next);
  }

  if (!doc) return null;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <ColorSamplerProvider>
      <ImageRequestContext.Provider value={requestImage}>
        <div className="flex h-svh flex-col bg-bg text-fg">
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-2 pt-safe">
          <button
            type="button"
            onClick={() => useStudio.getState().closeEditor()}
            className="flex h-11 items-center gap-1 rounded-md px-2 text-sm text-muted hover:bg-elevated hover:text-fg"
          >
            <ChevronLeft className="size-4" />
            <span className="hidden sm:inline">Designs</span>
          </button>
          <input
            value={doc.title}
            aria-label="Design name"
            maxLength={80}
            onChange={(event) => {
              const title = event.target.value;
              scrub.change(() => useStudio.getState().patchDoc((draft) => {
                draft.title = title;
              }, false));
            }}
            onBlur={() => scrub.end()}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm font-medium text-fg outline-none"
          />
          <IconButton label="Undo" disabled={past === 0} onClick={() => useStudio.getState().undo()}>
            <Undo2 className="size-4" />
          </IconButton>
          <IconButton label="Redo" disabled={future === 0} onClick={() => useStudio.getState().redo()}>
            <Redo2 className="size-4" />
          </IconButton>
          <div className="relative">
            <button
              type="button"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen((open) => !open)}
              className="flex h-10 items-center gap-2 rounded-md bg-fg px-3 text-sm font-medium text-bg hover:opacity-90"
            >
              <Download className="size-4 sm:hidden" />
              <span className="hidden sm:inline">{busy ? "Exporting" : "Export"}</span>
              <span className="sm:hidden">{busy ? "…" : "Export"}</span>
            </button>
            {exportOpen ? (
              <>
                <button type="button" aria-label="Close export menu" className="fixed inset-0 z-30 cursor-default" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 z-40 mt-2 w-64 rounded-md bg-surface p-1 shadow-pop">
                  <ExportItem label={`PNG · ${doc.width}×${doc.height}`} onClick={() => void runExport("1")} />
                  <ExportItem label={`PNG · ${doc.width * 2}×${doc.height * 2}`} onClick={() => void runExport("2")} />
                  <ExportItem label="Copy image" onClick={() => void runExport("copy")} />
                  {canShare ? <ExportItem label="Share" onClick={() => void runExport("share")} /> : null}
                </div>
              </>
            ) : null}
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-60 shrink-0 flex-col border-r border-line lg:flex">
            <div className="grid grid-cols-5 gap-1 border-b border-line p-2">
              <ToolButton label="Text" onClick={() => useStudio.getState().addText()}>
                <Type className="size-4" />
              </ToolButton>
              <ToolButton label="Image" onClick={() => requestImage("layer")}>
                <ImagePlus className="size-4" />
              </ToolButton>
              <ToolButton label="Rect" onClick={() => addShape("rect")}>
                <Square className="size-4" />
              </ToolButton>
              <ToolButton label="Circle" onClick={() => addShape("ellipse")}>
                <Circle className="size-4" />
              </ToolButton>
              <ToolButton label="Line" onClick={() => addShape("line")}>
                <Minus className="size-4" />
              </ToolButton>
            </div>
            <LayersPanel />
          </aside>
          <Stage />
          <aside className="hidden w-72 shrink-0 flex-col border-l border-line lg:flex">
            <Inspector />
          </aside>
        </div>

        <div className="fixed bottom-0 right-0 z-40 flex flex-col items-end gap-3 p-4 pb-safe lg:hidden">
          {sheet !== "none" ? (
            <div
              className={`flex w-[min(100vw-2rem,28rem)] flex-col overflow-hidden rounded-t-xl bg-surface shadow-pop ${sheetDrag.current?.moved ? "" : "transition-[height] duration-200 ease-out motion-reduce:transition-none"}`}
              style={{ height: `${sheetHeight}svh`, maxHeight: "calc(100svh - 10rem)" }}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-line px-3">
                <button
                  type="button"
                  role="slider"
                  aria-label="Resize editor panel"
                  aria-valuemin={22}
                  aria-valuemax={Math.round(maxSheetHeight)}
                  aria-valuenow={Math.round(sheetHeight)}
                  aria-valuetext={`${Math.round(sheetHeight)} percent of screen height`}
                  onPointerDown={onSheetPointerDown}
                  onPointerMove={onSheetPointerMove}
                  onPointerUp={onSheetPointerUp}
                  onPointerCancel={onSheetPointerUp}
                  onKeyDown={resizeSheetByKeyboard}
                  onClick={() => {
                    if (sheetWasDragged.current) {
                      sheetWasDragged.current = false;
                      return;
                    }
                    setSheetHeight((height) => height >= 75 ? 55 : maxSheetHeight);
                  }}
                  className="flex min-h-11 min-w-14 touch-none items-center justify-center rounded-md text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <GripHorizontal className="size-5" aria-hidden="true" />
                  <span className="sr-only">Drag up or down to resize. Use arrow keys, Home, or End.</span>
                </button>
                <span className="min-w-0 flex-1 truncate px-2 text-sm font-medium">{sheet === "layers" ? "Layers" : layer ? layer.name : "Canvas"}</span>
                <button type="button" onClick={() => useStudio.getState().setSheet("none")} className="min-h-11 rounded-md px-2 text-sm text-muted hover:text-fg">Done</button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{sheet === "layers" ? <LayersPanel /> : <Inspector />}</div>
            </div>
          ) : null}
          {quickActionsOpen ? (
            <>
              <button type="button" aria-label="Close quick actions" className="fixed inset-0 z-30 cursor-default" onClick={() => setQuickActionsOpen(false)} />
              <div className="relative z-40 flex max-h-[68svh] w-[min(28rem,calc(100vw_-_2rem))] flex-col overflow-y-auto rounded-xl bg-surface p-2 shadow-pop">
                {layer ? (
                  <div className="mb-1 border-b border-line pb-2">
                    <p className="truncate px-3 py-2 text-xs font-medium text-faint">{layer.name}</p>
                    <QuickAction label="Edit selected" onClick={() => openSheet("inspect")}><Type className="size-4" /></QuickAction>
                    <QuickAction label="Duplicate" onClick={() => { setQuickActionsOpen(false); useStudio.getState().duplicateSelected(); }}><Copy className="size-4" /></QuickAction>
                    <QuickAction label="Bring to front" onClick={() => { setQuickActionsOpen(false); useStudio.getState().reorder(layer.id, 1); }}><Square className="size-4" /></QuickAction>
                    <QuickAction label="Delete selected" danger onClick={() => { setQuickActionsOpen(false); useStudio.getState().deleteSelected(); }}><Trash2 className="size-4" /></QuickAction>
                  </div>
                ) : null}
                <QuickAction label="Add text" onClick={() => { setQuickActionsOpen(false); useStudio.getState().addText(); }}><Type className="size-4" /></QuickAction>
                <QuickAction label="Add image" onClick={() => { setQuickActionsOpen(false); requestImage("layer"); }}><ImagePlus className="size-4" /></QuickAction>
                <QuickAction label="Rectangle" onClick={() => addShape("rect")}><Square className="size-4" /></QuickAction>
                <QuickAction label="Circle" onClick={() => addShape("ellipse")}><Circle className="size-4" /></QuickAction>
                <QuickAction label="Line" onClick={() => addShape("line")}><Minus className="size-4" /></QuickAction>
                <QuickAction label="Components" onClick={() => { setQuickActionsOpen(false); setComponentsOpen(true); }}><ImagePlus className="size-4" /></QuickAction>
                <QuickAction label="Layers" onClick={() => openSheet("layers")}><Layers className="size-4" /></QuickAction>
                <QuickAction label="Canvas" onClick={() => openSheet("inspect")}><Square className="size-4" /></QuickAction>
              </div>
            </>
          ) : null}
          <button
            type="button"
            aria-label={quickActionsOpen ? "Close quick actions" : "Open quick actions"}
            aria-expanded={quickActionsOpen}
            onClick={() => setQuickActionsOpen((open) => !open)}
            className="relative z-40 flex size-14 items-center justify-center rounded-full bg-fg text-bg shadow-pop transition-transform active:scale-95"
          >
            <MoreHorizontal className="size-6" aria-hidden="true" />
          </button>
        </div>
        {componentsOpen ? <ComponentLibrary onClose={() => setComponentsOpen(false)} onAdd={addComponent} /> : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.svg,image/svg+xml"
          className="hidden"
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
        </div>
      </ImageRequestContext.Provider>
    </ColorSamplerProvider>
  );
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="flex h-14 flex-col items-center justify-center gap-1 rounded-md text-muted hover:bg-elevated hover:text-fg"
    >
      {children}
      <span className="text-xs leading-none">{label}</span>
    </button>
  );
}

function QuickAction({ label, onClick, danger = false, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cx("flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition-colors hover:bg-elevated", danger ? "text-danger" : "text-fg")}>
      <span className="flex size-5 items-center justify-center text-muted">{children}</span>
      {label}
    </button>
  );
}

function ExportItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 w-full items-center rounded-sm px-3 text-left text-sm text-fg hover:bg-elevated">
      {label}
    </button>
  );
}
