import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Clock3, Copy, FileImage, Plus, Trash2, X } from "lucide-react";
import { DocPreview } from "@/components/studio/doc-preview";
import { FORMATS, formatById } from "@/studio/formats";
import { TEMPLATES, type Template } from "@/studio/templates";
import { useStudio } from "@/studio/store";
import type { ProjectRecord } from "@/studio/types";

export function HomeView() {
  const projects = useStudio((state) => state.projects);
  const booted = useStudio((state) => state.booted);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <div className="min-h-dvh bg-bg text-fg lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-20 hidden h-dvh flex-col border-r border-line bg-surface/40 px-4 py-5 lg:flex">
        <a href="#workspace" className="flex items-center gap-3 rounded-md px-2 py-1.5" aria-label="Ducky workspace home">
          <span className="flex size-9 items-center justify-center rounded-md bg-fg text-bg">
            <img src="/ducky-icon.png" alt="" className="size-full rounded-full object-cover" />
          </span>
          <span>
            <span className="block text-sm font-semibold tracking-tight">Ducky</span>
            <span className="mt-0.5 block text-xs text-faint">Design workspace</span>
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

        <nav aria-label="Workspace navigation" className="mt-8 flex flex-col gap-1">
          <NavLink href="#recent" icon={<Clock3 className="size-4" />} label="Recent designs" active />
        </nav>

        <div className="mt-auto rounded-md bg-surface px-3 py-3 shadow-ring">
          <p className="text-xs font-medium text-fg">Private by design</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">Your projects are saved in this browser.</p>
        </div>
      </aside>

      <div id="workspace" className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-bg/95 px-4 backdrop-blur-sm pt-safe lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex size-8 items-center justify-center rounded-md bg-fg text-bg">
              <img src="/ducky-icon.png" alt="" className="size-full rounded-full object-cover" />
            </span>
            <span className="text-sm font-semibold tracking-tight">Ducky</span>
          </div>
          <p className="hidden text-sm font-medium text-muted lg:block">Workspace <span className="px-1.5 text-faint">/</span> Designs</p>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
            Saved on this device
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-6 pb-16 sm:px-6 lg:gap-12 lg:px-10 lg:py-10">
          <section aria-labelledby="welcome-title" className="flex items-center gap-4 rounded-2xl bg-surface p-4 shadow-ring sm:p-6">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">Your creative workspace</p>
              <h1 id="welcome-title" className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">What will you make today?</h1>
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-fg px-5 text-sm font-semibold text-bg transition-opacity hover:opacity-90 active:opacity-80"
              >
                <Plus className="size-4" aria-hidden="true" />
                New design
              </button>
            </div>
            <img
              src="/ducky-mascot.jpg"
              alt="Ducky, a cheerful duck artist wearing a paint-splattered beret and holding a paintbrush"
              className="aspect-square w-24 shrink-0 rounded-xl object-cover shadow-ring sm:w-40 lg:w-48"
            />
          </section>

          <section id="recent" aria-labelledby="recent-title" className="scroll-mt-20">
            <SectionHeading
              icon={<Clock3 className="size-4" />}
              title="Recent designs"
              description="Pick up where you left off."
            />
            {!booted ? (
              <p className="mt-5 text-sm text-muted" role="status">Loading designs…</p>
            ) : projects.length === 0 ? (
              <div className="mt-5 flex flex-col items-center rounded-lg bg-surface px-5 py-10 text-center shadow-ring sm:py-12">
                <span className="flex size-11 items-center justify-center rounded-md bg-elevated text-muted">
                  <FileImage className="size-5" aria-hidden="true" />
                </span>
                <p className="mt-4 text-sm font-medium text-fg">Your workspace is ready</p>
                <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">Pick a size or a ready-made template to make your first design.</p>
                <button type="button" onClick={() => setCreating(true)} className="mt-4 inline-flex h-11 items-center gap-2 rounded-md bg-elevated px-4 text-sm font-medium text-fg transition-colors hover:bg-raised">
                  <Plus className="size-4" aria-hidden="true" />
                  Start designing
                </button>
              </div>
            ) : (
              <ul className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {projects.map((project) => (
                  <RecentRow
                    key={project.id}
                    project={project}
                    pending={pendingDelete === project.id}
                    onAskDelete={() => setPendingDelete(project.id)}
                    onCancel={() => setPendingDelete(null)}
                  />
                ))}
              </ul>
            )}
          </section>
        </main>
      </div>
      {creating ? <CreateSheet onClose={() => setCreating(false)} /> : null}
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

function SectionHeading({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight sm:text-xl">
          <span className="text-accent">{icon}</span>
          {title}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
      </div>
      {action ? <div className="hidden shrink-0 sm:block">{action}</div> : null}
    </div>
  );
}

function NavLink({
  href,
  icon,
  label,
  active = false,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active?: boolean;
}) {
  return (
    <a href={href} aria-current={active ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors ${active ? "bg-elevated font-medium text-fg" : "text-muted hover:bg-elevated hover:text-fg"}`}>
      <span className={active ? "text-accent" : "text-faint"}>{icon}</span>
      {label}
    </a>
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

function RecentRow({
  project,
  pending,
  onAskDelete,
  onCancel,
}: {
  project: ProjectRecord;
  pending: boolean;
  onAskDelete: () => void;
  onCancel: () => void;
}) {
  return (
    <li className="flex min-w-0 items-center gap-2 rounded-lg bg-surface px-2 py-2 shadow-ring transition-colors hover:bg-elevated">
      <button
        type="button"
        onClick={() => useStudio.getState().openProject(project.id)}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md text-left"
      >
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-stage shadow-ring">
          {project.thumb ? <img src={project.thumb} alt="" className="max-h-full max-w-full" /> : <FileImage className="size-5 text-faint" aria-hidden="true" />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{project.title}</span>
          <span className="mt-1 block text-xs text-faint">
            {project.width}×{project.height} <span aria-hidden="true">·</span> {relativeTime(project.updatedAt)}
          </span>
        </span>
      </button>
      {pending ? (
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => { void useStudio.getState().deleteProject(project.id); onCancel(); }} className="min-h-10 rounded-md px-2 text-sm text-danger hover:bg-bg">Delete</button>
          <button type="button" onClick={onCancel} className="min-h-10 rounded-md px-2 text-sm text-muted hover:bg-bg">Cancel</button>
        </span>
      ) : (
        <span className="flex items-center">
          <button type="button" aria-label="Duplicate design" onClick={() => void useStudio.getState().duplicateProject(project.id)} className="flex size-10 items-center justify-center rounded-md text-faint transition-colors hover:bg-bg hover:text-fg">
            <Copy className="size-4" />
          </button>
          <button type="button" aria-label="Delete design" onClick={onAskDelete} className="flex size-10 items-center justify-center rounded-md text-faint transition-colors hover:bg-bg hover:text-danger">
            <Trash2 className="size-4" />
          </button>
        </span>
      )}
    </li>
  );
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
