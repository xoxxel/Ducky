import { useEffect, useRef, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { cx } from "@/components/studio/controls";
import type { Use } from "@/features/ai-image/context";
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
      setStyle(covered > 80 && view.scale === 1 && !isDesktop() ? { bottom: covered, maxHeight: view.height - 8 } : undefined);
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

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span aria-hidden="true" className="tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

export default function AiImagePanel() {
  const doc = useStudio((state) => state.doc);
  const { source, draft, job, error, needsPasscode, configured } = useAiImage();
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
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  if (!doc || !source) return null;
  const { context } = planPicture(doc, source);
  const suggested = selectSkill(context);
  const elsewhere = !!job && job.designId !== doc.id;
  const ready = !!draft.subject.trim() && online && (!needsPasscode || !!passcode.trim());
  const message = error ?? (online ? null : "You’re offline. Connect to the internet to make an image.");

  function generate() {
    if (!ready || job) return;
    void makePicture(needsPasscode ? passcode : null, () => {
      if (!isDesktop()) closePanel();
    });
  }

  return (
    // The editor listens for Delete, arrows and Ctrl Z on the window; keys pressed here aren't for it.
    <div onKeyDown={(event) => event.stopPropagation()}>
      <button type="button" tabIndex={-1} aria-label="Close image generation" className="fixed inset-0 z-40 cursor-default bg-black/40 lg:bg-black/20" onClick={closePanel} />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-image-title"
        tabIndex={-1}
        style={room}
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85svh] flex-col overflow-hidden rounded-t-2xl bg-surface pb-safe shadow-pop outline-none lg:inset-x-auto lg:bottom-0 lg:left-60 lg:top-14 lg:max-h-none lg:w-[22rem] lg:rounded-none lg:border-r lg:border-line lg:pb-0"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-3">
          <h2 id="ai-image-title" className="text-base font-semibold">
            Generate image
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={closePanel}
            className="-mr-2 flex size-11 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-5" />
          </button>
        </header>

        {!configured && !job ? (
          <p className="px-4 pb-6 pt-1 text-sm leading-relaxed text-muted">
            Image generation isn’t set up on this site yet. Its owner needs to add the image service settings and a passcode on the server.
          </p>
        ) : (
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              generate();
            }}
          >
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-1">
              <textarea
                ref={subjectRef}
                value={draft.subject}
                rows={3}
                dir="auto"
                maxLength={500}
                readOnly={!!job}
                aria-label="What should it show?"
                placeholder="What should it show?"
                onChange={(event) => editDraft({ subject: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) generate();
                }}
                className={cx(
                  "w-full shrink-0 resize-none rounded-md bg-bg px-3 py-2.5 text-base leading-relaxed ring-1 ring-inset ring-line outline-none placeholder:text-faint focus-visible:ring-accent lg:text-sm",
                  job ? "text-muted" : "text-fg",
                )}
              />

              <div role="group" aria-label="Style" className="-mx-4 flex shrink-0 gap-2 overflow-x-auto overscroll-x-contain px-4 py-0.5">
                {[{ id: "auto", name: "Auto", description: "Picks the style that fits this design" }, ...SKILLS].map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    disabled={!!job}
                    aria-pressed={draft.skill === skill.id}
                    title={skill.description}
                    onClick={() => editDraft({ skill: skill.id })}
                    className={cx(
                      "flex h-12 shrink-0 flex-col items-start justify-center whitespace-nowrap rounded-md px-3 text-left text-sm ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none",
                      draft.skill === skill.id ? "bg-elevated text-fg ring-line-strong" : "text-muted ring-line enabled:hover:text-fg",
                      job && "opacity-60",
                    )}
                  >
                    {skill.name}
                    {skill.id === "auto" ? <span className="text-xs leading-tight text-faint">{suggested.name}</span> : null}
                  </button>
                ))}
              </div>

              <p className="flex items-center gap-2 text-xs tabular-nums text-faint">
                <span className="size-3.5 shrink-0 rounded-full ring-1 ring-inset ring-white/20" style={{ background: context.mainColor }} aria-hidden="true" />
                {USE_NAMES[context.use]} · {context.width}×{context.height}
              </p>

              {needsPasscode && !job ? (
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm text-fg">Passcode</span>
                  <input
                    type="password"
                    value={passcode}
                    dir="ltr"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(event) => setPasscode(event.target.value)}
                    aria-describedby="ai-image-passcode"
                    className="h-11 w-full rounded-md bg-bg px-3 text-base text-fg ring-1 ring-inset ring-line outline-none focus-visible:ring-accent lg:text-sm"
                  />
                  <span id="ai-image-passcode" className="text-xs leading-relaxed text-muted">
                    Each image costs the owner of this site money, so they share a passcode with the people who can make them. You only enter it once on this device.
                  </span>
                </label>
              ) : null}
            </div>

            <div className="shrink-0 px-4 pb-4">
              <div aria-live="polite" className="text-sm leading-relaxed">
                {job ? (
                  <p className="flex justify-between gap-3 pb-3 text-muted">
                    <span>{elsewhere ? "Making an image for another design" : "Making the image. You can close this."}</span>
                    <Elapsed since={job.startedAt} />
                  </p>
                ) : message ? (
                  <p className="pb-3 text-danger">{message}</p>
                ) : null}
              </div>
              {job ? (
                <button
                  key="cancel"
                  type="button"
                  onClick={cancelPicture}
                  className="h-12 w-full rounded-md text-sm font-medium text-fg ring-1 ring-inset ring-line-strong hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Cancel
                </button>
              ) : (
                <button
                  key="generate"
                  type="submit"
                  disabled={!ready}
                  className="h-12 w-full rounded-md bg-fg text-sm font-medium text-bg enabled:hover:opacity-90 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Generate
                </button>
              )}
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
