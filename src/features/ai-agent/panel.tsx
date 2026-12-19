/** The assistant's conversation about one project or one design. */
import { ArrowUp, Check, ChevronDown, CircleHelp, Copy, History, ImageOff, Plus, RotateCcw, Sparkles, Square, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Elapsed } from "@/features/ai-image/elapsed";
import { plainText, splitBlocks } from "./blocks.ts";
import { answerPlan, chatsAbout, closeAgent, deleteChat, newChat, openChat, replyToPlan, scopeName, sendToAgent, stopAgent, undoAgent, useAgent, type Activity, type Pending, type Scope } from "./session";
import "@/features/ai-image/stage.css";
import "./agent.css";
import { useStudio } from "@/studio/store";

const IDEAS = {
  folder: ["Review the project and suggest improvements", "Fix typos and tidy the titles", "Make the slide titles shorter and punchier"],
  design: ["What could be better in this design?", "Fix typos", "Make the title shorter"],
};

export function AgentPanel() {
  const { scope, lines, busy, needsPasscode, configured, undo, pending, activity, chatId } = useAgent();
  useStudio((state) => state.projects);
  const [text, setText] = useState("");
  const [passcode, setPasscode] = useState("");
  /** On phones the sheet can sit low, so the project stays in view above it. */
  const [tall, setTall] = useState(true);
  const [history, setHistory] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const scopeKey = scope ? `${scope.kind}:${scope.id}` : "";
  useEffect(() => {
    setHistory(false);
    setTall(true);
  }, [scopeKey]);
  // While the sheet sits low on a phone, the page makes room above it: the canvas fits there and the grid can scroll there.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => root.style.setProperty("--agent-space", scopeKey && !tall && window.innerWidth < 640 ? "46svh" : "0px");
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.style.removeProperty("--agent-space");
    };
  }, [scopeKey, tall]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [lines.length, busy, pending, activity?.kind]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAgent();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!scope) return null;
  const working = busy && !pending;
  const ready = !!text.trim() && !working && (!needsPasscode || !!passcode.trim());
  const send = (words = text) => {
    if (!words.trim() || working || (needsPasscode && !passcode.trim())) return;
    if (pending) replyToPlan(words);
    else void sendToAgent(words, needsPasscode ? passcode : undefined);
    setText("");
    setPasscode("");
    // Lowered while it works, so the changes can be watched on the project.
    if (window.innerWidth < 640) setTall(false);
  };

  return (
    <section
      data-agent
      role="dialog"
      aria-labelledby="agent-title"
      className={`agent-sheet fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-3xl border-t border-line bg-surface shadow-pop transition-[height] duration-300 ease-out sm:inset-y-0 sm:left-auto sm:right-0 sm:h-full sm:w-full sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0 ${tall ? "h-[86svh]" : "h-[46svh]"}`}
    >
        <button
          type="button"
          onClick={() => setTall((value) => !value)}
          aria-label={tall ? "Lower the assistant to see the project" : "Raise the assistant"}
          className="flex h-5 shrink-0 items-center justify-center sm:hidden"
        >
          <span className="h-1 w-10 rounded-full bg-line-strong" aria-hidden="true" />
        </button>
        <header className="flex shrink-0 items-center gap-1 border-b border-line py-1 pl-4 pr-1 sm:py-2">
          <Sparkles className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 id="agent-title" className="text-sm font-medium">
              Assistant
            </h2>
            <p className="truncate text-[11px] text-faint">
              Works only on {scope.kind === "folder" ? "the project" : "the design"} “<bdi>{scopeName(scope)}</bdi>”
            </p>
          </div>
          <button
            type="button"
            aria-label="Conversations"
            aria-pressed={history}
            onClick={() => setHistory((value) => !value)}
            className={`flex size-11 items-center justify-center rounded-md hover:text-fg ${history ? "text-fg" : "text-muted"}`}
          >
            <History className="size-4" />
          </button>
          <button
            type="button"
            aria-label="New conversation"
            disabled={busy || (lines.length === 0 && !chatId)}
            onClick={() => {
              newChat();
              setHistory(false);
            }}
            className="flex size-11 items-center justify-center rounded-md text-muted hover:text-fg disabled:opacity-35"
          >
            <Plus className="size-4" />
          </button>
          <button type="button" aria-label="Close" onClick={closeAgent} className="flex size-11 items-center justify-center rounded-md text-muted hover:text-fg">
            <ChevronDown className="size-4 sm:hidden" />
            <X className="hidden size-4 sm:block" />
          </button>
        </header>

        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
          {history ? (
            <ChatList scope={scope} current={chatId} busy={busy} onPick={() => setHistory(false)} />
          ) : !configured ? (
            <p className="text-sm leading-relaxed text-muted">The assistant isn’t set up on this site yet. Its owner needs to add the model’s key and a passcode on the server.</p>
          ) : lines.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed text-muted">
                Ask about {scope.kind === "folder" ? "this project" : "this design"}, or for a change: wording, titles, a rewrite or pictures. Nothing changes until you approve the plan, and every change can be undone.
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
                <li key={index} className={`agent-in ${line.kind === "user" ? "flex justify-end" : "flex"}`}>
                  {line.kind === "user" ? (
                    <p dir="auto" className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-elevated px-3.5 py-2 text-sm text-fg">
                      {line.text}
                    </p>
                  ) : line.kind === "action" ? (
                    <p dir="auto" className="flex items-start gap-2 text-xs text-muted">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                      {line.text}
                    </p>
                  ) : line.kind === "assistant" ? (
                    <AssistantMessage text={line.text} />
                  ) : (
                    <p dir="auto" className="max-w-[92%] whitespace-pre-wrap text-sm leading-relaxed text-danger">
                      {line.text}
                    </p>
                  )}
                </li>
              ))}
              {pending ? (
                <li className="agent-in">
                  <PlanCard pending={pending} />
                </li>
              ) : null}
              {working ? (
                <li key={activity?.kind ?? "busy"} className="agent-in">
                  <Status activity={activity} />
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
                placeholder={pending ? "Or say what to do instead…" : "Ask, or say what should change"}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    send();
                  }
                }}
                className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-base text-fg outline-none [field-sizing:content] placeholder:text-faint lg:text-sm"
              />
              {working ? (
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
  );
}

/** The model writes **bold** in its answers; show it as bold, not as stars. */
function withBold(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 ? <strong key={index} className="font-semibold">{part}</strong> : part));
}

/** Copies text, also where the Clipboard API is missing or refused (some Android web views). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
      done = false;
    }
    area.remove();
    return done;
  }
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={() =>
        void copyText(text).then((done) => {
          if (done) setCopied(true);
          else useStudio.getState().showToast("Couldn’t copy. Select the text and copy it by hand.");
        })
      }
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-bg hover:text-fg"
      aria-label={copied ? "Copied" : label}
    >
      {copied ? <Check className="size-3.5 text-accent" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/** The assistant's words: prose, and ``` blocks as boxes to copy. */
function AssistantMessage({ text }: { text: string }) {
  const blocks = splitBlocks(text);
  const hasBox = blocks.some((block) => block.kind === "code");
  return (
    <div className="flex w-full max-w-[92%] flex-col gap-2">
      {blocks.map((block, index) =>
        block.kind === "text" ? (
          <p key={index} dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-fg">
            {withBold(block.text)}
          </p>
        ) : (
          <div key={index} className="overflow-hidden rounded-xl bg-elevated ring-1 ring-inset ring-line">
            <div className="flex items-center justify-between gap-2 border-b border-line py-0.5 ps-3 pe-1">
              <span dir="auto" className="truncate text-[11px] text-faint">
                {block.label || "Text"}
              </span>
              <CopyButton text={block.text} label="Copy this text" />
            </div>
            <pre dir="auto" className="max-h-72 overflow-auto whitespace-pre-wrap break-words px-3 py-2.5 font-sans text-[13px] leading-relaxed text-fg select-text">
              {block.text}
            </pre>
          </div>
        ),
      )}
      {!hasBox && text.length > 280 ? (
        <div className="-ms-1.5 flex">
          <CopyButton text={plainText(text)} label="Copy the whole answer" />
        </div>
      ) : null}
    </div>
  );
}

/** The changes the model wants to make, waiting for the user's OK. */
function PlanCard({ pending }: { pending: Pending }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-elevated p-3.5 ring-1 ring-inset ring-line">
      <p className="flex items-center gap-2 text-xs font-medium text-fg">
        <CircleHelp className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
        Apply these changes? Nothing has changed yet.
      </p>
      <ul className="flex flex-col gap-2">
        {pending.items.map((item, index) => (
          <li key={index} className="flex flex-col gap-1 text-sm text-fg">
            <span dir="auto">• {item.text}</span>
            {item.detail ? (
              <span dir="auto" className="whitespace-pre-wrap rounded-lg bg-bg px-2.5 py-1.5 text-xs leading-relaxed text-muted">
                {item.detail}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {pending.pictures ? (
        <p className="text-xs text-muted">
          Makes {pending.pictures} new picture{pending.pictures === 1 ? "" : "s"}. Each one costs money.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => answerPlan({ kind: "apply" })} className="flex h-9 items-center gap-1.5 rounded-full bg-fg px-3.5 text-xs font-medium text-bg">
          <Check className="size-3.5" aria-hidden="true" />
          Apply
        </button>
        {pending.pictures ? (
          <button type="button" onClick={() => answerPlan({ kind: "apply-without-pictures" })} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs text-fg ring-1 ring-inset ring-line hover:bg-bg">
            <ImageOff className="size-3.5" aria-hidden="true" />
            Apply without pictures
          </button>
        ) : null}
        <button type="button" onClick={() => answerPlan({ kind: "cancel" })} className="flex h-9 items-center rounded-full px-3 text-xs text-fg ring-1 ring-inset ring-line hover:bg-bg">
          Cancel
        </button>
      </div>
      <p className="text-[11px] text-faint">Or write below what to do instead.</p>
    </div>
  );
}

/** What the assistant is doing, in a few quiet words; a picture being made shows its frame. */
function Status({ activity }: { activity: Activity | null }) {
  const text = activity?.text ?? "Working";
  if (activity?.kind === "picture") {
    const shape = Math.min(2.4, Math.max(0.5, activity.shape ?? 1.5));
    return (
      <div className="flex items-center gap-3" role="status">
        <div className="agent-tile h-14 shrink-0" style={{ width: Math.round(56 * shape) }} aria-hidden="true">
          <div className="ai-dots" />
          <div className="ai-sheen" />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="agent-shimmer text-xs">{text}</span>
          <span className="text-[11px] text-faint">
            <Elapsed since={activity.since} />
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 py-1" role="status">
      {activity?.kind === "thinking" ? (
        <span className="agent-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      ) : (
        <Sparkles className="ai-sparkle size-3.5 text-accent" aria-hidden="true" />
      )}
      <span className="agent-shimmer text-xs">{text}</span>
    </div>
  );
}

const count = (value: number, word: string) => `${value} ${word}${value === 1 ? "" : "s"}`;
const when = (time: number) => new Date(time).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Earlier conversations about this project or design, kept in this browser. */
function ChatList({ scope, current, busy, onPick }: { scope: Scope; current: string | null; busy: boolean; onPick: () => void }) {
  const [, refresh] = useState(0);
  const chats = chatsAbout(scope);
  if (chats.length === 0) return <p className="text-sm leading-relaxed text-muted">No earlier conversations about this {scope.kind === "folder" ? "project" : "design"} yet. They are kept in this browser.</p>;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] text-faint">Conversations about this {scope.kind === "folder" ? "project" : "design"}, kept in this browser.</p>
      <ul className="flex flex-col gap-1.5">
        {chats.map((chat) => (
          <li key={chat.id} className="agent-in flex items-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                openChat(chat.id);
                onPick();
              }}
              className={`flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left ring-1 ring-inset hover:bg-elevated disabled:opacity-50 ${chat.id === current ? "ring-line-strong" : "ring-line"}`}
            >
              <span dir="auto" className="truncate text-sm text-fg">
                {chat.title}
              </span>
              <span className="text-[11px] text-faint">
                {when(chat.updatedAt)} · {count(chat.lines.filter((line) => line.kind === "user").length, "message")}{chat.id === current ? " · open" : ""}
              </span>
            </button>
            <button
              type="button"
              aria-label={`Delete the conversation “${chat.title}”`}
              disabled={busy}
              onClick={() => {
                deleteChat(chat.id);
                refresh((value) => value + 1);
              }}
              className="flex size-11 shrink-0 items-center justify-center rounded-md text-faint hover:text-fg disabled:opacity-35"
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
