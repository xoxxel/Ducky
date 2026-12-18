/** The assistant's conversation about one project or one design. */
import { ArrowUp, Check, LoaderCircle, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { closeAgent, scopeName, sendToAgent, stopAgent, undoAgent, useAgent } from "./session";
import { useStudio } from "@/studio/store";

const IDEAS = {
  folder: ["Fix typos and tidy the titles", "Make the slide titles shorter and punchier", "Add a picture to the cover"],
  design: ["Fix typos", "Make the title shorter"],
};

export function AgentPanel() {
  const { scope, lines, busy, needsPasscode, configured, undo } = useAgent();
  useStudio((state) => state.projects);
  const [text, setText] = useState("");
  const [passcode, setPasscode] = useState("");
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [lines.length, busy]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAgent();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!scope) return null;
  const ready = !!text.trim() && !busy && (!needsPasscode || !!passcode.trim());
  const send = (words = text) => {
    if (!words.trim() || busy || (needsPasscode && !passcode.trim())) return;
    void sendToAgent(words, needsPasscode ? passcode : undefined);
    setText("");
    setPasscode("");
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-stretch sm:justify-end" role="dialog" aria-modal="true" aria-labelledby="agent-title">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/45" onClick={closeAgent} />
      <section className="relative flex h-[86svh] w-full flex-col rounded-t-3xl bg-surface shadow-pop sm:h-full sm:max-w-md sm:rounded-none sm:border-l sm:border-line">
        <header className="flex shrink-0 items-center gap-2 border-b border-line py-2 pl-4 pr-2">
          <Sparkles className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 id="agent-title" className="text-sm font-medium">
              Assistant
            </h2>
            <p className="truncate text-[11px] text-faint">
              Works only on {scope.kind === "folder" ? "the project" : "the design"} “<bdi>{scopeName(scope)}</bdi>”
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={closeAgent} className="flex size-11 items-center justify-center rounded-md text-muted hover:text-fg">
            <X className="size-4" />
          </button>
        </header>

        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
          {!configured ? (
            <p className="text-sm leading-relaxed text-muted">The assistant isn’t set up on this site yet. Its owner needs to add the model’s key and a passcode on the server.</p>
          ) : lines.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed text-muted">
                Ask for a change to {scope.kind === "folder" ? "this project’s designs" : "this design"}: wording, titles, a rewrite or pictures. Each design is kept as a version before it changes, so anything can be undone.
              </p>
              <div className="flex flex-wrap gap-2">
                {IDEAS[scope.kind].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setText(idea)}
                    className="rounded-full px-3 py-2 text-left text-xs text-fg ring-1 ring-inset ring-line hover:bg-elevated"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {lines.map((line, index) => (
                <li key={index} className={line.kind === "user" ? "flex justify-end" : "flex"}>
                  {line.kind === "user" ? (
                    <p dir="auto" className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-elevated px-3.5 py-2 text-sm text-fg">
                      {line.text}
                    </p>
                  ) : line.kind === "action" ? (
                    <p dir="auto" className="flex items-start gap-2 text-xs text-muted">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                      {line.text}
                    </p>
                  ) : (
                    <p dir="auto" className={`max-w-[92%] whitespace-pre-wrap text-sm leading-relaxed ${line.kind === "error" ? "text-danger" : "text-fg"}`}>
                      {line.text}
                    </p>
                  )}
                </li>
              ))}
              {busy ? (
                <li className="flex items-center gap-2 text-xs text-faint">
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  Working…
                </li>
              ) : null}
            </ol>
          )}
        </div>

        {undo && !busy ? (
          <div className="flex shrink-0 justify-center px-4 pb-1">
            <button type="button" onClick={() => void undoAgent()} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs text-fg ring-1 ring-inset ring-line hover:bg-elevated">
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Undo the last changes
            </button>
          </div>
        ) : null}

        {configured ? (
          <form
            className="flex shrink-0 flex-col gap-2 px-3 pb-dock pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            {needsPasscode ? (
              <input
                type="password"
                value={passcode}
                dir="ltr"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-label="Passcode"
                placeholder="Passcode (the same as for images)"
                onChange={(event) => setPasscode(event.target.value)}
                className="h-11 w-full rounded-xl bg-bg px-3 text-base text-fg outline-none ring-1 ring-inset ring-line placeholder:text-faint focus-visible:ring-line-strong lg:text-sm"
              />
            ) : null}
            <div className="flex items-end gap-2 rounded-2xl bg-bg p-1.5 ring-1 ring-inset ring-line focus-within:ring-line-strong">
              <textarea
                value={text}
                dir="auto"
                rows={1}
                aria-label="Message to the assistant"
                placeholder="What should change?"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    send();
                  }
                }}
                className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-base text-fg outline-none [field-sizing:content] placeholder:text-faint lg:text-sm"
              />
              {busy ? (
                <button type="button" aria-label="Stop" onClick={stopAgent} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-fg text-bg">
                  <Square className="size-3.5" fill="currentColor" />
                </button>
              ) : (
                <button type="submit" aria-label="Send" disabled={!ready} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-fg text-bg transition-opacity disabled:opacity-35">
                  <ArrowUp className="size-4" />
                </button>
              )}
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
