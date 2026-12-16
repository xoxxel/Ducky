import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Sparkles, X } from "lucide-react";
import { cx } from "@/components/studio/controls";
import type { Use } from "@/features/ai-image/context";
import { Elapsed } from "@/features/ai-image/elapsed";
import { cancelPicture, closePanel, editDraft, makePicture, planPicture, useAiImage } from "@/features/ai-image/job";
import { selectSkill, SKILLS } from "@/features/ai-image/skills";
import { useStudio } from "@/studio/store";

const USE_NAMES: Record<Use, string> = { reel: "Reel", cover: "Cover", content: "Content", compare: "Compare", end: "End slide", generic: "Design" };

const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

/** Keeps the phone panel above the on-screen keyboard, which covers the page without resizing it. */
function useKeyboardRoom(): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>();
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = () => {
      const covered = window.innerHeight - view.height - view.offsetTop;
      setStyle(covered > 80 && view.scale === 1 && !isDesktop() ? { bottom: covered + 8, maxHeight: view.height - 16 } : undefined);
    };
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, []);
  return style;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export default function AiImagePanel() {
  const doc = useStudio((state) => state.doc);
  const selectedId = useStudio((state) => state.selectedId);
  const { draft, job, error, needsPasscode, configured } = useAiImage();
  const [passcode, setPasscode] = useState("");
  const online = useOnline();
  const room = useKeyboardRoom();
  const panelRef = useRef<HTMLElement>(null);
  const subjectRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    // On a phone this would open the keyboard over the panel before it has been read.
    if (isDesktop()) subjectRef.current?.focus();
    else panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      closePanel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  if (!doc) return null;
  const { target, context } = planPicture(doc, selectedId);
  const suggested = selectSkill(context);
  const replaces = target.kind === "layer" && target.id === selectedId;
  const ready = !!draft.subject.trim() && online && (!needsPasscode || !!passcode.trim());
  const message = error ?? (online ? null : "You’re offline. Connect to the internet to make an image.");

  function generate() {
    if (ready && !job) void makePicture(needsPasscode ? passcode : null);
  }

  return (
    // The editor listens for Delete, arrows and Ctrl Z on the window; keys pressed here aren't for it.
    <div onKeyDown={(event) => event.stopPropagation()}>
      <button type="button" tabIndex={-1} aria-label="Close image generation" className="fixed inset-0 z-40 cursor-default bg-black/30 lg:bg-transparent" onClick={closePanel} />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-image-title"
        tabIndex={-1}
        style={room}
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 flex max-h-[80svh] flex-col overflow-hidden rounded-2xl bg-surface shadow-pop outline-none lg:inset-x-auto lg:bottom-auto lg:left-[15.75rem] lg:top-[4.25rem] lg:w-[21rem]"
      >
        <header className="flex shrink-0 items-center gap-2 pl-4 pr-1 pt-1">
          <Sparkles className="size-4 text-accent" aria-hidden="true" />
          <h2 id="ai-image-title" className="flex-1 text-sm font-medium">
            Create an image
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={closePanel}
            className="flex size-11 items-center justify-center rounded-md text-muted hover:text-fg focus-visible:-outline-offset-4"
          >
            <X className="size-4" />
          </button>
        </header>

        {!configured && !job ? (
          <p className="px-4 pb-5 text-sm leading-relaxed text-muted">
            Image generation isn’t set up on this site yet. Its owner needs to add the image service settings and a passcode on the server.
          </p>
        ) : job ? (
          <div className="flex items-center justify-between gap-3 px-4 pb-4 text-sm text-muted">
            <span>
              {job.designId === doc.id ? "Creating your image" : "Creating an image for another design"} · <Elapsed since={job.startedAt} />
            </span>
            <button type="button" onClick={cancelPicture} className="h-11 rounded-md px-4 font-medium text-fg ring-1 ring-inset ring-line-strong hover:bg-elevated">
              Cancel
            </button>
          </div>
        ) : (
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              generate();
            }}
          >
            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-1">
              <textarea
                ref={subjectRef}
                value={draft.subject}
                rows={2}
                dir="auto"
                maxLength={500}
                aria-label="What should it show?"
                placeholder="What should it show?"
                onChange={(event) => editDraft({ subject: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) generate();
                }}
                className="max-h-36 min-h-16 w-full shrink-0 resize-none rounded-xl bg-bg px-3 py-2.5 text-base leading-relaxed text-fg outline-none ring-1 ring-inset ring-line [field-sizing:content] placeholder:text-faint focus-visible:ring-line-strong lg:text-sm"
              />

              {/* Scrolls sideways on a phone and wraps where there is a mouse, so no scrollbar is needed. */}
              <div
                role="group"
                aria-label="Style"
                className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain px-4 py-0.5 [mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-1.5rem),transparent)] [scrollbar-width:none] lg:flex-wrap lg:[mask-image:none] [&::-webkit-scrollbar]:hidden"
              >
                {[{ id: "auto", name: "Auto", description: `Picks the style that fits this design: ${suggested.name}` }, ...SKILLS].map((skill) => {
                  const on = draft.skill === skill.id;
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      aria-pressed={on}
                      title={skill.description}
                      onClick={() => editDraft({ skill: skill.id })}
                      className={cx(
                        "relative h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-xs transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 focus-visible:-outline-offset-2",
                        on ? "bg-raised text-fg" : "text-muted hover:text-fg",
                      )}
                    >
                      {skill.name}
                      {skill.id === "auto" && on ? <span className="text-faint"> · {suggested.name}</span> : null}
                    </button>
                  );
                })}
              </div>

              {needsPasscode ? (
                <label className="flex flex-col gap-1.5">
                  <input
                    type="password"
                    value={passcode}
                    dir="ltr"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label="Passcode"
                    placeholder="Passcode"
                    onChange={(event) => setPasscode(event.target.value)}
                    aria-describedby="ai-image-passcode"
                    className="h-11 w-full rounded-xl bg-bg px-3 text-base text-fg outline-none ring-1 ring-inset ring-line placeholder:text-faint focus-visible:ring-line-strong lg:text-sm"
                  />
                  <span id="ai-image-passcode" className="text-xs leading-relaxed text-faint">
                    Images cost the owner of this site money, so they share a passcode. You enter it once on this device.
                  </span>
                </label>
              ) : null}
              <div aria-live="polite">{message ? <p className="text-xs leading-relaxed text-danger">{message}</p> : null}</div>
            </div>

            <div className="flex shrink-0 items-center gap-3 px-4 pb-4 pt-2">
              <p className="flex min-w-0 flex-1 items-center gap-2 text-xs tabular-nums text-faint">
                <span className="size-3 shrink-0 rounded-full ring-1 ring-inset ring-white/20" style={{ background: context.mainColor }} aria-hidden="true" />
                <span className="truncate">
                  {replaces ? "Selected image" : USE_NAMES[context.use]} · {context.width}×{context.height}
                </span>
              </p>
              <button
                type="submit"
                disabled={!ready}
                className="h-11 shrink-0 rounded-full bg-fg px-5 text-sm font-medium text-bg transition-opacity enabled:hover:opacity-90 disabled:opacity-35"
              >
                Create
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
