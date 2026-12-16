/** Writes or changes a style: a name and how the picture should look. */
import { useEffect, useRef, useState } from "react";
import type { PictureContext } from "@/features/ai-image/context";
import { TAGS } from "@/features/ai-image/prompt";
import { MAX_NAME, MAX_PROMPT, restoreStyles, saveStyle, useStyles, type OwnStyle } from "@/features/ai-image/styles";
import { TagChip } from "@/features/ai-image/tags";
import { uid } from "@/studio/palette";

/** Without an id it is a new style. */
export type EditedStyle = Omit<OwnStyle, "id"> & { id: string | null };

const FIELD = "w-full rounded-xl bg-bg px-3 text-base text-fg outline-none ring-1 ring-inset ring-line placeholder:text-faint focus-visible:ring-line-strong lg:text-sm";

export function StyleEditor({ start, context, onDone }: { start: EditedStyle; context: PictureContext; onDone: (id: string | null) => void }) {
  const [name, setName] = useState(start.name);
  const [prompt, setPrompt] = useState(start.prompt);
  const removed = useStyles((state) => state.removed.length);
  const field = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const ready = !!name.trim() && !!prompt.trim();
  const colors = { primary: context.mainColor, accent: context.accentColor } as Partial<Record<string, string>>;

  useEffect(() => {
    if (!start.id) nameField.current?.focus();
  }, [start.id]);

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const id = start.id ?? `own-${uid()}`;
        saveStyle({ id, name: name.trim(), prompt: prompt.trim() });
        onDone(id);
      }}
    >
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-1">
        <input ref={nameField} value={name} dir="auto" maxLength={MAX_NAME} aria-label="Name" placeholder="Name" onChange={(event) => setName(event.target.value)} className={`${FIELD} h-11 shrink-0`} />
        <textarea
          ref={field}
          value={prompt}
          dir="auto"
          rows={4}
          maxLength={MAX_PROMPT}
          aria-label="How should it look?"
          placeholder="How should it look? For example: soft pencil drawing on {primary}"
          onChange={(event) => setPrompt(event.target.value)}
          className={`${FIELD} max-h-52 min-h-28 shrink-0 resize-none py-2.5 leading-relaxed [field-sizing:content]`}
        />
        <div role="group" aria-label="Tags" className="flex flex-wrap gap-1.5">
          {TAGS.map((tag) => (
            <TagChip key={tag} tag={tag} color={colors[tag]} field={field} onInsert={setPrompt} />
          ))}
        </div>
        <p className="text-xs leading-relaxed text-faint">Tags are filled in from your design. The look alone is enough; what you leave out is added.</p>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-4 pt-2">
        {!start.id && removed > 0 ? (
          <button
            type="button"
            onClick={() => {
              restoreStyles();
              onDone(null);
            }}
            className="h-11 text-xs text-muted hover:text-fg"
          >
            Bring back removed styles
          </button>
        ) : (
          <span />
        )}
        <button type="submit" disabled={!ready} className="h-11 shrink-0 rounded-full bg-fg px-5 text-sm font-medium text-bg transition-opacity enabled:hover:opacity-90 disabled:opacity-35">
          Save
        </button>
      </div>
    </form>
  );
}
