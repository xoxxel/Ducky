/** Chips that put a tag such as {primary} into a text field, where the cursor is. */
import type { RefObject } from "react";
import type { Tag } from "@/features/ai-image/prompt";

const HINTS: Record<Tag, string> = {
  subject: "What you write in “What should it show?”",
  primary: "The primary color",
  background: "The primary color, or nothing for an image without a background",
  accent: "The design’s accent color",
  frame: "The shape of the image, such as vertical 4:5",
  space: "Where the design leaves room for the subject",
};

export function TagChip({
  tag,
  color,
  field,
  onInsert,
}: {
  tag: Tag;
  color?: string;
  field: RefObject<HTMLTextAreaElement | null>;
  onInsert: (text: string) => void;
}) {
  function insert() {
    const input = field.current;
    if (!input) return;
    const { value, selectionStart, selectionEnd } = input;
    const before = value.slice(0, selectionStart);
    const text = `${before && !/\s$/.test(before) ? " " : ""}{${tag}}`;
    const next = before + text + value.slice(selectionEnd);
    if (input.maxLength > 0 && next.length > input.maxLength) return;
    onInsert(next);
    const at = before.length + text.length;
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(at, at);
    });
  }
  return (
    <button
      type="button"
      title={HINTS[tag]}
      aria-label={`Insert {${tag}}: ${HINTS[tag]}`}
      // Keeps the cursor, and the phone's keyboard, where they are.
      onPointerDown={(event) => event.preventDefault()}
      onClick={insert}
      className="relative flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-elevated px-2 font-mono text-[11px] text-muted transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 hover:text-fg focus-visible:-outline-offset-2"
    >
      {color ? <span className="size-2 rounded-full ring-1 ring-inset ring-white/20" style={{ background: color }} aria-hidden="true" /> : null}
      {`{${tag}}`}
    </button>
  );
}
