import { useMemo, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { SliderField, cx } from "@/components/studio/controls";
import { FONT_FAMILIES, fontOptionFor, fontStack, weightName, type FontFamily, type FontScript } from "@/studio/fonts";
import { patchLayer, setFontFamily } from "@/studio/store";
import type { Layer, TextLayer } from "@/studio/types";

type Filter = "all" | FontScript;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "Persian", label: "فارسی" },
  { value: "Latin", label: "Latin" },
];

const PERSIAN = /[؀-ۿ]/;

/** A short line of the layer's own text, so each font is previewed with real content. */
function previewText(layer: TextLayer, font: FontFamily): string {
  const own = layer.text.replace(/\s+/g, " ").trim().slice(0, 28);
  if (!own) return font.sample;
  // Latin-only fonts can't draw Persian text; show their own sample instead of fallback glyphs.
  if (font.script === "Latin" && PERSIAN.test(own)) return font.sample;
  return own;
}

export function FontPicker({ layer }: { layer: TextLayer }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const current = fontOptionFor(layer.font);

  const fonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FONT_FAMILIES.filter(
      (font) =>
        (filter === "all" || font.script === filter) &&
        (!q || font.label.toLowerCase().includes(q) || font.style.toLowerCase().includes(q)),
    );
  }, [query, filter]);

  const desktop = typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <Popover.Trigger
        aria-label={`Font: ${current.label}`}
        className="flex min-h-12 w-full items-center gap-3 rounded-md bg-bg px-3 text-left text-fg shadow-ring transition-colors hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{current.label}</span>
          <span className="block truncate text-xs text-muted">
            {current.script} · {current.style} · {weightName(layer.weight)}
          </span>
        </span>
        <span
          aria-hidden="true"
          dir="auto"
          className="max-w-[45%] shrink truncate text-lg leading-none"
          style={{ fontFamily: fontStack(current.name), fontWeight: layer.weight }}
        >
          {current.script === "Persian" ? "ابجد" : "Aa"}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          onOpenAutoFocus={(event) => {
            // Don't pop the keyboard on phones just to show the list.
            if (!desktop) event.preventDefault();
          }}
          className="z-50 flex max-h-[min(30rem,var(--radix-popover-content-available-height))] w-[min(var(--radix-popover-trigger-width),calc(100vw-16px))] min-w-72 flex-col overflow-hidden rounded-lg bg-surface text-fg shadow-pop data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="shrink-0 space-y-2 border-b border-line p-2">
            <label className="flex h-10 items-center gap-2 rounded-md bg-bg px-3 ring-1 ring-inset ring-line focus-within:ring-accent">
              <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || !fonts[0]) return;
                  event.preventDefault();
                  setFontFamily(layer.id, fonts[0].name);
                  setOpen(false);
                }}
                placeholder="Search fonts"
                aria-label="Search fonts"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
              />
            </label>
            <div role="radiogroup" aria-label="Script" className="flex gap-1">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={filter === item.value}
                  onClick={() => setFilter(item.value)}
                  className={cx(
                    "h-8 flex-1 rounded-md text-xs transition-colors",
                    filter === item.value ? "bg-elevated text-fg" : "text-muted hover:text-fg",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div role="listbox" aria-label="Fonts" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
            {fonts.length === 0 ? <p className="px-3 py-6 text-center text-sm text-muted">No fonts match.</p> : null}
            {fonts.map((font) => {
              const selected = font.name === current.name;
              const option: FontFamily = font;
              const weight = option.range
                ? Math.min(option.range.max, Math.max(option.range.min, layer.weight))
                : option.weights.includes(layer.weight)
                  ? layer.weight
                  : option.defaultWeight;
              return (
                <button
                  key={font.name}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setFontFamily(layer.id, font.name);
                    setOpen(false);
                  }}
                  className={cx(
                    "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left outline-none transition-colors hover:bg-elevated focus-visible:bg-elevated",
                    selected && "bg-elevated",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm">{font.label}</span>
                      <span className="shrink-0 text-[11px] text-faint">
                        {option.range ? "Variable" : `${option.weights.length} weight${option.weights.length > 1 ? "s" : ""}`}
                      </span>
                    </span>
                    <span
                      dir="auto"
                      className="mt-1 block truncate text-xl leading-snug text-muted"
                      style={{ fontFamily: fontStack(font.name), fontWeight: weight }}
                    >
                      {previewText(layer, font)}
                    </span>
                  </span>
                  {selected ? <Check className="size-4 shrink-0 text-accent" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function setWeight(id: string, weight: number, record: boolean) {
  patchLayer(
    id,
    (item: Layer) => {
      if (item.type === "text") item.weight = weight;
    },
    record,
  );
}

export function WeightPicker({ layer }: { layer: TextLayer }) {
  const option: FontFamily = fontOptionFor(layer.font);
  if (option.weights.length < 2 && !option.range) {
    return <p className="text-xs text-faint">{option.label} comes in one weight ({weightName(option.defaultWeight)}).</p>;
  }
  const sample = option.script === "Persian" ? "ابجد" : "Ag";
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label="Font weight" className="grid grid-cols-4 gap-1">
        {option.weights.map((weight) => {
          const active = layer.weight === weight;
          return (
            <button
              key={weight}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${weightName(weight)} (${weight})`}
              onClick={() => setWeight(layer.id, weight, true)}
              className={cx(
                "flex min-w-0 flex-col items-center gap-0.5 rounded-md px-1 py-1.5 ring-1 ring-inset transition-colors",
                active ? "bg-elevated text-fg ring-accent" : "text-muted ring-line hover:text-fg",
              )}
            >
              <span dir="auto" className="text-base leading-tight" style={{ fontFamily: fontStack(option.name), fontWeight: weight }}>
                {sample}
              </span>
              <span className="w-full truncate text-center text-[10px] leading-none">{weightName(weight)}</span>
            </button>
          );
        })}
      </div>
      {option.range ? (
        <SliderField
          label="Weight"
          min={option.range.min}
          max={option.range.max}
          step={10}
          value={layer.weight}
          onChange={(weight) => setWeight(layer.id, Math.round(weight / 10) * 10, false)}
        />
      ) : null}
    </div>
  );
}
