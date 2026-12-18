import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  ArrowUpToLine,
  ChevronLeft,
  Circle,
  Copy,
  Download,
  Frame,
  GripHorizontal,
  Group,
  ImagePlus,
  Layers,
  LibraryBig,
  LogIn,
  LogOut,
  Minus,
  Pencil,
  Redo2,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Ungroup,
} from "lucide-react";
import { IconButton, cx, useScrub } from "@/components/studio/controls";
import { ColorSamplerProvider } from "@/components/studio/color-sampler";
import { ImageRequestContext, type ImageTarget } from "@/components/studio/image-request";
import { Inspector } from "@/components/studio/inspector";
import { LayersPanel } from "@/components/studio/layers-panel";
import { LibraryPanel, type LibraryTab } from "@/components/studio/library-panel";
import { Stage } from "@/components/studio/stage";
import { AiImage, openAiImage, useAiImageActive } from "@/features/ai-image";
import { downloadBlob, exportPng } from "@/studio/export";
import { readImageFile } from "@/studio/images";
import { exportFileName } from "@/studio/names";
import { findLayer, patchLayer, useStudio } from "@/studio/store";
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
  const [elementsOpen, setElementsOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<LibraryTab | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(55);
  const sheetDrag = useRef<{ pointerId: number; startY: number; startHeight: number; moved: boolean } | null>(null);
  const sheetWasDragged = useRef(false);
  const scrub = useScrub();
  const aiActive = useAiImageActive();
  const found = findLayer(doc, selectedId);
  const layer = found?.layer ?? null;
  const parent = found?.parent ?? null;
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
      // Keys typed to the assistant are its own, not the design's.
      if (target?.closest("[data-agent]")) return;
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
        setElementsOpen(false);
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
      else if (target === "block") {
        const state = useStudio.getState();
        const hit = findLayer(state.doc, state.selectedId);
        const groupId = hit?.layer.type === "group" ? hit.layer.id : hit?.parent?.id;
        if (groupId) state.addImageToGroup(groupId, src);
        else state.addImage(src);
      }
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
      const name = exportFileName(doc, scale);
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

  async function exportDuckyFile() {
    if (!doc) return;
    setExportOpen(false);
    // The file is made from the saved copy, so the last edits have to be in it first.
    await useStudio.getState().flush();
    await useStudio.getState().exportProject(doc.id);
  }

  function addShape(shape: ShapeKind, rounded = false) {
    setElementsOpen(false);
    useStudio.getState().addShape(shape);
    const state = useStudio.getState();
    if (rounded && state.selectedId && state.doc) {
      const radius = Math.round(Math.min(state.doc.width, state.doc.height) * 0.05);
      patchLayer(state.selectedId, (item) => {
        if (item.type === "shape") {
          item.radius = radius;
          item.name = item.name.replace("Rectangle", "Rounded");
        }
      }, false);
    }
  }

  if (!doc) return null;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <ColorSamplerProvider>
      <ImageRequestContext.Provider value={requestImage}>
        <div className="flex h-svh flex-col bg-bg pb-[var(--agent-space,0px)] text-fg">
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
          {/* Up here, so it never covers the design. Desktops always show these settings. */}
          <div className="lg:hidden">
            <IconButton
              label="Canvas settings"
              onClick={() => {
                setElementsOpen(false);
                useStudio.getState().select(null);
                useStudio.getState().setSheet("inspect");
              }}
            >
              <Frame className="size-4" />
            </IconButton>
          </div>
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
                  <div className="mx-3 my-1 h-px bg-line" />
                  <ExportItem label="Ducky file (editable)" onClick={() => void exportDuckyFile()} />
                </div>
              </>
            ) : null}
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-60 shrink-0 flex-col border-r border-line lg:flex">
            <div className="grid grid-cols-3 gap-1 border-b border-line p-2">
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
              <ToolButton label="AI" pressed={aiActive} onClick={() => openAiImage()}>
                <Sparkles className="size-4" />
              </ToolButton>
            </div>
            <div className="border-b border-line p-2">
              <button
                type="button"
                aria-pressed={libraryTab !== null}
                onClick={() => setLibraryTab((tab) => (tab ? null : "icons"))}
                className={cx(
                  "flex h-11 w-full items-center gap-2.5 rounded-md px-3 text-sm transition-colors",
                  libraryTab ? "bg-elevated text-fg" : "text-muted hover:bg-elevated hover:text-fg",
                )}
              >
                <LibraryBig className="size-4" aria-hidden="true" />
                <span className="flex-1 text-left">Library</span>
                <span className="text-xs text-faint">Icons · Blocks</span>
              </button>
            </div>
            <LayersPanel />
          </aside>
          <Stage />
          <aside className="hidden w-72 shrink-0 flex-col border-l border-line lg:flex">
            <Inspector />
          </aside>
        </div>

        <div className={cx("relative shrink-0 lg:hidden", sheet !== "none" ? "border-t border-line" : "bg-stage px-3 pb-dock pt-2")}>
          {sheet !== "none" ? (
            <div
              className={`flex flex-col bg-surface ${sheetDrag.current?.moved ? "" : "transition-[height] duration-200 ease-out motion-reduce:transition-none"}`}
              style={{ height: `${sheetHeight}svh`, maxHeight: "calc(100svh - 18.75rem)" }}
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
                <button type="button" onClick={() => useStudio.getState().setSheet("none")} className="min-h-11 rounded-md px-2 text-sm text-muted hover:text-fg">
                  Done
                </button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{sheet === "layers" ? <LayersPanel /> : <Inspector />}</div>
            </div>
          ) : (
            <>
              {elementsOpen ? (
                <>
                  <button type="button" aria-label="Close elements" className="fixed inset-0 z-30 cursor-default" onClick={() => setElementsOpen(false)} />
                  <div
                    role="dialog"
                    aria-label="Elements"
                    className="absolute inset-x-3 bottom-full z-40 mb-1.5 grid grid-cols-5 rounded-2xl bg-surface p-1.5 shadow-pop"
                  >
                    <ElementTile label="Image" onClick={() => {
                      setElementsOpen(false);
                      requestImage("layer");
                    }}>
                      <rect x="4" y="6" width="24" height="20" rx="3" />
                      <circle cx="11.5" cy="13" r="2" />
                      <path d="m5 23 6.5-5 4 3 5.5-5.5L28 21" />
                    </ElementTile>
                    <ElementTile label="Square" onClick={() => addShape("rect")}>
                      <rect x="6" y="6" width="20" height="20" />
                    </ElementTile>
                    <ElementTile label="Rounded" onClick={() => addShape("rect", true)}>
                      <rect x="6" y="6" width="20" height="20" rx="6" />
                    </ElementTile>
                    <ElementTile label="Circle" onClick={() => addShape("ellipse")}>
                      <circle cx="16" cy="16" r="10.5" />
                    </ElementTile>
                    <ElementTile label="Line" onClick={() => addShape("line")}>
                      <path d="M5 16h22" />
                    </ElementTile>
                  </div>
                </>
              ) : null}
              <div className="overflow-hidden rounded-2xl bg-surface shadow-pop">
                {layer ? (
                  <div className="flex items-center gap-0.5 border-b border-line px-1.5 py-1">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 text-xs text-muted">
                      {parent ? <Group className="size-3.5 shrink-0 text-accent" aria-hidden="true" /> : null}
                      <span className="truncate">{layer.name}</span>
                    </span>
                    {layer.loose ? (
                      <ActionButton label="Place" onClick={() => useStudio.getState().placeLayer(layer.id)}>
                        <LogIn className="size-4" />
                      </ActionButton>
                    ) : null}
                    <ActionButton label="Edit" onClick={() => useStudio.getState().setSheet("inspect")}>
                      <Pencil className="size-4" />
                    </ActionButton>
                    <ActionButton label="Copy" onClick={() => useStudio.getState().duplicateSelected()}>
                      <Copy className="size-4" />
                    </ActionButton>
                    {parent ? (
                      <ActionButton label="Take out" onClick={() => useStudio.getState().moveOutOfGroup(layer.id)}>
                        <LogOut className="size-4" />
                      </ActionButton>
                    ) : layer.type === "group" ? (
                      <ActionButton label="Ungroup" onClick={() => useStudio.getState().ungroup(layer.id)}>
                        <Ungroup className="size-4" />
                      </ActionButton>
                    ) : layer.loose ? null : (
                      <ActionButton label="Block" onClick={() => useStudio.getState().wrapInGroup(layer.id)}>
                        <Group className="size-4" />
                      </ActionButton>
                    )}
                    {parent || layer.loose ? null : (
                      <ActionButton label="Front" onClick={() => useStudio.getState().reorder(layer.id, 1)}>
                        <ArrowUpToLine className="size-4" />
                      </ActionButton>
                    )}
                    <ActionButton label="Delete" danger onClick={() => useStudio.getState().deleteSelected()}>
                      <Trash2 className="size-4" />
                    </ActionButton>
                  </div>
                ) : null}
                <div className="grid grid-cols-5">
                  <TabButton label="Text" onClick={() => useStudio.getState().addText()}>
                    <Type className="size-5" />
                  </TabButton>
                  <TabButton label="Elements" pressed={elementsOpen} onClick={() => setElementsOpen((open) => !open)}>
                    <Shapes className="size-5" />
                  </TabButton>
                  <TabButton label="AI" pressed={aiActive} onClick={() => {
                    setElementsOpen(false);
                    openAiImage();
                  }}>
                    <Sparkles className="size-5" />
                  </TabButton>
                  <TabButton label="Library" pressed={libraryTab !== null} onClick={() => {
                    setElementsOpen(false);
                    setLibraryTab("icons");
                  }}>
                    <LibraryBig className="size-5" />
                  </TabButton>
                  <TabButton label="Layers" onClick={() => {
                    setElementsOpen(false);
                    useStudio.getState().setSheet("layers");
                  }}>
                    <Layers className="size-5" />
                  </TabButton>
                </div>
              </div>
            </>
          )}
        </div>
        {libraryTab ? <LibraryPanel tab={libraryTab} onTab={setLibraryTab} onClose={() => setLibraryTab(null)} /> : null}
        <AiImage />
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

function ToolButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cx("flex h-14 flex-col items-center justify-center gap-1 rounded-md hover:bg-elevated", pressed ? "text-accent" : "text-muted hover:text-fg")}
    >
      {children}
      <span className="text-xs leading-none">{label}</span>
    </button>
  );
}

function TabButton({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={cx("flex h-15 flex-col items-center justify-center gap-1 text-xs focus-visible:-outline-offset-4 active:bg-elevated", pressed ? "text-accent" : "text-muted")}
    >
      {children}
      {label}
    </button>
  );
}

function ActionButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "flex h-12 min-w-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-[11px] leading-none active:bg-elevated",
        danger ? "text-danger" : "text-muted",
      )}
    >
      {children}
      {label}
    </button>
  );
}

/** `children` is the element itself, drawn in a 32 × 32 box. */
function ElementTile({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs text-muted active:bg-elevated active:text-fg"
    >
      <svg viewBox="0 0 32 32" className="size-7 text-fg" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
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
