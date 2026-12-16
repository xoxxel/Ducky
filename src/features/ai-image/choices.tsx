/** The primary color and the shape of the next picture: two small buttons that open a row each. */
import { useState, type ReactNode, type RefObject } from "react";
import { Plus } from "lucide-react";
import { ColorSpace, cx } from "@/components/studio/controls";
import { colorsOf, SHAPES, type PictureContext, type Shape } from "@/features/ai-image/context";
import { editDraft } from "@/features/ai-image/job";
import { TagChip } from "@/features/ai-image/tags";
import { hexToHsv, hsvToHex, normalizeHex } from "@/studio/color";
import type { DesignDoc } from "@/studio/types";

const CHECKER = "repeating-conic-gradient(#8e8f99 0% 25%, #d9dae0 0% 50%) 50% / 8px 8px";
const RING = "ring-1 ring-inset ring-white/20";

export type Opened = "color" | "shape" | null;

export function Swatch({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden="true" className={cx("block shrink-0 rounded-full", RING, className)} style={{ background: color === "none" ? CHECKER : color }} />;
}

function ShapeIcon({ ratio }: { ratio: number }) {
  const [w, h] = ratio < 1 ? [14 * ratio, 14] : [14, 14 / ratio];
  return (
    <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
      <span className="rounded-[2px] border-[1.5px] border-current" style={{ width: Math.round(w), height: Math.round(h) }} />
    </span>
  );
}

export function ChoiceButton({ label, open, onClick, children }: { label: string; open: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      onClick={onClick}
      className={cx(
        "relative flex h-8 min-w-8 items-center gap-1.5 rounded-full px-2 text-xs tabular-nums transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 focus-visible:-outline-offset-2",
        open ? "bg-raised text-fg" : "text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

export function ShapeLabel({ context, name }: { context: PictureContext; name: string }) {
  return (
    <>
      <ShapeIcon ratio={context.width / context.height} />
      <span className="truncate">{name}</span>
    </>
  );
}

const ROW = "-mx-4 flex shrink-0 items-center gap-2 overflow-x-auto overscroll-x-contain px-4 py-1 [scrollbar-width:none] lg:flex-wrap [&::-webkit-scrollbar]:hidden";
type Field = { field: RefObject<HTMLTextAreaElement | null>; onInsert: (text: string) => void };

export function ColorChoice({ value, doc, design, context, ...tag }: { value: string; doc: DesignDoc; design: PictureContext; context: PictureContext } & Field) {
  const [custom, setCustom] = useState(false);
  const [hsv, setHsv] = useState(() => hexToHsv(context.mainColor));
  const [typed, setTyped] = useState<string | null>(null);
  const others = [...new Set([design.accentColor, ...colorsOf(doc).slice(0, 5), "#ffffff", "#101114"])].filter((color) => color !== design.mainColor).slice(0, 6);
  const listed = value === "auto" || value === "none" || others.includes(value);

  const choose = (color: string) => {
    setCustom(false);
    editDraft({ color });
  };
  const option = (color: string, shown: string, label: string) => (
    <button
      key={color}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={value === color}
      onClick={() => choose(color)}
      className={cx("relative shrink-0 rounded-full p-0.5 ring-inset transition-shadow after:absolute after:-inset-1", value === color && "ring-2 ring-accent")}
    >
      <Swatch color={shown} className="size-7" />
    </button>
  );

  return (
    <div className="flex shrink-0 flex-col gap-2.5">
      <div role="group" aria-label="Primary color" className={ROW}>
        {option("auto", design.mainColor, "From the design")}
        {option("none", "none", "No background")}
        {others.map((color) => option(color, color, color))}
        <button
          type="button"
          aria-label="Another color"
          aria-expanded={custom}
          onClick={() => {
            setHsv(hexToHsv(context.mainColor));
            setCustom(!custom);
          }}
          className={cx("relative shrink-0 rounded-full p-0.5 ring-inset after:absolute after:-inset-1", !listed && "ring-2 ring-accent")}
        >
          <span
            className={cx("flex size-7 items-center justify-center rounded-full text-muted", RING)}
            style={listed ? undefined : { background: value, color: context.tone === "light" ? "#1c1b19" : "#fff" }}
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </span>
        </button>
        <span className="flex-1" />
        <TagChip tag="primary" color={context.mainColor} {...tag} />
      </div>
      {value === "none" ? <p className="text-xs leading-relaxed text-faint">Only the subject is kept, without a background.</p> : null}
      {custom ? (
        <div className="flex flex-col gap-2">
          <ColorSpace
            hsv={hsv}
            onChange={(next) => {
              setHsv(next);
              setTyped(null);
              editDraft({ color: hsvToHex(next) });
            }}
            onEnd={() => {}}
          />
          <input
            value={typed ?? hsvToHex(hsv)}
            dir="ltr"
            maxLength={7}
            aria-label="HEX color code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => setTyped(null)}
            onChange={(event) => {
              const text = event.target.value;
              setTyped(text);
              const hex = normalizeHex(text.startsWith("#") ? text : `#${text}`);
              if (!hex) return;
              setHsv(hexToHsv(hex));
              editDraft({ color: hex });
            }}
            className="h-9 w-28 rounded-lg bg-bg px-3 font-mono text-base text-fg outline-none ring-1 ring-inset ring-line focus-visible:ring-line-strong lg:text-xs"
          />
        </div>
      ) : null}
    </div>
  );
}

export function ShapeChoice({ value, design, autoName, ...tag }: { value: Shape; design: PictureContext; autoName: string } & Field) {
  const options: { id: Shape; name: string; ratio: number }[] = [
    { id: "auto", name: autoName, ratio: design.width / design.height },
    ...Object.entries(SHAPES).map(([id, ratio]) => ({ id: id as Shape, name: id, ratio })),
  ];
  return (
    <div role="group" aria-label="Shape" className={cx(ROW, "gap-1")}>
      {options.map(({ id, name, ratio }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => editDraft({ shape: id })}
          className={cx(
            "relative flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs tabular-nums transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 focus-visible:-outline-offset-2",
            value === id ? "bg-raised text-fg" : "text-muted hover:text-fg",
          )}
        >
          <ShapeIcon ratio={ratio} />
          {name}
        </button>
      ))}
      <span className="flex-1" />
      <TagChip tag="frame" {...tag} />
    </div>
  );
}
