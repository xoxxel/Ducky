import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  FileDown,
  FileImage,
  FileUp,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  HardDrive,
  History,
  Image as ImageIcon,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { DEVICE_FOLDER_LABEL, deviceFilesAvailable, isNativeApp } from "@/studio/device-files";
import { parseLoose } from "@/studio/ducky-file";
import { DocPreview } from "@/components/studio/doc-preview";
import { FORMATS, formatById } from "@/studio/formats";
import { TEMPLATES, type Template } from "@/studio/templates";
import { inSlideOrder } from "@/studio/names";
import { useStudio, type FolderExportFormat } from "@/studio/store";
import type { Folder, ProjectRecord } from "@/studio/types";
import { VERSIONS_KEPT, type Version, type VersionSource } from "@/studio/idb";
import { openAgent } from "@/features/ai-agent/session";

const RECENT_LIMIT = 24;

export function HomeView() {
  const projects = useStudio((state) => state.projects);
  const booted = useStudio((state) => state.booted);
  const folders = useStudio((state) => state.folders);
  const folderId = useStudio((state) => state.folderId);
  const showingRecent = useStudio((state) => state.homeTab === "recent");
  const [creating, setCreating] = useState(false);
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [folderEdit, setFolderEdit] = useState<{ id: string | null } | null>(null);
  const [exportFor, setExportFor] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const currentFolder = folders.find((folder) => folder.id === folderId) ?? null;
  const atTop = !showingRecent && !currentFolder;
  const visible = showingRecent
    ? projects.slice(0, RECENT_LIMIT)
    : currentFolder
      ? inSlideOrder(projects.filter((project) => project.folderId === currentFolder.id))
      : projects.filter((project) => !folders.some((folder) => folder.id === project.folderId));
  const heading = showingRecent ? "Recent" : currentFolder ? currentFolder.name : "Projects";
  const native = isNativeApp();
  const files = deviceFilesAvailable();

  // A design or post copied from an AI chat can be pasted (Ctrl+V) anywhere on the home screen.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      const text = event.clipboardData?.getData("text/plain") ?? "";
      const raw = text.length < 20_000_000 ? parseLoose(text) : undefined;
      if (!raw || typeof raw !== "object" || !["slides", "projects", "layers"].some((key) => key in raw)) return;
      event.preventDefault();
      void useStudio.getState().importFile(new File([text], "pasted.json", { type: "application/json" }));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  async function onImport(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      try {
        await useStudio.getState().importFile(file);
      } catch {
        useStudio.getState().showToast(`Couldn’t read ${file.name}.`);
      }
    }
  }

  return (
    <div className="min-h-dvh bg-bg pb-[var(--agent-space,0px)] text-fg lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-20 hidden h-dvh flex-col border-r border-line bg-surface/40 px-4 py-5 lg:flex">
        <a href="#workspace" className="flex items-center gap-3 rounded-md px-2 py-1.5" aria-label="Ducky workspace home">
          <img src="/ducky-icon.png" alt="" className="size-10" />
          <span>
            <span className="block text-sm font-semibold tracking-tight">Ducky</span>
            <span className="mt-0.5 block text-xs text-faint">Design with attitude</span>
          </span>
        </a>

        <button
          type="button"
          onClick={() => setCreating(true)}
          className="mt-8 flex h-11 items-center justify-center gap-2 rounded-md bg-fg px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden="true" />
          New design
        </button>

        <nav aria-label="Workspace" className="mt-8 flex min-h-0 flex-col gap-1 overflow-y-auto">
          <NavButton icon={<History className="size-4" />} label="Recent" active={showingRecent} onClick={() => useStudio.getState().showRecent()} />
          <NavButton icon={<LayoutGrid className="size-4" />} label="Projects" active={atTop} onClick={() => useStudio.getState().setFolder(null)} />
          <p className="px-3 pb-1 pt-5 text-xs font-medium text-faint">Folders</p>
          {folders.map((folder) => (
            <NavButton
              key={folder.id}
              icon={<FolderIcon className="size-4" />}
              label={folder.name}
              count={projects.filter((project) => project.folderId === folder.id).length}
              active={currentFolder?.id === folder.id}
              onClick={() => useStudio.getState().setFolder(folder.id)}
            />
          ))}
          <NavButton icon={<FolderPlus className="size-4" />} label="New folder" onClick={() => setFolderEdit({ id: null })} />
        </nav>
      </aside>

      <div id="workspace" className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-bg/95 px-4 backdrop-blur-sm pt-safe lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <img src="/ducky-icon.png" alt="" className="size-9" />
            <span className="text-sm font-semibold tracking-tight">Ducky</span>
          </div>
          <p className="hidden text-sm font-medium text-muted lg:block">
            Workspace <span className="px-1.5 text-faint">/</span> {heading}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="flex h-10 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted hover:bg-elevated hover:text-fg"
            >
              <FileUp className="size-4" aria-hidden="true" />
              Import
            </button>
            <button
              type="button"
              onClick={() => void useStudio.getState().backup()}
              className="flex h-10 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted hover:bg-elevated hover:text-fg"
            >
              <FileDown className="size-4" aria-hidden="true" />
              Back up all
            </button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-col gap-7 px-4 py-6 pb-16 sm:px-6 lg:gap-10 lg:px-10 lg:py-10">
          {/* The duck is taller than the card, so its hair sticks out of the top. */}
          <section aria-labelledby="welcome-title" className="relative mt-3 flex min-h-48 items-center rounded-3xl bg-duck text-bg sm:mt-6 sm:min-h-64 lg:min-h-72">
            <div className="relative z-10 w-1/2 py-5 pl-5 sm:w-3/5 sm:py-8 sm:pl-10 lg:pl-12">
              <h1 id="welcome-title" className="text-2xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-6xl">What will you make today?</h1>
              <p className="mt-3 hidden text-lg font-semibold sm:block">Design with attitude.</p>
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="mt-4 inline-flex min-h-12 max-w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-bg px-4 text-sm font-semibold text-fg transition-colors hover:bg-raised active:bg-raised sm:mt-6 sm:px-6"
              >
                <Plus className="size-4 shrink-0" aria-hidden="true" />
                New design
                {currentFolder ? <span className="hidden truncate sm:inline">in {currentFolder.name}</span> : null}
              </button>
            </div>
            <img
              src="/ducky-hero.webp"
              alt="Ducky, a green duck with swept-back hair and a black hoodie, raising an eyebrow"
              width={632}
              height={760}
              className="pointer-events-none absolute bottom-0 right-3 h-44 w-auto min-[380px]:h-52 sm:right-8 sm:h-80 lg:right-14 lg:h-88"
            />
          </section>

          <section aria-labelledby="library-title">
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 ring-1 ring-inset ring-line lg:hidden" role="group" aria-label="Show">
              <TabButton icon={<FolderIcon className="size-4" />} label="Projects" active={!showingRecent} onClick={() => useStudio.getState().setFolder(null)} />
              <TabButton icon={<History className="size-4" />} label="Recent" active={showingRecent} onClick={() => useStudio.getState().showRecent()} />
            </div>

            {currentFolder ? (
              <button
                type="button"
                onClick={() => useStudio.getState().setFolder(null)}
                className="-ml-2 flex h-11 items-center gap-1 rounded-md px-2 text-sm text-muted hover:bg-elevated hover:text-fg"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                Projects
              </button>
            ) : null}
            <div className="flex min-h-11 items-center justify-between gap-3">
              <h2 id="library-title" className="flex min-w-0 items-center gap-2 text-lg font-semibold tracking-tight">
                {currentFolder ? <FolderIcon className="size-4 shrink-0 text-accent" aria-hidden="true" /> : null}
                <span className="truncate">{heading}</span>
              </h2>
              {currentFolder ? (
                <div className="flex shrink-0 items-center gap-1">
                  {visible.length ? (
                    <button
                      type="button"
                      aria-label={`Export ${currentFolder.name}`}
                      onClick={() => setExportFor(currentFolder.id)}
                      className="flex h-11 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted hover:bg-elevated hover:text-fg"
                    >
                      <FileDown className="size-4" aria-hidden="true" />
                      Export folder
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Ask the assistant about ${currentFolder.name}`}
                    onClick={() => openAgent({ kind: "folder", id: currentFolder.id })}
                    className="flex h-11 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted hover:bg-elevated hover:text-fg"
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    Assistant
                  </button>
                  <button
                    type="button"
                    aria-label={`More actions for ${currentFolder.name}`}
                    onClick={() => setFolderEdit({ id: currentFolder.id })}
                    className="flex size-11 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-fg"
                  >
                    <MoreHorizontal className="size-5" aria-hidden="true" />
                  </button>
                </div>
              ) : showingRecent ? null : (
                <button
                  type="button"
                  onClick={() => setFolderEdit({ id: null })}
                  className="flex h-11 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted hover:bg-elevated hover:text-fg lg:hidden"
                >
                  <FolderPlus className="size-4" aria-hidden="true" />
                  New folder
                </button>
              )}
            </div>

            {!booted ? (
              <p className="mt-5 text-sm text-muted" role="status">Loading designs…</p>
            ) : (
              <>
                {atTop && folders.length ? (
                  <ul aria-label="Folders" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                    {folders.map((folder) => (
                      <FolderCard
                        key={folder.id}
                        folder={folder}
                        projects={projects.filter((project) => project.folderId === folder.id)}
                        onMore={() => setFolderEdit({ id: folder.id })}
                      />
                    ))}
                  </ul>
                ) : null}
                {visible.length ? (
                  <>
                    {atTop && folders.length ? <h3 className="mt-7 text-sm font-medium text-muted">Not in a folder</h3> : null}
                    <ul aria-label="Designs" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                      {visible.map((project) => (
                        <ProjectCard
                          key={project.id}
                          project={project}
                          folderName={showingRecent ? folders.find((folder) => folder.id === project.folderId)?.name : undefined}
                          onMore={() => setActionsFor(project.id)}
                        />
                      ))}
                    </ul>
                  </>
                ) : atTop && folders.length ? null : (
                  <div className="mt-4 flex flex-col items-center rounded-2xl bg-surface px-5 py-10 text-center shadow-ring sm:py-12">
                    <span className="flex size-11 items-center justify-center rounded-md bg-elevated text-muted">
                      {currentFolder ? <FolderIcon className="size-5" aria-hidden="true" /> : <FileImage className="size-5" aria-hidden="true" />}
                    </span>
                    <p className="mt-4 text-sm font-medium text-fg">
                      {currentFolder ? "This folder is empty" : showingRecent ? "Nothing edited yet" : "Your workspace is ready"}
                    </p>
                    <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">
                      {currentFolder
                        ? "Create a design here, or move designs in from their ⋯ menu."
                        : showingRecent
                          ? "The designs you worked on last will show up here."
                          : "Pick a size or a ready-made template to make your first design."}
                    </p>
                    <button type="button" onClick={() => setCreating(true)} className="mt-4 inline-flex h-11 items-center gap-2 rounded-md bg-elevated px-4 text-sm font-medium text-fg transition-colors hover:bg-raised">
                      <Plus className="size-4" aria-hidden="true" />
                      New design
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="flex items-start gap-3 rounded-2xl bg-surface/60 p-4 text-xs leading-relaxed text-muted ring-1 ring-inset ring-line">
            <HardDrive className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            <p>
              {files
                ? `Every design is also saved as a file on this phone in ${DEVICE_FOLDER_LABEL}. Use Back up all to keep everything in one file you can store anywhere, and Import to bring designs back.`
                : native
                  ? "Designs are saved inside the app. Use Back up all to keep a copy as a file — you can Import it again anytime, even after reinstalling."
                  : "Designs are saved in this browser. Use Back up all to download a file you can Import again on any device. A design or post copied from an AI chat can be pasted here with Ctrl+V."}
            </p>
          </section>
        </main>
      </div>

      <input
        ref={importRef}
        type="file"
        multiple
        accept={native ? undefined : ".ducky,.json,.zip,.txt,application/json,application/zip,text/plain"}
        className="hidden"
        onChange={(event) => {
          void onImport(event.target.files);
          event.target.value = "";
        }}
      />
      {creating ? <CreateSheet onClose={() => setCreating(false)} /> : null}
      {actionsFor ? <ProjectActions projectId={actionsFor} onClose={() => setActionsFor(null)} onNewFolder={() => setFolderEdit({ id: null })} /> : null}
      {folderEdit ? <FolderDialog folderId={folderEdit.id} onClose={() => setFolderEdit(null)} onExport={(id) => { setFolderEdit(null); setExportFor(id); }} /> : null}
      {exportFor ? <FolderExport folderId={exportFor} onClose={() => setExportFor(null)} /> : null}
    </div>
  );
}

const PRESETS: { id: string; label: string }[] = [
  { id: "ig-square", label: "Square" },
  { id: "ig-portrait", label: "Portrait" },
  { id: "ig-story", label: "Story" },
  { id: "x-post", label: "Wide" },
];

function ratioLabel(w: number, h: number): string {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(w, h);
  const rw = w / d;
  const rh = h / d;
  return rw <= 32 && rh <= 32 ? `${rw}:${rh}` : `${w}×${h}`;
}

function CreateSheet({ onClose }: { onClose: () => void }) {
  const [formatId, setFormatId] = useState(PRESETS[0]!.id);
  const [showAll, setShowAll] = useState(false);
  const format = formatById(formatId);
  const extra = FORMATS.filter((item) => !PRESETS.some((preset) => preset.id === item.id));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="create-title">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div className="relative flex max-h-[92svh] w-full max-w-xl flex-col rounded-t-3xl bg-surface shadow-pop sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
          <span className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
          <h2 id="create-title" className="text-lg font-semibold tracking-tight">New design</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-fg">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-dock">
          <p className="text-xs font-medium uppercase tracking-widest text-faint">Size</p>
          <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Canvas size">
            {PRESETS.map((preset) => {
              const item = formatById(preset.id);
              return (
                <SizeTile
                  key={preset.id}
                  selected={formatId === preset.id}
                  onSelect={() => setFormatId(preset.id)}
                  w={item.w}
                  h={item.h}
                  title={preset.label}
                  meta={ratioLabel(item.w, item.h)}
                />
              );
            })}
          </div>
          <button
            type="button"
            aria-expanded={showAll}
            onClick={() => setShowAll((open) => !open)}
            className="mt-3 flex min-h-10 items-center gap-1 text-sm text-muted hover:text-fg"
          >
            More sizes
            <ChevronDown className={`size-4 transition-transform ${showAll ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {showAll ? (
            <ul className="mt-1 flex flex-col gap-1" role="radiogroup" aria-label="More canvas sizes">
              {extra.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={formatId === item.id}
                    onClick={() => setFormatId(item.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm ${formatId === item.id ? "bg-elevated text-fg ring-1 ring-inset ring-accent" : "bg-bg text-muted"}`}
                  >
                    <span>
                      {item.network} · {item.name}
                    </span>
                    <span className="text-xs tabular-nums text-faint">{item.w}×{item.h}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            onClick={() => void useStudio.getState().createBlank(formatId)}
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-fg px-4 text-sm font-semibold text-bg hover:opacity-90 active:opacity-80"
          >
            <Plus className="size-4" aria-hidden="true" />
            Create blank · <span className="tabular-nums">{format.w}×{format.h}</span>
          </button>

          <p className="mt-7 text-xs font-medium uppercase tracking-widest text-faint">Or start from a template</p>
          <div className="-mx-5 mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
            {TEMPLATES.map((template) => (
              <TemplateCard key={template.id} template={template} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SizeTile({
  selected,
  onSelect,
  w,
  h,
  title,
  meta,
}: {
  selected: boolean;
  onSelect: () => void;
  w: number;
  h: number;
  title: string;
  meta: string;
}) {
  const landscape = w > h;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`relative flex flex-col items-center gap-2 rounded-xl px-1 pb-2.5 pt-3 text-center transition-colors ${selected ? "bg-elevated ring-2 ring-inset ring-accent" : "bg-bg ring-1 ring-inset ring-line"}`}
    >
      {selected ? (
        <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-accent text-bg" aria-hidden="true">
          <Check className="size-3" />
        </span>
      ) : null}
      <span className="flex h-12 w-full items-center justify-center" aria-hidden="true">
        <span
          className={`rounded-[3px] ${selected ? "bg-accent/70" : "bg-raised ring-1 ring-line-strong"}`}
          style={{ aspectRatio: `${w} / ${h}`, height: landscape ? "auto" : "100%", width: landscape ? "80%" : "auto" }}
        />
      </span>
      <span className="text-xs font-medium text-fg">{title}</span>
      <span className="-mt-1.5 text-[11px] tabular-nums text-faint">{meta}</span>
    </button>
  );
}

function NavButton({
  icon,
  label,
  count,
  active = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-left text-sm transition-colors ${active ? "bg-elevated font-medium text-fg" : "text-muted hover:bg-elevated hover:text-fg"}`}
    >
      <span className={active ? "text-accent" : "text-faint"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined ? <span className="text-xs tabular-nums text-faint">{count}</span> : null}
    </button>
  );
}

function TabButton({ icon, label, active, onClick }: { icon: ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${active ? "bg-elevated text-fg" : "text-muted hover:text-fg"}`}
    >
      <span className={active ? "text-accent" : "text-faint"}>{icon}</span>
      {label}
    </button>
  );
}

/** The folder's cover design, when it has one that is still in the folder and has a picture. */
function coverOf(folder: Folder, projects: ProjectRecord[]): ProjectRecord | null {
  return (folder.coverId && projects.find((project) => project.id === folder.coverId && project.folderId === folder.id && project.thumb)) || null;
}

function FolderCard({ folder, projects, onMore }: { folder: Folder; projects: ProjectRecord[]; onMore: () => void }) {
  const thumbs = projects.filter((project) => project.thumb).slice(0, 3);
  const cover = coverOf(folder, projects);
  return (
    <li className="relative min-w-0 rounded-xl bg-surface ring-1 ring-inset ring-line transition-colors hover:bg-elevated">
      <button type="button" onClick={() => useStudio.getState().setFolder(folder.id)} className="block w-full rounded-xl p-3 text-left">
        <span className="flex h-16 items-center gap-1.5" aria-hidden="true">
          {cover ? (
            <span className="flex h-full w-full overflow-hidden rounded-md bg-stage">
              <img src={cover.thumb} alt="" className="h-full w-full object-cover" />
            </span>
          ) : thumbs.length ? (
            thumbs.map((project) => (
              <span key={project.id} className="flex h-full w-1/3 items-center justify-center overflow-hidden rounded-md bg-stage">
                <img src={project.thumb} alt="" className="max-h-full max-w-full" />
              </span>
            ))
          ) : (
            <FolderIcon className="size-7 text-faint" />
          )}
        </span>
        <span className="mt-3 flex items-center gap-1.5 pr-9 text-sm font-medium text-fg">
          <FolderIcon className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <span className="truncate">{folder.name}</span>
        </span>
        <span className="mt-0.5 block text-xs tabular-nums text-faint">{designCount(projects.length)}</span>
      </button>
      <button
        type="button"
        aria-label={`More actions for ${folder.name}`}
        onClick={onMore}
        className="absolute bottom-1 right-1 flex size-11 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-fg"
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
      </button>
    </li>
  );
}

function TemplateCard({ template }: { template: Template }) {
  const doc = useMemo(() => template.build(), [template]);
  return (
    <button
      type="button"
      onClick={() => void useStudio.getState().createFromTemplate(template.id)}
      className="w-36 shrink-0 snap-start overflow-hidden rounded-xl bg-bg text-left ring-1 ring-inset ring-line transition-colors hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:bg-elevated"
    >
      <DocPreview doc={doc} className="h-36" />
      <span className="block px-2.5 pb-2.5 pt-2">
        <span className="block truncate text-sm font-medium text-fg">{template.name}</span>
        <span className="mt-0.5 block truncate text-[11px] tabular-nums text-faint">
          {doc.width}×{doc.height}
        </span>
      </span>
    </button>
  );
}

function ProjectCard({ project, folderName, onMore }: { project: ProjectRecord; folderName?: string; onMore: () => void }) {
  return (
    <li className="relative min-w-0">
      <button type="button" onClick={() => useStudio.getState().openProject(project.id)} className="block w-full text-left">
        <span className="flex h-40 items-center justify-center overflow-hidden rounded-xl bg-stage ring-1 ring-inset ring-line sm:h-44">
          {project.thumb ? (
            <img src={project.thumb} alt="" className="max-h-[84%] max-w-[84%] rounded-[3px] shadow-ring" />
          ) : (
            <FileImage className="size-6 text-faint" aria-hidden="true" />
          )}
        </span>
        <span className="mt-2 block truncate pr-9 text-sm font-medium text-fg">{project.title}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1 pr-9 text-[11px] text-faint">
          {folderName ? (
            <>
              <FolderIcon className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{folderName}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span className="shrink-0">{relativeTime(project.updatedAt)}</span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`More actions for ${project.title}`}
        onClick={onMore}
        className="absolute bottom-0 right-0 flex size-10 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-fg"
      >
        <MoreHorizontal className="size-5" />
      </button>
    </li>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div className="relative flex max-h-[88svh] w-full max-w-md flex-col rounded-t-3xl bg-surface shadow-pop sm:rounded-3xl">
        <span className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-1 pt-4">
          <h2 className="min-w-0 truncate text-base font-semibold tracking-tight">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-fg">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-dock">{children}</div>
      </div>
    </div>
  );
}

function SheetItem({ icon, label, onClick, danger, trailing }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean; trailing?: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-elevated active:bg-elevated ${danger ? "text-danger" : "text-fg"}`}
    >
      <span className={danger ? "text-danger" : "text-muted"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </button>
  );
}

function ProjectActions({ projectId, onClose, onNewFolder }: { projectId: string; onClose: () => void; onNewFolder: () => void }) {
  const project = useStudio((state) => state.projects.find((item) => item.id === projectId));
  const folders = useStudio((state) => state.folders);
  const [title, setTitle] = useState(project?.title ?? "");
  const [view, setView] = useState<"main" | "move" | "delete" | "history">("main");
  if (!project) return null;
  const store = useStudio.getState;
  const folder = folders.find((item) => item.id === project.folderId) ?? null;
  const isCover = !!folder && folder.coverId === project.id;

  function saveTitle() {
    if (title.trim() && title.trim() !== project!.title) void store().renameProject(project!.id, title);
  }

  return (
    <Sheet title={view === "move" ? "Move to folder" : view === "delete" ? "Delete design?" : view === "history" ? "Version history" : "Design"} onClose={() => {
      saveTitle();
      onClose();
    }}>
      {view === "main" ? (
        <div className="flex flex-col gap-1 pb-2">
          <div className="flex items-center gap-3 px-2 pb-3">
            <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stage ring-1 ring-inset ring-line">
              {project.thumb ? <img src={project.thumb} alt="" className="max-h-[86%] max-w-[86%]" /> : <FileImage className="size-5 text-faint" aria-hidden="true" />}
            </span>
            <label className="min-w-0 flex-1">
              <span className="text-xs text-faint">Name</span>
              <input
                value={title}
                maxLength={80}
                aria-label="Design name"
                onChange={(event) => setTitle(event.target.value)}
                onBlur={saveTitle}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="mt-1 h-10 w-full rounded-lg bg-bg px-3 text-sm text-fg ring-1 ring-inset ring-line focus-visible:ring-accent"
              />
              <span className="mt-1 block text-[11px] tabular-nums text-faint">
                {project.width}×{project.height} · edited {relativeTime(project.updatedAt).toLowerCase()}
              </span>
            </label>
          </div>
          <SheetItem icon={<ArrowUpRight className="size-4" />} label="Open" onClick={() => {
            saveTitle();
            onClose();
            store().openProject(project.id);
          }} />
          <SheetItem
            icon={<FolderInput className="size-4" />}
            label="Move to folder"
            trailing={<span className="max-w-32 truncate text-xs text-faint">{folders.find((folder) => folder.id === project.folderId)?.name ?? "None"}</span>}
            onClick={() => setView("move")}
          />
          {folder ? (
            <SheetItem
              icon={<ImageIcon className="size-4" />}
              label={isCover ? "Folder cover" : "Use as folder cover"}
              trailing={isCover ? <Check className="size-4 text-accent" /> : null}
              onClick={() => {
                store().setFolderCover(folder.id, isCover ? null : project.id);
                store().showToast(isCover ? `“${folder.name}” shows its first designs again` : `Cover of “${folder.name}” set`);
                onClose();
              }}
            />
          ) : null}
          <SheetItem icon={<Copy className="size-4" />} label="Duplicate" onClick={() => {
            void store().duplicateProject(project.id);
            onClose();
          }} />
          <SheetItem icon={<FileDown className="size-4" />} label="Export Ducky file" onClick={() => {
            void store().exportProject(project.id);
            onClose();
          }} />
          <SheetItem icon={<RotateCcw className="size-4" />} label="Version history" onClick={() => setView("history")} />
          <SheetItem icon={<Sparkles className="size-4" />} label="Ask the assistant" onClick={() => {
            onClose();
            openAgent({ kind: "design", id: project.id });
          }} />
          <div className="mx-3 my-1 h-px bg-line" />
          <SheetItem icon={<Trash2 className="size-4" />} label="Delete" danger onClick={() => setView("delete")} />
        </div>
      ) : null}
      {view === "move" ? (
        <div className="flex flex-col gap-1 pb-2">
          <SheetItem
            icon={<LayoutGrid className="size-4" />}
            label="No folder"
            trailing={!project.folderId ? <Check className="size-4 text-accent" /> : null}
            onClick={() => {
              void store().moveProject(project.id, null);
              onClose();
            }}
          />
          {folders.map((folder) => (
            <SheetItem
              key={folder.id}
              icon={<FolderIcon className="size-4" />}
              label={folder.name}
              trailing={project.folderId === folder.id ? <Check className="size-4 text-accent" /> : null}
              onClick={() => {
                void store().moveProject(project.id, folder.id);
                onClose();
              }}
            />
          ))}
          <SheetItem icon={<FolderPlus className="size-4" />} label="New folder…" onClick={() => {
            onClose();
            onNewFolder();
          }} />
        </div>
      ) : null}
      {view === "history" ? <VersionList projectId={project.id} onBack={() => setView("main")} onRestored={onClose} /> : null}
      {view === "delete" ? (
        <div className="flex flex-col gap-3 px-2 pb-3">
          <p className="text-sm leading-relaxed text-muted">“{project.title}” will be removed from this phone, including its file copy. Export a Ducky file first if you might need it.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setView("main")} className="h-12 rounded-xl text-sm text-fg ring-1 ring-inset ring-line hover:bg-elevated">Cancel</button>
            <button type="button" onClick={() => {
              void store().deleteProject(project.id);
              onClose();
            }} className="h-12 rounded-xl bg-danger/15 text-sm font-semibold text-danger hover:bg-danger/25">Delete</button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

const SOURCE_LABEL: Record<VersionSource, string> = {
  import: "Before an import",
  edit: "Before editing",
  restore: "Before a restore",
  agent: "Before an AI edit",
};

/** Earlier copies of one design; putting one back keeps the current copy as a version too. */
function VersionList({ projectId, onBack, onRestored }: { projectId: string; onBack: () => void; onRestored: () => void }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  useEffect(() => {
    let live = true;
    void useStudio.getState().listVersions(projectId).then((list) => {
      if (live) setVersions(list);
    });
    return () => {
      live = false;
    };
  }, [projectId]);
  return (
    <div className="flex flex-col gap-1 pb-2">
      <p className="px-3 pb-2 text-xs leading-relaxed text-muted">
        A copy is kept before an import replaces this design, before each editing session and before a restore. The last {VERSIONS_KEPT} are kept.
      </p>
      {versions === null ? <p className="px-3 py-4 text-sm text-faint">Loading…</p> : null}
      {versions?.length === 0 ? <p className="px-3 py-4 text-sm text-faint">No earlier versions yet.</p> : null}
      {versions?.map((version) => (
        <div key={version.id} className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-elevated">
          <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-stage ring-1 ring-inset ring-line">
            {version.record.thumb ? <img src={version.record.thumb} alt="" className="max-h-[86%] max-w-[86%]" /> : <FileImage className="size-4 text-faint" aria-hidden="true" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-fg">{SOURCE_LABEL[version.source] ?? "Earlier copy"}</span>
            <span className="block truncate text-[11px] text-faint">
              {relativeTime(version.createdAt)} · {version.record.title}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              void useStudio.getState().restoreVersion(version);
              onRestored();
            }}
            className="h-9 shrink-0 rounded-lg px-3 text-xs font-semibold text-fg ring-1 ring-inset ring-line hover:bg-surface"
          >
            Restore
          </button>
        </div>
      ))}
      <SheetItem icon={<ChevronLeft className="size-4" />} label="Back" onClick={onBack} />
    </div>
  );
}

/** How to export a folder: one editable Ducky file, or a picture of every design. */
function FolderExport({ folderId, onClose }: { folderId: string; onClose: () => void }) {
  const folder = useStudio((state) => state.folders.find((item) => item.id === folderId) ?? null);
  const count = useStudio((state) => state.projects.filter((item) => item.folderId === folderId).length);
  if (!folder) return null;
  const pick = (format: FolderExportFormat) => {
    void useStudio.getState().exportFolder(folder.id, format);
    onClose();
  };
  const where = deviceFilesAvailable() ? `${DEVICE_FOLDER_LABEL}/Exports` : count > 1 ? "one zip" : "one file";
  return (
    <Sheet title={`Export “${folder.name}”`} onClose={onClose}>
      <div className="flex flex-col gap-1 pb-3">
        <SheetItem icon={<FileDown className="size-4" />} label="Ducky file · stays editable" onClick={() => pick("ducky")} />
        <SheetItem icon={<ImageIcon className="size-4" />} label="PNG images · best quality" onClick={() => pick("png")} />
        <SheetItem icon={<FileImage className="size-4" />} label="JPG images · smaller files" onClick={() => pick("jpg")} />
        <p className="px-3 pt-2 text-xs leading-relaxed text-muted">
          Images: {designCount(count)}, numbered in slide order, saved to {where}.
        </p>
      </div>
    </Sheet>
  );
}

function FolderDialog({ folderId, onClose, onExport }: { folderId: string | null; onClose: () => void; onExport: (id: string) => void }) {
  const folder = useStudio((state) => state.folders.find((item) => item.id === folderId) ?? null);
  const count = useStudio((state) => state.projects.filter((item) => folderId && item.folderId === folderId).length);
  const projects = useStudio((state) => state.projects);
  const [name, setName] = useState(folder?.name ?? "");
  const [confirming, setConfirming] = useState(false);
  const clean = name.trim();
  return (
    <Sheet title={folder ? "Folder" : "New folder"} onClose={onClose}>
      <form
        className="flex flex-col gap-3 px-2 pb-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!clean) return;
          if (folder) useStudio.getState().renameFolder(folder.id, clean);
          else useStudio.getState().createFolder(clean);
          onClose();
        }}
      >
        <input
          autoFocus={!folder}
          value={name}
          maxLength={40}
          placeholder="Folder name"
          aria-label="Folder name"
          onChange={(event) => setName(event.target.value)}
          className="h-12 rounded-xl bg-bg px-4 text-sm text-fg ring-1 ring-inset ring-line focus-visible:ring-accent"
        />
        <button type="submit" disabled={!clean} className="h-12 rounded-xl bg-fg text-sm font-semibold text-bg disabled:opacity-40">
          {folder ? "Save name" : "Create folder"}
        </button>
        {folder && count ? <CoverPicker folder={folder} projects={inSlideOrder(projects.filter((item) => item.folderId === folder.id))} /> : null}
        {folder && count ? (
          <button
            type="button"
            onClick={() => onExport(folder.id)}
            className="flex h-12 items-center justify-center gap-2 rounded-xl text-sm text-fg ring-1 ring-inset ring-line hover:bg-elevated"
          >
            <FileDown className="size-4 text-muted" aria-hidden="true" />
            Export folder · {designCount(count)}
          </button>
        ) : null}
        {folder ? (
          confirming ? (
            <div className="flex flex-col gap-2 rounded-xl bg-bg p-3 ring-1 ring-inset ring-line">
              <p className="text-xs leading-relaxed text-muted">
                Delete “{folder.name}”? {count ? `${designCount(count)} will move back to Projects.` : "It’s empty."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirming(false)} className="h-10 rounded-lg text-sm text-fg ring-1 ring-inset ring-line">Cancel</button>
                <button type="button" onClick={() => {
                  useStudio.getState().deleteFolder(folder.id);
                  onClose();
                }} className="h-10 rounded-lg bg-danger/15 text-sm font-semibold text-danger">Delete folder</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="flex h-11 items-center justify-center gap-2 rounded-xl text-sm text-danger hover:bg-elevated">
              <Trash2 className="size-4" aria-hidden="true" />
              Delete folder
            </button>
          )
        ) : null}
      </form>
    </Sheet>
  );
}

/** The folder's cover: "Auto" (the first designs side by side, as before) or one of its designs. */
function CoverPicker({ folder, projects }: { folder: Folder; projects: ProjectRecord[] }) {
  const chosen = coverOf(folder, projects)?.id ?? null;
  const tile = "flex h-20 w-16 shrink-0 snap-start items-center justify-center overflow-hidden rounded-lg bg-stage ring-inset transition-shadow";
  const ring = (on: boolean) => (on ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-line-strong");
  const pick = (id: string | null) => useStudio.getState().setFolderCover(folder.id, id);
  const autoThumbs = projects.filter((project) => project.thumb).slice(0, 3);
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-bg p-3 ring-1 ring-inset ring-line">
      <span className="text-xs font-medium text-muted">Cover</span>
      <div role="radiogroup" aria-label="Folder cover" className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
        <button type="button" role="radio" aria-checked={!chosen} aria-label="Auto: the first designs" onClick={() => pick(null)} className={`${tile} ${ring(!chosen)} flex-col gap-1`}>
          <span className="flex h-9 items-center gap-0.5 px-1" aria-hidden="true">
            {autoThumbs.length ? autoThumbs.map((project) => <img key={project.id} src={project.thumb} alt="" className="max-h-full w-1/3 object-contain" />) : <FolderIcon className="size-5 text-faint" />}
          </span>
          <span className="text-[10px] text-faint">Auto</span>
        </button>
        {projects.map((project) =>
          project.thumb ? (
            <button
              key={project.id}
              type="button"
              role="radio"
              aria-checked={chosen === project.id}
              aria-label={`Cover: ${project.title}`}
              onClick={() => pick(project.id)}
              className={`${tile} ${ring(chosen === project.id)}`}
            >
              <img src={project.thumb} alt="" className="h-full w-full object-cover" />
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}

function designCount(count: number): string {
  return `${count} design${count === 1 ? "" : "s"}`;
}


function relativeTime(timestamp: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
