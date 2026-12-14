import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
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

type SliderDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  startValue: number;
  width: number;
  /** pending: finger is down but we don't know yet whether it's a scroll or a slide. */
  mode: "pending" | "drag" | "ignore";
};

/** Movement (px) before we decide whether a touch is a scroll or a slide. */
const INTENT_SLOP = 8;

function decimalsOf(step: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

function snapValue(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimalsOf(step)));
}

/**
 * Touch-safe slider. On touch, nothing changes when the finger lands: the slider only takes over
 * once the finger clearly moves sideways, and it moves the value relative to where the drag began
 * (no jump to the touch point). Vertical movement is left to the panel so it scrolls normally.
 * With a mouse it behaves like a regular slider. Tap the value to type an exact number.
 */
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
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<SliderDrag | null>(null);
  const [active, setActive] = useState(false);
  const [typing, setTyping] = useState(false);
  const safe = Number.isFinite(value) ? value : min;
  const shown = format ? format(safe) : String(Math.round(safe));
  const percent = shown.trim().endsWith("%");
  const ratio = max > min ? (Math.min(max, Math.max(min, safe)) - min) / (max - min) : 0;

  function apply(next: number) {
    const snapped = snapValue(next, min, max, step);
    scrub.change(() => onChange(snapped));
  }

  function valueAt(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return safe;
    return min + ((clientX - rect.left) / rect.width) * (max - min);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const width = trackRef.current?.getBoundingClientRect().width ?? 1;
    const mouse = event.pointerType === "mouse";
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startValue: safe,
      width: Math.max(1, width),
      mode: mouse ? "drag" : "pending",
    };
    if (mouse) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.focus();
      setActive(true);
      apply(valueAt(event.clientX));
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.mode === "ignore") return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.mode === "pending") {
      if (Math.hypot(dx, dy) < INTENT_SLOP) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
        // Mostly vertical: this is a scroll, stay out of the way.
        drag.mode = "ignore";
        return;
      }
      drag.mode = "drag";
      event.currentTarget.setPointerCapture(event.pointerId);
      setActive(true);
    }
    if (event.pointerType === "mouse") {
      apply(valueAt(event.clientX));
      return;
    }
    apply(drag.startValue + (dx / drag.width) * (max - min));
  }

  function finish(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setActive(false);
    if (drag.mode !== "drag") return;
    if (cancelled) scrub.change(() => onChange(drag.startValue));
    scrub.end();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const big = Math.max(step, (max - min) / 10);
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? event.shiftKey ? big : step
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? event.shiftKey ? -big : -step
          : event.key === "PageUp"
            ? big
            : event.key === "PageDown"
              ? -big
              : null;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      apply(event.key === "Home" ? min : max);
      return;
    }
    if (delta === null) return;
    event.preventDefault();
    apply(safe + delta);
  }

  function commitTyped(text: string) {
    setTyping(false);
    const parsed = Number(text.replace(/[^0-9.+-]/g, ""));
    if (text.trim() === "" || !Number.isFinite(parsed)) return;
    apply(percent ? parsed / 100 : parsed);
    scrub.end();
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="flex min-h-7 items-center justify-between text-xs text-muted">
        <span>{label}</span>
        {typing ? (
          <input
            autoFocus
            inputMode="decimal"
            aria-label={`${label} value`}
            defaultValue={percent ? String(Math.round(safe * 100)) : shown.replace(/[^0-9.+-]/g, "")}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => commitTyped(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") setTyping(false);
            }}
            className="h-7 w-20 rounded-md bg-bg px-2 text-right text-xs tabular-nums text-fg ring-1 ring-inset ring-accent"
          />
        ) : (
          <button
            type="button"
            aria-label={`${label}: ${shown}. Tap to type a value`}
            onClick={() => setTyping(true)}
            className="-mr-1 min-h-7 rounded-md px-1.5 tabular-nums text-fg underline decoration-line-strong decoration-dotted underline-offset-4 hover:bg-elevated"
          >
            {shown}
          </button>
        )}
      </span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={safe}
        aria-valuetext={shown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finish(event, false)}
        onPointerCancel={(event) => finish(event, true)}
        onLostPointerCapture={(event) => finish(event, false)}
        onKeyDown={onKeyDown}
        onKeyUp={() => scrub.end()}
        onBlur={() => scrub.end()}
        className="group relative flex h-9 cursor-pointer select-none items-center outline-none"
        style={{ touchAction: "pan-y" }}
      >
        <div ref={trackRef} className="relative h-0.5 w-full rounded-full bg-line-strong">
          <div className="absolute inset-y-0 left-0 rounded-full bg-muted/60" style={{ width: `${ratio * 100}%` }} />
          <span
            aria-hidden="true"
            className={cx(
              "absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-fg shadow-ring transition-transform duration-100 group-focus-visible:ring-2 group-focus-visible:ring-accent",
              active && "scale-125 ring-2 ring-accent",
            )}
            style={{ left: `${ratio * 100}%` }}
          />
        </div>
      </div>
    </div>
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

/**
 * Compact color control: one row (swatch · hex · eyedropper). Tapping the swatch opens a small
 * picker under it — saturation/brightness area, a thin hue bar, hex and recent colors.
 */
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
  const none = !value || value === "none";
  const shown = !none ? value : "#8eb4ff";
  const [draft, setDraft] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState(() => hexToHsv(shown));
  const lastHex = useRef(shown);
  useEffect(() => setDraft(value ?? ""), [value]);
  useEffect(() => {
    // Keep the hue we're on when the color comes back as our own edit (grays lose their hue in hex).
    if (shown === lastHex.current) return;
    lastHex.current = shown;
    setHsv(hexToHsv(shown));
  }, [shown]);

  function commit(next: string | null) {
    scrub.end();
    const store = useStudio.getState();
    store.beginGesture();
    onChange(next);
    store.endGesture();
    setDraft(next ?? "");
    if (next) {
      lastHex.current = next;
      setHsv(hexToHsv(next));
    }
  }

  function applyHsv(next: Hsv) {
    setHsv(next);
    const hex = hsvToHex(next);
    lastHex.current = hex;
    setDraft(hex);
    scrub.change(() => onChange(hex));
  }

  function onHexChange(next: string) {
    setDraft(next);
    const normalized = normalizeHex(next.startsWith("#") ? next : `#${next}`);
    if (!normalized) return;
    lastHex.current = normalized;
    setHsv(hexToHsv(normalized));
    scrub.change(() => onChange(normalized));
  }

  function moveColorPoint(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const saturation = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const brightness = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    applyHsv({ ...hsv, saturation, brightness });
  }

  const quickColors = ["#ffffff", "#16171b", "#8eb4ff", "#f0674f", "#f2c14e", "#36b89a", "#d7b07a", "#7d9a78"];
  const swatches = [...sampler.recentColors, ...quickColors.filter((color) => !sampler.recentColors.includes(color))].slice(0, 10);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-muted">{label}</span>
        <div className={cx("flex h-9 w-40 shrink-0 items-center gap-1.5 rounded-md bg-bg pl-1 pr-0.5 ring-1 ring-inset", open ? "ring-accent" : "ring-line")}>
          <button
            type="button"
            aria-label={`${open ? "Close" : "Open"} color picker for ${label}`}
            aria-expanded={open}
            onClick={() => setOpen((isOpen) => !isOpen)}
            className="relative size-7 shrink-0 overflow-hidden rounded-[5px] ring-1 ring-inset ring-white/15"
            style={{ background: none ? "transparent" : shown }}
          >
            {none ? <span className="absolute left-1/2 top-1/2 h-px w-9 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-danger" aria-hidden="true" /> : null}
          </button>
          <input
            type="text"
            value={none ? "" : draft.replace(/^#/, "")}
            aria-label={`${label} HEX color code`}
            placeholder={none ? "None" : "RRGGBB"}
            maxLength={7}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => onHexChange(event.currentTarget.value)}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => {
              scrub.end();
              setDraft(value ?? "");
            }}
            className="h-8 min-w-0 flex-1 bg-transparent font-mono text-xs uppercase text-fg outline-none placeholder:text-faint"
          />
          <button
            type="button"
            aria-label={sampler.active ? "Cancel color sampling" : "Pick a color from the artwork"}
            onClick={() => sampler.active ? sampler.cancel() : sampler.start((color) => commit(color))}
            className={cx("flex size-8 shrink-0 items-center justify-center rounded-[5px]", sampler.active ? "bg-accent text-bg" : "text-faint hover:text-fg")}
          >
            {sampler.active ? <X className="size-3.5" aria-hidden="true" /> : <Pipette className="size-3.5" aria-hidden="true" />}
          </button>
        </div>
      </div>
      {sampler.active ? <p role="status" className="text-xs text-accent">Tap the canvas to pick a color.</p> : null}
      {open ? (
        <div className="flex flex-col gap-2.5 rounded-lg bg-bg p-2.5 ring-1 ring-inset ring-line">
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
              if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
              event.preventDefault();
              const next = { ...hsv };
              if (event.key === "ArrowLeft") next.saturation = clamp(next.saturation - amount, 0, 1);
              if (event.key === "ArrowRight") next.saturation = clamp(next.saturation + amount, 0, 1);
              if (event.key === "ArrowUp") next.brightness = clamp(next.brightness + amount, 0, 1);
              if (event.key === "ArrowDown") next.brightness = clamp(next.brightness - amount, 0, 1);
              applyHsv(next);
            }}
            onKeyUp={() => scrub.end()}
            className="relative h-32 w-full touch-none overflow-hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv.hue} 100% 50%)` }}
          >
            <span
              className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35),0_1px_3px_rgba(0,0,0,0.6)]"
              style={{ left: `${hsv.saturation * 100}%`, top: `${(1 - hsv.brightness) * 100}%`, background: none ? "transparent" : shown }}
            />
          </div>
          <HueBar hue={hsv.hue} onChange={(hue) => applyHsv({ ...hsv, hue })} onEnd={() => scrub.end()} />
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {allowNone ? (
              <button
                type="button"
                aria-label="No color"
                aria-pressed={none}
                onClick={() => commit(null)}
                className={cx("relative size-6 shrink-0 overflow-hidden rounded-[5px] ring-1 ring-inset", none ? "ring-accent" : "ring-line-strong")}
              >
                <span className="absolute left-1/2 top-1/2 h-px w-8 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-danger" aria-hidden="true" />
              </button>
            ) : null}
            {swatches.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Use color ${color}`}
                title={color}
                onClick={() => commit(color)}
                className={cx("size-6 shrink-0 rounded-[5px] ring-1 ring-inset", !none && color === shown ? "ring-2 ring-accent" : "ring-white/15")}
                style={{ background: color }}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Thin hue strip. A tap jumps to that hue; sideways drags follow the finger; vertical swipes scroll. */
function HueBar({ hue, onChange, onEnd }: { hue: number; onChange: (hue: number) => void; onEnd: () => void }) {
  const drag = useRef<{ id: number; x: number; y: number; mode: "pending" | "drag" | "ignore" } | null>(null);

  function hueAt(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return clamp(((event.clientX - rect.left) / Math.max(1, rect.width)) * 360, 0, 359.9);
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Hue"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hue)}
      onPointerDown={(event) => {
        const mouse = event.pointerType === "mouse";
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: mouse ? "drag" : "pending" };
        if (mouse) {
          event.currentTarget.setPointerCapture(event.pointerId);
          onChange(hueAt(event));
        }
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current || current.id !== event.pointerId || current.mode === "ignore") return;
        if (current.mode === "pending") {
          const dx = event.clientX - current.x;
          const dy = event.clientY - current.y;
          if (Math.hypot(dx, dy) < INTENT_SLOP) return;
          if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
            current.mode = "ignore";
            return;
          }
          current.mode = "drag";
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        onChange(hueAt(event));
      }}
      onPointerUp={(event) => {
        const current = drag.current;
        drag.current = null;
        if (!current || current.id !== event.pointerId) return;
        if (current.mode === "pending") onChange(hueAt(event));
        if (current.mode !== "ignore") onEnd();
      }}
      onPointerCancel={() => {
        drag.current = null;
        onEnd();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.shiftKey ? 15 : 2;
        onChange((hue + (event.key === "ArrowRight" ? step : -step) + 360) % 360);
      }}
      onKeyUp={() => onEnd()}
      className="relative flex h-6 cursor-pointer items-center outline-none focus-visible:ring-2 focus-visible:ring-accent"
      style={{ touchAction: "pan-y" }}
    >
      <div
        className="h-2.5 w-full rounded-full ring-1 ring-inset ring-black/20"
        style={{ background: "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)" }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35),0_1px_3px_rgba(0,0,0,0.6)]"
        style={{ left: `${(hue / 360) * 100}%`, background: `hsl(${hue} 100% 50%)` }}
      />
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
