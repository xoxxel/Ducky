import { useEffect, useRef, useState, type ReactNode } from "react";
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
  const shown = value && value !== "none" ? value : "#8eb4ff";
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);

  function commit(next: string | null) {
    scrub.end();
    const store = useStudio.getState();
    store.beginGesture();
    onChange(next);
    store.endGesture();
    setDraft(next ?? "");
  }

  function onHexChange(next: string) {
    setDraft(next);
    const normalized = normalizeHex(next);
    if (normalized) scrub.change(() => onChange(normalized));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted">{label}</span>
        {allowNone ? (
          <button
            type="button"
            onClick={() => commit(null)}
            className={cx("min-h-8 rounded px-2 text-xs", value ? "text-faint hover:text-fg" : "text-fg")}
          >
            None
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <label className="relative size-11 shrink-0 overflow-hidden rounded-md ring-1 ring-inset ring-line-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent" title={`Choose color for ${label.toLowerCase()}`}>
          <span className="absolute inset-0" style={{ background: shown }} />
          <input
            type="color"
            value={toPicker(shown)}
            aria-label={`Choose color for ${label}`}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            onInput={(event) => {
              const next = event.currentTarget.value;
              setDraft(next);
              scrub.change(() => onChange(next));
            }}
            onPointerUp={() => scrub.end()}
            onBlur={() => scrub.end()}
            onChange={() => scrub.end()}
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs text-faint">HEX code</span>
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
            className="h-11 min-w-0 rounded-md bg-bg px-3 font-mono text-sm uppercase text-fg ring-1 ring-inset ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
        </label>
      </div>
    </div>
  );
}

function normalizeHex(value: string): string | null {
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed.slice(1).split("").map((channel) => channel + channel).join("")}`.toLowerCase();
  }
  return null;
}

function toPicker(value: string): string {
  return normalizeHex(value) ?? "#8eb4ff";
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="text-xs font-medium uppercase tracking-widest text-faint">{children}</span>;
}
