import { useEffect, useRef, type ReactNode } from "react";
import * as Select from "@radix-ui/react-select";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Group,
  Image as ImageIcon,
  Lock,
  LockOpen,
  LogOut,
  Minus,
  Plus,
  Square,
  Trash2,
  Type,
  Ungroup,
} from "lucide-react";
import { ColorField, FieldLabel, IconButton, NumberField, Segmented, SliderField, cx, useScrub } from "@/components/studio/controls";
import { useImageRequest } from "@/components/studio/image-request";
import { FORMATS } from "@/studio/formats";
import { FONT_FAMILIES, fontOptionFor } from "@/studio/fonts";
import { degreesToRadians, normalizeDegrees } from "@/studio/geometry";
import { findLayer, patchLayer, setFontFamily, useStudio } from "@/studio/store";
import type { Align, GroupAlign, GroupLayer, Layer, ShapeKind } from "@/studio/types";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line px-3 py-4 first:border-t-0">
      <FieldLabel>{title}</FieldLabel>
      {children}
    </section>
  );
}

function live(id: string, fn: (layer: Layer) => void) {
  patchLayer(id, fn, false);
}

export function Inspector() {
  const doc = useStudio((state) => state.doc);
  const selectedId = useStudio((state) => state.selectedId);
  const found = findLayer(doc, selectedId);
  const layer = found?.layer ?? null;
  const parent = found?.parent ?? null;
  const duplicateSelected = useStudio((state) => state.duplicateSelected);
  const deleteSelected = useStudio((state) => state.deleteSelected);
  const toggleLock = useStudio((state) => state.toggleLock);
  const renameLayer = useStudio((state) => state.renameLayer);
  const scrub = useScrub();
  if (!doc) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {parent && layer ? <InsideBlockBar parent={parent} childId={layer.id} /> : null}
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        {layer ? (
          <>
            <input
              value={layer.name}
              aria-label="Layer name"
              onChange={(event) => {
                const name = event.target.value;
                scrub.change(() => renameLayer(layer.id, name, false));
              }}
              onBlur={() => scrub.end()}
              className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-fg outline-none"
            />
            <IconButton label={layer.locked ? "Unlock" : "Lock"} pressed={layer.locked} onClick={() => toggleLock(layer.id)}>
              {layer.locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
            </IconButton>
            <IconButton label="Duplicate" onClick={duplicateSelected}>
              <Copy className="size-4" />
            </IconButton>
            <IconButton label="Delete" danger onClick={deleteSelected}>
              <Trash2 className="size-4" />
            </IconButton>
          </>
        ) : (
          <p className="px-2 text-sm font-medium">Canvas</p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-safe-room">
        {layer?.type === "text" ? <TextInspector layer={layer} docWidth={doc.width} docHeight={doc.height} /> : null}
        {layer?.type === "shape" ? <ShapeInspector layer={layer} /> : null}
        {layer?.type === "image" ? <ImageInspector layer={layer} /> : null}
        {layer?.type === "group" ? <GroupInspector layer={layer} /> : null}
        {layer && !parent ? <Arrange layerId={layer.id} /> : null}
        {!layer ? <CanvasInspector /> : null}
        <p className="px-3 pb-4 text-xs leading-relaxed text-faint">Arrows nudge. Shift moves 10px. Ctrl Z undoes. Del removes.</p>
      </div>
    </div>
  );
}

function CanvasInspector() {
  const doc = useStudio((state) => state.doc);
  const setFormat = useStudio((state) => state.setFormat);
  const patchDoc = useStudio((state) => state.patchDoc);
  const requestImage = useImageRequest();
  if (!doc) return null;
  const bg = doc.background;
  return (
    <>
      <Section title="Size">
        <Select.Root value={doc.formatId} onValueChange={setFormat}>
          <Select.Trigger
            aria-label="Canvas size"
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md bg-bg px-3 text-left text-sm text-fg shadow-ring transition-colors hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="min-w-0 flex-1">
              <Select.Value />
            </span>
            <Select.Icon className="shrink-0 text-muted">
              <ChevronDown className="size-4" aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Content
              position="popper"
              side="bottom"
              sideOffset={6}
              align="start"
              className="z-50 max-h-[min(20rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg bg-surface text-fg shadow-pop data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
            >
              <Select.Viewport className="p-1">
                {FORMATS.map((format) => (
                  <Select.Item
                    key={format.id}
                    value={format.id}
                    className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-md px-3 text-sm outline-none transition-colors focus:bg-elevated data-[highlighted]:bg-elevated"
                  >
                    <span className="min-w-0">
                      <Select.ItemText>
                        {format.network} · {format.name} · {format.w}×{format.h}
                      </Select.ItemText>
                    </span>
                    <Select.ItemIndicator className="text-accent">
                      <Check className="size-4" aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Viewport>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
        <p className="text-xs tabular-nums text-faint">
          {doc.width} × {doc.height}
        </p>
      </Section>
      <Section title="Background">
        <Segmented
          label="Background style"
          value={bg.kind}
          onChange={(kind) => patchDoc((draft) => {
            draft.background.kind = kind;
          })}
          options={[
            { value: "solid", label: "Solid" },
            { value: "blend", label: "Blend" },
          ]}
        />
        <ColorField
          label="Color"
          value={bg.color}
          onChange={(color) => {
            if (!color) return;
            patchDoc((draft) => {
              draft.background.color = color;
            }, false);
          }}
        />
        {bg.kind === "blend" ? (
          <>
            <ColorField
              label="Second color"
              value={bg.color2}
              onChange={(color) => {
                if (!color) return;
                patchDoc((draft) => {
                  draft.background.color2 = color;
                }, false);
              }}
            />
            <SliderField
              label="Angle"
              value={bg.angle}
              min={0}
              max={360}
              step={1}
              format={(value) => `${Math.round(value)}°`}
              onChange={(angle) => patchDoc((draft) => {
                draft.background.angle = angle;
              }, false)}
            />
          </>
        ) : null}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => requestImage("background")}
            className="h-10 flex-1 rounded-md bg-fg text-sm font-medium text-bg hover:opacity-90"
          >
            {bg.image ? "Replace image" : "Add image"}
          </button>
          {bg.image ? (
            <button
              type="button"
              onClick={() => useStudio.getState().setBackgroundImage(null)}
              className="h-10 rounded-md px-3 text-sm text-muted ring-1 ring-inset ring-line hover:text-fg"
            >
              Remove
            </button>
          ) : null}
        </div>
        {bg.image ? (
          <SliderField
            label="Scrim"
            value={bg.dim}
            min={0}
            max={0.85}
            step={0.01}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(dim) => patchDoc((draft) => {
              draft.background.dim = dim;
            }, false)}
          />
        ) : null}
      </Section>
    </>
  );
}

function TextInspector({ layer, docWidth, docHeight }: { layer: Extract<Layer, { type: "text" }>; docWidth: number; docHeight: number }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const scrub = useScrub();
  useEffect(() => {
    const el = field.current;
    if (!el || !window.matchMedia("(max-width: 1023px)").matches) return;
    if (el.getClientRects().length === 0) return;
    el.focus();
    el.select();
  }, [layer.id]);

  const fontOption = fontOptionFor(layer.font);

  return (
    <>
      <Section title="Type">
        <textarea
          ref={field}
          value={layer.text}
          rows={3}
          aria-label="Text"
          dir="auto"
          onChange={(event) => {
            const value = event.target.value;
            scrub.change(() => live(layer.id, (item) => {
              if (item.type === "text") item.text = value;
            }));
          }}
          onBlur={() => scrub.end()}
          className="min-h-20 w-full resize-none rounded-md bg-bg px-3 py-2 text-sm leading-relaxed text-fg ring-1 ring-inset ring-line focus-visible:ring-accent"
          style={{ fontFamily: `${layer.font}, IRANSans, sans-serif`, fontWeight: layer.weight }}
        />
        <Select.Root
          value={layer.font}
          onValueChange={(value) => {
            const selected = FONT_FAMILIES.find((font) => font.name === value);
            if (selected) setFontFamily(layer.id, selected.name);
          }}
        >
          <Select.Trigger
            aria-label="Font family"
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md bg-bg px-3 text-left text-sm text-fg shadow-ring transition-colors hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="min-w-0 flex-1" style={{ fontFamily: layer.font }}>
              <Select.Value />
            </span>
            <Select.Icon className="shrink-0 text-muted">
              <ChevronDown className="size-4" aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Content
              position="popper"
              side="bottom"
              sideOffset={6}
              align="start"
              className="z-50 max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg bg-surface text-fg shadow-pop data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
            >
              <Select.Viewport className="p-1">
                {FONT_FAMILIES.map((font) => (
                  <Select.Item
                    key={font.name}
                    value={font.name}
                    aria-label={`${font.name}, ${font.script}, ${font.style}`}
                    className="flex min-h-16 cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm outline-none transition-colors focus:bg-elevated data-[highlighted]:bg-elevated"
                  >
                    <span className="min-w-0 flex-1">
                      <Select.ItemText>
                        <span style={{ fontFamily: font.name }}>{font.name}</span>
                      </Select.ItemText>
                      <span
                        aria-hidden="true"
                        dir={font.script === "Persian" ? "rtl" : undefined}
                        className="mt-1 block truncate text-xs text-muted"
                        style={{ fontFamily: font.name }}
                      >
                        {font.sample}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-faint">
                      {font.script} · {font.style}
                    </span>
                    <Select.ItemIndicator className="shrink-0 text-accent">
                      <Check className="size-4" aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Viewport>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
        {fontOption.weights.length > 1 ? (
          <div role="group" aria-label="Font weight" className="flex flex-wrap gap-1">
            {fontOption.weights.map((weight) => (
              <button
                key={weight}
                type="button"
                aria-pressed={layer.weight === weight}
                onClick={() => patchLayer(layer.id, (item) => {
                  if (item.type === "text") item.weight = weight;
                }, true)}
                className={cx(
                  "h-8 min-w-10 rounded-md px-2 text-xs tabular-nums ring-1 ring-inset ring-line",
                  layer.weight === weight ? "bg-elevated text-fg" : "text-muted",
                )}
              >
                {weight}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-faint">This font uses weight {fontOption.defaultWeight}.</p>
        )}
        <SliderField label="Size" min={8} max={320} value={layer.size} onChange={(size) => live(layer.id, (item) => {
          if (item.type === "text") item.size = size;
        })} />
        <SliderField
          label="Line height"
          min={0.8}
          max={2}
          step={0.01}
          value={layer.lineHeight}
          format={(value) => value.toFixed(2)}
          onChange={(lineHeight) => live(layer.id, (item) => {
            if (item.type === "text") item.lineHeight = lineHeight;
          })}
        />
        <SliderField
          label="Tracking"
          min={-8}
          max={32}
          step={0.5}
          value={layer.letterSpacing}
          format={(value) => value.toFixed(1)}
          onChange={(letterSpacing) => live(layer.id, (item) => {
            if (item.type === "text") item.letterSpacing = letterSpacing;
          })}
        />
        <AlignRow value={layer.align} onChange={(align) => patchLayer(layer.id, (item) => {
          if (item.type === "text") item.align = align;
        }, true)} />
      </Section>
      <Section title="Color">
        <ColorField label="Text" value={layer.color} onChange={(color) => {
          if (!color) return;
          live(layer.id, (item) => {
            if (item.type === "text") item.color = color;
          });
        }} />
        <ColorField
          label="Block"
          allowNone
          value={layer.bg}
          onChange={(bg) => live(layer.id, (item) => {
            if (item.type === "text") item.bg = bg;
          })}
        />
        {layer.bg ? (
          <>
            <SliderField label="Padding" min={0} max={80} value={layer.padX} onChange={(pad) => live(layer.id, (item) => {
              if (item.type !== "text") return;
              item.padX = pad;
              item.padY = Math.round(pad * 0.6);
            })} />
            <SliderField label="Corner" min={0} max={120} value={layer.radius} onChange={(radius) => live(layer.id, (item) => {
              if (item.type === "text") item.radius = radius;
            })} />
          </>
        ) : null}
        <SliderField label="Outline" min={0} max={16} step={0.5} value={layer.strokeWidth} onChange={(strokeWidth) => live(layer.id, (item) => {
          if (item.type === "text") item.strokeWidth = strokeWidth;
        })} />
        {layer.strokeWidth > 0 ? (
          <ColorField label="Outline color" value={layer.stroke} onChange={(stroke) => {
            if (!stroke) return;
            live(layer.id, (item) => {
              if (item.type === "text") item.stroke = stroke;
            });
          }} />
        ) : null}
      </Section>
      <Section title="Frame">
        <Segmented
          label="Text width"
          value={layer.fixedWidth ? "fixed" : "auto"}
          onChange={(mode) => patchLayer(layer.id, (item) => {
            if (item.type !== "text") return;
            item.fixedWidth = mode === "fixed";
            if (mode === "fixed" && item.maxWidth < 40) item.maxWidth = Math.round(docWidth * 0.7);
          }, true)}
          options={[
            { value: "auto", label: "Auto" },
            { value: "fixed", label: "Fixed" },
          ]}
        />
        {layer.fixedWidth ? (
          <SliderField
            label="Width"
            min={40}
            max={Math.round(docWidth * 1.2)}
            value={layer.maxWidth}
            onChange={(maxWidth) => live(layer.id, (item) => {
              if (item.type === "text") item.maxWidth = maxWidth;
            })}
          />
        ) : null}
        <CommonLayout layer={layer} docWidth={docWidth} docHeight={docHeight} />
      </Section>
    </>
  );
}

function ShapeInspector({ layer }: { layer: Extract<Layer, { type: "shape" }> }) {
  return (
    <>
      <Section title="Shape">
        <Segmented
          label="Shape"
          value={layer.shape}
          onChange={(shape) => patchLayer(layer.id, (item) => {
            if (item.type !== "shape") return;
            item.shape = shape as ShapeKind;
            if (shape === "line" && item.height > 48) item.height = 8;
          }, true)}
          options={[
            { value: "rect", label: "Rect" },
            { value: "ellipse", label: "Ellipse" },
            { value: "line", label: "Line" },
          ]}
        />
        <ColorField
          label="Fill"
          allowNone
          value={layer.fill}
          onChange={(fill) => live(layer.id, (item) => {
            if (item.type === "shape") item.fill = fill;
          })}
        />
        <SliderField
          label={layer.shape === "line" ? "Length" : "Width"}
          min={4}
          max={2400}
          value={layer.width}
          onChange={(width) => live(layer.id, (item) => {
            if (item.type === "shape") item.width = width;
          })}
        />
        <SliderField
          label={layer.shape === "line" ? "Thickness" : "Height"}
          min={2}
          max={2400}
          value={layer.height}
          onChange={(height) => live(layer.id, (item) => {
            if (item.type === "shape") item.height = height;
          })}
        />
        {layer.shape === "rect" ? (
          <SliderField label="Corner" min={0} max={400} value={layer.radius} onChange={(radius) => live(layer.id, (item) => {
            if (item.type === "shape") item.radius = radius;
          })} />
        ) : null}
        <SliderField label="Stroke" min={0} max={32} value={layer.strokeWidth} onChange={(strokeWidth) => live(layer.id, (item) => {
          if (item.type === "shape") item.strokeWidth = strokeWidth;
        })} />
        {layer.strokeWidth > 0 ? (
          <ColorField label="Stroke color" value={layer.stroke} onChange={(stroke) => {
            if (!stroke) return;
            live(layer.id, (item) => {
              if (item.type === "shape") item.stroke = stroke;
            });
          }} />
        ) : null}
        <CommonLayout layer={layer} />
      </Section>
    </>
  );
}

function ImageInspector({ layer }: { layer: Extract<Layer, { type: "image" }> }) {
  const requestImage = useImageRequest();
  return (
    <Section title="Image">
      <button
        type="button"
        onClick={() => requestImage("replace")}
        className="h-10 rounded-md bg-fg text-sm font-medium text-bg hover:opacity-90"
      >
        Replace image
      </button>
      {/^data:image\/svg\+xml[;,]/i.test(layer.src) ? (
        <ColorField label="SVG color" value={layer.tint ?? "#202124"} onChange={(tint) => {
          if (!tint) return;
          live(layer.id, (item) => {
            if (item.type === "image") item.tint = tint;
          });
        }} />
      ) : null}
      <SliderField label="Width" min={24} max={2400} value={layer.width} onChange={(width) => live(layer.id, (item) => {
        if (item.type === "image") item.width = width;
      })} />
      <SliderField label="Corner" min={0} max={400} value={layer.radius} onChange={(radius) => live(layer.id, (item) => {
        if (item.type === "image") item.radius = radius;
      })} />
      <CommonLayout layer={layer} />
    </Section>
  );
}

function CommonLayout({ layer }: { layer: Layer; docWidth?: number; docHeight?: number }) {
  // Items inside a block are placed by the block, so they have no position of their own.
  const inBlock = useStudio((state) => !!findLayer(state.doc, layer.id)?.parent);
  return (
    <>
      <SliderField
        label="Opacity"
        min={0.05}
        max={1}
        step={0.01}
        value={layer.opacity}
        format={(value) => `${Math.round(value * 100)}%`}
        onChange={(opacity) => live(layer.id, (item) => {
          item.opacity = opacity;
        })}
      />
      <SliderField
        label="Rotation"
        min={-180}
        max={180}
        value={normalizeDegrees(layer.rotation)}
        format={(value) => `${Math.round(value)}°`}
        onChange={(degrees) => live(layer.id, (item) => {
          item.rotation = degreesToRadians(degrees);
        })}
      />
      {inBlock ? null : <div className="grid grid-cols-2 gap-2">
        <NumberField label="X" value={layer.x} onChange={(x) => live(layer.id, (item) => {
          item.x = x;
        })} />
        <NumberField label="Y" value={layer.y} onChange={(y) => live(layer.id, (item) => {
          item.y = y;
        })} />
      </div>}
      <button
        type="button"
        aria-pressed={layer.shadow}
        onClick={() => patchLayer(layer.id, (item) => {
          item.shadow = !item.shadow;
        }, true)}
        className={cx(
          "h-9 rounded-md text-sm ring-1 ring-inset ring-line",
          layer.shadow ? "bg-elevated text-fg" : "text-muted",
        )}
      >
        Shadow
      </button>
    </>
  );
}

function AlignRow({ value, onChange }: { value: Align; onChange: (align: Align) => void }) {
  const items: { value: Align; label: string; icon: ReactNode }[] = [
    { value: "left", label: "Align left", icon: <AlignLeft className="size-4" /> },
    { value: "center", label: "Align center", icon: <AlignCenter className="size-4" /> },
    { value: "right", label: "Align right", icon: <AlignRight className="size-4" /> },
  ];
  return (
    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Text alignment">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-label={item.label}
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
          className={cx(
            "flex h-9 items-center justify-center rounded-md ring-1 ring-inset ring-line",
            value === item.value ? "bg-elevated text-fg" : "text-muted",
          )}
        >
          {item.icon}
        </button>
      ))}
    </div>
  );
}

function Arrange({ layerId }: { layerId: string }) {
  const alignSelected = useStudio((state) => state.alignSelected);
  const reorder = useStudio((state) => state.reorder);
  const items = [
    { edge: "left" as const, label: "Align left edge", icon: <AlignHorizontalJustifyStart className="size-4" /> },
    { edge: "center" as const, label: "Center horizontally", icon: <AlignHorizontalJustifyCenter className="size-4" /> },
    { edge: "right" as const, label: "Align right edge", icon: <AlignHorizontalJustifyEnd className="size-4" /> },
    { edge: "top" as const, label: "Align top edge", icon: <AlignVerticalJustifyStart className="size-4" /> },
    { edge: "middle" as const, label: "Center vertically", icon: <AlignVerticalJustifyCenter className="size-4" /> },
    { edge: "bottom" as const, label: "Align bottom edge", icon: <AlignVerticalJustifyEnd className="size-4" /> },
  ];
  return (
    <Section title="Arrange">
      <div className="grid grid-cols-6 gap-1">
        {items.map((item) => (
          <button
            key={item.edge}
            type="button"
            aria-label={item.label}
            title={item.label}
            onClick={() => alignSelected(item.edge)}
            className="flex h-9 items-center justify-center rounded-md text-muted ring-1 ring-inset ring-line hover:text-fg"
          >
            {item.icon}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => reorder(layerId, 1)} className="h-9 rounded-md text-sm text-muted ring-1 ring-inset ring-line hover:text-fg">
          Forward
        </button>
        <button type="button" onClick={() => reorder(layerId, -1)} className="h-9 rounded-md text-sm text-muted ring-1 ring-inset ring-line hover:text-fg">
          Backward
        </button>
      </div>
    </Section>
  );
}

function InsideBlockBar({ parent, childId }: { parent: GroupLayer; childId: string }) {
  return (
    <div className="flex items-center gap-1 border-b border-line bg-bg/60 px-2 py-1">
      <button
        type="button"
        onClick={() => useStudio.getState().select(parent.id)}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 text-left text-xs text-muted hover:text-fg"
      >
        <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
        <Group className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
        <span className="truncate">In {parent.name}</span>
      </button>
      <button
        type="button"
        onClick={() => useStudio.getState().moveOutOfGroup(childId)}
        className="flex min-h-10 items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-elevated hover:text-fg"
      >
        <LogOut className="size-3.5" aria-hidden="true" />
        Take out
      </button>
    </div>
  );
}

function GroupInspector({ layer }: { layer: GroupLayer }) {
  const doc = useStudio((state) => state.doc);
  const requestImage = useImageRequest();
  const row = layer.direction === "row";
  const unit = doc ? Math.min(doc.width, doc.height) : 1080;
  const loose = doc ? doc.layers.filter((item) => item.type !== "group" && item.id !== layer.id) : [];
  const alignItems: { value: GroupAlign; label: string; icon: ReactNode }[] = row
    ? [
        { value: "start", label: "Align items to top", icon: <AlignStartHorizontal className="size-4" /> },
        { value: "center", label: "Center items vertically", icon: <AlignCenterHorizontal className="size-4" /> },
        { value: "end", label: "Align items to bottom", icon: <AlignEndHorizontal className="size-4" /> },
      ]
    : [
        { value: "start", label: "Align items left", icon: <AlignStartVertical className="size-4" /> },
        { value: "center", label: "Center items", icon: <AlignCenterVertical className="size-4" /> },
        { value: "end", label: "Align items right", icon: <AlignEndVertical className="size-4" /> },
      ];
  const addItems: { kind: "text" | ShapeKind; label: string; icon: ReactNode }[] = [
    { kind: "text", label: "Text", icon: <Type className="size-4" /> },
    { kind: "rect", label: "Rect", icon: <Square className="size-4" /> },
    { kind: "ellipse", label: "Circle", icon: <Circle className="size-4" /> },
    { kind: "line", label: "Line", icon: <Minus className="size-4" /> },
  ];

  return (
    <>
      <Section title="Items">
        {layer.children.length === 0 ? (
          <p className="rounded-md bg-bg px-3 py-3 text-xs leading-relaxed text-muted ring-1 ring-inset ring-line">
            This block is empty. Add items below — they stay together and follow the block’s alignment.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {layer.children.map((child, index) => (
              <li key={child.id} className="flex items-center gap-1 rounded-md bg-bg pl-1 ring-1 ring-inset ring-line">
                <button
                  type="button"
                  onClick={() => useStudio.getState().select(child.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm text-fg"
                >
                  {child.type === "text" ? <Type className="size-4 shrink-0 text-faint" /> : child.type === "image" ? <ImageIcon className="size-4 shrink-0 text-faint" /> : <Square className="size-4 shrink-0 text-faint" />}
                  <span className={cx("truncate", child.hidden && "text-faint line-through")}>{child.name}</span>
                  <ChevronRight className="ml-auto size-4 shrink-0 text-faint" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${child.name} up`}
                  disabled={index === 0}
                  onClick={() => useStudio.getState().reorder(child.id, -1)}
                  className="flex size-10 items-center justify-center rounded-md text-faint hover:text-fg disabled:opacity-30"
                >
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${child.name} down`}
                  disabled={index === layer.children.length - 1}
                  onClick={() => useStudio.getState().reorder(child.id, 1)}
                  className="flex size-10 items-center justify-center rounded-md text-faint hover:text-fg disabled:opacity-30"
                >
                  <ArrowDown className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-5 gap-1" role="group" aria-label="Add to block">
          {addItems.map((item) => (
            <button
              key={item.kind}
              type="button"
              onClick={() => useStudio.getState().addToGroup(layer.id, item.kind)}
              className="flex h-14 flex-col items-center justify-center gap-1 rounded-md text-xs text-muted ring-1 ring-inset ring-line hover:bg-elevated hover:text-fg"
            >
              {item.icon}
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => requestImage("block")}
            className="flex h-14 flex-col items-center justify-center gap-1 rounded-md text-xs text-muted ring-1 ring-inset ring-line hover:bg-elevated hover:text-fg"
          >
            <ImageIcon className="size-4" />
            Image
          </button>
        </div>
        {loose.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted">Move a layer into this block</p>
            <div className="flex flex-wrap gap-1.5">
              {loose.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => useStudio.getState().moveIntoGroup(item.id, layer.id)}
                  className="flex min-h-9 max-w-full items-center gap-1.5 rounded-full px-3 text-xs text-muted ring-1 ring-inset ring-line hover:bg-elevated hover:text-fg"
                >
                  <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Section>
      <Section title="Layout">
        <Segmented
          label="Direction"
          value={layer.direction}
          onChange={(direction) => patchLayer(layer.id, (item) => {
            if (item.type === "group") item.direction = direction;
          }, true)}
          options={[
            { value: "column", label: "Stack" },
            { value: "row", label: "Side by side" },
          ]}
        />
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Align items">
          {alignItems.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-label={item.label}
              title={item.label}
              aria-pressed={layer.align === item.value}
              onClick={() => useStudio.getState().setGroupAlign(layer.id, item.value)}
              className={cx(
                "flex h-10 items-center justify-center rounded-md ring-1 ring-inset ring-line",
                layer.align === item.value ? "bg-elevated text-fg" : "text-muted",
              )}
            >
              {item.icon}
            </button>
          ))}
        </div>
        <SliderField label="Gap" min={0} max={Math.round(unit * 0.2)} value={layer.gap} onChange={(gap) => live(layer.id, (item) => {
          if (item.type === "group") item.gap = gap;
        })} />
        <SliderField label="Padding" min={0} max={Math.round(unit * 0.2)} value={layer.padding} onChange={(padding) => live(layer.id, (item) => {
          if (item.type === "group") item.padding = padding;
        })} />
      </Section>
      <Section title="Style">
        <ColorField
          label="Fill"
          allowNone
          value={layer.fill}
          onChange={(fill) => live(layer.id, (item) => {
            if (item.type !== "group") return;
            item.fill = fill;
            if (fill && item.padding < 8) item.padding = Math.round(unit * 0.04);
          })}
        />
        <SliderField label="Border" min={0} max={24} step={0.5} value={layer.strokeWidth ?? 0} onChange={(strokeWidth) => live(layer.id, (item) => {
          if (item.type !== "group") return;
          item.strokeWidth = strokeWidth;
          if (!item.stroke) item.stroke = "#f4f4f5";
          if (strokeWidth > 0 && item.padding < 8) item.padding = Math.round(unit * 0.04);
        })} />
        {(layer.strokeWidth ?? 0) > 0 ? (
          <ColorField label="Border color" value={layer.stroke ?? "#f4f4f5"} onChange={(stroke) => {
            if (!stroke) return;
            live(layer.id, (item) => {
              if (item.type === "group") item.stroke = stroke;
            });
          }} />
        ) : null}
        {layer.fill || (layer.strokeWidth ?? 0) > 0 ? (
          <SliderField label="Corner" min={0} max={Math.round(unit * 0.2)} value={layer.radius} onChange={(radius) => live(layer.id, (item) => {
            if (item.type === "group") item.radius = radius;
          })} />
        ) : null}
        <CommonLayout layer={layer} />
        <button
          type="button"
          onClick={() => useStudio.getState().ungroup(layer.id)}
          className="flex h-10 items-center justify-center gap-2 rounded-md text-sm text-muted ring-1 ring-inset ring-line hover:text-fg"
        >
          <Ungroup className="size-4" aria-hidden="true" />
          Ungroup into separate layers
        </button>
      </Section>
    </>
  );
}
