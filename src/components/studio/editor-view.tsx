import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  Circle,
  Download,
  ImagePlus,
  Layers,
  Minus,
  Redo2,
  Square,
  Type,
  Undo2,
} from "lucide-react";
import { IconButton, cx, useScrub } from "@/components/studio/controls";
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
  const [shapesOpen, setShapesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const scrub = useScrub();
  const layer = doc?.layers.find((item) => item.id === selectedId) ?? null;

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
        setShapesOpen(false);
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
    setShapesOpen(false);
    useStudio.getState().addShape(shape);
  }

  function openSheet(next: Sheet) {
    setShapesOpen(false);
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

        <div className="shrink-0 border-t border-line lg:hidden">
          {sheet !== "none" ? (
            <div className="flex h-[46svh] flex-col bg-surface">
              <div className="flex h-11 items-center justify-between border-b border-line px-3">
                <span className="text-sm font-medium">{sheet === "layers" ? "Layers" : layer ? layer.name : "Canvas"}</span>
                <button type="button" onClick={() => useStudio.getState().setSheet("none")} className="text-sm text-muted">
                  Done
                </button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{sheet === "layers" ? <LayersPanel /> : <Inspector />}</div>
            </div>
          ) : (
            <>
              {layer ? (
                <div className="flex items-center gap-1 border-b border-line px-2 py-1">
                  <span className="min-w-0 flex-1 truncate px-1 text-xs text-muted">{layer.name}</span>
                  <button type="button" onClick={() => openSheet("inspect")} className="h-10 rounded-md px-3 text-sm text-fg">
                    Edit
                  </button>
                  <button type="button" onClick={() => useStudio.getState().duplicateSelected()} className="h-10 rounded-md px-2 text-sm text-muted">
                    Copy
                  </button>
                  <button type="button" onClick={() => useStudio.getState().reorder(layer.id, 1)} className="h-10 rounded-md px-2 text-sm text-muted">
                    Front
                  </button>
                  <button type="button" onClick={() => useStudio.getState().deleteSelected()} className="h-10 rounded-md px-2 text-sm text-danger">
                    Delete
                  </button>
                </div>
              ) : null}
              <div className="relative grid grid-cols-5 pb-safe">
                <TabButton label="Text" onClick={() => useStudio.getState().addText()}>
                  <Type className="size-5" />
                </TabButton>
                <TabButton label="Image" onClick={() => requestImage("layer")}>
                  <ImagePlus className="size-5" />
                </TabButton>
                <TabButton label="Shape" pressed={shapesOpen} onClick={() => setShapesOpen((open) => !open)}>
                  <Square className="size-5" />
                </TabButton>
                <TabButton label="Layers" onClick={() => openSheet("layers")}>
                  <Layers className="size-5" />
                </TabButton>
                <TabButton label="Canvas" onClick={() => openSheet("inspect")}>
                  <Square className="size-5" />
                </TabButton>
                {shapesOpen ? (
                  <div className="absolute bottom-full left-1/2 z-30 mb-2 w-44 -translate-x-1/2 rounded-md bg-surface p-1 shadow-pop">
                    <ExportItem label="Rectangle" onClick={() => addShape("rect")} />
                    <ExportItem label="Circle" onClick={() => addShape("ellipse")} />
                    <ExportItem label="Line" onClick={() => addShape("line")} />
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
      </div>
    </ImageRequestContext.Provider>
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
      className={cx("flex h-16 flex-col items-center justify-center gap-1 text-xs", pressed ? "text-fg" : "text-muted")}
    >
      {children}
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
