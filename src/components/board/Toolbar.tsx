"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PieceKind } from "./GamePieces";
import { Icon, type IconName } from "./Icon";
import type { Style, Tool } from "./types";

const TOOLS: { tool: Tool; icon: IconName; label: string; key: string }[] = [
  { tool: "select", icon: "select", label: "Select", key: "V" },
  { tool: "hand", icon: "hand", label: "Pan", key: "H" },
  { tool: "pen", icon: "pen", label: "Draw", key: "P" },
  { tool: "eraser", icon: "eraser", label: "Eraser: drag over drawings, lines and arrows", key: "E" },
  { tool: "text", icon: "text", label: "Text", key: "T" },
  { tool: "rectangle", icon: "rectangle", label: "Rectangle", key: "R" },
  { tool: "ellipse", icon: "ellipse", label: "Ellipse", key: "O" },
  { tool: "line", icon: "line", label: "Line", key: "L" },
  { tool: "arrow", icon: "arrow", label: "Arrow", key: "A" },
];
// On small screens, text and the shapes share one toolbar button.
const SHAPES_FROM = TOOLS.findIndex((t) => t.tool === "text");
const SHAPE_TOOLS = TOOLS.slice(SHAPES_FROM);

export function ToolButton({
  icon,
  label,
  active,
  disabled,
  compact,
  onClick,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-lg transition ${compact ? "size-9" : "size-10"} ${
        active ? "bg-brand text-white" : "text-zinc-700 hover:bg-zinc-100"
      } disabled:pointer-events-none disabled:opacity-35`}
    >
      <Icon name={icon} />
    </button>
  );
}

/**
 * The tools. A column on the left, or with `row` a row for the bottom of a phone screen.
 * `compact` keeps it short: smaller buttons, and text and shapes in one menu.
 */
export function Toolbar({
  compact,
  row,
  notes,
  tool,
  onToolChange,
  onUploadClick,
  onSheetUploadClick,
  onCreateCardClick,
  onLoadClick,
  onNewPileClick,
  onNewPackClick,
  onNewCounterClick,
  onAddPiece,
  backpackOpen,
  onBackpackClick,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  compact: boolean;
  row: boolean;
  // Notes boards: just the drawing tools and image and PDF uploads.
  notes: boolean;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  onUploadClick: () => void;
  onSheetUploadClick: () => void;
  // Opens the card maker. Game boards only, like the rest of the Cards menu.
  onCreateCardClick: () => void;
  onLoadClick: () => void;
  onNewPileClick: () => void;
  onNewPackClick: () => void;
  onNewCounterClick: () => void;
  onAddPiece: (kind: PieceKind) => void;
  backpackOpen: boolean;
  onBackpackClick: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const menuSide = row ? "top" : "right";
  const shape = SHAPE_TOOLS.find((t) => t.tool === tool);
  const groupClass = `flex rounded-xl border border-zinc-200 bg-white p-1 shadow-md ${row ? "gap-0.5" : "flex-col gap-1"}`;
  const divider = <div className={`shrink-0 bg-zinc-200 ${row ? "mx-0.5 my-2 w-px" : "mx-2 my-0.5 h-px"}`} />;

  const tools = (
    <>
      {(compact ? TOOLS.slice(0, SHAPES_FROM) : TOOLS).map((t) => (
        <ToolButton
          key={t.tool}
          icon={t.icon}
          label={`${t.label} (${t.key})`}
          active={tool === t.tool}
          compact={compact}
          onClick={() => onToolChange(t.tool)}
        />
      ))}
      {compact && (
        <MenuButton
          icon={shape?.icon ?? "rectangle"}
          label="Text and shapes"
          active={shape !== undefined}
          compact
          side={menuSide}
          items={SHAPE_TOOLS.map((t) => ({ icon: t.icon, label: t.label, onClick: () => onToolChange(t.tool) }))}
        />
      )}
    </>
  );
  const undoRedo = (
    <>
      <ToolButton icon="undo" label="Undo (Ctrl+Z)" disabled={!canUndo} compact={compact} onClick={onUndo} />
      <ToolButton icon="redo" label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} compact={compact} onClick={onRedo} />
    </>
  );

  const menus = notes ? (
    <ToolButton icon="image" label="Upload image or PDF" compact={compact} onClick={onUploadClick} />
  ) : (
    <>
      <MenuButton
        icon="cards"
        label="Cards"
        compact={compact}
        side={menuSide}
        items={[
          { icon: "image", label: "Upload image or PDF", onClick: onUploadClick },
          { icon: "create_card", label: "Create a card", onClick: onCreateCardClick },
          { icon: "sheet", label: "Upload card sheet and cut it", onClick: onSheetUploadClick },
          { icon: "load", label: "Load images into a pile", onClick: onLoadClick },
          { icon: "pile", label: "New pile", onClick: onNewPileClick },
          { icon: "pack", label: "New card pack", onClick: onNewPackClick },
          { icon: "counter", label: "New counter", onClick: onNewCounterClick },
        ]}
      />
      <MenuButton
        icon="die"
        label="Board game kit"
        compact={compact}
        side={menuSide}
        items={[
          { icon: "die", label: "Die (d4 to d20)", onClick: () => onAddPiece("die") },
          { icon: "coin", label: "Coin", onClick: () => onAddPiece("coin") },
          { icon: "pawn", label: "Pawn", onClick: () => onAddPiece("pawn") },
          { icon: "chip", label: "Marker chip", onClick: () => onAddPiece("chip") },
          { icon: "timer", label: "Sand timer", onClick: () => onAddPiece("timer") },
        ]}
      />
      <ToolButton
        icon="backpack"
        label="Backpack: your saved cards, decks and packs"
        active={backpackOpen}
        compact={compact}
        onClick={onBackpackClick}
      />
    </>
  );

  if (row) {
    // One bar, so it fits across a phone. Wraps on the narrowest screens.
    return (
      <div className={`pointer-events-auto max-w-full flex-wrap justify-center ${groupClass}`}>
        {tools}
        {divider}
        {menus}
        {divider}
        {undoRedo}
      </div>
    );
  }

  return (
    // Leaves room for the header, and scrolls when the window is too short for it.
    <div className="pointer-events-none absolute bottom-3 left-3 top-16 flex flex-col justify-center">
      <div className="pointer-events-auto -m-2 flex max-h-full flex-col gap-2 overflow-y-auto p-2">
        <div className={groupClass}>
          {tools}
          {divider}
          {menus}
        </div>
        <div className={groupClass}>{undoRedo}</div>
      </div>
    </div>
  );
}

type MenuItem = { icon: IconName; label: string; onClick: () => void };

const MENU_GAP = 12;

/**
 * One toolbar button that opens a menu of tools beside the toolbar (`side` "right") or above it
 * ("top"). The menu is fixed to the window so a scrolling toolbar doesn't cut it off.
 */
function MenuButton({
  icon,
  label,
  items,
  active,
  compact,
  side,
}: {
  icon: IconName;
  label: string;
  items: MenuItem[];
  active?: boolean;
  compact?: boolean;
  side: "right" | "top";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Places the menu next to its button, inside the window, before it's painted.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const button = buttonRef.current?.getBoundingClientRect();
    if (!open || !menu || !button) return;
    const { width, height } = menu.getBoundingClientRect();
    const fit = (v: number, size: number, room: number) => Math.max(MENU_GAP, Math.min(v, room - size - MENU_GAP));
    if (side === "right") {
      menu.style.left = `${button.right + MENU_GAP}px`;
      menu.style.top = `${fit(button.top, height, window.innerHeight)}px`;
    } else {
      menu.style.left = `${fit(button.left, width, window.innerWidth)}px`;
      menu.style.top = `${button.top - height - 8}px`;
    }
  }, [open, side]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`relative grid place-items-center rounded-lg transition ${compact ? "size-9" : "size-10"} ${
          open || active ? "bg-brand text-white" : "text-zinc-700 hover:bg-zinc-100"
        }`}
      >
        <Icon name={icon} />
        {/* Corner mark showing the button opens a menu. */}
        <svg viewBox="0 0 6 6" className="absolute bottom-1 right-1 size-1.5" aria-hidden>
          <path d="M6 0v6H0z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed left-0 top-0 z-30 flex w-64 max-w-[calc(100vw-1.5rem)] flex-col gap-0.5 rounded-xl border border-zinc-200 bg-white p-1 shadow-md"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className="flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-zinc-700 hover:bg-zinc-100 pointer-coarse:h-11"
            >
              <Icon name={item.icon} className="size-[18px] shrink-0" />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const COLORS = [
  "#1e1e1e",
  "#868e96",
  "#e03131",
  "#f08c00",
  "#ffd43b",
  "#2f9e44",
  "#1971c2",
  "#7048e8",
  "#d6336c",
  "#ffffff",
];

const FILLS = ["transparent", "#ffc9c9", "#ffec99", "#b2f2bb", "#a5d8ff", "#d0bfff", "#e9ecef", ...COLORS.slice(0, 1)];
const WIDTHS = [2, 4, 8];
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 400;
// The sizes the − and + buttons step through. Any whole size in between can be typed.
const FONT_STEPS = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 96, 112, 128, 160, 200, 256, 320, 400];

/**
 * A button in the selection bar. `menu`: the name of the dropdown it's bundled into (MORE_MENU is the
 * ⋯ menu); without one it's shown on the bar. `shortcut` is shown beside it in a menu.
 */
export type ContextAction = {
  label: string;
  icon: IconName;
  onClick: () => void;
  title?: string;
  menu?: string;
  shortcut?: string;
  danger?: boolean;
};

export const MORE_MENU = "More";
// How many unbundled actions a phone's selection bar shows.
const NARROW_SHOWN = 2;

/** What the style bar should offer, based on the selection or the active tool. */
export type StyleControls = { color: boolean; fill: boolean; strokeWidth: boolean; fontSize: boolean };

export function StyleBar({
  narrow,
  style,
  controls,
  onChange,
  multiSelect,
  selectionActions,
  contextActions = [],
  onUnlock,
}: {
  // Phones held upright: the full width under the header instead of centered at the top.
  narrow: boolean;
  style: Style;
  controls: StyleControls;
  onChange: (patch: Partial<Style>) => void;
  // A touch stand-in for Shift + click, shown with the selection actions.
  multiSelect?: { on: boolean; onToggle: () => void };
  selectionActions?: {
    onBringToFront: () => void;
    onSendToBack: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
    onLock: () => void;
    // Left out when there's nothing to group or ungroup.
    onGroup?: () => void;
    onUngroup?: () => void;
  };
  // Actions that depend on what is selected, e.g. "Cut into cards" or pile actions.
  contextActions?: ContextAction[];
  // Set when the selection has a locked layer: then unlocking is the only thing on offer.
  onUnlock?: () => void;
}) {
  const position = narrow ? "inset-x-3 top-15" : "left-1/2 top-3 max-w-[calc(100vw-2rem)] -translate-x-1/2";
  if (onUnlock) {
    return (
      <div className={`absolute flex items-center justify-center rounded-xl border border-zinc-200 bg-white px-3 py-1.5 shadow-md ${position}`}>
        <button
          type="button"
          title="Unlock so it can be moved, changed or deleted again"
          onClick={onUnlock}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-brand hover:bg-brand/10"
        >
          <Icon name="unlock" className="size-4" />
          Unlock
        </button>
      </div>
    );
  }

  const hasStyle = controls.color || controls.fill || controls.strokeWidth || controls.fontSize;
  if (!hasStyle && !selectionActions) return null;

  // Actions shown on the bar, the named dropdowns (in the order they first come up), and the ⋯ menu,
  // which also holds the actions every selection has, besides Duplicate and Delete.
  const unbundled = contextActions.filter((a) => !a.menu);
  // A phone's bar keeps the first few; the rest go to the top of the first menu.
  const shown = narrow ? unbundled.slice(0, NARROW_SHOWN) : unbundled;
  const overflow = unbundled.slice(shown.length);
  const menus: [string, ContextAction[]][] = [];
  for (const a of contextActions) {
    if (!a.menu || a.menu === MORE_MENU) continue;
    const menu = menus.find(([name]) => name === a.menu);
    if (menu) menu[1].push(a);
    else menus.push([a.menu, [a]]);
  }
  const more: ContextAction[] = contextActions.filter((a) => a.menu === MORE_MENU);
  if (menus.length > 0) menus[0][1].unshift(...overflow);
  else more.unshift(...overflow);
  if (selectionActions) {
    if (selectionActions.onGroup) more.push({ label: "Group", icon: "group", shortcut: "Ctrl+G", onClick: selectionActions.onGroup });
    if (selectionActions.onUngroup) {
      more.push({ label: "Ungroup", icon: "ungroup", shortcut: "Ctrl+Shift+G", onClick: selectionActions.onUngroup });
    }
    more.push(
      { label: "Lock", icon: "lock", title: "Keep it from being moved, changed or deleted", onClick: selectionActions.onLock },
      { label: "Bring to front", icon: "front", onClick: selectionActions.onBringToFront },
      { label: "Send to back", icon: "back", onClick: selectionActions.onSendToBack },
    );
  }

  return (
    <div
      className={`absolute flex items-center overflow-x-auto overscroll-x-contain rounded-xl border border-zinc-200 bg-white py-1.5 shadow-md touch-pan-x ${narrow ? "gap-2 px-2" : "gap-3 px-3"} ${position}`}
    >
      {controls.color && (
        <ColorDot compact={narrow} label="Color" values={COLORS} value={style.color} onPick={(color) => onChange({ color })} />
      )}
      {controls.fill && (
        <>
          <Divider />
          <ColorDot compact={narrow} label="Fill" values={FILLS} value={style.fill} onPick={(fill) => onChange({ fill })} />
        </>
      )}
      {controls.strokeWidth && (
        <>
          <Divider />
          <div className="flex items-center gap-0.5" role="group" aria-label="Stroke width">
            {WIDTHS.map((w) => (
              <button
                key={w}
                type="button"
                title={`Stroke ${w}px`}
                onClick={() => onChange({ strokeWidth: w })}
                className={`grid size-8 place-items-center rounded-md ${style.strokeWidth === w ? "bg-zinc-200" : "hover:bg-zinc-100"}`}
              >
                <span className="w-4 rounded-full bg-zinc-800" style={{ height: Math.max(2, w / 1.5) }} />
              </button>
            ))}
          </div>
        </>
      )}
      {controls.fontSize && (
        <>
          <Divider />
          <FontSizeControl value={style.fontSize} onChange={(fontSize) => onChange({ fontSize })} />
        </>
      )}
      {selectionActions && (
        <>
          {hasStyle && <Divider />}
          <div className="flex items-center gap-0.5">
            {multiSelect && (
              <>
                <button
                  type="button"
                  aria-pressed={multiSelect.on}
                  title="Tap layers to add them to the selection or take them out"
                  onClick={multiSelect.onToggle}
                  className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium ${
                    multiSelect.on ? "bg-brand text-white" : "text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  <Icon name="select" className="size-4" />
                  Select more
                </button>
                <div className="mx-1 h-6 w-px shrink-0 bg-zinc-200" />
              </>
            )}
            {shown.map((a) => (
              <ActionButton key={a.label} action={a} narrow={narrow} />
            ))}
            {menus.map(([name, items]) =>
              items.length === 1 ? (
                <ActionButton key={name} action={items[0]} narrow={narrow} />
              ) : (
                <BarPopover
                  key={name}
                  label={`${name} actions`}
                  role="menu"
                  buttonClass={(open) =>
                    `flex h-8 shrink-0 items-center gap-1 rounded-md pr-1 text-sm font-medium text-brand ${narrow ? "pl-1.5" : "pl-2"} ${open ? "bg-brand/10" : "hover:bg-brand/10"}`
                  }
                  button={
                    <>
                      {name}
                      <Icon name="chevron_down" className="size-4" />
                    </>
                  }
                >
                  <ActionMenu items={items} />
                </BarPopover>
              ),
            )}
            {(shown.length > 0 || menus.length > 0) && <div className={`h-6 w-px shrink-0 bg-zinc-200 ${narrow ? "mx-0.5" : "mx-1"}`} />}
            <BarPopover
              label="More actions"
              role="menu"
              buttonClass={(open) => `grid size-8 place-items-center rounded-md text-zinc-700 ${open ? "bg-zinc-200" : "hover:bg-zinc-100"}`}
              button={<Icon name="more" className="size-[18px]" />}
            >
              <ActionMenu items={more} />
            </BarPopover>
            <SmallButton icon="duplicate" label="Duplicate (Ctrl+D)" onClick={selectionActions.onDuplicate} />
            <SmallButton icon="trash" label="Delete (Del)" onClick={selectionActions.onDelete} danger />
          </div>
        </>
      )}
    </div>
  );
}

function Divider() {
  return <div className="h-6 w-px shrink-0 bg-zinc-200" />;
}

function clampFontSize(size: number) {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
}

/**
 * A font size field with − and + buttons. The buttons step through common sizes; a size typed
 * into the field is applied on Enter or when the field loses focus, and Escape puts it back.
 */
function FontSizeControl({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  // What is being typed, or null while the field just shows `value`.
  const [draft, setDraft] = useState<string | null>(null);
  const smaller = FONT_STEPS.findLast((s) => s < value);
  const larger = FONT_STEPS.find((s) => s > value);

  function commit() {
    if (draft === null) return;
    const size = Number(draft);
    setDraft(null);
    if (draft.trim() !== "" && Number.isFinite(size) && clampFontSize(size) !== value) onChange(clampFontSize(size));
  }

  const stepButton = "grid size-8 place-items-center rounded-md text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Font size">
      <button
        type="button"
        title="Smaller text"
        aria-label="Smaller text"
        disabled={smaller === undefined}
        onClick={() => smaller !== undefined && onChange(smaller)}
        className={stepButton}
      >
        <Icon name="minus" className="size-4" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label="Font size"
        title="Font size"
        value={draft ?? String(value)}
        onFocus={(e) => {
          setDraft(String(value));
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.currentTarget.value.replace(/[^0-9]/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape") {
            setDraft(null);
            // Blurring now commits nothing, since the draft is gone.
            e.currentTarget.blur();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const next = clampFontSize(Number(draft || value) +(e.key === "ArrowUp" ? 1 : -1));
            setDraft(String(next));
            onChange(next);
          }
        }}
        className="h-8 w-11 rounded-md border border-zinc-200 bg-white text-center text-sm tabular-nums outline-none focus:border-zinc-400"
      />
      <button
        type="button"
        title="Larger text"
        aria-label="Larger text"
        disabled={larger === undefined}
        onClick={() => larger !== undefined && onChange(larger)}
        className={stepButton}
      >
        <Icon name="plus" className="size-4" />
      </button>
    </div>
  );
}

function SmallButton({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`grid size-8 shrink-0 place-items-center rounded-md text-zinc-700 hover:bg-zinc-100 ${danger ? "hover:text-red-600" : ""}`}
    >
      <Icon name={icon} className="size-[18px]" />
    </button>
  );
}

/** A context action as a labeled button on the bar. */
function ActionButton({ action: a, narrow }: { action: ContextAction; narrow?: boolean }) {
  return (
    <button
      type="button"
      title={a.title ?? a.label}
      onClick={a.onClick}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md text-sm font-medium text-brand hover:bg-brand/10 ${narrow ? "px-1.5" : "px-2"}`}
    >
      <Icon name={a.icon} className="size-4" />
      {a.label}
    </button>
  );
}

/** The items of a dropdown from the selection bar. Picking one closes the dropdown. */
function ActionMenu({ items }: { items: ContextAction[] }) {
  return items.map((a, i) => (
    <button
      key={a.label}
      type="button"
      role="menuitem"
      data-item
      data-autofocus={i === 0 || undefined}
      title={a.title}
      onClick={a.onClick}
      className={`flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100 pointer-coarse:h-11 ${
        a.danger ? "text-red-600" : "text-zinc-700"
      }`}
    >
      <Icon name={a.icon} className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1 truncate">{a.label}</span>
      {a.shortcut && <span className="shrink-0 text-xs text-zinc-400">{a.shortcut}</span>}
    </button>
  ));
}

/**
 * A button on the selection bar that opens a panel under it. The panel goes on the page itself,
 * since the bar scrolls sideways and would cut it off. It closes on a pick (a click on one of its
 * `data-item` elements, which the arrow keys move between), a click elsewhere, Escape, or a scroll.
 */
function BarPopover({
  label,
  role,
  button,
  buttonClass,
  panelClass = "flex w-56 flex-col gap-0.5",
  children,
}: {
  label: string;
  role: "menu" | "dialog";
  button: ReactNode;
  buttonClass: (open: boolean) => string;
  panelClass?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Places the panel under its button, inside the window, before it's painted, and focuses its
  // first item (shown only when using the keyboard).
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = buttonRef.current?.getBoundingClientRect();
    if (!open || !panel || !anchor) return;
    const { width, height } = panel.getBoundingClientRect();
    let top = anchor.bottom + 8;
    if (top + height > window.innerHeight - MENU_GAP) top = Math.max(MENU_GAP, anchor.top - height - 8);
    panel.style.left = `${Math.max(MENU_GAP, Math.min(anchor.left, window.innerWidth - width - MENU_GAP))}px`;
    panel.style.top = `${top}px`;
    panel.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false);
    }
    function onMove(e: Event) {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open]);

  /** Closes after a pick. Focus goes back to the button, so the keyboard picks up where it was. */
  function close() {
    if (panelRef.current?.contains(document.activeElement)) buttonRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  function onKeyDown(e: ReactKeyboardEvent) {
    // Keeps the board's shortcuts (Space, arrows, F, Delete…) from acting while in the panel.
    e.stopPropagation();
    if (e.key === "Escape") {
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>("[data-item]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    let next = -1;
    if (step) next = at < 0 ? 0 : (at + step + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next < 0 || !items[next]) return;
    e.preventDefault();
    items[next].focus();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup={role}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`shrink-0 ${buttonClass(open)}`}
      >
        {button}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role={role}
            aria-label={label}
            onKeyDown={onKeyDown}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("[data-item]")) close();
            }}
            className={`fixed left-0 top-0 z-40 max-w-[calc(100vw-1.5rem)] rounded-xl border border-zinc-200 bg-white p-1 shadow-md ${panelClass}`}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

/** How a swatch looks: its color, or a red slash for no fill. */
function swatchStyle(c: string) {
  return c === "transparent"
    ? { className: "border-zinc-300 bg-[linear-gradient(135deg,transparent_45%,#e03131_45%,#e03131_55%,transparent_55%)]" }
    : { className: "border-black/10", style: { background: c } };
}

/** A dot showing the current color, which opens the palette. `compact`: just the dot, for phones. */
function ColorDot({
  compact,
  label,
  values,
  value,
  onPick,
}: {
  compact?: boolean;
  label: string;
  values: string[];
  value: string;
  onPick: (v: string) => void;
}) {
  const current = swatchStyle(value);
  return (
    <BarPopover
      label={label}
      role="dialog"
      panelClass="grid grid-cols-5 gap-1.5 p-2"
      buttonClass={(open) => `flex h-8 items-center gap-1.5 rounded-md px-1.5 ${open ? "bg-zinc-200" : "hover:bg-zinc-100"}`}
      button={
        <>
          {!compact && <span className="text-xs font-medium text-zinc-500">{label}</span>}
          <span className={`size-6 rounded-full border pointer-coarse:size-7 ${current.className}`} style={current.style} />
          {!compact && <Icon name="chevron_down" className="size-3.5 text-zinc-500" />}
        </>
      }
    >
      {values.map((c) => {
          const look = swatchStyle(c);
          return (
            <button
              key={c}
              type="button"
              data-item
              data-autofocus={c === value || undefined}
              title={c === "transparent" ? "No fill" : c}
              aria-label={c === "transparent" ? "No fill" : c}
              aria-pressed={c === value}
              onClick={() => onPick(c)}
              className={`size-7 rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-1 pointer-coarse:size-9 ${
                c === value ? "ring-2 ring-brand ring-offset-1" : ""
              } ${look.className}`}
              style={look.style}
            />
          );
        })}
    </BarPopover>
  );
}
