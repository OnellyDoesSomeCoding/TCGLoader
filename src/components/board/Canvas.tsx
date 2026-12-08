"use client";

import { LiveObject } from "@liveblocks/client";
import {
  shallow,
  useBroadcastEvent,
  useCanRedo,
  useCanUndo,
  useErrorListener,
  useEventListener,
  useHistory,
  useMutation,
  useSelf,
  useStorage,
  useUpdateMyPresence,
} from "@liveblocks/react/suspense";
import { nanoid } from "nanoid";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { EditingCard, MadeCard, NewCard } from "./cardMaker/CardMakerDialog";
import { CARD_PX, type MadeCardRecord } from "./cardMaker/design";
import {
  MAX_ITEM_CHARS,
  MAX_ITEM_NAME,
  dataFromCard,
  defaultItemName,
  itemSize,
  relativeEntries,
  type BackpackData,
  type BackpackEntry,
  type BackpackSummary,
} from "./backpack";
import { BACKPACK_MIME, BackpackPanel, useBackpack } from "./BackpackPanel";
import { BoardHeader } from "./BoardHeader";
import { CardBackDefs, CardFlourish, CardImage, FLOURISH_MS, preloadImage } from "./CardArt";
import {
  DEFAULT_PILE_SIZE,
  FINISH_NAMES,
  besidePile,
  cardFromImage,
  cardSizeFor,
  ensureCardStorage,
  handCards,
  imageFromCard,
  madeCards,
  nextFinish,
  pileCards,
  popTop,
  removeLayer,
  shuffled,
} from "./cards";
import { COUNTER_SIZE } from "./CounterView";
import { CutDialog, type CutOptions } from "./CutDialog";
import { DIE_SIDES, MAX_CHIP_LABEL, TIMER_LENGTHS, formatLength, newPiece, rollDie, type PieceKind } from "./GamePieces";
import {
  flipCamera,
  footprintOf,
  frameBox,
  frameOf,
  isStroke,
  layerBounds,
  layerContains,
  normalizePoints,
  rectFromPoints,
  rectsIntersect,
  resizeLayer,
  resizeTransform,
  resizeUpright,
  rotateLayer,
  rotatePoint,
  screenToWorld,
  strokeHit,
  uprightBox,
  type Frame,
} from "./geometry";
import { HandTray } from "./HandTray";
import { Icon } from "./Icon";
import { LayerView, type Pop } from "./LayerView";
import { LoadDialog, type LoadOptions } from "./LoadDialog";
import { Cursors, DraftPath, LiveSelectionBox, OthersDrafts, OthersSelections, PendingCard } from "./Overlays";
import { PackRip } from "./PackArt";
import { PackEditor } from "./PackEditor";
import { MAX_PACK_COPIES, addToPack, newPack, packCards, ringAround, rollPack } from "./packs";
import { toggleTask } from "./MarkdownText";
import { PileBrowser } from "./PileBrowser";
import { MAX_PDF_BYTES, MAX_PDF_PAGES, PDF_TYPE, isPdf, renderPdfPages } from "./pdf";
import { MAX_IMAGE_BYTES, imageSize, uploadImageFile, uploadableArt } from "./upload";
import { ShareDialog, type BoardInfo } from "./ShareDialog";
import { StyleBar, Toolbar, type ContextAction, type StyleControls } from "./Toolbar";
import {
  COARSE_QUERY,
  COMPACT_QUERY,
  LONG_PRESS_MS,
  NARROW_QUERY,
  TAP_SLOP,
  useDoubleClickThroughCapture,
  useDoubleTap,
  useMediaQuery,
} from "./touch";
import { FULL_CROP } from "./types";
import type {
  Camera,
  Card,
  DropTarget,
  Finish,
  Handle,
  ImageLayer,
  InsertTool,
  Layer,
  LayerType,
  PackCard,
  PackLayer,
  Point,
  Style,
  Tool,
  Turning,
  XYWH,
} from "./types";

// The card maker and its fonts load only when someone opens it.
const CardMakerDialog = dynamic(() => import("./cardMaker/CardMakerDialog"), { ssr: false });

const DEFAULT_STYLE: Style = { color: "#1e1e1e", fill: "transparent", strokeWidth: 4, fontSize: 24 };
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;
const MAX_IMAGE_SIDE = 480;
// PDF pages go on the board this wide, in a column with this much space between them.
const PDF_PAGE_WIDTH = 640;
const PDF_PAGE_GAP = 24;
// How many pages upload at once.
const PDF_UPLOAD_BATCH = 4;
const MAX_SHEET_SIDE = 1200;
const CARD_SPACING = 16;
// Cards from the card maker: how many go in a row, and how many upload at once.
const MADE_CARDS_PER_ROW = 10;
const MADE_CARD_UPLOADS = 4;
const COUNTER_COLOR = "#1971c2";
const MAX_COUNTER = 99999;
// Copies of a pack go in rows of this many to its right, this far apart.
const PACK_COPIES_PER_ROW = 10;
const PACK_GAP = 24;
// Opening a pack: the rip plays, and partway through each card flies out, one after another.
const RIP_MS = 800;
const POP_DELAY_MS = 250;
const POP_STAGGER_MS = 45;
const POP_MS = 550;

// Layers that have a stroke color and width.
const STROKED_TYPES: LayerType[] = ["rectangle", "ellipse", "path", "line", "arrow"];
// Layers with a single `color`.
const COLORED_TYPES: LayerType[] = ["text", "counter", "die", "coin", "pawn", "chip", "timer", "pack"];
// Layers that keep their shape when resized.
const KEEP_ASPECT_TYPES: LayerType[] = ["image", "pile", "counter", "die", "coin", "pawn", "chip", "timer", "pack"];

const TOOL_SHORTCUTS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  p: "pen",
  t: "text",
  r: "rectangle",
  o: "ellipse",
  l: "line",
  a: "arrow",
  e: "eraser",
};

// The eraser takes out strokes within this many screen pixels of where it goes. A ring this size
// follows the pointer (or finger) while the eraser is picked, so you can see what it will take out.
const ERASER_RADIUS = 8;
// Holding Shift while turning snaps to steps this big, in degrees.
const ROTATE_SNAP = 15;

// What the pointer is doing right now. Kept in a ref so rapid pointer events
// always see the latest value.
type Gesture =
  | { mode: "idle" }
  | { mode: "panning"; startX: number; startY: number; startCamera: Camera }
  // `touch`: where a finger went down. A finger on empty board pans instead of drawing a selection box.
  | { mode: "pressing"; origin: Point; additive: readonly string[]; touch: { x: number; y: number } | null }
  | { mode: "marquee"; origin: Point; additive: readonly string[] }
  // `drops`: what the selection can be dropped onto; see selectionDrops.
  // `deselectOnTap`: with "Select more" on, a tap on a selected layer deselects it, a drag moves the selection.
  // `start`: where the drag began, so a selection dropped on the backpack can go back where it was.
  // `backpack`: whether dropping on the backpack saves the selection (not for a card just pulled off a pile).
  | {
      mode: "translating";
      start: Point;
      last: Point;
      backpack: boolean;
      drops: { cards: boolean; piles: boolean };
      drop: DropTarget | null;
      deselectOnTap?: { id: string; origin: Point };
      // A selection with a locked layer stays put; the press only selects.
      locked?: boolean;
    }
  // Two fingers on the board zoom and pan around the point between them, until every finger is lifted.
  | { mode: "pinching"; startMid: Point; startDistance: number; startCamera: Camera }
  // Pressed on a pile: a drag pulls its top card off, a click selects the pile.
  | { mode: "pilePress"; pileId: string; origin: Point; shift: boolean }
  | { mode: "resizing"; handle: Handle; frame: Frame; layers: Record<string, Layer>; keepAspect: boolean }
  // Turning the selection about its frame's center. `startAngle`: the pointer's angle from the center when it began.
  | { mode: "rotating"; frame: Frame; startAngle: number; layers: Record<string, Layer> }
  | { mode: "inserting"; id: string; tool: InsertTool; origin: Point }
  | { mode: "drawing"; points: number[][] }
  // All the strokes one drag of the eraser takes out are one undo step.
  | { mode: "erasing"; last: Point };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Which side of the table you sit on is remembered per board, in this browser only.
const seatKey = (boardId: string) => `tcg-seat:${boardId}`;
// Whether foil and holo cards you play from your hand shine as they land. Remembered in this browser.
const SHINE_KEY = "tcg-play-shine";

/**
 * A card from the card maker on its way to the board, shown only to whoever made it. `blob` is the card
 * once drawn and `preview` its object URL; `failed` says why it didn't make it, if it didn't.
 */
type PendingMadeCard = { key: string; card: NewCard; blob: Blob | null; preview: string | null; failed: string | null; box: XYWH };

function initialShine() {
  try {
    return localStorage.getItem(SHINE_KEY) !== "off";
  } catch {
    return true;
  }
}

function initialCamera(boardId: string): Camera {
  const camera: Camera = { x: 0, y: 0, zoom: 1, flipped: false };
  try {
    // The board fills the window, so the window size is the viewport size.
    if (localStorage.getItem(seatKey(boardId)) === "2") return flipCamera(camera, window.innerWidth, window.innerHeight);
  } catch {}
  return camera;
}

/** `ids` plus every layer grouped with one of them, in paint order. */
function withGroups(layers: Liveblocks["Storage"]["layers"], order: readonly string[], ids: readonly string[]) {
  const groups = new Set(ids.map((id) => layers.get(id)?.get("groupId")).filter((g) => g !== undefined));
  if (groups.size === 0) return [...ids];
  return order.filter((id) => {
    const groupId = layers.get(id)?.get("groupId");
    return ids.includes(id) || (groupId !== undefined && groups.has(groupId));
  });
}

function sameDrop(a: DropTarget | null, b: DropTarget | null) {
  if (a === null || b === null) return a === b;
  if (a.kind !== b.kind) return false;
  return !("id" in a) || ("id" in b && a.id === b.id);
}

/** The pile or pack a drop target is, if it's one. */
function dropLayerId(target: DropTarget | null) {
  return target && "id" in target ? target.id : null;
}

/** True when canvas shortcuts should stay out of the way: typing, or a dialog is open. */
function isTypingTarget(target: EventTarget | null) {
  if (document.querySelector("[aria-modal]")) return true;
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function newInsertLayer(tool: InsertTool, p: Point, style: Style): Layer {
  if (tool === "line" || tool === "arrow") {
    return {
      type: tool,
      x: p.x,
      y: p.y,
      width: 0,
      height: 0,
      points: [
        [0, 0],
        [0, 0],
      ],
      stroke: style.color,
      strokeWidth: style.strokeWidth,
    };
  }
  return {
    type: tool,
    x: p.x,
    y: p.y,
    width: 0,
    height: 0,
    fill: style.fill,
    stroke: style.color,
    strokeWidth: style.strokeWidth,
  };
}

/** Geometry of a shape or line being dragged out from `origin` to `p`. Shift keeps it square or snaps to 45°. */
function insertGeometry(tool: InsertTool, origin: Point, p: Point, constrain: boolean): Partial<Layer> {
  if (tool === "line" || tool === "arrow") {
    let end = p;
    if (constrain) {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(p.y - origin.y, p.x - origin.x) / step) * step;
      const length = Math.hypot(p.x - origin.x, p.y - origin.y);
      end = { x: origin.x + length * Math.cos(angle), y: origin.y + length * Math.sin(angle) };
    }
    return normalizePoints([
      [origin.x, origin.y],
      [end.x, end.y],
    ]);
  }
  let w = p.x - origin.x;
  let h = p.y - origin.y;
  if (constrain) {
    const s = Math.max(Math.abs(w), Math.abs(h));
    w = Math.sign(w || 1) * s;
    h = Math.sign(h || 1) * s;
  }
  return rectFromPoints(origin, { x: origin.x + w, y: origin.y + h });
}

export function Canvas({ board }: { board: BoardInfo }) {
  // Notes boards have only the drawing tools and image and PDF uploads; no cards or game pieces.
  const notes = board.mode === "notes";
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const shinePaused = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const loadInputRef = useRef<HTMLInputElement>(null);
  const handTrayRef = useRef<HTMLDivElement>(null);
  const backpackRef = useRef<HTMLElement>(null);
  const gesture = useRef<Gesture>({ mode: "idle" });
  // Latest pointer position on the board, for "F flips the card under the cursor".
  const cursorRef = useRef<Point | null>(null);
  // Fingers on the board, in client pixels, by pointer id.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const longPressTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The eraser's ring. Moved straight on the DOM, so following the pointer doesn't re-render the board.
  const eraserRef = useRef<SVGGElement>(null);

  const [camera, setCamera] = useState<Camera>(() => initialCamera(board.id));
  const [tool, setTool] = useState<Tool>("select");
  const [style, setStyle] = useState<Style>(DEFAULT_STYLE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<XYWH | null>(null);
  const [panning, setPanning] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [uploads, setUploads] = useState(0);
  // PDFs being turned into page images.
  const [readingPdfs, setReadingPdfs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [cutTargetId, setCutTargetId] = useState<string | null>(null);
  const [cardMakerOpen, setCardMakerOpen] = useState(false);
  // A card from the card maker, opened in it to edit.
  const [editCard, setEditCard] = useState<EditingCard | null>(null);
  // Images picked for "Load", waiting in the load dialog.
  const [loadFiles, setLoadFiles] = useState<File[] | null>(null);
  // The pile being looked through. `insert`: opened to put a card from your hand into it.
  const [browsePile, setBrowsePile] = useState<{ id: string; insert: boolean } | null>(null);
  const [editPackId, setEditPackId] = useState<string | null>(null);
  // Packs being torn open right now, and the cards flying out of them, by card layer id.
  const [rips, setRips] = useState<{ key: string; pack: PackLayer & Turning }[]>([]);
  const [pops, setPops] = useState<ReadonlyMap<string, Pop>>(() => new Map());
  // Foil and holo cards just played from someone's hand, shining as they land, by card layer id.
  const [landings, setLandings] = useState<ReadonlyMap<string, { key: string; finish: Finish; box: XYWH }>>(() => new Map());
  const [pendingCards, setPendingCards] = useState<PendingMadeCard[]>([]);
  // Leaving while a made card is still on its way would lose it.
  const creatingCards = pendingCards.some((p) => !p.failed);
  useEffect(() => {
    if (!creatingCards) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [creatingCards]);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // The card being dragged out of your hand. Its ghost follows the pointer through handGhost and
  // handGhostAt, not state, so dragging it doesn't redraw the whole board on every move.
  const [handDrag, setHandDrag] = useState<{ index: number; card: Card; faceDown: boolean } | null>(null);
  const handGhost = useRef<HTMLDivElement | null>(null);
  const handGhostAt = useRef({ x: 0, y: 0 });
  // Touch stand-ins for Shift: add to the selection, and play cards from your hand or piles face down.
  const [multiSelect, setMultiSelect] = useState(false);
  const [playFaceDown, setPlayFaceDown] = useState(false);
  const [playShine, setPlayShine] = useState(initialShine);
  const [backpackOpen, setBackpackOpen] = useState(false);
  // The backpack item being fetched to place on the board.
  const [placingId, setPlacingId] = useState<string | null>(null);
  const backpack = useBackpack();

  const compact = useMediaQuery(COMPACT_QUERY);
  const narrow = useMediaQuery(NARROW_QUERY);
  const coarse = useMediaQuery(COARSE_QUERY);
  useDoubleTap(rootRef);
  useDoubleClickThroughCapture(svgRef);

  const layerIds = useStorage((root) => root.layerIds);
  const selection = useSelf((me) => me.presence.selection);
  // "Select more" ends once nothing is selected.
  if (multiSelect && selection.length === 0) setMultiSelect(false);
  const myDraft = useSelf((me) => me.presence.pencilDraft);
  const updateMyPresence = useUpdateMyPresence();
  const history = useHistory();
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const broadcast = useBroadcastEvent();

  useErrorListener((error) => {
    setNotice(`Connection problem: ${error.message}`);
  });

  useEventListener(({ event }) => {
    if (event.type === "packOpened") showPackOpened(event.pack, event.cardIds);
    else if (event.type === "cardPlayed") showCardLanding(event.id, event.finish, event.box);
  });

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  // ---- Derived selection info -------------------------------------------

  // While turning, the box turns as one, even when it's around several layers. Otherwise the box
  // (LiveSelectionBox) follows the selection in storage itself, so a drag doesn't redraw the board.
  const [turningFrame, setTurningFrame] = useState<Frame | null>(null);

  // With a locked layer selected, nothing about the selection can change until it's unlocked.
  const selectionLocked = useStorage(
    useCallback((root) => selection.some((id) => root.layers[id]?.locked), [selection]),
  );

  const selectedTypes = useStorage(
    useCallback(
      (root) =>
        selection.map((id) => root.layers[id]?.type).filter((t): t is LayerType => t !== undefined),
      [selection],
    ),
    shallow,
  );

  // Each selected layer's group, or null if it isn't in one.
  const selectedGroups = useStorage(
    useCallback((root) => selection.map((id) => root.layers[id]?.groupId ?? null), [selection]),
    shallow,
  );
  const canUngroup = selectedGroups.some((g) => g !== null);
  // Grouping again is pointless when the selection is already exactly one group.
  const canGroup = selection.length > 1 && !(selectedGroups[0] && selectedGroups.every((g) => g === selectedGroups[0]));

  // A single selected die's or timer's settings, shown on their actions.
  const pieceSettings = useStorage(
    useCallback(
      (root) => {
        const l = selection.length === 1 ? root.layers[selection[0]] : undefined;
        if (l?.type === "die") return { sides: l.sides, seconds: 0, running: false };
        if (l?.type === "timer") return { sides: 0, seconds: l.seconds, running: l.endsAt !== null };
        return null;
      },
      [selection],
    ),
    shallow,
  );

  // The first selected card's finish, shown on its Finish button. Null when no card is selected.
  const selectedFinish = useStorage(
    useCallback(
      (root) => {
        for (const id of selection) {
          const l = root.layers[id];
          if (l?.type === "image") return l.finish ?? "plain";
        }
        return null;
      },
      [selection],
    ),
  );

  // The selected card's image URL, when it's one card from the card maker (so it can be edited).
  const selectedMadeUrl = useStorage(
    useCallback(
      (root) => {
        const l = selection.length === 1 ? root.layers[selection[0]] : undefined;
        return l?.type === "image" && root.madeCards?.[l.url] ? l.url : null;
      },
      [selection],
    ),
  );

  // The first selected layer's style, so the style bar reflects what is selected.
  const selectedStyle = useStorage(
    useCallback(
      (root) => {
        const l = selection.length > 0 ? root.layers[selection[0]] : undefined;
        if (!l || l.type === "image" || l.type === "pile") return null;
        if (l.type === "text") return { color: l.color, fontSize: l.fontSize };
        if ("color" in l) return { color: l.color };
        if (l.type === "rectangle" || l.type === "ellipse") {
          return { color: l.stroke, fill: l.fill, strokeWidth: l.strokeWidth };
        }
        return { color: l.stroke, strokeWidth: l.strokeWidth };
      },
      [selection],
    ),
    shallow,
  );

  // ---- Storage mutations ------------------------------------------------

  const insertLayer = useMutation(({ storage, setMyPresence }, id: string, layer: Layer, select: boolean) => {
    storage.get("layers").set(id, new LiveObject(layer));
    storage.get("layerIds").push(id);
    if (select) setMyPresence({ selection: [id] }, { addToHistory: true });
  }, []);

  /** Adds several layers as one undo step, and selects them. */
  const insertLayers = useMutation(({ storage, setMyPresence }, entries: readonly [string, Layer][]) => {
    for (const [id, layer] of entries) {
      storage.get("layers").set(id, new LiveObject(layer));
      storage.get("layerIds").push(id);
    }
    setMyPresence({ selection: entries.map(([id]) => id) }, { addToHistory: true });
  }, []);

  const updateLayer = useMutation(({ storage }, id: string, patch: Partial<Layer>) => {
    storage.get("layers").get(id)?.update(patch);
  }, []);

  const deleteLayers = useMutation(({ storage, setMyPresence }, ids: readonly string[]) => {
    for (const id of ids) removeLayer(storage, id);
    setMyPresence({ selection: [] }, { addToHistory: true });
  }, []);

  const translateSelection = useMutation(({ storage, self }, dx: number, dy: number) => {
    const layers = storage.get("layers");
    for (const id of self.presence.selection) {
      const l = layers.get(id);
      if (l) l.update({ x: l.get("x") + dx, y: l.get("y") + dy });
    }
  }, []);

  const snapshotSelection = useMutation(({ storage, self }) => {
    const snapshot: Record<string, Layer> = {};
    for (const id of self.presence.selection) {
      const l = storage.get("layers").get(id);
      if (l) snapshot[id] = l.toJSON();
    }
    return snapshot;
  }, []);

  const resizeSelection = useMutation(
    ({ storage }, initial: Record<string, Layer>, frame: Frame, t: ReturnType<typeof resizeTransform>) => {
      for (const [id, layer] of Object.entries(initial)) {
        storage.get("layers").get(id)?.update(resizeLayer(layer, frame, t));
      }
    },
    [],
  );

  /** Turns layers `degrees` clockwise about `center`, from their state when the turn started. */
  const rotateSelection = useMutation(
    ({ storage }, initial: Record<string, Layer>, center: Point, degrees: number) => {
      for (const [id, layer] of Object.entries(initial)) {
        storage.get("layers").get(id)?.update(rotateLayer(layer, center, degrees));
      }
    },
    [],
  );

  /** Removes the strokes (paths, lines and arrows) within `radius` of the eraser's move from `a` to `b`. */
  const eraseAlong = useMutation(({ storage, self, setMyPresence }, a: Point, b: Point, radius: number) => {
    const layers = storage.get("layers");
    const erased: string[] = [];
    for (const id of storage.get("layerIds").toJSON()) {
      const l = layers.get(id);
      if (!l || l.get("locked") || !isStroke({ type: l.get("type") })) continue;
      const layer = l.toJSON();
      if (isStroke(layer) && strokeHit(layer, a, b, radius)) erased.push(id);
    }
    if (erased.length === 0) return;
    for (const id of erased) removeLayer(storage, id);
    const selection = self.presence.selection;
    if (selection.some((id) => erased.includes(id))) {
      setMyPresence({ selection: selection.filter((id) => !erased.includes(id)) });
    }
  }, []);

  /** Gives a text box new text, or a new upright height (its top edge stays put, even when it's turned). */
  const updateText = useMutation(({ storage }, id: string, patch: { text?: string; height?: number }) => {
    const l = storage.get("layers").get(id);
    const layer = l?.toJSON();
    if (!l || layer?.type !== "text") return;
    l.update({
      ...(patch.text !== undefined ? { text: patch.text } : {}),
      ...(patch.height !== undefined ? resizeUpright(layer, uprightBox(layer).width, patch.height) : {}),
    });
  }, []);

  /** Selects what the selection box touches. Locked layers are left out: click one to select it. */
  const selectInRect = useMutation(({ storage, setMyPresence }, rect: XYWH, additive: readonly string[]) => {
    const ids = [...additive];
    const order = storage.get("layerIds").toJSON();
    for (const id of order) {
      const l = storage.get("layers").get(id);
      if (l && !l.get("locked") && !ids.includes(id) && rectsIntersect(rect, layerBounds(l.toJSON()))) ids.push(id);
    }
    setMyPresence({ selection: withGroups(storage.get("layers"), order, ids) });
  }, []);

  /** The layer and everything grouped with it. */
  const groupOf = useMutation(
    ({ storage }, id: string) => withGroups(storage.get("layers"), storage.get("layerIds").toJSON(), [id]),
    [],
  );

  /** Puts the selected layers in one new group, taking them out of any group they were in. */
  const groupSelection = useMutation(({ storage, self }) => {
    if (self.presence.selection.length < 2) return;
    const groupId = nanoid();
    for (const id of self.presence.selection) storage.get("layers").get(id)?.update({ groupId });
  }, []);

  const ungroupSelection = useMutation(({ storage, self }) => {
    for (const id of self.presence.selection) storage.get("layers").get(id)?.delete("groupId");
  }, []);

  /** Selects everything that isn't locked. */
  const selectAll = useMutation(({ storage, setMyPresence }) => {
    const layers = storage.get("layers");
    const ids = storage.get("layerIds").toJSON().filter((id) => !layers.get(id)?.get("locked"));
    setMyPresence({ selection: ids }, { addToHistory: true });
  }, []);

  /** Locks or unlocks the selected layers. */
  const setSelectionLocked = useMutation(({ storage, self }, locked: boolean) => {
    for (const id of self.presence.selection) {
      const l = storage.get("layers").get(id);
      if (locked) l?.update({ locked: true });
      else l?.delete("locked");
    }
  }, []);

  /** True when any of `ids` is locked. */
  const anyLocked = useMutation(
    ({ storage }, ids: readonly string[]) => ids.some((id) => storage.get("layers").get(id)?.get("locked")),
    [],
  );

  const bringToFront = useMutation(({ storage, self }) => {
    const order = storage.get("layerIds");
    for (const id of order.toJSON().filter((id) => self.presence.selection.includes(id))) {
      order.move(order.indexOf(id), order.length - 1);
    }
  }, []);

  const sendToBack = useMutation(({ storage, self }) => {
    const order = storage.get("layerIds");
    const selected = order.toJSON().filter((id) => self.presence.selection.includes(id));
    for (const id of selected.reverse()) {
      order.move(order.indexOf(id), 0);
    }
  }, []);

  const duplicateSelection = useMutation(({ storage, self, setMyPresence }) => {
    const layers = storage.get("layers");
    const order = storage.get("layerIds");
    const copies: string[] = [];
    // Copies of a group form a new group of their own.
    const newGroupIds = new Map<string, string>();
    for (const id of order.toJSON()) {
      if (!self.presence.selection.includes(id)) continue;
      const l = layers.get(id);
      if (!l) continue;
      const copy = { ...l.toJSON() };
      copy.x += 20;
      copy.y += 20;
      if (copy.groupId) {
        if (!newGroupIds.has(copy.groupId)) newGroupIds.set(copy.groupId, nanoid());
        copy.groupId = newGroupIds.get(copy.groupId);
      }
      const copyId = nanoid();
      layers.set(copyId, new LiveObject(copy));
      order.push(copyId);
      copies.push(copyId);
      if (copy.type === "pile") {
        const cards = pileCards(storage, copyId);
        for (const card of storage.get("piles")?.get(id)?.toJSON() ?? []) cards.push(card as Card);
      }
      if (copy.type === "pack") {
        const cards = packCards(storage, copyId);
        for (const card of storage.get("packs")?.get(id)?.toJSON() ?? []) cards.push(card as PackCard);
      }
    }
    if (copies.length) setMyPresence({ selection: copies }, { addToHistory: true });
  }, []);

  const styleSelection = useMutation(({ storage, self }, patch: Partial<Style>) => {
    for (const id of self.presence.selection) {
      const l = storage.get("layers").get(id);
      if (!l) continue;
      const type = l.get("type");
      const update: Record<string, string | number> = {};
      const stroked = STROKED_TYPES.includes(type);
      if (patch.color !== undefined && COLORED_TYPES.includes(type)) update.color = patch.color;
      if (patch.color !== undefined && stroked) update.stroke = patch.color;
      if (patch.fill !== undefined && (type === "rectangle" || type === "ellipse")) update.fill = patch.fill;
      if (patch.strokeWidth !== undefined && stroked) update.strokeWidth = patch.strokeWidth;
      if (patch.fontSize !== undefined && type === "text") {
        const layer = l.toJSON();
        if (layer.type === "text" && layer.fontSize !== patch.fontSize) {
          // Scale the box with the text, so it still fits and wraps at the same words.
          const scale = patch.fontSize / layer.fontSize;
          const box = uprightBox(layer);
          update.fontSize = patch.fontSize;
          Object.assign(update, resizeUpright(layer, box.width * scale, box.height * scale));
        }
      }
      l.update(update as Partial<Layer>);
    }
  }, []);

  /** Gives tiny shapes a default size and drops lines that were just a click. */
  const finishInsert = useMutation(({ storage, setMyPresence }, id: string, origin: Point, minSize: number) => {
    const l = storage.get("layers").get(id);
    if (!l) return;
    const layer = l.toJSON();
    if (layer.width >= minSize || layer.height >= minSize) return;
    if (layer.type === "line" || layer.type === "arrow") {
      storage.get("layers").delete(id);
      const order = storage.get("layerIds");
      const index = order.indexOf(id);
      if (index !== -1) order.delete(index);
      setMyPresence({ selection: [] });
    } else {
      l.update({ x: origin.x - 60, y: origin.y - 40, width: 120, height: 80 });
    }
  }, []);

  // ---- Cards, hands and piles ------------------------------------------

  const ensureStorage = useMutation(({ storage }) => ensureCardStorage(storage), []);

  const currentSelection = useMutation(({ self }) => self.presence.selection, []);

  /** Topmost layer of one of `types` under a board point, skipping `exclude` and locked layers. */
  const layerAt = useMutation(
    ({ storage }, p: Point, types: readonly LayerType[], exclude: readonly string[]) => {
      const order = storage.get("layerIds").toJSON();
      for (let i = order.length - 1; i >= 0; i--) {
        const id = order[i];
        if (exclude.includes(id)) continue;
        const l = storage.get("layers").get(id)?.toJSON();
        if (l && !l.locked && types.includes(l.type) && layerContains(l, p)) {
          return id;
        }
      }
      return null;
    },
    [],
  );

  /** What a drag of the selection can drop: `cards` go to a hand or pile, `piles` merge into another pile. */
  const selectionDrops = useMutation(({ storage, self }) => {
    const types = self.presence.selection.map((id) => storage.get("layers").get(id)?.get("type"));
    return { cards: types.includes("image"), piles: types.includes("pile") };
  }, []);

  /** How many cards are inside the selected piles and packs, to warn before deleting them. */
  const cardsInSelection = useMutation(
    ({ storage, self }) =>
      self.presence.selection.reduce(
        (n, id) => n + (storage.get("piles")?.get(id)?.length ?? 0) + (storage.get("packs")?.get(id)?.length ?? 0),
        0,
      ),
    [],
  );

  /**
   * Moves the selected cards into your hand, onto a pile or into a pack, keeping their stacking order.
   * Selected piles dropped onto another pile or a pack go in too, their cards on top.
   * Returns how many cards a pack already had, which it doesn't take twice.
   */
  const moveSelectionTo = useMutation(({ storage, self, setMyPresence }, target: Exclude<DropTarget, { kind: "backpack" }>) => {
    const layers = storage.get("layers");
    const cards: Card[] = [];
    const moved: string[] = [];
    for (const id of storage.get("layerIds").toJSON()) {
      if (!self.presence.selection.includes(id)) continue;
      const l = layers.get(id)?.toJSON();
      if (l?.type === "image") {
        cards.push(cardFromImage(l));
      } else if (l?.type === "pile" && target.kind !== "hand" && id !== target.id) {
        for (const card of storage.get("piles")?.get(id)?.toJSON() ?? []) cards.push(card as Card);
      } else {
        continue;
      }
      removeLayer(storage, id);
      moved.push(id);
    }
    let alreadyInPack = 0;
    if (target.kind === "pack") {
      alreadyInPack = cards.length - addToPack(storage, target.id, cards);
    } else {
      const dest = target.kind === "hand" ? handCards(storage, self.id) : pileCards(storage, target.id);
      for (const card of cards) dest.push(card);
    }
    setMyPresence({ selection: self.presence.selection.filter((id) => !moved.includes(id)) }, { addToHistory: true });
    return alreadyInPack;
  }, []);

  /** Turns cards a quarter turn clockwise about their centers. */
  const rotateCards = useMutation(({ storage }, ids: readonly string[]) => {
    for (const id of ids) {
      const l = storage.get("layers").get(id);
      const layer = l?.toJSON();
      if (layer?.type !== "image") continue;
      const frame = frameOf(layer);
      l!.update(footprintOf({ ...frame, rotation: frame.rotation + 90 }));
    }
  }, []);

  const flipLayers = useMutation(({ storage }, ids: readonly string[]) => {
    for (const id of ids) {
      const l = storage.get("layers").get(id);
      const layer = l?.toJSON();
      if (layer?.type === "image" || layer?.type === "pile") l!.update({ faceDown: !layer.faceDown });
    }
  }, []);

  /**
   * Gives the selected cards the finish after the first one's (plain → foil → holo → plain), so they
   * all end up the same.
   */
  const cycleFinish = useMutation(({ storage }, ids: readonly string[]) => {
    const cards = ids
      .map((id) => storage.get("layers").get(id))
      .filter((l) => l?.get("type") === "image") as unknown as LiveObject<ImageLayer>[];
    if (cards.length === 0) return;
    const finish = nextFinish(cards[0].get("finish"));
    for (const l of cards) {
      if (finish) l.update({ finish });
      else l.delete("finish");
    }
  }, []);

  /** The selection as a backpack item, with the piles' and packs' cards, or null if nothing is selected. */
  const selectionForBackpack = useMutation(({ storage, self }): BackpackData | null => {
    const layers = storage.get("layers");
    const entries: BackpackEntry[] = [];
    for (const id of storage.get("layerIds").toJSON()) {
      if (!self.presence.selection.includes(id)) continue;
      const layer = layers.get(id)?.toJSON() as Layer | undefined;
      if (!layer) continue;
      const cards =
        layer.type === "pile"
          ? storage.get("piles")?.get(id)?.toJSON()
          : layer.type === "pack"
            ? storage.get("packs")?.get(id)?.toJSON()
            : undefined;
      entries.push({ layer, ...(cards ? { cards: cards as Card[] | PackCard[] } : {}) });
    }
    return entries.length > 0 ? { entries: relativeEntries(entries) } : null;
  }, []);

  /** Puts a copy of a backpack item on the board, centered on `center`, and selects it. */
  const placeFromBackpack = useMutation(({ storage, setMyPresence }, data: BackpackData, center: Point) => {
    const layers = storage.get("layers");
    const order = storage.get("layerIds");
    const size = itemSize(data);
    const dx = center.x - size.width / 2;
    const dy = center.y - size.height / 2;
    // Each placed copy of a group is a new group of its own.
    const newGroupIds = new Map<string, string>();
    const ids: string[] = [];
    for (const { layer, cards } of data.entries) {
      const copy: Layer = { ...layer, x: layer.x + dx, y: layer.y + dy };
      if (copy.groupId) {
        if (!newGroupIds.has(copy.groupId)) newGroupIds.set(copy.groupId, nanoid());
        copy.groupId = newGroupIds.get(copy.groupId);
      }
      const id = nanoid();
      layers.set(id, new LiveObject<Layer>(copy));
      order.push(id);
      ids.push(id);
      if (copy.type === "pile") {
        const pile = pileCards(storage, id);
        for (const card of cards ?? []) pile.push(card);
      } else if (copy.type === "pack") {
        const pack = packCards(storage, id);
        for (const card of (cards ?? []) as PackCard[]) pack.push(card);
      }
    }
    setMyPresence({ selection: ids }, { addToHistory: true });
  }, []);

  const createPile = useMutation(({ storage, setMyPresence }, center: Point) => {
    const id = nanoid();
    const { width, height } = DEFAULT_PILE_SIZE;
    storage.get("layers").set(
      id,
      new LiveObject<Layer>({
        type: "pile",
        name: "Pile",
        faceDown: false,
        x: center.x - width / 2,
        y: center.y - height / 2,
        width,
        height,
      }),
    );
    storage.get("layerIds").push(id);
    pileCards(storage, id);
    setMyPresence({ selection: [id] }, { addToHistory: true });
  }, []);

  /** Makes a pile holding `cards` (last = top), centered on `center` and sized like its top card. */
  const createPileOf = useMutation(
    ({ storage, setMyPresence }, cards: Card[], center: Point, name: string, faceDown: boolean) => {
      const top = cards[cards.length - 1];
      if (!top) return;
      const id = nanoid();
      storage.get("layers").set(
        id,
        new LiveObject<Layer>({
          type: "pile",
          name,
          faceDown,
          x: center.x - top.width / 2,
          y: center.y - top.height / 2,
          width: top.width,
          height: top.height,
        }),
      );
      storage.get("layerIds").push(id);
      const pile = pileCards(storage, id);
      for (const card of cards) pile.push(card);
      setMyPresence({ selection: [id] }, { addToHistory: true });
    },
    [],
  );

  /** Stacks the selected cards into a new pile where the topmost one was. */
  const makePile = useMutation(({ storage, self, setMyPresence }) => {
    const layers = storage.get("layers");
    const ids: string[] = [];
    const cards: Card[] = [];
    let top: XYWH | null = null;
    let allFaceDown = true;
    for (const id of storage.get("layerIds").toJSON()) {
      if (!self.presence.selection.includes(id)) continue;
      const l = layers.get(id)?.toJSON();
      if (l?.type !== "image") continue;
      ids.push(id);
      const card = cardFromImage(l);
      cards.push(card);
      // Upright, even if the card was turned, centered where it was.
      top = {
        x: l.x + (l.width - card.width) / 2,
        y: l.y + (l.height - card.height) / 2,
        width: card.width,
        height: card.height,
      };
      allFaceDown &&= !!l.faceDown;
    }
    if (!top) return;

    const pileId = nanoid();
    layers.set(pileId, new LiveObject<Layer>({ type: "pile", name: "Pile", faceDown: allFaceDown, ...top }));
    storage.get("layerIds").push(pileId);
    const pile = pileCards(storage, pileId);
    for (const card of cards) pile.push(card);
    for (const id of ids) removeLayer(storage, id);
    setMyPresence({ selection: [pileId] }, { addToHistory: true });
  }, []);

  /** A pile's or counter's name and type, or null for other layers. */
  const namedLayer = useMutation(({ storage }, id: string) => {
    const l = storage.get("layers").get(id)?.toJSON();
    return l?.type === "pile" || l?.type === "counter" ? { type: l.type, name: l.name } : null;
  }, []);

  const counterValue = useMutation(({ storage }, id: string) => {
    const l = storage.get("layers").get(id)?.toJSON();
    return l?.type === "counter" ? l.value : null;
  }, []);

  /** Sets a counter to `change(current value)`, kept to a whole number within range. */
  const changeCounter = useMutation(({ storage }, id: string, change: (value: number) => number) => {
    const l = storage.get("layers").get(id);
    const layer = l?.toJSON();
    if (layer?.type !== "counter") return;
    l!.update({ value: clamp(Math.round(change(layer.value)), -MAX_COUNTER, MAX_COUNTER) });
  }, []);

  /** Moves up to `n` cards from the top of a pile into your hand. Returns how many moved. */
  const drawCards = useMutation(({ storage, self }, pileId: string, n: number) => {
    const pile = pileCards(storage, pileId);
    const hand = handCards(storage, self.id);
    let drawn = 0;
    for (; drawn < n; drawn++) {
      const card = popTop(pile);
      if (!card) break;
      hand.push(card);
    }
    return drawn;
  }, []);

  /** Puts a pile's top card on the board (centered on `at`, or beside the pile). Returns its id. */
  const takeTopToBoard = useMutation(
    ({ storage, setMyPresence }, pileId: string, at: Point | null, faceDown: boolean) => {
      const card = popTop(pileCards(storage, pileId));
      if (!card) return null;
      const center = at ?? besidePile(storage, pileId, card);
      const id = nanoid();
      storage.get("layers").set(id, new LiveObject<Layer>(imageFromCard(card, center.x, center.y, faceDown)));
      storage.get("layerIds").push(id);
      setMyPresence({ selection: [id] }, { addToHistory: true });
      return id;
    },
    [],
  );

  const takeFromPile = useMutation(
    ({ storage, self, setMyPresence }, pileId: string, index: number, to: "hand" | "board") => {
      const pile = pileCards(storage, pileId);
      const card = pile.get(index);
      if (!card) return;
      pile.delete(index);
      if (to === "hand") {
        handCards(storage, self.id).push(card);
        return;
      }
      const center = besidePile(storage, pileId, card);
      const id = nanoid();
      storage.get("layers").set(id, new LiveObject<Layer>(imageFromCard(card, center.x, center.y, false)));
      storage.get("layerIds").push(id);
      setMyPresence({ selection: [id] }, { addToHistory: true });
    },
    [],
  );

  const pileCount = useMutation(({ storage }, pileId: string) => storage.get("piles")?.get(pileId)?.length ?? 0, []);

  /** Takes every card out of a pile, leaving it empty. One undo step. */
  const clearPile = useMutation(({ storage }, pileId: string) => {
    pileCards(storage, pileId).clear();
  }, []);

  /**
   * Moves a card from your hand into a pile, `position` cards from the top (0 = on top, the pile's
   * size = at the bottom), or at a random spot when `position` is null.
   */
  const handToPileAt = useMutation(({ storage, self }, handIndex: number, pileId: string, position: number | null) => {
    const hand = handCards(storage, self.id);
    const card = hand.get(handIndex);
    if (!card) return;
    hand.delete(handIndex);
    const pile = pileCards(storage, pileId);
    const fromTop = position ?? Math.floor(Math.random() * (pile.length + 1));
    // The top is the end of the list.
    pile.insert(card, clamp(pile.length - fromTop, 0, pile.length));
  }, []);

  const shufflePile = useMutation(({ storage }, pileId: string) => {
    const pile = pileCards(storage, pileId);
    const cards = shuffled(pile.toJSON());
    pile.clear();
    for (const card of cards) pile.push(card as Card);
  }, []);

  // ---- Board game kit ---------------------------------------------------

  const layerTypeOf = useMutation(({ storage }, id: string) => storage.get("layers").get(id)?.get("type"), []);

  /** Rolls the dice among `ids`. Returns what each one rolled. */
  const rollDice = useMutation(({ storage }, ids: readonly string[]) => {
    const values: number[] = [];
    for (const id of ids) {
      const l = storage.get("layers").get(id);
      const layer = l?.toJSON();
      if (layer?.type !== "die") continue;
      const value = rollDie(layer.sides);
      l!.update({ value, rolls: layer.rolls + 1 });
      values.push(value);
    }
    return values;
  }, []);

  const tossCoins = useMutation(({ storage }, ids: readonly string[]) => {
    for (const id of ids) {
      const l = storage.get("layers").get(id);
      const layer = l?.toJSON();
      if (layer?.type === "coin") l!.update({ heads: Math.random() < 0.5, tosses: layer.tosses + 1 });
    }
  }, []);

  /** Switches a die to the next kind (d4 → d6 → … → d20 → d4), keeping its value if it still fits. */
  const nextDieSides = useMutation(({ storage }, id: string) => {
    const l = storage.get("layers").get(id);
    const layer = l?.toJSON();
    if (layer?.type !== "die") return;
    const sides = DIE_SIDES[(DIE_SIDES.indexOf(layer.sides) + 1) % DIE_SIDES.length];
    l!.update({ sides, value: Math.min(layer.value, sides) });
  }, []);

  /** Switches a stopped timer to the next length (30 s → 1 min → 2 min → 5 min → 30 s). */
  const nextTimerLength = useMutation(({ storage }, id: string) => {
    const l = storage.get("layers").get(id);
    const layer = l?.toJSON();
    if (layer?.type !== "timer") return;
    const index = TIMER_LENGTHS.indexOf(layer.seconds);
    l!.update({ seconds: TIMER_LENGTHS[(index + 1) % TIMER_LENGTHS.length], endsAt: null });
  }, []);

  /** Starts a stopped timer, or stops and resets a running one. */
  const toggleTimer = useMutation(({ storage }, id: string) => {
    const l = storage.get("layers").get(id);
    const layer = l?.toJSON();
    if (layer?.type !== "timer") return;
    l!.update({ endsAt: layer.endsAt === null ? Date.now() + layer.seconds * 1000 : null });
  }, []);

  const chipLabel = useMutation(({ storage }, id: string) => {
    const l = storage.get("layers").get(id)?.toJSON();
    return l?.type === "chip" ? l.label : null;
  }, []);

  /** Puts a card from your hand on the board, centered on `at`. Returns the new layer, or null. */
  const playFromHand = useMutation(
    ({ storage, self, setMyPresence }, index: number, at: Point, faceDown: boolean) => {
      const hand = handCards(storage, self.id);
      const card = hand.get(index);
      if (!card) return null;
      hand.delete(index);
      const id = nanoid();
      const layer = imageFromCard(card, at.x, at.y, faceDown);
      storage.get("layers").set(id, new LiveObject<Layer>(layer));
      storage.get("layerIds").push(id);
      setMyPresence({ selection: [id] }, { addToHistory: true });
      return { id, layer };
    },
    [],
  );

  const handToPile = useMutation(({ storage, self }, index: number, pileId: string) => {
    const hand = handCards(storage, self.id);
    const card = hand.get(index);
    if (!card) return;
    hand.delete(index);
    pileCards(storage, pileId).push(card);
  }, []);

  /** Moves a card from your hand into a pack. Returns false if the pack already had it. */
  const handToPack = useMutation(({ storage, self }, index: number, packId: string) => {
    const hand = handCards(storage, self.id);
    const card = hand.get(index);
    if (!card) return true;
    hand.delete(index);
    return addToPack(storage, packId, [card]) === 1;
  }, []);

  // ---- Card packs -------------------------------------------------------

  /** Adds cards to a pack. Returns how many were added, or null if the pack was opened or deleted meanwhile. */
  const addCardsToPack = useMutation(({ storage }, packId: string, cards: readonly Card[]) => {
    if (storage.get("layers").get(packId)?.get("type") !== "pack") return null;
    return addToPack(storage, packId, cards);
  }, []);

  /**
   * Opens a pack: the cards it gives land face down in a ring around it, and the pack is used up.
   * Returns the pack and its cards' layer ids, or null if no card can come up.
   */
  const openPack = useMutation(({ storage, self, setMyPresence }, packId: string) => {
    const pack = storage.get("layers").get(packId)?.toJSON();
    if (pack?.type !== "pack") return null;
    const cards = rollPack(packCards(storage, packId).toJSON(), pack.size, pack.allowDuplicates);
    if (cards.length === 0) return null;
    const spots = ringAround(pack, cards);
    const cardIds = cards.map((card, i) => {
      const id = nanoid();
      storage.get("layers").set(id, new LiveObject<Layer>(imageFromCard(card, spots[i].x, spots[i].y, true)));
      storage.get("layerIds").push(id);
      return id;
    });
    removeLayer(storage, packId);
    setMyPresence({ selection: self.presence.selection.filter((id) => id !== packId) }, { addToHistory: true });
    return { pack, cardIds };
  }, []);

  /** Prints `n` more copies of a pack, with the same cards, in rows to its right. Selects the copies. */
  const copyPack = useMutation(({ storage, setMyPresence }, packId: string, n: number) => {
    const pack = storage.get("layers").get(packId)?.toJSON();
    if (pack?.type !== "pack") return;
    const cards = packCards(storage, packId).toJSON();
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const copy = {
        ...pack,
        x: pack.x + ((i % PACK_COPIES_PER_ROW) + 1) * (pack.width + PACK_GAP),
        y: pack.y + Math.floor(i / PACK_COPIES_PER_ROW) * (pack.height + PACK_GAP),
      };
      // Copies stand on their own, outside the pack's group.
      delete copy.groupId;
      const id = nanoid();
      storage.get("layers").set(id, new LiveObject<Layer>(copy));
      storage.get("layerIds").push(id);
      const list = packCards(storage, id);
      for (const card of cards) list.push(card);
      ids.push(id);
    }
    setMyPresence({ selection: ids }, { addToHistory: true });
  }, []);

  // Boards created before hands and piles need their card storage added once.
  const storageChecked = useRef(false);
  useEffect(() => {
    if (storageChecked.current) return;
    storageChecked.current = true;
    if (ensureStorage()) history.clear();
  }, [ensureStorage, history]);

  /**
   * Replaces an image (a sheet of cards) with one image layer per grid cell.
   * Each card reuses the sheet's URL with a crop, so nothing is re-uploaded.
   */
  const cutImage = useMutation(({ storage, setMyPresence }, id: string, options: CutOptions) => {
    const layers = storage.get("layers");
    const order = storage.get("layerIds");
    const sheet = layers.get(id)?.toJSON();
    if (!sheet || sheet.type !== "image") return;

    const base = sheet.crop ?? FULL_CROP;
    // Cells are fractions of the upright sheet, even if it was turned on the board.
    const upright = cardFromImage(sheet);
    // Keeping the sheet puts the cards to its right instead of on top of it.
    const originX = options.keepOriginal ? sheet.x + sheet.width + CARD_SPACING * 3 : sheet.x;
    const insertAt = order.indexOf(id) + 1;
    const ids: string[] = [];

    options.cells.forEach((cell, i) => {
      const { width, height } = cardSizeFor(upright.width * cell.width, upright.height * cell.height);
      const col = i % options.columns;
      const row = Math.floor(i / options.columns);
      const cardId = nanoid();
      layers.set(
        cardId,
        new LiveObject<Layer>({
          type: "image",
          url: sheet.url,
          x: originX + col * (width + CARD_SPACING),
          y: sheet.y + row * (height + CARD_SPACING),
          width,
          height,
          crop: {
            x: base.x + cell.x * base.width,
            y: base.y + cell.y * base.height,
            width: cell.width * base.width,
            height: cell.height * base.height,
          },
        }),
      );
      order.insert(cardId, insertAt + i);
      ids.push(cardId);
    });

    if (!options.keepOriginal) {
      layers.delete(id);
      order.delete(order.indexOf(id));
    }
    setMyPresence({ selection: ids }, { addToHistory: true });
  }, []);

  /** Removes a text box that was left empty. */
  const finishText = useMutation(({ storage, setMyPresence }, id: string) => {
    const l = storage.get("layers").get(id);
    if (!l) return;
    const layer = l.toJSON();
    if (layer.type === "text" && layer.text.trim() === "") {
      storage.get("layers").delete(id);
      const order = storage.get("layerIds");
      const index = order.indexOf(id);
      if (index !== -1) order.delete(index);
      setMyPresence({ selection: [] });
    }
  }, []);

  /** Ticks or unticks a task list item in a text box, reading the text as it is now. */
  const toggleTextTask = useMutation(({ storage }, id: string, offset: number) => {
    const l = storage.get("layers").get(id);
    const layer = l?.toJSON();
    if (!l || layer?.type !== "text") return;
    const text = toggleTask(layer.text, offset);
    if (text !== null) l.update({ text } as Partial<Layer>);
  }, []);

  // ---- Helpers ----------------------------------------------------------

  function toWorld(e: { clientX: number; clientY: number }) {
    const rect = svgRef.current!.getBoundingClientRect();
    return screenToWorld(e.clientX, e.clientY, rect, camera);
  }

  function viewportCenter() {
    const rect = svgRef.current!.getBoundingClientRect();
    return screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, camera);
  }

  function capture(e: React.PointerEvent) {
    svgRef.current?.setPointerCapture(e.pointerId);
  }

  /**
   * The selection after clicking a layer, which brings its whole group along. Shift adds or
   * removes the group; a plain click keeps the selection if the layer is already in it, so
   * the selection can be dragged, unless `replace` is set.
   */
  function clickSelection(id: string, shift: boolean, replace = false) {
    const group = groupOf(id);
    if (shift) {
      return selection.includes(id)
        ? selection.filter((s) => !group.includes(s))
        : [...selection, ...group.filter((s) => !selection.includes(s))];
    }
    return selection.includes(id) && !replace ? selection : group;
  }

  function setSelection(ids: string[]) {
    if (ids.length === 0 && selection.length === 0) return;
    updateMyPresence({ selection: ids }, { addToHistory: true });
  }

  /** Zooms keeping the point under (screenX, screenY) still, whichever way the board is turned. */
  function zoomAt(screenX: number, screenY: number, factor: number) {
    zoomTo(screenX, screenY, (zoom) => zoom * factor);
  }

  function zoomTo(screenX: number, screenY: number, next: (zoom: number) => number) {
    setCamera((c) => {
      const zoom = clamp(next(c.zoom), MIN_ZOOM, MAX_ZOOM);
      const k = zoom / c.zoom;
      return { ...c, zoom, x: screenX - (screenX - c.x) * k, y: screenY - (screenY - c.y) * k };
    });
  }

  function zoomFromCenter(factor: number) {
    const rect = svgRef.current!.getBoundingClientRect();
    zoomAt(rect.width / 2, rect.height / 2, factor);
  }

  function changeSeat(flipped: boolean) {
    const rect = svgRef.current!.getBoundingClientRect();
    setCamera((c) => (c.flipped === flipped ? c : flipCamera(c, rect.width, rect.height)));
    try {
      localStorage.setItem(seatKey(board.id), flipped ? "2" : "1");
    } catch {}
  }

  function isOverHand(clientX: number, clientY: number) {
    const r = handTrayRef.current?.getBoundingClientRect();
    return !!r && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  function isOverBackpack(clientX: number, clientY: number) {
    const r = backpackRef.current?.getBoundingClientRect();
    return !!r && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  /** Where cards dragged to this spot would go: your backpack, your hand tray, a pile, a pack, or nowhere. */
  function dropTargetAt(clientX: number, clientY: number, p: Point, exclude: readonly string[]): DropTarget | null {
    if (isOverBackpack(clientX, clientY)) return { kind: "backpack" };
    if (isOverHand(clientX, clientY)) return { kind: "hand" };
    const id = layerAt(p, ["pile", "pack"], exclude);
    if (!id) return null;
    return { kind: layerTypeOf(id) === "pack" ? "pack" : "pile", id };
  }

  /** Says so when a pack already had some of the cards dropped on it. */
  function noteAlreadyInPack(n: number) {
    if (n > 0) setNotice(n === 1 ? "The pack already had that card." : `The pack already had ${n} of those cards.`);
  }

  function draw(pileId: string, n: number) {
    const drawn = drawCards(pileId, n);
    if (drawn === 0) setNotice("That pile is empty.");
    else if (drawn < n) setNotice(`Only ${drawn} card${drawn === 1 ? " was" : "s were"} left.`);
  }

  function confirmClearPile(pileId: string) {
    const pile = namedLayer(pileId);
    if (pile === null) return;
    if (anyLocked([pileId])) {
      setNotice("Unlock the pile to clear it.");
      return;
    }
    const count = pileCount(pileId);
    if (count === 0) {
      setNotice("That pile is already empty.");
      return;
    }
    if (window.confirm(`Remove all ${count} card${count === 1 ? "" : "s"} from "${pile.name}"? Undo brings them back.`)) clearPile(pileId);
  }

  function drawSeveral(pileId: string) {
    const answer = window.prompt("How many cards do you want to draw?", "2");
    const n = Number(answer);
    if (answer !== null && Number.isInteger(n) && n > 0) draw(pileId, n);
  }

  function renameLayer(id: string) {
    const current = namedLayer(id);
    if (current === null || anyLocked([id])) return;
    const counter = current.type === "counter";
    const name = window.prompt(counter ? "Counter name" : "Pile name", current.name)?.trim();
    // Counter names must fit on the counter.
    if (name) updateLayer(id, { name: name.slice(0, counter ? 20 : 40) });
  }

  function addCounter(center: Point) {
    const { width, height } = COUNTER_SIZE;
    insertLayer(
      nanoid(),
      {
        type: "counter",
        name: "Counter",
        value: 0,
        color: COUNTER_COLOR,
        x: center.x - width / 2,
        y: center.y - height / 2,
        width,
        height,
      },
      true,
    );
    setTool("select");
  }

  /** Asks for an amount: "+3" or "-3" adds or subtracts, a plain number sets the counter. */
  function editCounter(id: string) {
    const current = counterValue(id);
    if (current === null || anyLocked([id])) return;
    const answer = window.prompt(`Now ${current}. Type +3 or -3 to add or subtract, or a number to set it.`, "")?.trim();
    if (!answer) return;
    // Accepts the typographic minus (−) as well as "-".
    const match = answer.match(/^([+\-−])?\s*(\d+)$/);
    if (!match) {
      setNotice("Type a whole number, like 20, +3 or -3.");
      return;
    }
    const n = Number(match[2]);
    changeCounter(id, (value) => (match[1] === "+" ? value + n : match[1] ? value - n : n));
  }

  /** The − and + buttons on a counter. Shift steps by 5. */
  function onCounterStep(e: React.PointerEvent, id: string, delta: number) {
    // A locked counter's buttons just select it.
    if (anyLocked([id])) return onLayerPointerDown(e, id);
    // Other tools treat the press as being on the canvas.
    if (tool !== "select" || e.button !== 0 || spaceHeld || editingId) return;
    e.stopPropagation();
    changeCounter(id, (value) => value + delta * (e.shiftKey ? 5 : 1));
  }

  /** F flips the card or pile (or tosses the coin) under the cursor, or the selection if nothing is under it. */
  function flipAtCursor() {
    const p = cursorRef.current;
    const id = p ? layerAt(p, ["image", "pile", "coin"], []) : null;
    if (!id && anyLocked(selection)) return;
    const ids = id ? [id] : selection;
    flipLayers(ids);
    tossCoins(ids);
  }

  /** Rolls the dice among `ids`, and adds them up when there's more than one. */
  function roll(ids: readonly string[]) {
    const values = rollDice(ids);
    if (values.length > 1) {
      const total = values.reduce((a, b) => a + b, 0);
      setNotice(`Rolled ${values.length} dice: ${values.join(" + ")} = ${total}`);
    }
  }

  function editChipLabel(id: string) {
    const current = chipLabel(id);
    if (current === null) return;
    const label = window.prompt(`Chip label (up to ${MAX_CHIP_LABEL} characters, empty for none)`, current);
    if (label !== null) updateLayer(id, { label: label.trim().slice(0, MAX_CHIP_LABEL) });
  }

  function onPieceDoubleClick(id: string) {
    if (tool !== "select" || anyLocked([id])) return;
    switch (layerTypeOf(id)) {
      case "die":
        roll([id]);
        break;
      case "coin":
        tossCoins([id]);
        break;
      case "chip":
        editChipLabel(id);
        break;
      case "timer":
        toggleTimer(id);
        break;
      case "pack":
        openPacks([id]);
        break;
    }
  }

  function addPiece(kind: PieceKind) {
    insertLayer(nanoid(), newPiece(kind, viewportCenter()), true);
    setTool("select");
  }

  function addPack(center: Point) {
    insertLayer(nanoid(), newPack(center), true);
    setTool("select");
    setNotice("Drag cards onto the pack to add them, then click Edit to set their chances.");
  }

  /** Opens the packs among `ids`, and plays the rip for everyone. */
  function openPacks(ids: readonly string[]) {
    const packIds = ids.filter((id) => layerTypeOf(id) === "pack");
    let empty = 0;
    for (const id of packIds) {
      const opened = openPack(id);
      if (!opened) {
        empty++;
        continue;
      }
      broadcast({ type: "packOpened", pack: opened.pack, cardIds: opened.cardIds });
      showPackOpened(opened.pack, opened.cardIds);
    }
    if (empty === 0) return;
    setNotice(
      packIds.length === 1
        ? "No card can come up from this pack yet. Drag cards onto it, or give them a weight above 0."
        : `${empty} of the packs had no card that can come up.`,
    );
  }

  /** Plays a card's landing: it bounces as it lands while its shine flares. Skipped when the viewer asks for less motion. */
  function showCardLanding(id: string, finish: Finish, box: XYWH) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const key = nanoid();
    setLandings((current) => new Map(current).set(id, { key, finish, box }));
    setTimeout(
      () =>
        setLandings((current) => {
          // A newer landing of the same card keeps playing.
          if (current.get(id)?.key !== key) return current;
          const next = new Map(current);
          next.delete(id);
          return next;
        }),
      FLOURISH_MS,
    );
  }

  function changePlayShine(on: boolean) {
    setPlayShine(on);
    try {
      localStorage.setItem(SHINE_KEY, on ? "on" : "off");
    } catch {}
  }

  /** Plays a pack tearing open, and its cards flying out to their spots. */
  function showPackOpened(pack: PackLayer, cardIds: readonly string[]) {
    const key = nanoid();
    const from = { x: pack.x + pack.width / 2, y: pack.y + pack.height / 2 };
    setRips((r) => [...r, { key, pack }]);
    setPops((current) => {
      const next = new Map(current);
      cardIds.forEach((id, i) => next.set(id, { from, delay: POP_DELAY_MS + i * POP_STAGGER_MS }));
      return next;
    });
    setTimeout(() => setRips((r) => r.filter((rip) => rip.key !== key)), RIP_MS);
    setTimeout(
      () =>
        setPops((current) => {
          const next = new Map(current);
          for (const id of cardIds) next.delete(id);
          return next;
        }),
      POP_DELAY_MS + cardIds.length * POP_STAGGER_MS + POP_MS,
    );
  }

  function makePackCopies(packId: string) {
    const answer = window.prompt(`How many more copies of this pack? (1–${MAX_PACK_COPIES})`, "3");
    const n = Number(answer);
    if (answer === null) return;
    if (!Number.isInteger(n) || n < 1 || n > MAX_PACK_COPIES) {
      setNotice(`Type a whole number from 1 to ${MAX_PACK_COPIES}.`);
      return;
    }
    copyPack(packId, n);
  }

  /** Uploads image files from the computer and adds them to a pack as cards. */
  async function addFilesToPack(packId: string, files: Iterable<File>) {
    const images = Array.from(files).filter((file) => file.type.startsWith("image/"));
    const uploaded = await Promise.all(
      images.map(async (file) => {
        const [size, url] = await Promise.all([imageSize(file), uploadImage(file)]);
        return url ? { url, ...cardSizeFor(size.width, size.height) } : null;
      }),
    );
    const cards = uploaded.filter((card) => card !== null);
    if (cards.length === 0) return;
    const added = addCardsToPack(packId, cards);
    if (added === null) setNotice("That pack was opened or deleted, so the images weren't added.");
    else if (added < cards.length) noteAlreadyInPack(cards.length - added);
    else setNotice(`Added ${added} card${added === 1 ? "" : "s"} to the pack.`);
  }

  // ---- Backpack ----------------------------------------------------------

  function toggleBackpack() {
    if (!backpackOpen && backpack.items === null) backpack.load();
    setBackpackOpen((open) => !open);
  }

  /** Saves an item to your backpack and says how it went. With `ask`, asks for its name first. */
  async function saveToBackpack(data: BackpackData, ask: boolean) {
    let name = defaultItemName(data);
    if (ask) {
      const answer = window.prompt("Name it for your backpack", name);
      if (answer === null) return;
      name = answer.trim() || name;
    }
    name = name.slice(0, MAX_ITEM_NAME);
    if (JSON.stringify(data).length > MAX_ITEM_CHARS) {
      setNotice("That's too big to fit in your backpack. Try saving fewer things at once.");
      return;
    }
    const error = await backpack.save(name, data);
    setNotice(error ?? `Saved “${name}” to your backpack.`);
  }

  function saveSelectionToBackpack(ask: boolean) {
    const data = selectionForBackpack();
    if (data) saveToBackpack(data, ask);
  }

  async function replaceBackpackItem(item: BackpackSummary) {
    const data = selectionForBackpack();
    if (!data) return;
    if (!window.confirm(`Replace what's in “${item.name}” with the selection? Copies already on boards stay as they are.`)) return;
    const error = await backpack.replace(item.id, data);
    setNotice(error ?? `Replaced what's in “${item.name}”.`);
  }

  /** Fetches an item and places a copy centered on `at`, or in the middle of the screen. */
  async function placeBackpackItem(id: string, at?: Point) {
    if (placingId) return;
    setPlacingId(id);
    try {
      const item = await backpack.fetch(id);
      if (!item) {
        setNotice("Couldn't get that item. It may have been deleted.");
        backpack.load();
        return;
      }
      placeFromBackpack(item.data, at ?? viewportCenter());
      setTool("select");
    } finally {
      setPlacingId(null);
    }
  }

  function deleteSelection() {
    if (selection.length === 0 || anyLocked(selection)) return;
    const cards = cardsInSelection();
    if (cards > 0 && !window.confirm(`Delete the selection and the ${cards} card${cards === 1 ? "" : "s"} in its piles and packs?`)) {
      return;
    }
    deleteLayers(selection);
  }

  function applyStyle(patch: Partial<Style>) {
    setStyle((s) => ({ ...s, ...patch }));
    if (selection.length > 0 && !selectionLocked) styleSelection(patch);
  }

  function changeTool(next: Tool) {
    setTool(next);
    if (next !== "select") setSelection([]);
  }

  function createText(p: Point) {
    history.pause();
    const id = nanoid();
    insertLayer(
      id,
      {
        type: "text",
        x: p.x,
        y: p.y - style.fontSize * 0.75,
        width: 280,
        height: Math.ceil(style.fontSize * 1.4 + 8),
        text: "",
        fontSize: style.fontSize,
        color: style.color,
      },
      true,
    );
    setEditingId(id);
    setTool("select");
  }

  /** Uploads an image to blob storage. Returns its URL, or null after saying why it failed. */
  async function uploadImage(file: File): Promise<string | null> {
    if (file.size > MAX_IMAGE_BYTES) {
      setNotice(`${file.name} is larger than 10 MB.`);
      return null;
    }
    setUploads((n) => n + 1);
    try {
      return await uploadImageFile(file, `boards/${board.id}`, board.id);
    } catch (error) {
      setNotice(`Couldn't upload ${file.name}: ${(error as Error).message}`);
      return null;
    } finally {
      setUploads((n) => n - 1);
    }
  }

  /** Uploads an image and places it centered on `at`. Returns the new layer's id. */
  async function addImage(file: File, at: Point, maxSide = MAX_IMAGE_SIDE): Promise<string | null> {
    if (!file.type.startsWith("image/")) return null;
    const [size, url] = await Promise.all([imageSize(file), uploadImage(file)]);
    if (!url) return null;
    const scale = Math.min(1, maxSide / Math.max(size.width, size.height));
    const width = size.width * scale;
    const height = size.height * scale;
    const id = nanoid();
    insertLayer(id, { type: "image", x: at.x - width / 2, y: at.y - height / 2, width, height, url }, true);
    setTool("select");
    return id;
  }

  /**
   * Uploads a card from the card maker and its picture (so the card can be edited later). Resolves the
   * card's URL, or null if it couldn't be uploaded, and the picture's, or null if there's none or it
   * couldn't be (the card is still placed; it just has no picture when edited).
   */
  async function uploadMadeCard({ blob, name, art }: MadeCard): Promise<[string | null, string | null]> {
    const card = new File([blob], `${name}.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type });
    return Promise.all([uploadImage(card), typeof art === "string" ? art : art ? uploadArt(art, name) : null]);
  }

  /** Uploads a made card's picture, quietly: it's a convenience, so a failure doesn't stop the card. */
  async function uploadArt(art: Blob, name: string): Promise<string | null> {
    setUploads((n) => n + 1);
    try {
      const file = await uploadableArt(art, `${name}-art`);
      return file ? await uploadImageFile(file, `boards/${board.id}/art`, board.id) : null;
    } catch {
      return null;
    } finally {
      setUploads((n) => n - 1);
    }
  }

  const madeCardRecord = useMutation(({ storage }, url: string) => storage.get("madeCards")?.get(url) ?? null, []);

  function openCardEditor(url: string) {
    const record = madeCardRecord(url);
    if (record) setEditCard({ url, record });
  }

  /** Puts made cards' layers on the board and remembers how each was made, as one undo step. */
  const placeMadeCards = useMutation(
    ({ storage, setMyPresence }, entries: readonly [string, Layer][], records: readonly [string, MadeCardRecord][]) => {
      const made = madeCards(storage);
      for (const [url, record] of records) made.set(url, record);
      for (const [id, layer] of entries) {
        storage.get("layers").set(id, new LiveObject(layer));
        storage.get("layerIds").push(id);
      }
      setMyPresence({ selection: entries.map(([id]) => id) }, { addToHistory: true });
    },
    [],
  );

  /**
   * Puts an edited card in place of every copy of the card at `oldUrl`: on the board, in piles, in
   * hands and in packs. Everything else about each copy (where it is, its finish, face down) stays.
   * Returns how many copies changed.
   */
  const replaceMadeCard = useMutation(({ storage }, oldUrl: string, newUrl: string, record: MadeCardRecord) => {
    madeCards(storage).set(newUrl, record);
    let copies = 0;
    for (const layer of storage.get("layers").values()) {
      if (layer.get("type") === "image" && (layer as LiveObject<ImageLayer>).get("url") === oldUrl) {
        (layer as LiveObject<ImageLayer>).set("url", newUrl);
        copies++;
      }
    }
    for (const key of ["piles", "hands", "packs"] as const) {
      for (const list of storage.get(key)?.values() ?? []) {
        // Over a copy, since the list changes along the way.
        list.toJSON().forEach((card: Card, i: number) => {
          if (card.url !== oldUrl) return;
          list.set(i, { ...card, url: newUrl });
          copies++;
        });
      }
    }
    return copies;
  }, []);

  /** Uploads an edited card and saves it over every copy of the card at `oldUrl`. Resolves whether it did. */
  async function saveEditedCard(oldUrl: string, card: MadeCard): Promise<boolean> {
    const [url, art] = await uploadMadeCard(card);
    if (!url) return false;
    // Loaded before the swap, so the copies don't go blank while the new image downloads.
    await preloadImage(url);
    const copies = replaceMadeCard(oldUrl, url, { design: card.design, art });
    setNotice(copies > 1 ? `Card updated: all ${copies} copies.` : "Card updated.");
    return true;
  }

  /**
   * Puts cards from the card maker on the board: at once as placeholders (only you see them), in rows
   * of MADE_CARDS_PER_ROW in the middle of the screen, then for real once they're drawn and uploaded.
   */
  function addMadeCards(cards: NewCard[]) {
    const { width, height } = cardSizeFor(CARD_PX.width, CARD_PX.height);
    const center = viewportCenter();
    const columns = Math.min(MADE_CARDS_PER_ROW, cards.length);
    const rows = Math.ceil(cards.length / columns);
    const left = center.x - (columns * width + (columns - 1) * CARD_SPACING) / 2;
    const top = center.y - (rows * height + (rows - 1) * CARD_SPACING) / 2;
    const added = cards.map(
      (card, i): PendingMadeCard => ({
        key: nanoid(),
        card,
        blob: null,
        preview: null,
        failed: null,
        box: {
          x: left + (i % columns) * (width + CARD_SPACING),
          y: top + Math.floor(i / columns) * (height + CARD_SPACING),
          width,
          height,
        },
      }),
    );
    setPendingCards((list) => [...list, ...added]);
    setTool("select");
    finishMadeCards(added);
  }

  /**
   * Draws and uploads placeholder cards, a few at a time, then swaps the ones that made it for real
   * cards, as one undo step. The rest stay as placeholders that say what went wrong.
   */
  async function finishMadeCards(cards: PendingMadeCard[]) {
    const done: [PendingMadeCard, string, MadeCardRecord][] = [];
    const failed = new Map<string, string>();
    let next = 0;
    async function finishNext() {
      while (next < cards.length) {
        const pending = cards[next++];
        let blob = pending.blob;
        if (!blob) {
          try {
            blob = await pending.card.blob;
          } catch {
            failed.set(pending.key, "Couldn't draw this card");
            continue;
          }
          const drawn = blob;
          const preview = URL.createObjectURL(drawn);
          setPendingCards((list) => list.map((p) => (p.key === pending.key ? { ...p, blob: drawn, preview } : p)));
        }
        const [url, art] = await uploadMadeCard({ ...pending.card, blob });
        if (!url) {
          failed.set(pending.key, "Couldn't upload this card");
          continue;
        }
        await preloadImage(url);
        done.push([pending, url, { design: pending.card.design, art }]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(MADE_CARD_UPLOADS, cards.length) }, finishNext));
    // In the order they were laid out, so they stack the same way.
    done.sort((a, b) => cards.indexOf(a[0]) - cards.indexOf(b[0]));
    if (done.length > 0) {
      placeMadeCards(
        done.map(([pending, url]): [string, Layer] => [nanoid(), { type: "image", url, ...pending.box }]),
        done.map(([, url, record]) => [url, record]),
      );
    }
    const placed = new Set(done.map(([pending]) => pending.key));
    setPendingCards((list) => {
      for (const p of list) if (placed.has(p.key) && p.preview) URL.revokeObjectURL(p.preview);
      return list.flatMap((p) => (placed.has(p.key) ? [] : failed.has(p.key) ? [{ ...p, failed: failed.get(p.key)! }] : [p]));
    });
    if (failed.size === 0) setNotice(cards.length === 1 ? "Card created." : `${cards.length} cards created.`);
    else if (cards.length > 1) setNotice(`${done.length} of ${cards.length} cards created. Retry the others on the board.`);
  }

  function retryMadeCard(key: string) {
    const pending = pendingCards.find((p) => p.key === key);
    if (!pending?.blob) return;
    const retry = { ...pending, failed: null };
    setPendingCards((list) => list.map((p) => (p.key === key ? retry : p)));
    finishMadeCards([retry]);
  }

  function dropMadeCard(key: string) {
    setPendingCards((list) => {
      for (const p of list) if (p.key === key && p.preview) URL.revokeObjectURL(p.preview);
      return list.filter((p) => p.key !== key);
    });
  }

  /** Uploads every sheet, cuts them and stacks all the cards in a new pile centered on `at`. */
  async function loadPile(options: LoadOptions, at: Point) {
    const urls = await Promise.all(options.sheets.map((sheet) => uploadImage(sheet.file)));
    const cards: Card[] = [];
    options.sheets.forEach((sheet, i) => {
      const url = urls[i];
      if (!url) return;
      for (const cell of sheet.cells) {
        const whole = cell.x === 0 && cell.y === 0 && cell.width === 1 && cell.height === 1;
        cards.push({
          url,
          ...cardSizeFor(sheet.width * cell.width, sheet.height * cell.height),
          ...(whole ? {} : { crop: cell }),
        });
      }
    });
    if (cards.length === 0) return;
    // A pile's top is its last card, so reverse to keep the first card loaded on top.
    createPileOf(options.shuffle ? shuffled(cards) : cards.reverse(), at, options.name, options.faceDown);
    setTool("select");
  }

  /**
   * Turns each page of a PDF into an image, uploads them, and lays them out top to bottom in a
   * column centered on `at`. The pages are grouped so the document moves as one.
   */
  async function addPdf(file: File, at: Point) {
    if (file.size > MAX_PDF_BYTES) {
      setNotice(`${file.name} is larger than ${MAX_PDF_BYTES / 1024 / 1024} MB.`);
      return;
    }
    setReadingPdfs((n) => n + 1);
    let rendered;
    try {
      rendered = await renderPdfPages(file);
    } catch (error) {
      setNotice(`Couldn't read ${file.name}: ${(error as Error).message}`);
      return;
    } finally {
      setReadingPdfs((n) => n - 1);
    }
    const { pages, total } = rendered;
    if (pages.length === 0) {
      setNotice(`${file.name} has no pages.`);
      return;
    }

    const urls: (string | null)[] = [];
    for (let i = 0; i < pages.length; i += PDF_UPLOAD_BATCH) {
      urls.push(...(await Promise.all(pages.slice(i, i + PDF_UPLOAD_BATCH).map((page) => uploadImage(page.file)))));
    }

    const groupId = pages.length > 1 ? nanoid() : undefined;
    const entries: [string, Layer][] = [];
    let y = at.y - (PDF_PAGE_WIDTH * pages[0].height) / pages[0].width / 2;
    pages.forEach((page, i) => {
      const height = (PDF_PAGE_WIDTH * page.height) / page.width;
      const url = urls[i];
      if (url) {
        entries.push([
          nanoid(),
          { type: "image", x: at.x - PDF_PAGE_WIDTH / 2, y, width: PDF_PAGE_WIDTH, height, url, ...(groupId ? { groupId } : {}) },
        ]);
      }
      y += height + PDF_PAGE_GAP;
    });
    if (entries.length === 0) return;
    insertLayers(entries);
    setTool("select");
    if (total > pages.length) setNotice(`Only the first ${MAX_PDF_PAGES} of ${total} pages of ${file.name} were added.`);
  }

  /** Places image files and PDFs, each a little below and right of the one before. */
  function addImages(files: Iterable<File>, at: Point) {
    let offset = 0;
    for (const file of files) {
      const p = { x: at.x + offset, y: at.y + offset };
      if (isPdf(file)) addPdf(file, p);
      else if (file.type.startsWith("image/")) addImage(file, p);
      else continue;
      offset += 30;
    }
  }

  // ---- Pointer handling -------------------------------------------------

  /**
   * Runs before the board's and the layers' own handlers. Tracks fingers on the board: a second
   * finger drops whatever the first was doing and starts a pinch instead.
   */
  function onCanvasPointerDownCapture(e: React.PointerEvent) {
    if (e.pointerType !== "touch") return;
    // Keeps the browser from following the touch with emulated mouse events, which would take
    // focus away from a text box the touch just opened.
    if (!(e.target instanceof HTMLTextAreaElement)) e.preventDefault();
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size < 2) return;
    e.stopPropagation();
    // A third finger carries on with the pinch the first two started.
    if (touches.current.size > 2) return;
    cancelGesture();
    for (const id of touches.current.keys()) {
      try {
        svgRef.current?.setPointerCapture(id);
      } catch {} // That finger was already lifted.
    }
    const [a, b] = [...touches.current.values()];
    const rect = svgRef.current!.getBoundingClientRect();
    gesture.current = {
      mode: "pinching",
      startMid: { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top },
      startDistance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
      startCamera: camera,
    };
  }

  /** Drops what one finger was doing when a second one lands. Moves already made stay. */
  /**
   * Freezes (or restarts) the foil and holo shine on the board. It's frozen while something is dragged,
   * so the browser only has to redraw what moves, not every shiny card, on each frame.
   */
  function pauseShine(paused: boolean) {
    if (shinePaused.current === paused) return;
    shinePaused.current = paused;
    if (paused) svgRef.current?.pauseAnimations();
    else svgRef.current?.unpauseAnimations();
  }

  function cancelGesture() {
    clearTimeout(longPressTimer.current);
    pauseShine(false);
    const g = gesture.current;
    gesture.current = { mode: "idle" };
    switch (g.mode) {
      case "panning":
        setPanning(false);
        break;
      case "marquee":
        setMarquee(null);
        break;
      case "translating":
        setDropTarget(null);
        history.resume();
        break;
      case "resizing":
      case "pilePress":
      case "erasing":
        history.resume();
        break;
      case "rotating":
        setTurningFrame(null);
        history.resume();
        break;
      case "inserting":
        deleteLayers([g.id]);
        history.resume();
        break;
      case "drawing":
        updateMyPresence({ pencilDraft: null });
        break;
    }
  }

  /** Puts the eraser's ring under the pointer, or hides it when `e` is null. */
  function moveEraser(e: { clientX: number; clientY: number } | null) {
    const ring = eraserRef.current;
    const svg = svgRef.current;
    if (!ring || !svg) return;
    if (!e) {
      ring.setAttribute("visibility", "hidden");
      return;
    }
    const rect = svg.getBoundingClientRect();
    ring.setAttribute("transform", `translate(${e.clientX - rect.left} ${e.clientY - rect.top})`);
    ring.setAttribute("visibility", "visible");
  }

  function onCanvasPointerDown(e: React.PointerEvent) {
    if (tool === "eraser") moveEraser(e);
    if (editingId) {
      // This click just ends text editing. A tap on a phone doesn't take focus from the text box, so blur it here.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return;
    }

    if (e.button === 1 || spaceHeld || tool === "hand") {
      e.preventDefault();
      capture(e);
      gesture.current = { mode: "panning", startX: e.clientX, startY: e.clientY, startCamera: camera };
      setPanning(true);
      return;
    }
    if (e.button !== 0) return;

    const p = toWorld(e);
    capture(e);

    switch (tool) {
      case "select": {
        const additive = e.shiftKey || multiSelect;
        if (e.pointerType === "touch") {
          // A finger pans the board, and a tap clears the selection when it's lifted. Holding
          // the finger still first draws a selection box instead.
          const pressing: Extract<Gesture, { mode: "pressing" }> = {
            mode: "pressing",
            origin: p,
            additive: additive ? selection : [],
            touch: { x: e.clientX, y: e.clientY },
          };
          gesture.current = pressing;
          clearTimeout(longPressTimer.current);
          longPressTimer.current = setTimeout(() => {
            if (gesture.current !== pressing) return;
            gesture.current = { mode: "marquee", origin: p, additive: pressing.additive };
            setMarquee({ x: p.x, y: p.y, width: 0, height: 0 });
            navigator.vibrate?.(10);
          }, LONG_PRESS_MS);
          break;
        }
        if (!additive) setSelection([]);
        gesture.current = { mode: "pressing", origin: p, additive: additive ? selection : [], touch: null };
        break;
      }
      case "pen":
        gesture.current = { mode: "drawing", points: [[p.x, p.y]] };
        updateMyPresence({ pencilDraft: [[p.x, p.y]], pencilColor: style.color, pencilWidth: style.strokeWidth });
        break;
      case "eraser":
        history.pause();
        gesture.current = { mode: "erasing", last: p };
        eraseAlong(p, p, ERASER_RADIUS / camera.zoom);
        break;
      case "text":
        // Otherwise the mousedown that follows moves focus to the page, which blurs the new text
        // box straight away, and an empty text box is removed when it loses focus.
        e.preventDefault();
        createText(p);
        break;
      case "rectangle":
      case "ellipse":
      case "line":
      case "arrow": {
        history.pause();
        const id = nanoid();
        insertLayer(id, newInsertLayer(tool, p, style), true);
        gesture.current = { mode: "inserting", id, tool, origin: p };
        break;
      }
    }
  }

  function onLayerPointerDown(e: React.PointerEvent, id: string) {
    // Let other tools (and panning) handle the press as if on empty canvas.
    if (tool !== "select" || e.button !== 0 || spaceHeld || editingId) return;
    e.stopPropagation();
    capture(e);

    const deselectOnTap = multiSelect && !e.shiftKey && selection.includes(id);
    const next = deselectOnTap ? selection : clickSelection(id, e.shiftKey || multiSelect);
    if (next !== selection) updateMyPresence({ selection: next }, { addToHistory: true });

    history.pause();
    const p = toWorld(e);
    gesture.current = {
      mode: "translating",
      start: p,
      last: p,
      backpack: true,
      drops: selectionDrops(),
      drop: null,
      deselectOnTap: deselectOnTap ? { id, origin: p } : undefined,
      locked: anyLocked(next),
    };
  }

  function onPileBodyPointerDown(e: React.PointerEvent, id: string) {
    // A locked pile keeps its cards: pressing it only selects it.
    if (anyLocked([id])) return onLayerPointerDown(e, id);
    if (tool !== "select" || e.button !== 0 || spaceHeld || editingId) return;
    e.stopPropagation();
    capture(e);
    history.pause();
    gesture.current = { mode: "pilePress", pileId: id, origin: toWorld(e), shift: e.shiftKey };
  }

  /** Puts the hand-drag ghost (when it's showing) under the pointer. */
  function moveHandGhost(ghost: HTMLDivElement | null) {
    handGhost.current = ghost;
    if (ghost) ghost.style.transform = `translate(${handGhostAt.current.x}px, ${handGhostAt.current.y}px)`;
  }

  /** Dragging a card out of your hand: onto the board (Shift = face down) or onto a pile. */
  function onHandCardPointerDown(e: React.PointerEvent, index: number, card: Card) {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const touch = e.pointerType === "touch";
    let dragging = false;
    let shownFaceDown = false;
    let drop: DropTarget | null = null;

    const move = (ev: PointerEvent) => {
      if (!dragging) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (Math.hypot(dx, dy) < (touch ? TAP_SLOP : 4)) return;
        // A finger moving sideways scrolls the hand; the browser cancels this drag when it does.
        if (touch && Math.abs(dx) > Math.abs(dy)) return;
      }
      const faceDown = ev.shiftKey || playFaceDown;
      if (!dragging || faceDown !== shownFaceDown) setHandDrag({ index, card, faceDown });
      if (!dragging) pauseShine(true);
      dragging = true;
      shownFaceDown = faceDown;
      handGhostAt.current = { x: ev.clientX, y: ev.clientY };
      moveHandGhost(handGhost.current);
      const p = toWorld(ev);
      cursorRef.current = p;
      updateMyPresence({ cursor: p });
      const next = isOverHand(ev.clientX, ev.clientY) ? null : dropTargetAt(ev.clientX, ev.clientY, p, []);
      if (!sameDrop(next, drop)) {
        drop = next;
        setDropTarget(next);
      }
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setHandDrag(null);
      setDropTarget(null);
      pauseShine(false);
      // Released back over the hand (or cancelled): nothing happens.
      if (!dragging || ev.type === "pointercancel" || isOverHand(ev.clientX, ev.clientY)) return;
      if (drop?.kind === "backpack") saveToBackpack(dataFromCard(card), false);
      else if (drop?.kind === "pile") handToPile(index, drop.id);
      else if (drop?.kind === "pack") noteAlreadyInPack(handToPack(index, drop.id) ? 0 : 1);
      else {
        const played = playFromHand(index, toWorld(ev), ev.shiftKey || playFaceDown);
        // Face up foil and holo cards shine as they land, for everyone.
        const { layer } = played ?? {};
        if (played && layer?.finish && !layer.faceDown && playShine) {
          const box = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
          broadcast({ type: "cardPlayed", id: played.id, finish: layer.finish, box });
          showCardLanding(played.id, layer.finish, box);
        }
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  function onHandlePointerDown(e: React.PointerEvent, handle: Handle, frame: Frame) {
    if (e.button !== 0) return;
    e.stopPropagation();
    capture(e);
    const layers = snapshotSelection();
    history.pause();
    gesture.current = {
      mode: "resizing",
      handle,
      frame,
      layers,
      keepAspect: Object.values(layers).some((l) => KEEP_ASPECT_TYPES.includes(l.type)),
    };
  }

  /** The pointer's angle from a frame's center, in degrees clockwise from east. */
  function angleFrom(frame: Frame, p: Point) {
    return (Math.atan2(p.y - frame.cy, p.x - frame.cx) * 180) / Math.PI;
  }

  function onRotatePointerDown(e: React.PointerEvent, frame: Frame) {
    if (e.button !== 0) return;
    e.stopPropagation();
    capture(e);
    const layers = snapshotSelection();
    history.pause();
    gesture.current = { mode: "rotating", frame, startAngle: angleFrom(frame, toWorld(e)), layers };
    setTurningFrame(frame);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (tool === "eraser") moveEraser(e);
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g.mode === "pinching") {
      // Once one finger is lifted, the other does nothing until it's lifted too.
      if (touches.current.size >= 2) pinch(g);
      return;
    }

    const p = toWorld(e);
    cursorRef.current = p;
    updateMyPresence({ cursor: p });

    switch (g.mode) {
      case "panning":
        setCamera({
          ...g.startCamera,
          x: g.startCamera.x + e.clientX - g.startX,
          y: g.startCamera.y + e.clientY - g.startY,
        });
        break;
      case "pressing":
        if (g.touch) {
          if (Math.hypot(e.clientX - g.touch.x, e.clientY - g.touch.y) > TAP_SLOP) {
            clearTimeout(longPressTimer.current);
            gesture.current = { mode: "panning", startX: g.touch.x, startY: g.touch.y, startCamera: camera };
            setPanning(true);
          }
        } else if (Math.hypot(p.x - g.origin.x, p.y - g.origin.y) * camera.zoom > 4) {
          gesture.current = { mode: "marquee", origin: g.origin, additive: g.additive };
        }
        break;
      case "marquee": {
        const rect = rectFromPoints(g.origin, p);
        setMarquee(rect);
        selectInRect(rect, g.additive);
        break;
      }
      case "translating":
        if (g.locked) break;
        pauseShine(true);
        translateSelection(p.x - g.last.x, p.y - g.last.y);
        g.last = p;
        if (g.backpack || g.drops.cards || g.drops.piles) {
          let drop = dropTargetAt(e.clientX, e.clientY, p, currentSelection());
          // Only loose cards go into a hand; piles only merge into piles. Anything can go in the backpack.
          if (drop?.kind === "backpack" && !g.backpack) drop = null;
          else if (drop?.kind === "hand" && !g.drops.cards) drop = null;
          else if (dropLayerId(drop) && !g.drops.cards && !g.drops.piles) drop = null;
          if (!sameDrop(drop, g.drop)) {
            g.drop = drop;
            setDropTarget(drop);
          }
        }
        break;
      case "pilePress":
        if (Math.hypot(p.x - g.origin.x, p.y - g.origin.y) * camera.zoom > 4) {
          if (takeTopToBoard(g.pileId, p, g.shift || playFaceDown)) {
            gesture.current = {
              mode: "translating",
              start: p,
              last: p,
              backpack: false,
              drops: { cards: true, piles: false },
              drop: null,
            };
          } else {
            // Empty pile: drag the pile itself.
            updateMyPresence({ selection: [g.pileId] }, { addToHistory: true });
            translateSelection(p.x - g.origin.x, p.y - g.origin.y);
            gesture.current = {
              mode: "translating",
              start: g.origin,
              last: p,
              backpack: true,
              drops: { cards: false, piles: true },
              drop: null,
            };
          }
        }
        break;
      case "resizing": {
        // Handles work in the frame's own turned coordinates.
        const local = rotatePoint(p.x, p.y, g.frame.cx, g.frame.cy, -g.frame.rotation);
        const t = resizeTransform(frameBox(g.frame), g.handle, local, g.keepAspect || e.shiftKey);
        resizeSelection(g.layers, g.frame, t);
        break;
      }
      case "rotating": {
        let rotation = g.frame.rotation + angleFrom(g.frame, p) - g.startAngle;
        if (e.shiftKey) rotation = Math.round(rotation / ROTATE_SNAP) * ROTATE_SNAP;
        rotateSelection(g.layers, { x: g.frame.cx, y: g.frame.cy }, rotation - g.frame.rotation);
        setTurningFrame({ ...g.frame, rotation });
        break;
      }
      case "erasing":
        eraseAlong(g.last, p, ERASER_RADIUS / camera.zoom);
        g.last = p;
        break;
      case "inserting":
        updateLayer(g.id, insertGeometry(g.tool, g.origin, p, e.shiftKey));
        break;
      case "drawing": {
        const last = g.points[g.points.length - 1];
        if (Math.hypot(p.x - last[0], p.y - last[1]) * camera.zoom < 1.5) break;
        g.points.push([p.x, p.y]);
        updateMyPresence({ pencilDraft: [...g.points] });
        break;
      }
    }
  }

  /** Zooms and pans so the board point that was between the two fingers stays between them. */
  function pinch(g: Extract<Gesture, { mode: "pinching" }>) {
    const [a, b] = [...touches.current.values()];
    const rect = svgRef.current!.getBoundingClientRect();
    const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
    const start = g.startCamera;
    const zoom = clamp((start.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / g.startDistance, MIN_ZOOM, MAX_ZOOM);
    const k = zoom / start.zoom;
    setCamera({ ...start, zoom, x: mid.x - (g.startMid.x - start.x) * k, y: mid.y - (g.startMid.y - start.y) * k });
  }

  function onPointerUp(e: React.PointerEvent) {
    clearTimeout(longPressTimer.current);
    touches.current.delete(e.pointerId);
    const g = gesture.current;
    if (g.mode === "pinching") {
      if (touches.current.size === 0) gesture.current = { mode: "idle" };
      return;
    }
    gesture.current = { mode: "idle" };
    pauseShine(false);
    // A cancelled touch (the browser took it over) isn't a tap.
    const lifted = e.type === "pointerup";

    switch (g.mode) {
      case "panning":
        setPanning(false);
        break;
      case "pressing":
        // A tap on empty board. The mouse already cleared the selection when pressed.
        if (g.touch && lifted && !multiSelect) setSelection([]);
        break;
      case "marquee":
        setMarquee(null);
        break;
      case "translating":
        if (g.drop?.kind === "backpack") {
          // Saving keeps the originals on the board, back where they were.
          translateSelection(g.start.x - g.last.x, g.start.y - g.last.y);
          saveSelectionToBackpack(false);
          setDropTarget(null);
        } else if (g.drop) {
          noteAlreadyInPack(moveSelectionTo(g.drop));
          setDropTarget(null);
        } else if (g.deselectOnTap && lifted) {
          const { id, origin } = g.deselectOnTap;
          const p = toWorld(e);
          if (Math.hypot(p.x - origin.x, p.y - origin.y) * camera.zoom < TAP_SLOP) {
            updateMyPresence({ selection: clickSelection(id, true) }, { addToHistory: true });
          }
        }
        history.resume();
        break;
      case "resizing":
      case "erasing":
        history.resume();
        break;
      case "rotating":
        setTurningFrame(null);
        history.resume();
        break;
      case "pilePress": {
        // A click without dragging selects the pile, which shows its actions.
        updateMyPresence({ selection: clickSelection(g.pileId, g.shift || multiSelect, true) }, { addToHistory: true });
        history.resume();
        break;
      }
      case "inserting":
        finishInsert(g.id, g.origin, 4 / camera.zoom);
        history.resume();
        setTool("select");
        break;
      case "drawing": {
        updateMyPresence({ pencilDraft: null });
        const points = g.points.length === 1 ? [g.points[0], g.points[0]] : g.points;
        insertLayer(
          nanoid(),
          { type: "path", ...normalizePoints(points), stroke: style.color, strokeWidth: style.strokeWidth },
          false,
        );
        break;
      }
    }
  }

  /** Opens a text box for editing. All the keystrokes are one undo step. */
  function editText(id: string) {
    if (editingId === id) return;
    history.pause();
    setEditingId(id);
  }

  function onLayerDoubleClick(id: string) {
    if (tool === "select" && !anyLocked([id])) editText(id);
  }

  /** Enter with one text box selected edits it. Returns whether it did. */
  function editSelectedText() {
    if (editingId || selection.length !== 1 || selectedTypes[0] !== "text" || selectionLocked) return false;
    editText(selection[0]);
    return true;
  }

  function onTextChange(id: string, text: string, height: number) {
    updateText(id, { text, height });
  }

  function onTextEditEnd(id: string, height: number | null) {
    // Fit the box to the text as it's shown, with headings, lists and so on, rather than as typed.
    if (height !== null && height > 0) updateText(id, { height: Math.ceil(height) });
    finishText(id);
    history.resume();
    setEditingId(null);
  }

  function onTextToggleTask(id: string, offset: number) {
    if (tool === "select" && !editingId && !anyLocked([id])) toggleTextTask(id, offset);
  }

  // LayerView is memoized, so give it stable callbacks that call the latest handlers.
  const handlers = {
    onLayerPointerDown,
    onPileBodyPointerDown,
    onPileRename: renameLayer,
    onCounterStep,
    onCounterEdit: editCounter,
    onCardRotate: (id: string) => {
      if (tool === "select" && !anyLocked([id])) rotateCards([id]);
    },
    onPieceDoubleClick,
    onLayerDoubleClick,
    onTextChange,
    onTextEditEnd,
    onTextToggleTask,
  };
  const handlersRef = useRef(handlers);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
  });
  const stableHandlers = useMemo(
    () => ({
      onLayerPointerDown: (e: React.PointerEvent, id: string) => handlersRef.current.onLayerPointerDown(e, id),
      onPileBodyPointerDown: (e: React.PointerEvent, id: string) => handlersRef.current.onPileBodyPointerDown(e, id),
      onPileRename: (id: string) => handlersRef.current.onPileRename(id),
      onCounterStep: (e: React.PointerEvent, id: string, delta: number) =>
        handlersRef.current.onCounterStep(e, id, delta),
      onCounterEdit: (id: string) => handlersRef.current.onCounterEdit(id),
      onCardRotate: (id: string) => handlersRef.current.onCardRotate(id),
      onPieceDoubleClick: (id: string) => handlersRef.current.onPieceDoubleClick(id),
      onLayerDoubleClick: (id: string) => handlersRef.current.onLayerDoubleClick(id),
      onTextChange: (id: string, text: string, height: number) => handlersRef.current.onTextChange(id, text, height),
      onTextEditEnd: (id: string, height: number | null) => handlersRef.current.onTextEditEnd(id, height),
      onTextToggleTask: (id: string, offset: number) => handlersRef.current.onTextToggleTask(id, offset),
    }),
    [],
  );

  // ---- Wheel, keyboard and paste ----------------------------------------

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const scale = e.deltaMode === 1 ? 16 : 1; // Some browsers scroll in lines.
      const dx = e.deltaX * scale;
      const dy = e.deltaY * scale;
      if (e.ctrlKey || e.metaKey) {
        if (dy === 0) return;
        // Each scroll step moves the zoom by one percentage point, landing on whole percentages.
        const rect = svg!.getBoundingClientRect();
        zoomTo(e.clientX - rect.left, e.clientY - rect.top, (zoom) => Math.round(zoom * 100 - Math.sign(dy)) / 100);
      } else if (e.shiftKey) {
        setCamera((c) => ({ ...c, x: c.x - dy }));
      } else {
        setCamera((c) => ({ ...c, x: c.x - dx, y: c.y - dy }));
      }
    }
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    // A finger can be lifted where the board doesn't hear it, e.g. when the layer it pressed was removed.
    function forgetTouch(e: PointerEvent) {
      touches.current.delete(e.pointerId);
      if (touches.current.size === 0 && gesture.current.mode === "pinching") gesture.current = { mode: "idle" };
    }
    // Safari zooms the whole page on a pinch unless its own gesture events are cancelled.
    function preventPageZoom(e: Event) {
      e.preventDefault();
    }
    window.addEventListener("pointerup", forgetTouch);
    window.addEventListener("pointercancel", forgetTouch);
    document.addEventListener("gesturestart", preventPageZoom);
    return () => {
      window.removeEventListener("pointerup", forgetTouch);
      window.removeEventListener("pointercancel", forgetTouch);
      document.removeEventListener("gesturestart", preventPageZoom);
    };
  }, []);

  const keyHandlersRef = useRef({
    selection,
    deleteSelection,
    flipAtCursor,
    selectAll,
    duplicateSelection,
    groupSelection,
    ungroupSelection,
    history,
    setSelection,
    addImages,
    viewportCenter,
    notes,
    editSelectedText,
    selectionLocked,
  });
  useLayoutEffect(() => {
    keyHandlersRef.current = {
    selection,
    deleteSelection,
    flipAtCursor,
    selectAll,
    duplicateSelection,
    groupSelection,
    ungroupSelection,
    history,
    setSelection,
    addImages,
    viewportCenter,
    notes,
    editSelectedText,
    selectionLocked,
  };
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      const h = keyHandlersRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.code === "Space") {
        e.preventDefault();
        setSpaceHeld(true);
      } else if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) h.history.redo();
        else h.history.undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        h.history.redo();
      } else if (mod && key === "a") {
        e.preventDefault();
        h.selectAll();
      } else if (mod && key === "d") {
        e.preventDefault();
        if (!h.selectionLocked) h.duplicateSelection();
      } else if (mod && key === "g") {
        e.preventDefault();
        if (h.selectionLocked) return;
        if (e.shiftKey) h.ungroupSelection();
        else h.groupSelection();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (h.selection.length > 0) {
          e.preventDefault();
          h.deleteSelection();
        }
      } else if (e.key === "Enter" && !mod && !e.altKey && h.editSelectedText()) {
        // Don't let the Enter go on to type a new line in the box it just opened.
        e.preventDefault();
      } else if (e.key === "Escape") {
        h.setSelection([]);
        setTool("select");
      } else if (!mod && !e.altKey && key === "f" && !h.notes) {
        h.flipAtCursor();
      } else if (!mod && !e.altKey && TOOL_SHORTCUTS[key]) {
        setTool(TOOL_SHORTCUTS[key]);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") setSpaceHeld(false);
    }
    function onBlur() {
      setSpaceHeld(false);
    }
    function onPaste(e: ClipboardEvent) {
      if (isTypingTarget(e.target)) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/") || isPdf(f));
      if (files.length === 0) return;
      e.preventDefault();
      const h = keyHandlersRef.current;
      h.addImages(files, h.viewportCenter());
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  // ---- Render -----------------------------------------------------------

  let controls: StyleControls;
  if (selectedTypes.length > 0) {
    controls = {
      color: selectedTypes.some((t) => COLORED_TYPES.includes(t) || STROKED_TYPES.includes(t)),
      fill: selectedTypes.some((t) => t === "rectangle" || t === "ellipse"),
      strokeWidth: selectedTypes.some((t) => STROKED_TYPES.includes(t)),
      fontSize: selectedTypes.includes("text"),
    };
  } else {
    controls = {
      color: ["pen", "text", "rectangle", "ellipse", "line", "arrow"].includes(tool),
      fill: tool === "rectangle" || tool === "ellipse",
      strokeWidth: ["pen", "rectangle", "ellipse", "line", "arrow"].includes(tool),
      fontSize: tool === "text",
    };
  }
  const shownStyle = { ...style, ...selectedStyle };

  const contextActions: ContextAction[] = [];
  const onePile = selection.length === 1 && selectedTypes[0] === "pile" ? selection[0] : null;
  if (onePile) {
    contextActions.push(
      { label: "Draw", icon: "draw", title: "Draw the top card into your hand", onClick: () => draw(onePile, 1) },
      { label: "Draw…", icon: "draw", title: "Draw several cards into your hand", onClick: () => drawSeveral(onePile) },
      {
        label: "Take top",
        icon: "take",
        title: "Put the top card on the board (or drag it off the pile)",
        onClick: () => {
          if (!takeTopToBoard(onePile, null, false)) setNotice("That pile is empty.");
        },
      },
      { label: "Shuffle", icon: "shuffle", onClick: () => shufflePile(onePile) },
      {
        label: "Insert…",
        icon: "to_hand",
        title: "Put a card from your hand into the pile at any position: top, bottom, random or a number of cards down",
        onClick: () => setBrowsePile({ id: onePile, insert: true }),
      },
      { label: "Clear", icon: "trash", title: "Remove every card from the pile (Undo brings them back)", onClick: () => confirmClearPile(onePile) },
      { label: "Flip", icon: "flip", title: "Flip the pile (F)", onClick: () => flipLayers([onePile]) },
      { label: "Look through", icon: "eye", onClick: () => setBrowsePile({ id: onePile, insert: false }) },
      { label: "Rename", icon: "rename", onClick: () => renameLayer(onePile) },
    );
  }
  const oneCounter = selection.length === 1 && selectedTypes[0] === "counter" ? selection[0] : null;
  if (oneCounter) {
    contextActions.push(
      {
        label: "Change…",
        icon: "counter",
        title: "Add, subtract or set a value (or double-click the counter)",
        onClick: () => editCounter(oneCounter),
      },
      { label: "Rename", icon: "rename", onClick: () => renameLayer(oneCounter) },
    );
  }
  if (selectedTypes.includes("die")) {
    const several = selectedTypes.filter((t) => t === "die").length > 1;
    contextActions.push({
      label: several ? "Roll all" : "Roll",
      icon: "die",
      title: several ? "Roll the selected dice and add them up" : "Roll (or double-click the die)",
      onClick: () => roll(selection),
    });
  }
  if (pieceSettings && pieceSettings.sides > 0) {
    contextActions.push({
      label: `d${pieceSettings.sides}`,
      icon: "die",
      title: "Change the number of sides (d4, d6, d8, d10, d12, d20)",
      onClick: () => nextDieSides(selection[0]),
    });
  }
  if (selectedTypes.includes("coin")) {
    contextActions.push({ label: "Toss", icon: "coin", title: "Toss (F, or double-click the coin)", onClick: () => tossCoins(selection) });
  }
  if (selection.length === 1 && selectedTypes[0] === "chip") {
    contextActions.push({ label: "Label…", icon: "rename", title: "Change the label (or double-click the chip)", onClick: () => editChipLabel(selection[0]) });
  }
  if (pieceSettings && pieceSettings.seconds > 0) {
    const timerId = selection[0];
    contextActions.push(
      pieceSettings.running
        ? { label: "Reset", icon: "rotate", title: "Stop and reset (or double-click the timer)", onClick: () => toggleTimer(timerId) }
        : { label: "Start", icon: "play", title: "Start (or double-click the timer)", onClick: () => toggleTimer(timerId) },
      {
        label: formatLength(pieceSettings.seconds),
        icon: "timer",
        title: "Change the length (30 s, 1 min, 2 min, 5 min). Resets the timer.",
        onClick: () => nextTimerLength(timerId),
      },
    );
  }
  const packCount = selectedTypes.filter((t) => t === "pack").length;
  if (packCount > 0) {
    contextActions.push({
      label: packCount > 1 ? "Open all" : "Open",
      icon: "pack",
      title: "Open (or double-click the pack). The cards come out face down; flip them with F.",
      onClick: () => openPacks(selection),
    });
  }
  if (selection.length === 1 && selectedTypes[0] === "pack") {
    const packId = selection[0];
    contextActions.push(
      { label: "Edit", icon: "sliders", title: "Name, cover, cards per pack and each card's chance", onClick: () => setEditPackId(packId) },
      { label: "Make copies…", icon: "duplicate", title: "Print more of this pack, with the same cards", onClick: () => makePackCopies(packId) },
    );
  }
  if (selectedTypes.includes("image") && notes) {
    contextActions.push({ label: "Rotate", icon: "rotate", title: "Turn 90° right (or double-click it)", onClick: () => rotateCards(selection) });
  } else if (selectedTypes.includes("image")) {
    contextActions.push(
      { label: "Add to hand", icon: "to_hand", onClick: () => moveSelectionTo({ kind: "hand" }) },
      { label: "Make pile", icon: "pile", onClick: makePile },
      { label: "Flip", icon: "flip", title: "Flip (F)", onClick: () => flipLayers(selection) },
      { label: "Rotate", icon: "rotate", title: "Turn 90° right (double-click a card)", onClick: () => rotateCards(selection) },
    );
    if (selectedMadeUrl && !selectionLocked) {
      const url = selectedMadeUrl;
      contextActions.push({
        label: "Edit card",
        icon: "create_card",
        title: "Change this card in the card maker. Every copy of it on the board changes too.",
        onClick: () => openCardEditor(url),
      });
    }
  }
  if (selectedFinish && !notes) {
    contextActions.push({
      label: selectedFinish === "plain" ? "Plain" : FINISH_NAMES[selectedFinish],
      icon: "sparkle",
      title: "Change the finish: plain, foil or holo. Foil and holo cards shine.",
      onClick: () => cycleFinish(selection),
    });
  }
  if (selection.length > 0 && !notes) {
    contextActions.push({
      label: "Save to backpack",
      icon: "backpack",
      title: "Save a copy to your backpack, to bring to any board (or drag it onto the open backpack)",
      onClick: () => saveSelectionToBackpack(true),
    });
  }
  if (selection.length === 1 && selectedTypes[0] === "text") {
    contextActions.push({ label: "Edit text", icon: "text", title: "Edit the text (Enter, or double-click it)", onClick: () => editText(selection[0]) });
  }
  if (selection.length === 1 && selectedTypes[0] === "image" && !notes) {
    contextActions.push({ label: "Cut into cards", icon: "scissors", onClick: () => setCutTargetId(selection[0]) });
  }

  let cursor = "default";
  if (panning) cursor = "grabbing";
  else if (spaceHeld || tool === "hand") cursor = "grab";
  else if (tool === "text") cursor = "text";
  // The eraser's ring stands in for the pointer.
  else if (tool === "eraser") cursor = "none";
  else if (tool !== "select") cursor = "crosshair";
  // Cards, piles and counters show their own grab and click pointers, but only the select tool uses them.
  const toolCursor = cursor !== "default";

  const gridSize = 24 * camera.zoom;

  const toolbar = (
    <Toolbar
      compact={compact}
      row={narrow}
      notes={notes}
      tool={tool}
      onToolChange={changeTool}
      onUploadClick={() => fileInputRef.current?.click()}
      onSheetUploadClick={() => sheetInputRef.current?.click()}
      onCreateCardClick={() => setCardMakerOpen(true)}
      onLoadClick={() => loadInputRef.current?.click()}
      onNewPileClick={() => createPile(viewportCenter())}
      onNewPackClick={() => addPack(viewportCenter())}
      onNewCounterClick={() => addCounter(viewportCenter())}
      onAddPiece={addPiece}
      backpackOpen={backpackOpen}
      onBackpackClick={toggleBackpack}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={history.undo}
      onRedo={history.redo}
    />
  );

  const handTray = notes ? null : (
    <HandTray
      trayRef={handTrayRef}
      compact={compact}
      docked={narrow}
      highlighted={dropTarget?.kind === "hand"}
      draggingIndex={handDrag?.index ?? null}
      onCardPointerDown={onHandCardPointerDown}
      flipped={camera.flipped}
      onFlippedChange={changeSeat}
      faceDown={playFaceDown}
      onFaceDownChange={setPlayFaceDown}
      shine={playShine}
      onShineChange={changePlayShine}
    />
  );

  return (
    <div
      ref={rootRef}
      className="relative h-dvh w-full touch-none select-none overflow-hidden bg-[#f7f7f8] [-webkit-touch-callout:none]"
      style={{
        backgroundImage: "radial-gradient(#d4d4d8 1px, transparent 1px)",
        backgroundSize: `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${camera.x}px ${camera.y}px`,
      }}
      // A long press on a phone opens the browser's menu otherwise.
      onContextMenu={(e) => {
        if (!isTypingTarget(e.target)) e.preventDefault();
      }}
    >
      <svg
        ref={svgRef}
        className={`absolute inset-0 h-full w-full ${toolCursor ? "board-tool-cursor" : ""}`}
        style={{ cursor }}
        onPointerDownCapture={onCanvasPointerDownCapture}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          updateMyPresence({ cursor: null });
          moveEraser(null);
        }}
        onDragOver={(e) => {
          // A backpack item dragged from the panel is placed where it's dropped.
          if (e.dataTransfer.types.includes(BACKPACK_MIME)) {
            if (notes) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            return;
          }
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          // Image files dropped on a pack become its cards.
          const packId = notes ? null : layerAt(toWorld(e), ["pack"], []);
          const next: DropTarget | null = packId ? { kind: "pack", id: packId } : null;
          setDropTarget((current) => (sameDrop(current, next) ? current : next));
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropTarget(null);
          const p = toWorld(e);
          const itemId = e.dataTransfer.getData(BACKPACK_MIME);
          if (itemId) {
            if (!notes) placeBackpackItem(itemId, p);
            return;
          }
          const packId = notes ? null : layerAt(p, ["pack"], []);
          if (packId) addFilesToPack(packId, e.dataTransfer.files);
          else addImages(e.dataTransfer.files, p);
        }}
      >
        <CardBackDefs />
        <g transform={`translate(${camera.x} ${camera.y})${camera.flipped ? " rotate(180)" : ""} scale(${camera.zoom})`}>
          {layerIds.map((id) => (
            <LayerView
              key={id}
              id={id}
              zoom={camera.zoom}
              flipped={camera.flipped}
              isEditing={editingId === id}
              isDropTarget={dropLayerId(dropTarget) === id}
              pop={pops.get(id)}
              landing={landings.has(id)}
              {...stableHandlers}
            />
          ))}
          {[...landings.values()].map(({ key, finish, box }) => (
            // Upright, like the card, when the board is turned for Player 2.
            <g key={key} transform={camera.flipped ? `rotate(180 ${box.x + box.width / 2} ${box.y + box.height / 2})` : undefined}>
              <CardFlourish id={key} finish={finish} {...box} />
            </g>
          ))}
          {pendingCards.map((p) => (
            <PendingCard
              key={p.key}
              box={p.box}
              preview={p.preview}
              failed={p.failed}
              zoom={camera.zoom}
              flipped={camera.flipped}
              onRetry={p.blob ? () => retryMadeCard(p.key) : undefined}
              onRemove={() => dropMadeCard(p.key)}
            />
          ))}
          {rips.map(({ key, pack }) => {
            // Turned like the pack was, and upright for Player 2.
            const turn = (pack.rotation ?? 0) + (camera.flipped ? 180 : 0);
            const upright = { ...pack, ...uprightBox(pack) };
            return turn % 360 ? (
              <g key={key} transform={`rotate(${turn} ${pack.x + pack.width / 2} ${pack.y + pack.height / 2})`}>
                <PackRip pack={upright} />
              </g>
            ) : (
              <PackRip key={key} pack={upright} />
            );
          })}
          <OthersSelections zoom={camera.zoom} />
          {selection.length > 0 && !editingId && (
            <LiveSelectionBox
              selection={selection}
              turningFrame={turningFrame}
              zoom={camera.zoom}
              flipped={camera.flipped}
              showHandles={tool === "select"}
              locked={selectionLocked}
              onHandlePointerDown={onHandlePointerDown}
              onRotatePointerDown={onRotatePointerDown}
            />
          )}
          {marquee && (
            <rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.width}
              height={marquee.height}
              fill="rgb(79 70 229 / 0.08)"
              stroke="#4f46e5"
              strokeWidth={1 / camera.zoom}
              pointerEvents="none"
            />
          )}
          <OthersDrafts />
          {myDraft && <DraftPath points={myDraft} color={style.color} width={style.strokeWidth} />}
          <Cursors zoom={camera.zoom} flipped={camera.flipped} />
        </g>
        {tool === "eraser" && (
          // In screen pixels, outside the camera, so it's the same size at any zoom. A dark ring inside
          // a light one shows on any background.
          <g ref={eraserRef} visibility="hidden" pointerEvents="none">
            <circle r={ERASER_RADIUS} fill="rgb(255 255 255 / 0.45)" stroke="white" strokeWidth={3.5} />
            <circle r={ERASER_RADIUS} fill="none" stroke="#18181b" strokeWidth={1.5} />
          </g>
        )}
      </svg>

      <BoardHeader name={board.name} compact={compact} onShare={() => setShareOpen(true)} />

      {!narrow && toolbar}

      <StyleBar
        narrow={narrow}
        style={shownStyle}
        controls={controls}
        onChange={applyStyle}
        multiSelect={coarse ? { on: multiSelect, onToggle: () => setMultiSelect((on) => !on) } : undefined}
        selectionActions={
          selection.length > 0
            ? {
                onBringToFront: bringToFront,
                onSendToBack: sendToBack,
                onDuplicate: duplicateSelection,
                onDelete: deleteSelection,
                onLock: () => setSelectionLocked(true),
                onGroup: canGroup ? groupSelection : undefined,
                onUngroup: canUngroup ? ungroupSelection : undefined,
              }
            : undefined
        }
        contextActions={contextActions}
        onUnlock={selectionLocked ? () => setSelectionLocked(false) : undefined}
      />

      {/* Phones zoom with two fingers instead. */}
      <div
        className={`absolute bottom-3 right-3 flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 shadow-md ${compact ? "hidden" : ""}`}
      >
        <button
          type="button"
          title="Zoom out"
          onClick={() => zoomFromCenter(1 / 1.2)}
          className="grid size-8 place-items-center rounded-lg text-zinc-700 hover:bg-zinc-100"
        >
          <Icon name="minus" className="size-4" />
        </button>
        <button
          type="button"
          title="Reset zoom · Scroll to pan, Ctrl + scroll to zoom, Space + drag to move, F to flip a card"
          onClick={() => zoomFromCenter(1 / camera.zoom)}
          className="h-8 w-14 rounded-lg text-xs font-semibold tabular-nums text-zinc-700 hover:bg-zinc-100"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          title="Zoom in"
          onClick={() => zoomFromCenter(1.2)}
          className="grid size-8 place-items-center rounded-lg text-zinc-700 hover:bg-zinc-100"
        >
          <Icon name="plus" className="size-4" />
        </button>
      </div>

      {narrow ? (
        // Phones held upright: your hand sits on the toolbar at the bottom.
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
          {handTray}
          {toolbar}
        </div>
      ) : (
        handTray
      )}

      {backpackOpen && !notes && (
        <BackpackPanel
          panelRef={backpackRef}
          backpack={backpack}
          narrow={narrow}
          highlighted={dropTarget?.kind === "backpack"}
          hasSelection={selection.length > 0}
          placingId={placingId}
          onPlace={(id) => placeBackpackItem(id)}
          onSaveSelection={() => saveSelectionToBackpack(true)}
          onReplace={replaceBackpackItem}
          onNotice={setNotice}
          onClose={() => setBackpackOpen(false)}
        />
      )}

      {handDrag && (
        <div
          className="pointer-events-none fixed z-40 opacity-90 drop-shadow-xl will-change-transform"
          ref={moveHandGhost}
          style={{
            left: -(handDrag.card.width * camera.zoom) / 2,
            top: -(handDrag.card.height * camera.zoom) / 2,
          }}
        >
          <CardImage
            card={handDrag.card}
            width={Math.round(handDrag.card.width * camera.zoom)}
            height={Math.round(handDrag.card.height * camera.zoom)}
            faceDown={handDrag.faceDown}
          />
        </div>
      )}

      {(uploads > 0 || readingPdfs > 0 || notice) && (
        <div
          className={`absolute left-1/2 z-10 max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg ${narrow ? "top-28" : "top-16"}`}
        >
          {uploads > 0
            ? `Uploading ${uploads} image${uploads > 1 ? "s" : ""}…`
            : readingPdfs > 0
              ? `Reading PDF${readingPdfs > 1 ? "s" : ""}…`
              : notice}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={`image/png,image/jpeg,image/gif,image/webp,image/svg+xml,${PDF_TYPE},.pdf`}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) addImages(Array.from(e.target.files), viewportCenter());
          e.target.value = "";
        }}
      />

      <input
        ref={sheetInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const id = await addImage(file, viewportCenter(), MAX_SHEET_SIDE);
          if (id) setCutTargetId(id);
        }}
      />

      <input
        ref={loadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) setLoadFiles(Array.from(e.target.files));
          e.target.value = "";
        }}
      />

      {shareOpen && <ShareDialog board={board} onClose={() => setShareOpen(false)} />}

      {browsePile && (
        <PileBrowser
          pileId={browsePile.id}
          startWithInsert={browsePile.insert}
          onClose={() => setBrowsePile(null)}
          onTake={(index, to) => takeFromPile(browsePile.id, index, to)}
          onInsert={(handIndex, position) => handToPileAt(handIndex, browsePile.id, position)}
        />
      )}

      {editPackId && <PackEditor packId={editPackId} onClose={() => setEditPackId(null)} uploadImage={uploadImage} />}

      {loadFiles && (
        <LoadDialog
          files={loadFiles}
          onClose={() => setLoadFiles(null)}
          onLoad={(options) => {
            loadPile(options, viewportCenter());
            setLoadFiles(null);
          }}
        />
      )}

      {(cardMakerOpen || editCard) && !notes && (
        <CardMakerDialog
          key={editCard?.url ?? "new"}
          boardId={board.id}
          editing={editCard ?? undefined}
          onClose={() => {
            setCardMakerOpen(false);
            setEditCard(null);
          }}
          onCreate={addMadeCards}
          onSaveEdit={saveEditedCard}
        />
      )}

      {cutTargetId && (
        <CutDialog
          layerId={cutTargetId}
          onClose={() => setCutTargetId(null)}
          onCut={(options) => {
            cutImage(cutTargetId, options);
            setCutTargetId(null);
          }}
        />
      )}
    </div>
  );
}
