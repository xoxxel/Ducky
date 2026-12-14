import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Clock3,
  Copy,
  FileImage,
  Layers3,
  Plus,
  Shapes,
  Trash2,
} from "lucide-react";
import { DocPreview } from "@/components/studio/doc-preview";
import { FORMATS } from "@/studio/formats";
import { TEMPLATES, type Template } from "@/studio/templates";
import { useStudio } from "@/studio/store";
import type { ProjectRecord } from "@/studio/types";

export function HomeView() {
  const projects = useStudio((state) => state.projects);
  const booted = useStudio((state) => state.booted);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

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

        <a
          href="#create"
          className="mt-8 flex h-11 items-center justify-center gap-2 rounded-md bg-fg px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden="true" />
          New design
        </a>

        <nav aria-label="Workspace navigation" className="mt-8 flex flex-col gap-1">
          <NavLink href="#create" icon={<FileImage className="size-4" />} label="Create" active />
          <NavLink href="#templates" icon={<Shapes className="size-4" />} label="Templates" />
          <NavLink href="#recent" icon={<Clock3 className="size-4" />} label="Recent designs" />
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

        <main className="mx-auto flex w-full max-w-7xl flex-col gap-12 px-4 py-8 pb-16 sm:px-6 lg:gap-14 lg:px-10 lg:py-10">
          <section aria-labelledby="welcome-title" className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex flex-col items-start gap-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">Your creative workspace</p>
                <h1 id="welcome-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">What will you make today?</h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                  Start with a canvas size or choose a layout. Everything you make stays ready to pick up here.
                </p>
              </div>
              <a href="#create" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-fg px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90">
                <Plus className="size-4" aria-hidden="true" />
                Create a design
              </a>
            </div>
            <img
              src="/ducky-mascot.jpg"
              alt="Ducky, a cheerful duck artist wearing a paint-splattered beret and holding a paintbrush"
              className="aspect-square w-full max-w-xs rounded-lg object-cover shadow-ring sm:w-56 lg:w-64"
            />
          </section>

          <section id="create" aria-labelledby="create-title" className="scroll-mt-20">
            <SectionHeading
              icon={<FileImage className="size-4" />}
              title="Start with a size"
              description="Choose a ready-made canvas for the platform you’re designing for."
            />
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {FORMATS.map((format) => (
                <button
                  key={format.id}
                  type="button"
                  onClick={() => void useStudio.getState().createBlank(format.id)}
                  className="group rounded-lg bg-surface p-3 text-left shadow-ring transition-[background-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:bg-elevated hover:shadow-pop focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <FormatMark w={format.w} h={format.h} />
                  <span className="mt-3 block text-sm font-medium text-fg">{format.name}</span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-xs text-faint">
                    <span>{format.network}</span>
                    <span className="tabular-nums">{format.w}×{format.h}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section id="templates" aria-labelledby="templates-title" className="scroll-mt-20">
            <SectionHeading
              icon={<Layers3 className="size-4" />}
              title="Start from a layout"
              description="A considered starting point, ready for your own words and images."
              action={<a href="#templates-grid" className="inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-fg">Browse layouts <ArrowUpRight className="size-4" aria-hidden="true" /></a>}
            />
            <div id="templates-grid" className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {TEMPLATES.slice(0, 8).map((template) => (
                <TemplateCard key={template.id} template={template} />
              ))}
            </div>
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
                <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">Create your first design from a canvas size or choose a layout above.</p>
                <a href="#create" className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-elevated px-3 text-sm font-medium text-fg transition-colors hover:bg-raised">
                  <Plus className="size-4" aria-hidden="true" />
                  Start designing
                </a>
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
    </div>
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
      className="group overflow-hidden rounded-lg bg-surface text-left shadow-ring transition-[background-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:bg-elevated hover:shadow-pop focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <DocPreview doc={doc} />
      <span className="flex items-start justify-between gap-2 px-3 pb-3 pt-3">
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-fg">{template.name}</span>
          <span className="mt-1 block truncate text-xs text-faint">{template.description}</span>
        </span>
        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-faint transition-colors group-hover:text-accent" aria-hidden="true" />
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

function FormatMark({ w, h }: { w: number; h: number }) {
  const landscape = w > h;
  return (
    <span className="flex h-24 items-center justify-center rounded-md bg-stage transition-colors group-hover:bg-bg">
      <span
        className="flex max-h-[76%] max-w-[76%] flex-col justify-center gap-2 rounded-sm bg-raised p-2 shadow-ring"
        style={{
          aspectRatio: `${w} / ${h}`,
          height: landscape ? "auto" : "76%",
          width: landscape ? "76%" : "auto",
        }}
        aria-hidden="true"
      >
        <span className="h-1 w-1/3 rounded-full bg-accent/80" />
        <span className="h-1 w-4/5 rounded-full bg-muted/60" />
        <span className="h-1 w-3/5 rounded-full bg-muted/40" />
      </span>
    </span>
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
