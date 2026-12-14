import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Pipette, X } from "lucide-react";
import { useColorSampler } from "@/components/studio/color-sampler";
import { useStudio } from "@/studio/store";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function useScrub() {
  const started = useRef(false);
  return {
    change(apply: () => void) {
      if (!started.current) {
        useStudio.getState().beginGesture();
        started.current = true;
      }
      apply();
    },
    end() {
      if (!started.current) return;
      started.current = false;
      useStudio.getState().endGesture();
    },
  };
}

export function IconButton({
  label,
  pressed,
  disabled,
  danger,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "flex size-11 items-center justify-center rounded-md transition-colors duration-150",
        danger ? "text-danger hover:bg-elevated" : "text-muted hover:bg-elevated hover:text-fg",
        pressed && "bg-elevated text-fg",
        disabled && "opacity-30",
      )}
    >
      {children}
    </button>
  );
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const scrub = useScrub();
  const shown = format ? format(value) : String(Math.round(value));
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="tabular-nums text-fg">{shown}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : min}
        aria-label={label}
        onInput={(event) => {
          const next = Number(event.currentTarget.value);
          scrub.change(() => onChange(next));
        }}
        onPointerUp={() => scrub.end()}
        onBlur={() => scrub.end()}
        onKeyUp={() => scrub.end()}
      />
    </label>
  );
}

export function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const scrub = useScrub();
  const [text, setText] = useState(() => String(Math.round(value)));
  useEffect(() => {
    setText(String(Math.round(value)));
  }, [value]);
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-faint">{label}</span>
      <input
        value={text}
        inputMode="numeric"
        aria-label={label}
        onChange={(event) => {
          setText(event.target.value);
          const next = Number(event.target.value);
          if (event.target.value.trim() === "" || Number.isNaN(next)) return;
          scrub.change(() => onChange(next));
        }}
        onBlur={() => {
          scrub.end();
          setText(String(Math.round(value)));
        }}
        onWheel={(event) => event.currentTarget.blur()}
        className="h-9 w-full rounded-md bg-bg px-2 text-sm tabular-nums text-fg ring-1 ring-inset ring-line focus-visible:ring-accent"
      />
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="grid gap-1 rounded-md bg-bg p-1 ring-1 ring-inset ring-line" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cx(
            "h-8 rounded-sm text-xs font-medium transition-colors",
            option.value === value ? "bg-elevated text-fg" : "text-muted hover:text-fg",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  allowNone = false,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  allowNone?: boolean;
}) {
  const scrub = useScrub();
  const sampler = useColorSampler();
  const shown = value && value !== "none" ? value : "#8eb4ff";
  const [draft, setDraft] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState(() => hexToHsv(shown));
  useEffect(() => setDraft(value ?? ""), [value]);
  useEffect(() => setHsv(hexToHsv(shown)), [shown]);

  function commit(next: string | null) {
    scrub.end();
    const store = useStudio.getState();
    store.beginGesture();
    onChange(next);
    store.endGesture();
    setDraft(next ?? "");
    if (next) setHsv(hexToHsv(next));
  }

  function applyHsv(next: Hsv) {
    setHsv(next);
    const hex = hsvToHex(next);
    setDraft(hex);
    scrub.change(() => onChange(hex));
  }

  function onHexChange(next: string) {
    setDraft(next);
    const normalized = normalizeHex(next);
    if (!normalized) return;
    setHsv(hexToHsv(normalized));
    scrub.change(() => onChange(normalized));
  }

  function moveColorPoint(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const saturation = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const brightness = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    applyHsv({ ...hsv, saturation, brightness });
  }

  function pickSample(color: string) {
    commit(color);
  }

  const quickColors = ["#f3f3f5", "#16171b", "#8eb4ff", "#f0674f", "#f2c14e", "#36b89a"];

  return (
    <div className="relative flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted">{label}</span>
        {allowNone ? (
          <button type="button" onClick={() => commit(null)} className={cx("min-h-8 rounded px-2 text-xs", value ? "text-faint hover:text-fg" : "text-fg")}>
            None
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Open color picker for ${label}`}
          aria-expanded={open}
          onClick={() => setOpen((isOpen) => !isOpen)}
          className="size-11 shrink-0 rounded-md ring-1 ring-inset ring-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          style={{ background: shown }}
        />
        <input
          type="text"
          value={draft}
          aria-label={`${label} HEX color code`}
          placeholder="#RRGGBB"
          maxLength={7}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => onHexChange(event.currentTarget.value)}
          onBlur={() => {
            scrub.end();
            setDraft(value ?? "");
          }}
          className="h-11 min-w-0 flex-1 rounded-md bg-bg px-3 font-mono text-sm uppercase text-fg ring-1 ring-inset ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        <button
          type="button"
          aria-label={sampler.active ? "Cancel color sampling" : "Sample color from artwork"}
          title={sampler.active ? "Cancel sampling" : "Pick a color from the artwork"}
          onClick={() => sampler.active ? sampler.cancel() : sampler.start(pickSample)}
          className={cx("flex size-11 shrink-0 items-center justify-center rounded-md ring-1 ring-inset ring-line transition-colors", sampler.active ? "bg-accent text-bg" : "text-muted hover:bg-elevated hover:text-fg")}
        >
          {sampler.active ? <X className="size-4" aria-hidden="true" /> : <Pipette className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {open ? (
        <div className="z-40 flex w-full flex-col gap-3 rounded-lg bg-surface p-3 shadow-pop">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-fg">Color picker</span>
            <button type="button" aria-label="Close color picker" onClick={() => setOpen(false)} className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-fg">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div
            role="slider"
            aria-label="Saturation and brightness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hsv.saturation * 100)}
            aria-valuetext={`Saturation ${Math.round(hsv.saturation * 100)}%, brightness ${Math.round(hsv.brightness * 100)}%`}
            tabIndex={0}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              moveColorPoint(event);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) moveColorPoint(event);
            }}
            onPointerUp={() => scrub.end()}
            onPointerCancel={() => scrub.end()}
            onKeyDown={(event) => {
              const amount = event.shiftKey ? 0.1 : 0.02;
              if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const next = { ...hsv };
              if (event.key === "ArrowLeft") next.saturation = clamp(next.saturation - amount, 0, 1);
              if (event.key === "ArrowRight") next.saturation = clamp(next.saturation + amount, 0, 1);
              if (event.key === "ArrowUp") next.brightness = clamp(next.brightness + amount, 0, 1);
              if (event.key === "ArrowDown") next.brightness = clamp(next.brightness - amount, 0, 1);
              if (event.key === "Home") next.saturation = 0;
              if (event.key === "End") next.saturation = 1;
              applyHsv(next);
            }}
            className="relative aspect-square w-full touch-none overflow-hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv.hue} 100% 50%)` }}
          >
            <span className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.8)]" style={{ left: `${hsv.saturation * 100}%`, top: `${(1 - hsv.brightness) * 100}%` }} />
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted">
            <span className="flex justify-between"><span>Hue</span><span>{Math.round(hsv.hue)}°</span></span>
            <input type="range" min="0" max="360" value={hsv.hue} aria-label="Hue" onChange={(event) => applyHsv({ ...hsv, hue: Number(event.currentTarget.value) })} onPointerUp={() => scrub.end()} onBlur={() => scrub.end()} className="h-5 w-full accent-accent" />
          </label>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-xs text-muted">Pick from artwork</span>
            <button type="button" onClick={() => sampler.active ? sampler.cancel() : sampler.start(pickSample)} className={cx("flex min-h-10 items-center gap-2 rounded-md px-3 text-xs font-medium ring-1 ring-inset ring-line", sampler.active ? "bg-accent text-bg" : "text-fg hover:bg-elevated")}>
              {sampler.active ? <X className="size-4" aria-hidden="true" /> : <Pipette className="size-4" aria-hidden="true" />}
              {sampler.active ? "Cancel" : "Eyedropper"}
            </button>
          </div>
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-xs text-muted">{sampler.recentColors.length ? "Sampled from this design" : "Quick colors"}</p>
            <div className="flex flex-wrap gap-2">
              {[...sampler.recentColors, ...quickColors.filter((color) => !sampler.recentColors.includes(color))].map((color) => (
                <button key={color} type="button" aria-label={`Use color ${color}`} title={color} onClick={() => commit(color)} className="size-8 rounded-md ring-1 ring-inset ring-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" style={{ background: color }} />
              ))}
            </div>
          </div>
          {sampler.active ? <p role="status" className="text-xs leading-relaxed text-accent">Click any pixel on the canvas to use that color.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

type Hsv = { hue: number; saturation: number; brightness: number };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function hexToHsv(hex: string): Hsv {
  const normalized = normalizeHex(hex) ?? "#8eb4ff";
  const red = Number.parseInt(normalized.slice(1, 3), 16) / 255;
  const green = Number.parseInt(normalized.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(normalized.slice(5, 7), 16) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }
  return { hue: (hue + 360) % 360, saturation: max === 0 ? 0 : delta / max, brightness: max };
}

function hsvToHex({ hue, saturation, brightness }: Hsv): string {
  const chroma = brightness * saturation;
  const second = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const offset = brightness - chroma;
  const channels = hue < 60 ? [chroma, second, 0] : hue < 120 ? [second, chroma, 0] : hue < 180 ? [0, chroma, second] : hue < 240 ? [0, second, chroma] : hue < 300 ? [second, 0, chroma] : [chroma, 0, second];
  return `#${channels.map((channel) => Math.round((channel! + offset) * 255).toString(16).padStart(2, "0")).join("")}`;
}

function normalizeHex(value: string): string | null {
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed.slice(1).split("").map((channel) => channel + channel).join("")}`.toLowerCase();
  }
  return null;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="text-xs font-medium uppercase tracking-widest text-faint">{children}</span>;
}
