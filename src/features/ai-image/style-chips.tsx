/** The row of styles. A long press, a right click or a second tap on a style opens its menu. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { cx } from "@/components/studio/controls";
import { editDraft } from "@/features/ai-image/job";
import { removeStyle, resetStyle, type Style } from "@/features/ai-image/styles";

const HOLD = 420;
const MENU_WIDTH = 176;

const chip = (on: boolean) =>
  cx(
    "relative h-8 shrink-0 select-none whitespace-nowrap rounded-full px-3 text-xs transition-colors [-webkit-touch-callout:none] after:absolute after:-inset-y-1.5 after:inset-x-0 focus-visible:-outline-offset-2",
    on ? "bg-raised text-fg" : "text-muted hover:text-fg",
  );

export type MenuPlace = { id: string; x: number; y: number };

export function StyleChips({
  styles,
  value,
  suggested,
  onMenu,
  onNew,
}: {
  styles: Style[];
  value: string;
  suggested: string;
  onMenu: (place: MenuPlace) => void;
  onNew: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const hold = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const held = useRef(false);

  useEffect(() => {
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [value]);
  const release = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => release, []);

  function openMenu(id: string, target: HTMLElement) {
    release();
    const box = target.getBoundingClientRect();
    onMenu({ id, x: box.left + box.width / 2, y: box.top });
  }

  return (
    // Scrolls sideways on a phone and wraps where there is a mouse, so no scrollbar is needed.
    <div
      ref={row}
      role="group"
      aria-label="Style"
      className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain px-4 py-0.5 [mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-1.5rem),transparent)] [scrollbar-width:none] lg:flex-wrap lg:[mask-image:none] [&::-webkit-scrollbar]:hidden"
    >
      <button type="button" aria-pressed={value === "auto"} title={`Picks the style that fits this design: ${suggested}`} onClick={() => editDraft({ skill: "auto" })} className={chip(value === "auto")}>
        Auto
        {value === "auto" ? <span className="text-faint"> · {suggested}</span> : null}
      </button>
      {styles.map((style) => (
        <button
          key={style.id}
          type="button"
          dir="auto"
          aria-pressed={value === style.id}
          aria-haspopup="menu"
          title={style.description}
          onPointerDown={(event) => {
            held.current = false;
            if (event.pointerType === "mouse") return;
            const target = event.currentTarget;
            release();
            hold.current = {
              x: event.clientX,
              y: event.clientY,
              timer: setTimeout(() => {
                held.current = true;
                navigator.vibrate?.(8);
                openMenu(style.id, target);
              }, HOLD),
            };
          }}
          onPointerMove={(event) => {
            if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > 8) release();
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onContextMenu={(event) => {
            event.preventDefault();
            // Android sends this for a long press too.
            if (held.current) return;
            held.current = true;
            openMenu(style.id, event.currentTarget);
          }}
          onClick={(event) => {
            if (held.current) held.current = false;
            else if (value === style.id) openMenu(style.id, event.currentTarget);
            else editDraft({ skill: style.id });
          }}
          className={chip(value === style.id)}
        >
          {style.name}
        </button>
      ))}
      <button type="button" aria-label="New style" title="New style" onClick={onNew} className={cx(chip(false), "flex items-center px-2")}>
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function Item({ icon, danger, onClick, children }: { icon: ReactNode; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cx("flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm hover:bg-elevated focus-visible:-outline-offset-2 lg:h-9", danger ? "text-danger" : "text-fg")}
    >
      {icon}
      {children}
    </button>
  );
}

export function StyleMenu({ style, place, onEdit, onCopy, onClose }: { style: Style; place: MenuPlace; onEdit: () => void; onCopy: () => void; onClose: () => void }) {
  const openedAt = useRef(Date.now());
  const menu = useRef<HTMLDivElement>(null);
  const [sure, setSure] = useState(false);
  useEffect(() => menu.current?.focus(), []);
  const left = Math.max(8, Math.min(place.x - MENU_WIDTH / 2, window.innerWidth - MENU_WIDTH - 8));
  // Above the chip on a phone, where the finger doesn't cover it; below it when there is no room.
  const above = place.y > 220;

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[60] touch-none"
        onPointerDown={(event) => {
          // The finger that opened the menu is still lifting.
          if (Date.now() - openedAt.current < 250) return;
          event.preventDefault();
          onClose();
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div
        ref={menu}
        role="menu"
        tabIndex={-1}
        aria-label={`${style.name} options`}
        onContextMenu={(event) => event.preventDefault()}
        className="ai-menu fixed z-[61] select-none rounded-xl bg-elevated p-1 shadow-pop outline-none [&_[role=menuitem]:hover]:bg-raised"
        style={{ left, width: MENU_WIDTH, ...(above ? { bottom: window.innerHeight - place.y + 8 } : { top: place.y + 40 }) }}
      >
        <Item icon={<Pencil className="size-4 text-muted" aria-hidden="true" />} onClick={onEdit}>
          Edit
        </Item>
        <Item icon={<Copy className="size-4 text-muted" aria-hidden="true" />} onClick={onCopy}>
          Duplicate
        </Item>
        {style.changed ? (
          <Item
            icon={<RotateCcw className="size-4 text-muted" aria-hidden="true" />}
            onClick={() => {
              resetStyle(style.id);
              onClose();
            }}
          >
            Undo my changes
          </Item>
        ) : null}
        <Item
          danger
          icon={<Trash2 className="size-4" aria-hidden="true" />}
          onClick={() => {
            // Built-in styles can be brought back, so they go at once.
            if (!style.builtIn && !sure) return setSure(true);
            removeStyle(style.id);
            onClose();
          }}
        >
          {sure ? "Delete for good?" : style.builtIn ? "Remove" : "Delete"}
        </Item>
      </div>
    </>
  );
}
