import { useEffect, useRef, useState } from "react";
import { Check, Plus, Trash2, Upload, X } from "lucide-react";
import { idbAllSvgComponents, idbDeleteSvgComponent, idbPutSvgComponent, type SvgComponentRecord } from "@/studio/idb";
import { uid } from "@/studio/palette";
import { tintSvgSource } from "@/studio/images";

type ComponentLibraryProps = {
  onClose: () => void;
  onAdd: (src: string, color: string) => void;
};

const DEFAULT_COLOR = "#202124";

export function ComponentLibrary({ onClose, onAdd }: ComponentLibraryProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<SvgComponentRecord[]>([]);
  const [draft, setDraft] = useState<{ src: string; name: string } | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void idbAllSvgComponents()
      .then((records) => {
        if (active) setItems(records.sort((a, b) => b.createdAt - a.createdAt));
      })
      .catch(() => {
        if (active) setError("Couldn’t load your components on this device.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function readSvg(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > 1_000_000) {
      setError("SVG files must be smaller than 1 MB.");
      return;
    }
    try {
      const source = sanitizeSvg(await file.text());
      setDraft({ src: svgDataUrl(source), name: file.name.replace(/\.svg$/i, "").slice(0, 48) || "New component" });
    } catch {
      setError("Choose a valid SVG file to add a component.");
    }
  }

  async function saveDraft() {
    if (!draft || !draft.name.trim()) return;
    const component: SvgComponentRecord = {
      id: uid(),
      name: draft.name.trim().slice(0, 48),
      src: draft.src,
      createdAt: Date.now(),
    };
    try {
      await idbPutSvgComponent(component);
      setItems((current) => [component, ...current]);
      setDraft(null);
    } catch {
      setError("Couldn’t save this component. Try a smaller SVG file.");
    }
  }

  async function changeColor(item: SvgComponentRecord, color: string) {
    setColors((current) => ({ ...current, [item.id]: color }));
    try {
      await idbPutSvgComponent({ ...item, color });
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, color } : entry));
    } catch {
      setError("Couldn’t save that component color.");
    }
  }

  async function deleteItem(id: string) {
    try {
      await idbDeleteSvgComponent(id);
      setItems((current) => current.filter((item) => item.id !== id));
    } catch {
      setError("Couldn’t remove that component.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/55" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="component-library-title" className="flex max-h-[88svh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-pop pb-safe">
        <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <div>
            <h2 id="component-library-title" className="text-base font-semibold">SVG components</h2>
            <p className="mt-0.5 text-xs text-muted">Reusable artwork saved on this device</p>
          </div>
          <button type="button" aria-label="Close component library" onClick={onClose} className="flex size-11 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-fg"><X className="size-5" /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          <input ref={fileRef} type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(event) => { void readSvg(event.target.files?.[0]); event.currentTarget.value = ""; }} />
          {draft ? (
            <div className="mb-4 rounded-lg bg-bg p-3 ring-1 ring-inset ring-line">
              <div className="flex items-center gap-3">
                <span className="flex size-16 shrink-0 items-center justify-center rounded-md bg-stage p-2">
                  <img src={draft.src} alt="SVG component preview" className="max-h-full max-w-full object-contain" />
                </span>
                <label className="min-w-0 flex-1 text-xs text-muted">
                  Component name
                  <input value={draft.name} maxLength={48} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg ring-1 ring-inset ring-line" />
                </label>
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={!draft.name.trim()} onClick={() => void saveDraft()} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-fg px-3 text-sm font-medium text-bg disabled:opacity-40"><Check className="size-4" />Save component</button>
                <button type="button" onClick={() => setDraft(null)} className="min-h-11 rounded-md px-3 text-sm text-muted hover:bg-elevated">Cancel</button>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium uppercase tracking-widest text-faint">Your library</p>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-11 items-center gap-2 rounded-md bg-elevated px-3 text-sm font-medium text-fg hover:bg-raised"><Upload className="size-4" />Add SVG</button>
          </div>

          {error ? <p role="alert" className="mt-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
          {loading ? <p role="status" className="py-8 text-center text-sm text-muted">Loading components…</p> : items.length ? (
            <ul className="mt-3 flex flex-col gap-2">
              {items.map((item) => {
                const color = colors[item.id] ?? item.color ?? DEFAULT_COLOR;
                return (
                  <li key={item.id} className="flex items-center gap-3 rounded-lg bg-bg p-2.5 ring-1 ring-inset ring-line">
                    <span className="flex size-14 shrink-0 items-center justify-center rounded-md bg-stage p-2">
                      <img src={tintSvgSource(item.src, color)} alt={`${item.name} preview`} className="max-h-full max-w-full object-contain" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-fg">{item.name}</p>
                      <label className="mt-1 flex items-center gap-2 text-xs text-muted">
                        <span>Color</span>
                        <input type="color" aria-label={`${item.name} color`} value={color} onChange={(event) => { const nextColor = event.currentTarget.value; void changeColor(item, nextColor); }} className="size-11 cursor-pointer rounded border-0 bg-transparent p-0" />
                      </label>
                    </div>
                    <button type="button" aria-label={`Add ${item.name} to canvas`} onClick={() => onAdd(item.src, color)} className="flex size-11 shrink-0 items-center justify-center rounded-md bg-fg text-bg hover:opacity-90"><Plus className="size-5" /></button>
                    <button type="button" aria-label={`Delete ${item.name}`} onClick={() => void deleteItem(item.id)} className="flex size-11 shrink-0 items-center justify-center rounded-md text-faint hover:bg-elevated hover:text-danger"><Trash2 className="size-4" /></button>
                  </li>
                );
              })}
            </ul>
          ) : !draft ? (
            <div className="mt-3 flex flex-col items-center rounded-lg bg-bg px-4 py-9 text-center ring-1 ring-inset ring-line">
              <span className="flex size-11 items-center justify-center rounded-md bg-elevated text-muted"><Upload className="size-5" /></span>
              <p className="mt-3 text-sm font-medium">No components yet</p>
              <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted">Add an SVG once and reuse it in any design. Each one keeps its own name and color.</p>
              <button type="button" onClick={() => fileRef.current?.click()} className="mt-4 flex min-h-11 items-center gap-2 rounded-md bg-fg px-4 text-sm font-medium text-bg"><Plus className="size-4" />Add your first SVG</button>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function sanitizeSvg(source: string): string {
  const document = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = document.documentElement;
  if (root.localName.toLowerCase() !== "svg" || document.querySelector("parsererror")) throw new Error("Invalid SVG");
  document.querySelectorAll("script, foreignObject, iframe, object, embed").forEach((node) => node.remove());
  document.querySelectorAll("style").forEach((node) => {
    if (/@import|url\(\s*["']?\s*(?:https?:|\/\/|javascript:|data:)/i.test(node.textContent ?? "")) node.remove();
  });
  for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith("on") || name === "xml:base") {
        element.removeAttribute(attribute.name);
        continue;
      }
      if ((name === "href" || name.endsWith(":href")) && value && !value.startsWith("#")) {
        element.removeAttribute(attribute.name);
        continue;
      }
      if (/url\(\s*["']?\s*(?:https?:|\/\/|javascript:|data:)/i.test(value) || /@import/i.test(value)) {
        element.removeAttribute(attribute.name);
      }
    }
  }
  return new XMLSerializer().serializeToString(root);
}

function svgDataUrl(source: string): string {
  const bytes = new TextEncoder().encode(source);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}
