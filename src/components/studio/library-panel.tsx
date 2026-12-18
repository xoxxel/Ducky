import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ImagePlus, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { Segmented } from "@/components/studio/controls";
import { idbAssetDelete, idbAssetsAll, type Asset } from "@/studio/idb";
import { imageSources, readImageFile } from "@/studio/images";
import { loadIcons, previewLayer, readSvgFile, searchIcons, useLibrary, type Icon } from "@/studio/library";
import { PRESETS, PRESET_UNIT, buildPreset, type PresetLang } from "@/studio/presets";
import { findLayer, useStudio } from "@/studio/store";
import type { LibraryItem } from "@/studio/types";

export type LibraryTab = "icons" | "blocks" | "images" | "mine";

const TABS: { value: LibraryTab; label: string }[] = [
  { value: "icons", label: "Icons" },
  { value: "blocks", label: "Blocks" },
  { value: "images", label: "Images" },
  { value: "mine", label: "Saved" },
];

/** On phones the canvas is hidden behind the panel, so it closes after adding. */
function isPhone() {
  return typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches;
}

export function LibraryPanel({ tab, onTab, onClose }: { tab: LibraryTab; onTab: (tab: LibraryTab) => void; onClose: () => void }) {
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const added = () => {
    if (isPhone()) onClose();
  };

  return (
    <>
      <button type="button" aria-label="Close library" className="fixed inset-0 z-40 cursor-default bg-black/40 lg:bg-black/20" onClick={onClose} />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-title"
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85svh] min-h-[60svh] flex-col overflow-hidden rounded-t-2xl bg-surface pb-safe shadow-pop lg:inset-x-auto lg:bottom-0 lg:left-60 lg:top-14 lg:max-h-none lg:min-h-0 lg:w-[22rem] lg:rounded-none lg:border-r lg:border-line lg:pb-0"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
          <h2 id="library-title" className="text-base font-semibold">
            Library
          </h2>
          <button
            type="button"
            aria-label="Close library"
            onClick={onClose}
            className="flex size-10 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-fg"
          >
            <X className="size-5" />
          </button>
        </header>
        <div className="shrink-0 px-4 pb-3">
          <Segmented label="Library section" value={tab} options={TABS} onChange={onTab} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col border-t border-line">
          {tab === "icons" ? <IconsTab onAdded={added} /> : null}
          {tab === "blocks" ? <BlocksTab onAdded={added} /> : null}
          {tab === "images" ? <ImagesTab onAdded={added} /> : null}
          {tab === "mine" ? <MineTab onAdded={added} /> : null}
        </div>
      </section>
    </>
  );
}

/* ---------- Images: the Assets store ---------- */

function ImagesTab({ onAdded }: { onAdded: () => void }) {
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const projects = useStudio((state) => state.projects);
  const doc = useStudio((state) => state.doc);
  const fileRef = useRef<HTMLInputElement>(null);

  async function reload() {
    try {
      // Pictures of the open design reach the store when it's saved.
      await useStudio.getState().flush();
      setAssets(await idbAssetsAll());
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const used = useMemo(() => {
    const sources = new Set<string>();
    for (const design of doc ? [...projects, doc] : projects) for (const src of imageSources(design)) sources.add(src);
    return sources;
  }, [projects, doc]);

  async function upload(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    let added = 0;
    for (const file of files) {
      try {
        useStudio.getState().addImage(await readImageFile(file));
        added += 1;
      } catch {
        useStudio.getState().showToast(`Couldn’t read ${file.name}.`);
      }
    }
    setBusy(false);
    if (added) {
      await reload();
      onAdded();
    }
  }

  return (
    <>
      <div className="shrink-0 p-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-2 text-sm text-fg ring-1 ring-inset ring-line hover:bg-elevated disabled:opacity-40"
        >
          <ImagePlus className="size-4" aria-hidden="true" />
          {busy ? "Adding…" : "Upload images"}
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            void upload(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {failed ? <Empty>Couldn’t open the images on this device.</Empty> : null}
        {!assets && !failed ? <Empty>Loading images…</Empty> : null}
        {assets && assets.length === 0 ? <Empty>Pictures you use in designs are kept here, so you can add them again.</Empty> : null}
        <ul className="grid grid-cols-3 gap-2">
          {(assets ?? []).map((asset) => (
            <li key={asset.id} className="relative">
              <button
                type="button"
                aria-label="Add this picture"
                onClick={() => {
                  useStudio.getState().addImage(asset.src);
                  onAdded();
                }}
                className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-stage ring-1 ring-inset ring-line hover:ring-line-strong"
              >
                <img src={asset.src} alt="" loading="lazy" className="max-h-[88%] max-w-[88%] object-contain" />
              </button>
              {used.has(asset.src) ? null : (
                <button
                  type="button"
                  aria-label="Remove this picture"
                  title="Not used in any design"
                  onClick={async () => {
                    if (await idbAssetDelete(asset.id)) setAssets((list) => list?.filter((item) => item.id !== asset.id) ?? null);
                    else useStudio.getState().showToast("A design or one of its earlier versions uses this picture.");
                  }}
                  className="absolute right-0 top-0 flex size-10 items-center justify-center rounded-lg text-muted hover:text-danger"
                >
                  <span className="flex size-7 items-center justify-center rounded-full bg-surface/90 shadow-ring">
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/* ---------- Icons ---------- */

const PAGE = 120;

function IconsTab({ onAdded }: { onAdded: () => void }) {
  const [icons, setIcons] = useState<Icon[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    loadIcons()
      .then((list) => active && setIcons(list))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const results = useMemo(() => (icons ? searchIcons(icons, query) : []), [icons, query]);

  useEffect(() => setLimit(PAGE), [query]);

  // Render icons in pages as the list scrolls, so opening the tab stays fast on phones.
  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setLimit((current) => current + PAGE);
    }, { rootMargin: "400px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [icons, results.length]);

  return (
    <>
      <div className="shrink-0 p-3">
        <SearchBox value={query} onChange={setQuery} placeholder={icons ? `Search ${icons.length} icons` : "Search icons"} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {failed ? <Empty>Couldn’t load the icons. Check your connection and reopen the library.</Empty> : null}
        {!icons && !failed ? <Empty>Loading icons…</Empty> : null}
        {icons && results.length === 0 ? <Empty>No icons match “{query}”.</Empty> : null}
        <div className="grid grid-cols-6 gap-1 lg:grid-cols-5">
          {results.slice(0, limit).map((icon) => (
            <button
              key={icon.name}
              type="button"
              title={icon.words}
              aria-label={`Add ${icon.words} icon`}
              onClick={() => {
                useStudio.getState().addIcon(icon.name, icon.inner);
                onAdded();
              }}
              className="flex aspect-square items-center justify-center rounded-lg text-fg hover:bg-elevated active:bg-elevated"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                // Bundled, build-time icon markup (see scripts/build-icons.mjs).
                dangerouslySetInnerHTML={{ __html: icon.inner }}
              />
            </button>
          ))}
        </div>
        {results.length > limit ? <div ref={sentinel} className="h-8" /> : null}
        {icons ? <p className="mt-4 text-center text-[11px] text-faint">Icons: Synthline (MIT)</p> : null}
      </div>
    </>
  );
}

/* ---------- Ready-made blocks ---------- */

function BlocksTab({ onAdded }: { onAdded: () => void }) {
  const background = useStudio((state) => state.doc?.background.color ?? "#141518");
  const fontsEpoch = useStudio((state) => state.fontsEpoch);
  const [lang, setLang] = useState<PresetLang>("fa");
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    setThumbs({});
    void (async () => {
      for (const preset of PRESETS) {
        const thumb = await previewLayer(buildPreset(preset, lang, background), background, PRESET_UNIT * 0.45);
        if (!active) return;
        setThumbs((current) => ({ ...current, [preset.id]: thumb }));
      }
    })();
    return () => {
      active = false;
    };
  }, [lang, background, fontsEpoch]);

  return (
    <>
      <div className="shrink-0 p-3">
        <Segmented
          label="Block language"
          value={lang}
          options={[
            { value: "fa", label: "فارسی" },
            { value: "en", label: "English" },
          ]}
          onChange={setLang}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        <div className="grid grid-cols-2 gap-2">
          <Tile
            title="Empty block"
            subtitle="Start from scratch"
            art={
              <span className="flex size-full items-center justify-center p-6">
                <span className="flex size-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong text-muted">
                  <Plus className="size-6" aria-hidden="true" />
                </span>
              </span>
            }
            onClick={() => {
              // A container with a title and subtitle to start from; its settings open next.
              useStudio.getState().addGroup();
              onAdded();
            }}
          />
          {PRESETS.map((preset) => (
            <Tile
              key={preset.id}
              thumb={thumbs[preset.id]}
              title={preset.label}
              subtitle={preset.hint}
              onClick={() => {
                useStudio.getState().insertLayer(buildPreset(preset, lang, background), PRESET_UNIT);
                onAdded();
              }}
            />
          ))}
        </div>
        <p className="mt-3 px-1 text-xs leading-relaxed text-faint">
          Everything stays editable. To group items you already have, long-press one and choose Add to block. Customize a block, then choose Save to library to reuse it in any design.
        </p>
      </div>
    </>
  );
}

/* ---------- My components ---------- */

function MineTab({ onAdded }: { onAdded: () => void }) {
  const items = useLibrary((state) => state.items);
  const status = useLibrary((state) => state.status);
  const selected = useStudio((state) => findLayer(state.doc, state.selectedId)?.layer ?? null);
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void useLibrary.getState().load();
  }, []);

  useEffect(() => setNaming(false), [selected?.id]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((item) => item.name.toLowerCase().includes(q)) : items;
  }, [items, query]);

  async function upload(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setBusy(true);
    const failed: { name: string; reason: string }[] = [];
    let added = 0;
    for (const [index, file] of files.entries()) {
      setProgress(files.length > 1 ? `Adding ${index + 1} of ${files.length}…` : "Adding…");
      try {
        const src = await readSvgFile(file);
        if (await useLibrary.getState().saveSvg(src, file.name.replace(/\.svg$/i, ""))) added += 1;
        else failed.push({ name: file.name, reason: "Couldn’t save it." });
      } catch (problem) {
        failed.push({ name: file.name, reason: problem instanceof Error ? problem.message : "Couldn’t read it." });
      }
    }
    setProgress(null);
    setBusy(false);
    if (failed.length === 1 && files.length === 1) {
      setError(`${failed[0]!.name}: ${failed[0]!.reason}`);
    } else if (failed.length > 0) {
      setError(`Added ${added} of ${files.length}. Couldn’t add: ${failed.map((item) => item.name).join(", ")}`);
    } else if (added > 1) {
      useStudio.getState().showToast(`Added ${added} SVGs to your library`);
    }
  }

  return (
    <>
      <div className="shrink-0 space-y-2 p-3">
        {naming && selected ? (
          <SaveForm
            initial={selected.name}
            onCancel={() => setNaming(false)}
            onSave={async (name) => {
              setBusy(true);
              const ok = await useLibrary.getState().saveLayer(selected.id, name);
              setBusy(false);
              if (ok) setNaming(false);
            }}
          />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!selected || busy}
              onClick={() => setNaming(true)}
              title={selected ? `Save “${selected.name}”` : "Select an element or block first"}
              className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-fg px-2 text-sm font-medium text-bg disabled:opacity-40"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span className="truncate">Save selected</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="flex min-h-11 items-center justify-center gap-2 rounded-md px-2 text-sm text-fg ring-1 ring-inset ring-line hover:bg-elevated disabled:opacity-40"
            >
              <Upload className="size-4" aria-hidden="true" />
              {progress ?? "Upload SVGs"}
            </button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".svg,image/svg+xml"
          multiple
          className="hidden"
          onChange={(event) => {
            void upload([...(event.target.files ?? [])]);
            event.currentTarget.value = "";
          }}
        />
        {error ? <p className="text-xs text-danger">{error}</p> : null}
        {items.length > 6 ? <SearchBox value={query} onChange={setQuery} placeholder="Search your components" /> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {status === "loading" ? <Empty>Loading your components…</Empty> : null}
        {status === "error" ? <Empty>Couldn’t open your library on this device.</Empty> : null}
        {status === "ready" && items.length === 0 ? (
          <Empty>
            Nothing saved yet. Select an element or block and tap Save selected (or long-press it on the canvas), or upload an SVG. Saved components work in every design.
          </Empty>
        ) : null}
        {status === "ready" && items.length > 0 && shown.length === 0 ? <Empty>No components match “{query}”.</Empty> : null}
        <div className="grid grid-cols-2 gap-2">
          {shown.map((item) => (
            <SavedTile key={item.id} item={item} onAdded={onAdded} />
          ))}
        </div>
      </div>
    </>
  );
}

function SavedTile({ item, onAdded }: { item: LibraryItem; onAdded: () => void }) {
  const [mode, setMode] = useState<"idle" | "rename" | "confirm">("idle");
  const [name, setName] = useState(item.name);

  if (mode === "rename") {
    return (
      <form
        className="flex flex-col gap-2 rounded-xl bg-bg p-2 ring-1 ring-inset ring-accent"
        onSubmit={(event) => {
          event.preventDefault();
          void useLibrary.getState().rename(item.id, name);
          setMode("idle");
        }}
      >
        <img src={item.thumb} alt="" className="aspect-square w-full rounded-lg object-cover" />
        <input
          autoFocus
          value={name}
          maxLength={48}
          aria-label="Component name"
          onChange={(event) => setName(event.target.value)}
          className="h-10 rounded-md bg-surface px-2 text-sm ring-1 ring-inset ring-line focus-visible:ring-accent"
        />
        <div className="flex gap-1">
          <button type="submit" className="flex h-9 flex-1 items-center justify-center rounded-md bg-fg text-xs font-medium text-bg">
            Save
          </button>
          <button type="button" onClick={() => setMode("idle")} className="h-9 rounded-md px-2 text-xs text-muted hover:bg-elevated">
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="group relative">
      <Tile
        thumb={item.thumb}
        title={item.name}
        subtitle={item.layer.type === "group" ? `Block · ${item.layer.children.length} items` : item.layer.type === "image" ? "Graphic" : item.layer.type === "text" ? "Text" : "Shape"}
        onClick={() => {
          useStudio.getState().insertLayer(item.layer, item.unit);
          onAdded();
        }}
      />
      <div className="absolute right-1.5 top-1.5 flex gap-1">
        {mode === "confirm" ? (
          <>
            <button
              type="button"
              onClick={() => void useLibrary.getState().remove(item.id)}
              className="flex h-8 items-center gap-1 rounded-md bg-danger px-2 text-xs font-medium text-bg"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Delete
            </button>
            <button type="button" aria-label="Keep component" onClick={() => setMode("idle")} className="flex size-8 items-center justify-center rounded-md bg-surface/90 text-muted">
              <X className="size-4" />
            </button>
          </>
        ) : (
          <>
            <TileAction label={`Rename ${item.name}`} onClick={() => setMode("rename")}>
              <Pencil className="size-3.5" />
            </TileAction>
            <TileAction label={`Delete ${item.name}`} onClick={() => setMode("confirm")}>
              <Trash2 className="size-3.5" />
            </TileAction>
          </>
        )}
      </div>
    </div>
  );
}

function SaveForm({ initial, onSave, onCancel }: { initial: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onSave(name.trim());
      }}
    >
      <input
        autoFocus
        value={name}
        maxLength={48}
        aria-label="Component name"
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setName(event.target.value)}
        className="h-11 min-w-0 flex-1 rounded-md bg-bg px-3 text-sm ring-1 ring-inset ring-line focus-visible:ring-accent"
      />
      <button type="submit" disabled={!name.trim()} aria-label="Save component" className="flex size-11 items-center justify-center rounded-md bg-fg text-bg disabled:opacity-40">
        <Check className="size-4" />
      </button>
      <button type="button" aria-label="Cancel" onClick={onCancel} className="flex size-11 items-center justify-center rounded-md text-muted hover:bg-elevated">
        <X className="size-4" />
      </button>
    </form>
  );
}

/* ---------- Shared bits ---------- */

function Tile({ thumb, art, title, subtitle, onClick }: { thumb?: string; art?: ReactNode; title: string; subtitle: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-col overflow-hidden rounded-xl bg-bg text-left ring-1 ring-inset ring-line transition-colors hover:ring-line-strong active:bg-elevated"
    >
      <span className="block aspect-square w-full bg-stage">
        {art ?? (thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <span className="block size-full animate-pulse bg-elevated/60" />)}
      </span>
      <span className="block px-2.5 py-2">
        <span className="block truncate text-sm text-fg">{title}</span>
        <span className="block truncate text-xs text-muted">{subtitle}</span>
      </span>
    </button>
  );
}

function TileAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-md bg-surface/90 text-muted shadow-sm hover:text-fg"
    >
      {children}
    </button>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="flex h-11 items-center gap-2 rounded-md bg-bg px-3 ring-1 ring-inset ring-line focus-within:ring-accent">
      <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
      />
      {value ? (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="text-muted hover:text-fg">
          <X className="size-4" />
        </button>
      ) : null}
    </label>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-2 py-8 text-center text-sm leading-relaxed text-muted">{children}</p>;
}
