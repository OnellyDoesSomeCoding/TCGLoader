"use client";

import { useMutation, useStorage } from "@liveblocks/react/suspense";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import { ColorStops, Field, Section, Segmented, hex6, inputClass, smallButton } from "./controls";
import {
  CARD_PX,
  CARD_TYPES,
  LAYOUTS,
  MAX_ELEMENTS,
  fileNameFor,
  frameColors,
  kitOrDefault,
  layoutDefaults,
  newDesign,
  typeFields,
  typeLayout,
  upgradeDesign,
  type CardDesign,
  type CardKit,
  type ArtCrop,
  type CardType,
  type Layout,
  type CardStyle,
  type MadeCardRecord,
  type TextStyle,
} from "./design";
import { MAX_IMPORT_BYTES, cardsToJson, looseKey, parseCards } from "./cardJson";
import { clearDraft, loadDraft, saveDraft, type DraftItem } from "./draft";
import { NAME_FONTS, loadFonts } from "./fonts";
import { KeywordPicker } from "./KeywordPicker";
import { KitEditor } from "./KitEditor";
import { artRect, drawCard, loadImage, loadedImage, renderCardBlob, type ArtImage } from "./render";

/**
 * A finished card image, ready to upload and place, with how it was made so it can be edited later.
 * `art`: the picture to upload with it, or its URL when it's already uploaded (an edited card's).
 */
export type MadeCard = { blob: Blob; name: string; design: CardDesign; art: Blob | string | null };

/** A card from the card maker, already on the board, opened to edit. `url` is its image. */
export type EditingCard = { url: string; record: MadeCardRecord };

type Art = ArtImage & { blob: Blob; image: HTMLImageElement };

// Pictures are kept at most this big: plenty for a 877 × 1240 card zoomed in 2×, and quick to draw.
const MAX_ART_SIDE = 2400;
const MAX_ART_BYTES = 30 * 1024 * 1024;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 6;

const TEXT_STYLES: { id: TextStyle; name: string }[] = [
  { id: "dark", name: "Dark" },
  { id: "dark-outline", name: "Dark, white outline" },
  { id: "light-outline", name: "White, black outline" },
];

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } finally {
    // The decoded image stays usable for drawing after its URL is let go.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** A picture file, shrunk to MAX_ART_SIDE if it's bigger. */
async function artFromFile(file: Blob): Promise<Art> {
  let image = await decode(file);
  let blob = file;
  const big = Math.max(image.naturalWidth, image.naturalHeight);
  if (big > MAX_ART_SIDE) {
    const scale = MAX_ART_SIDE / big;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    blob = (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.93))) ?? file;
    image = await decode(blob);
  }
  return { blob, image, width: image.naturalWidth, height: image.naturalHeight };
}

/** A picture already shrunk by artFromFile (from a draft or a batch), ready to draw. */
async function decodeArt(blob: Blob): Promise<Art> {
  const image = await decode(blob);
  return { blob, image, width: image.naturalWidth, height: image.naturalHeight };
}

function blankItem(kit: CardKit, type?: CardType): DraftItem {
  return { design: newDesign(kit, type), art: null, picture: "", created: false };
}

/** Whether a card has anything worth asking about before it's replaced. */
function hasWork(item: DraftItem) {
  return !!(item.art || item.design.name.trim() || item.design.rules.trim());
}

/** "Snapjaw Turtle.PNG" → "snapjawturtle", for matching pictures to cards. */
function pictureKey(fileName: string) {
  return looseKey(fileName.replace(/\.[a-z0-9]{2,5}$/i, ""));
}

function downloadText(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function failureText(err: unknown) {
  return err instanceof DOMException && err.name === "SecurityError"
    ? "An icon from another website kept the card from being saved. Upload that icon again in Edit kit."
    : `Couldn't make the card: ${(err as Error).message}`;
}

// A message over the form: what an import did, or why it didn't.
type Report = { tone: "error" | "warning" | "info"; title: string; lines: string[] };

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Keeps the picture covering its window: it can't be dragged so far that the background shows.
 * Zoomed out smaller than the window, it stays inside the window instead.
 */
function clampCrop(crop: ArtCrop, art: { width: number; height: number }, layout: Layout): ArtCrop {
  const rect = artRect(layout);
  const zoom = clamp(crop.zoom, MIN_ZOOM, MAX_ZOOM);
  const scale = Math.max(rect.w / art.width, rect.h / art.height) * zoom;
  const side = (c: number, view: number, size: number) => {
    const half = view / 2 / (size * scale);
    return clamp(c, Math.min(half, 1 - half), Math.max(half, 1 - half));
  };
  return { zoom, cx: side(crop.cx, rect.w, art.width), cy: side(crop.cy, rect.h, art.height) };
}

function allIconUrls(kit: CardKit) {
  return [...kit.elements.map((e) => e.icon), ...Object.values(kit.icons)];
}

type DialogProps = {
  boardId: string;
  onClose: () => void;
  // Uploads and places the cards. Resolves which ones were placed (a failed upload says why).
  onCreate: (cards: MadeCard[]) => Promise<boolean[]>;
  // Set to edit a card already on the board instead of making new ones. Drafts are left alone.
  editing?: EditingCard;
  // Uploads the edited card and puts it in place of every copy of `url`. Resolves whether it did.
  onSaveEdit?: (url: string, card: MadeCard) => Promise<boolean>;
};

/** The card maker for a board: its kit lives in the board's storage, shared with everyone on it. */
export default function CardMakerDialog(props: DialogProps) {
  const storedKit = useStorage((root) => root.cardKit ?? null);
  const kit = useMemo(() => kitOrDefault(storedKit as CardKit | null), [storedKit]);
  const saveKit = useMutation(({ storage }, next: CardKit) => storage.set("cardKit", next), []);
  return <CardMaker {...props} kit={kit} customized={storedKit !== null} onSaveKit={saveKit} />;
}

export function CardMaker({
  boardId,
  onClose,
  onCreate,
  editing,
  onSaveEdit,
  kit,
  customized,
  onSaveKit,
}: DialogProps & { kit: CardKit; customized: boolean; onSaveKit: (kit: CardKit) => void }) {
  const [tab, setTab] = useState<"card" | "kit">("card");
  // The cards being made: one, or a batch from an import. The editor shows items[index].
  const [items, setItems] = useState<DraftItem[]>(() => [
    editing
      ? { design: upgradeDesign(editing.record.design) ?? newDesign(kit), art: null, picture: "", created: false }
      : blankItem(kit),
  ]);
  // Editing: the card as it was opened (once its picture has loaded), to tell whether anything changed.
  const [openedDesign] = useState(() => items[0].design);
  const [original, setOriginal] = useState<{ design: CardDesign; art: Blob | null } | null>(() =>
    editing && !editing.record.art ? { design: openedDesign, art: null } : null,
  );
  // Editing: the card's uploaded picture, so saving without changing it doesn't upload it again.
  const editArt = useRef<{ blob: Blob; url: string } | null>(null);
  const [index, setIndex] = useState(0);
  // The current card's picture, decoded for drawing.
  const [decoded, setDecoded] = useState<Art | null>(null);
  // An edited card with a picture is ready once the picture has loaded.
  const [ready, setReady] = useState(() => !!editing && !editing.record.art);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(() => (editing?.record.art ? "Loading the card's picture…" : null));
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  // Bumped when an icon or font finishes loading, to redraw the preview.
  const [loads, setLoads] = useState(0);

  const previewRef = useRef<HTMLCanvasElement>(null);
  const rulesRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const picturesRef = useRef<HTMLInputElement>(null);

  const item = items[Math.min(index, items.length - 1)];
  const design = item.design;
  const art = decoded && decoded.blob === item.art ? decoded : null;
  const batch = items.length > 1;
  const v = design.style;
  const fields = typeFields(design.type);

  // Editing: fetches the card's picture. Otherwise picks up the draft from last time.
  const editUrl = editing?.record.art ?? null;
  const editing_ = !!editing;
  useEffect(() => {
    let cancelled = false;
    if (editing_) {
      // A card without a picture is ready from the start.
      if (!editUrl) return;
      const done = (art: Blob | null) => {
        if (cancelled) return;
        setItems((list) => list.map((it, i) => (i === 0 ? { ...it, art } : it)));
        setOriginal({ design: openedDesign, art });
        setProgress(null);
        setReady(true);
      };
      fetch(editUrl)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then(
          (blob) => {
            editArt.current = { blob, url: editUrl };
            done(blob);
          },
          () => {
            setError("Couldn't load the card's picture. Upload it again before saving, or save without one.");
            done(null);
          },
        );
      return () => {
        cancelled = true;
      };
    }
    loadDraft(boardId).then((draft) => {
      if (cancelled) return;
      if (draft) {
        setItems(draft.items);
        setIndex(draft.index);
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [boardId, editing_, editUrl, openedDesign]);

  // Keeps the draft, a moment after the last change. An edited card isn't a draft.
  useEffect(() => {
    if (!ready || editing_) return;
    const t = setTimeout(() => {
      saveDraft(boardId, { items, index });
    }, 400);
    return () => clearTimeout(t);
  }, [boardId, items, index, ready, editing_]);

  // Decodes the current card's picture when it changes (another card, a new upload, a loaded draft).
  const artBlob = item.art;
  useEffect(() => {
    if (!artBlob || decoded?.blob === artBlob) return;
    let cancelled = false;
    decodeArt(artBlob).then(
      (next) => !cancelled && setDecoded(next),
      () => {}, // A picture that can't be read any more just isn't shown.
    );
    return () => {
      cancelled = true;
    };
  }, [artBlob, decoded]);

  // Icons and fonts load in the background; the preview redraws as each arrives.
  useEffect(() => {
    for (const url of allIconUrls(kit)) {
      if (!loadedImage(url)) loadImage(url).then(() => setLoads((n) => n + 1), () => {});
    }
  }, [kit]);
  const fontId = v.nameFont;
  useEffect(() => {
    loadFonts([fontId]).then(() => setLoads((n) => n + 1));
  }, [fontId]);

  // Draws the preview.
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || tab !== "card") return;
    const frame = requestAnimationFrame(() => {
      const ctx = canvas.getContext("2d");
      if (ctx) drawCard(ctx, design, kit, { art, icon: loadedImage, hint: "Upload a picture" });
    });
    return () => cancelAnimationFrame(frame);
  }, [design, kit, art, loads, tab]);

  /** Changes the current card. */
  const updateItem = useCallback(
    (change: (item: DraftItem) => DraftItem) => setItems((list) => list.map((it, i) => (i === index ? change(it) : it))),
    [index],
  );
  const setDesign = useCallback((change: (d: CardDesign) => CardDesign) => updateItem((it) => ({ ...it, design: change(it.design) })), [updateItem]);
  const update = useCallback((patch: Partial<CardDesign>) => setDesign((d) => ({ ...d, ...patch })), [setDesign]);
  const updateStyle = useCallback(
    (patch: Partial<CardStyle>) => setDesign((d) => ({ ...d, style: { ...d.style, ...patch } })),
    [setDesign],
  );

  /** Heroes and trinkets start as showcase cards. A layout picked by hand is kept. */
  function changeType(type: CardType) {
    setDesign((d) => {
      const before = typeLayout(d.type);
      const after = typeLayout(type);
      const keep = d.style.layout !== before || before === after;
      return { ...d, type, style: keep ? d.style : { ...d.style, layout: after, ...layoutDefaults(after, kit) } };
    });
  }

  function changeLayout(layout: Layout) {
    const crop = { ...v.crop, zoom: Math.max(1, v.crop.zoom) };
    updateStyle({ layout, ...layoutDefaults(layout, kit), crop: art ? clampCrop(crop, art, layout) : crop });
  }

  /** Moves or zooms the picture, keeping it over its window. */
  function setCrop(crop: ArtCrop) {
    updateStyle({ crop: art ? clampCrop(crop, art, v.layout) : crop });
  }

  async function pickArt(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("That file isn't a picture.");
      return;
    }
    if (file.size > MAX_ART_BYTES) {
      setError("That picture is larger than 30 MB.");
      return;
    }
    try {
      const next = await artFromFile(file);
      setDecoded(next);
      updateItem((it) => ({
        ...it,
        art: next.blob,
        picture: file.name,
        design: { ...it.design, style: { ...it.design.style, crop: { cx: 0.5, cy: 0.5, zoom: 1 } } },
      }));
    } catch {
      setError("Couldn't read that picture.");
    }
  }

  function fitArt(mode: "fit" | "fill") {
    if (!art) return;
    const rect = artRect(v.layout);
    const cover = Math.max(rect.w / art.width, rect.h / art.height);
    const contain = Math.min(rect.w / art.width, rect.h / art.height);
    updateStyle({ crop: { cx: 0.5, cy: 0.5, zoom: mode === "fill" ? 1 : contain / cover } });
  }

  // ---- Dragging and zooming the picture in the preview --------------------

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ crop: ArtCrop; x: number; y: number; distance: number } | null>(null);

  function toCanvas(e: { clientX: number; clientY: number }) {
    const r = previewRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * CARD_PX.width, y: ((e.clientY - r.top) / r.height) * CARD_PX.height };
  }

  function startGesture() {
    const pts = [...pointers.current.values()];
    const distance = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { crop: v.crop, x: pts[0].x, y: pts[0].y, distance };
  }

  function onPreviewPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!art) return;
    const p = toCanvas(e);
    const rect = artRect(v.layout);
    if (pointers.current.size === 0 && !(p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h)) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  }

  function onPreviewPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.has(e.pointerId) || !gesture.current || !art) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    const rect = artRect(v.layout);
    if (pts.length > 1 && g.distance > 0) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      setCrop({ ...g.crop, zoom: (g.crop.zoom * d) / g.distance });
      return;
    }
    const perCss = CARD_PX.width / previewRef.current!.getBoundingClientRect().width;
    const scale = Math.max(rect.w / art.width, rect.h / art.height) * g.crop.zoom;
    setCrop({
      ...g.crop,
      cx: g.crop.cx - ((pts[0].x - g.x) * perCss) / (art.width * scale),
      cy: g.crop.cy - ((pts[0].y - g.y) * perCss) / (art.height * scale),
    });
  }

  function onPreviewPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) startGesture();
    else gesture.current = null;
  }

  // Wheel zoom needs a non-passive listener to keep the page from scrolling.
  const wheelState = useRef({ art, v, setCrop });
  useEffect(() => {
    wheelState.current = { art, v, setCrop };
  });
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    function onWheel(e: WheelEvent) {
      const { art, v, setCrop } = wheelState.current;
      if (!art) return;
      e.preventDefault();
      setCrop({ ...v.crop, zoom: v.crop.zoom * Math.exp(-e.deltaY * 0.0015) });
    }
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [tab]);

  // ---- Rules text -----------------------------------------------------------

  /** Inserts `[Word]` where the cursor was, and the keyword's template after it if given. */
  function insertKeyword(word: string, template = "") {
    const area = rulesRef.current;
    const text = template ? `[${word}] ${template}` : `[${word}] `;
    const start = area?.selectionStart ?? design.rules.length;
    const end = area?.selectionEnd ?? design.rules.length;
    update({ rules: design.rules.slice(0, start) + text + design.rules.slice(end) });
    // The template's first X is selected, ready to type the number over.
    const x = template ? text.search(/\bX\b/) : -1;
    requestAnimationFrame(() => {
      area?.focus();
      if (x >= 0) area?.setSelectionRange(start + x, start + x + 1);
      else area?.setSelectionRange(start + text.length, start + text.length);
    });
  }

  // ---- Creating -------------------------------------------------------------

  async function prepare(fonts: string[]) {
    await Promise.all([loadFonts(fonts), ...allIconUrls(kit).map((url) => loadImage(url).catch(() => null))]);
  }

  /** Creates the current card. A single card closes the dialog; in a batch, the next card comes up. */
  async function create() {
    setError(null);
    if (!art && !window.confirm("This card has no picture. Create it anyway?")) return;
    setBusy(true);
    try {
      await prepare([v.nameFont]);
      const blob = await renderCardBlob(design, kit, { art, icon: loadedImage });
      const [placed] = await onCreate([{ blob, name: fileNameFor(design.name), design, art: item.art }]);
      if (!placed) return;
      if (!batch) {
        onClose();
        return;
      }
      const at = index;
      setItems((list) => list.map((it, i) => (i === at ? { ...it, created: true } : it)));
      const next = items.findIndex((it, i) => i > at && !it.created);
      if (next >= 0) setIndex(next);
    } catch (err) {
      setError(failureText(err));
    } finally {
      setBusy(false);
    }
  }

  /** Creates every card in the batch not yet on the board (or all of them again, if they all are). */
  async function createAll() {
    setError(null);
    const pending = items.flatMap((it, i) => (it.created ? [] : [i]));
    if (pending.length === 0 && !window.confirm(`All ${items.length} cards are already on the board. Create them all again?`)) return;
    const todo = pending.length ? pending : items.map((_, i) => i);
    const bare = todo.filter((i) => !items[i].art).length;
    if (bare && !window.confirm(`${bare === todo.length ? "None of these cards have" : `${bare} of these ${todo.length} cards have`} no picture. Create them anyway?`)) return;
    setBusy(true);
    try {
      await prepare([...new Set(todo.map((i) => items[i].design.style.nameFont))]);
      const cards: MadeCard[] = [];
      for (const [n, i] of todo.entries()) {
        setProgress(`Drawing card ${n + 1} of ${todo.length}…`);
        const it = items[i];
        const picture = it.art ? (it.art === art?.blob ? art : await decodeArt(it.art)) : null;
        cards.push({
          blob: await renderCardBlob(it.design, kit, { art: picture, icon: loadedImage }),
          name: fileNameFor(it.design.name),
          design: it.design,
          art: it.art,
        });
      }
      setProgress(`Uploading ${todo.length} cards…`);
      const placed = await onCreate(cards);
      setItems((list) => list.map((it, i) => (placed[todo.indexOf(i)] ? { ...it, created: true } : it)));
      if (placed.every(Boolean)) onClose();
      else {
        const failed = placed.filter((p) => !p).length;
        setError(`${failed === 1 ? "1 card" : `${failed} cards`} couldn't be uploaded. Create all again to retry ${failed === 1 ? "it" : "them"}.`);
      }
    } catch (err) {
      setError(failureText(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  /** Editing: draws the card again and saves it over every copy on the board. */
  async function saveEdit() {
    if (!editing || !onSaveEdit) return;
    setError(null);
    if (!art && !window.confirm("This card has no picture. Save it anyway?")) return;
    setBusy(true);
    try {
      await prepare([v.nameFont]);
      const blob = await renderCardBlob(design, kit, { art, icon: loadedImage });
      // The picture it was opened with is already uploaded.
      const picture = item.art && item.art === editArt.current?.blob ? editArt.current.url : item.art;
      if (await onSaveEdit(editing.url, { blob, name: fileNameFor(design.name), design, art: picture })) onClose();
    } catch (err) {
      setError(failureText(err));
    } finally {
      setBusy(false);
    }
  }

  /** Closes the dialog, asking first when an edited card has changes that would be lost. */
  function requestClose() {
    if (busy) return;
    const changed = original && (item.design !== original.design || item.art !== original.art);
    if (editing && changed && !window.confirm("Discard your changes to this card?")) return;
    onClose();
  }

  function startOver() {
    if (!window.confirm(batch ? `Clear all ${items.length} cards and start a new one?` : "Clear this card and start a new one?")) return;
    setItems([blankItem(kit, design.type)]);
    setIndex(0);
    setReport(null);
    setError(null);
    clearDraft(boardId);
  }

  // ---- Batches: import, export, pictures ---------------------------------------

  function importText(text: string) {
    setError(null);
    if (editing) {
      setReport({ tone: "error", title: "Importing isn't available while editing a card.", lines: [] });
      return;
    }
    const result = parseCards(text, kit);
    if (result.errors.length) {
      setReport({
        tone: "error",
        title: `Nothing was imported. Fix ${result.errors.length === 1 ? "this problem" : `these ${result.errors.length} problems`} and try again.`,
        lines: [...result.errors, ...result.warnings],
      });
      return;
    }
    const replacing = items.length > 1 || hasWork(items[0]);
    if (replacing && !window.confirm(`Importing replaces ${batch ? `the ${items.length} cards` : "the card"} you're working on. Continue?`)) return;
    setItems(result.cards.map((c) => ({ design: c.design, art: null, picture: c.picture, created: false })));
    setIndex(0);
    setTab("card");
    const n = result.cards.length;
    setReport({
      tone: result.warnings.length ? "warning" : "info",
      title:
        n === 1
          ? "Imported 1 card. Upload its picture below."
          : `Imported ${n} cards. Use Add pictures to match pictures to cards by file name, or upload each card's picture.`,
      lines: result.warnings,
    });
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setReport({ tone: "error", title: "That file is larger than 1 MB.", lines: [] });
      return;
    }
    importText(await file.text());
  }

  function exportJson() {
    const list = batch ? items : [item];
    downloadText(cardsToJson(list, kit), `${batch ? "cards" : fileNameFor(design.name)}.json`);
  }

  /**
   * Gives each card of the batch the picture whose file name matches its "picture" field, or else
   * its name: "snapjaw.png" or "Snapjaw Turtle.jpg".
   */
  async function addPictures(files: File[]) {
    setError(null);
    const pictures = files.filter((f) => f.type.startsWith("image/"));
    if (pictures.length === 0) return;
    const byKey = new Map(pictures.map((f) => [pictureKey(f.name), f]));
    const matches = new Map<number, File>();
    items.forEach((it, i) => {
      const file = (it.picture && byKey.get(pictureKey(it.picture))) || byKey.get(looseKey(it.design.name));
      if (file) matches.set(i, file);
    });
    const used = [...new Set(matches.values())];
    const problems: string[] = [];
    const read = new Map<File, { blob: Blob; width: number; height: number }>();
    setBusy(true);
    try {
      for (const [n, file] of used.entries()) {
        setProgress(`Reading picture ${n + 1} of ${used.length}…`);
        if (file.size > MAX_ART_BYTES) {
          problems.push(`${file.name} is larger than 30 MB.`);
          continue;
        }
        try {
          const a = await artFromFile(file);
          // Only the shrunk file and its size are kept; the decoded picture can go.
          read.set(file, { blob: a.blob, width: a.width, height: a.height });
        } catch {
          problems.push(`Couldn't read ${file.name}.`);
        }
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
    const next = items.map((it, i) => {
      const file = matches.get(i);
      const a = file && read.get(file);
      if (!a) return it;
      const crop = clampCrop(it.design.style.crop, a, it.design.style.layout);
      return { ...it, art: a.blob, picture: it.picture || file.name, design: { ...it.design, style: { ...it.design.style, crop } } };
    });
    setItems(next);
    const unmatched = pictures.filter((f) => !used.includes(f)).map((f) => f.name);
    const missing = next.filter((it) => !it.art).length;
    const matched = [...matches.values()].filter((f) => read.has(f)).length;
    setReport({
      tone: unmatched.length || problems.length || missing ? "warning" : "info",
      title: `Matched ${matched} of ${pictures.length} pictures.${missing ? ` ${missing} card${missing === 1 ? " still has" : "s still have"} no picture.` : " Every card has a picture."}`,
      lines: [...problems, ...(unmatched.length ? [`No card matches: ${unmatched.join(", ")}`] : [])],
    });
  }

  function removeCurrent() {
    if (hasWork(item) && !window.confirm(`Remove "${design.name || "this card"}" from the batch?`)) return;
    setItems((list) => list.filter((_, i) => i !== index));
    setIndex((i) => Math.max(0, Math.min(i, items.length - 2)));
  }

  /** Files dropped on the dialog: a .json file imports; pictures go to the card or the batch. */
  function onDropFiles(files: File[]) {
    const json = files.find((f) => f.type === "application/json" || f.name.toLowerCase().endsWith(".json"));
    if (json) importFile(json);
    else if (batch && files.length > 1) addPictures(files);
    else pickArt(files.find((f) => f.type.startsWith("image/")));
  }

  // ---- Elements -------------------------------------------------------------

  const elementOptions = kit.elements.filter((e) => !design.elements.includes(e.id));
  const autoColors = frameColors({ elements: design.elements, custom: null }, kit);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") requestClose();
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        if (!busy) onDropFiles([...e.dataTransfer.files]);
      }}
      onPaste={(e) => {
        // Pasted JSON imports, unless it's going into a text field.
        const target = e.target as HTMLElement;
        if (busy || editing || target.closest("input, textarea, select")) return;
        const text = e.clipboardData.getData("text").trim();
        if (text.startsWith("{") || text.startsWith("[")) {
          e.preventDefault();
          importText(text);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-labelledby="card-maker-title"
        className="flex h-full max-h-[920px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3">
          <h2 id="card-maker-title" className="text-lg font-semibold">
            {editing ? "Edit card" : "Create a card"}
          </h2>
          <div className="ml-auto w-48">
            <Segmented
              label="Card or kit"
              value={tab}
              onChange={setTab}
              options={[
                { id: "card", name: "Card" },
                { id: "kit", name: "Edit kit" },
              ]}
            />
          </div>
          <button type="button" onClick={requestClose} disabled={busy} aria-label="Close" className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100">
            <Icon name="close" />
          </button>
        </div>

        {tab === "kit" ? (
          <KitEditor kit={kit} customized={customized} onSave={onSaveKit} />
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
              {/* Preview */}
              <div className="flex shrink-0 flex-col items-center gap-2 bg-zinc-100 p-3 md:w-[400px] md:overflow-y-auto md:p-4">
                <div className="w-full max-w-[220px] md:max-w-[360px]">
                  <Segmented label="Layout" value={v.layout} onChange={changeLayout} options={LAYOUTS} />
                </div>
                <canvas
                  ref={previewRef}
                  width={CARD_PX.width}
                  height={CARD_PX.height}
                  onPointerDown={onPreviewPointerDown}
                  onPointerMove={onPreviewPointerMove}
                  onPointerUp={onPreviewPointerUp}
                  onPointerCancel={onPreviewPointerUp}
                  className={`aspect-[877/1240] w-full max-w-[220px] touch-none rounded-sm shadow-md md:max-w-[360px] ${art ? "cursor-move" : ""}`}
                  aria-label="Card preview"
                />
                <p className="text-center text-xs text-zinc-500">
                  {art ? "Drag the picture to move it; scroll or pinch to zoom." : "Upload a picture below."}
                </p>
                {batch && (
                  <div className="flex w-full max-w-[360px] flex-col gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Previous card"
                        disabled={index === 0}
                        onClick={() => setIndex(index - 1)}
                        className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-200 disabled:opacity-30"
                      >
                        <Icon name="back_arrow" className="size-4" />
                      </button>
                      <span className="flex-1 text-center text-sm font-medium">
                        Card {index + 1} of {items.length}
                      </span>
                      <button
                        type="button"
                        aria-label="Next card"
                        disabled={index === items.length - 1}
                        onClick={() => setIndex(index + 1)}
                        className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-200 disabled:opacity-30"
                      >
                        <Icon name="forward_arrow" className="size-4" />
                      </button>
                    </div>
                    <button type="button" disabled={busy} onClick={() => picturesRef.current?.click()} className={`${smallButton} justify-center bg-white`}>
                      <Icon name="image" className="size-3.5" /> Add pictures
                    </button>
                    <p className="text-center text-xs text-zinc-500">
                      {items.filter((it) => it.art).length} of {items.length} have a picture · {items.filter((it) => it.created).length} on the board
                    </p>
                    <ol aria-label="Cards in this batch" className="max-h-72 overflow-y-auto rounded-lg border border-zinc-200 bg-white text-sm">
                      {items.map((it, i) => (
                        <li key={i}>
                          <button
                            type="button"
                            aria-current={i === index}
                            onClick={() => setIndex(i)}
                            className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left ${i === index ? "bg-brand/10 font-medium" : "hover:bg-zinc-50"}`}
                          >
                            <span className="w-6 shrink-0 text-right text-xs tabular-nums text-zinc-400">{i + 1}</span>
                            <span className="min-w-0 flex-1 truncate">{it.design.name || "Untitled"}</span>
                            {!it.art && <span className="shrink-0 text-xs text-amber-600">no picture</span>}
                            {it.created && (
                              <span title="On the board" className="shrink-0 text-xs text-emerald-600">
                                created
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ol>
                    <button type="button" disabled={busy} onClick={removeCurrent} className="self-center text-xs text-zinc-500 hover:text-red-600">
                      Remove this card from the batch
                    </button>
                  </div>
                )}
              </div>

              {/* Form */}
              <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:overflow-y-auto">
                {report && (
                  <div
                    role={report.tone === "error" ? "alert" : "status"}
                    className={`rounded-lg border p-3 text-sm ${
                      report.tone === "error"
                        ? "border-red-200 bg-red-50 text-red-800"
                        : report.tone === "warning"
                          ? "border-amber-200 bg-amber-50 text-amber-900"
                          : "border-emerald-200 bg-emerald-50 text-emerald-900"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <p className="flex-1 font-medium">{report.title}</p>
                      <button type="button" aria-label="Dismiss" onClick={() => setReport(null)} className="rounded p-0.5 opacity-60 hover:opacity-100">
                        <Icon name="close" className="size-3.5" />
                      </button>
                    </div>
                    {report.lines.length > 0 && (
                      <ul className="mt-1.5 max-h-40 list-disc overflow-y-auto pl-5 text-xs leading-relaxed">
                        {report.lines.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <Section title="Card">
                  <Segmented label="Card type" value={design.type} onChange={changeType} options={CARD_TYPES} />
                  <Field label="Name">
                    <input
                      value={design.name}
                      maxLength={60}
                      onChange={(e) => update({ name: e.target.value })}
                      placeholder="Snapjaw Turtle"
                      className={inputClass}
                    />
                  </Field>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-zinc-600">
                      Elements <span className="font-normal text-zinc-400">the first colors the left and bottom, the last the name bar</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {design.elements.map((id) => {
                        const el = kit.elements.find((e) => e.id === id);
                        return (
                          <span key={id} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-300 pl-1.5 pr-1 text-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element -- tiny pixel icons, often data: URLs */}
                            {el && <img src={el.icon} alt="" className="size-5 [image-rendering:pixelated]" />}
                            {el?.name ?? id}
                            <button
                              type="button"
                              aria-label={`Remove ${el?.name ?? id}`}
                              onClick={() => update({ elements: design.elements.filter((x) => x !== id) })}
                              className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                            >
                              <Icon name="close" className="size-3.5" />
                            </button>
                          </span>
                        );
                      })}
                      {design.elements.length < MAX_ELEMENTS && elementOptions.length > 0 && (
                        <select
                          value=""
                          aria-label="Add an element"
                          onChange={(e) => e.target.value && update({ elements: [...design.elements, e.target.value] })}
                          className="h-8 rounded-md border border-dashed border-zinc-300 bg-white px-2 text-sm text-zinc-600"
                        >
                          <option value="">+ Element</option>
                          {elementOptions.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                            </option>
                          ))}
                        </select>
                      )}
                      {design.elements.length > 1 && (
                        <button
                          type="button"
                          title="Swap the order: which element colors which side"
                          onClick={() => update({ elements: [...design.elements].reverse() })}
                          className={smallButton}
                        >
                          <Icon name="flip" className="size-3.5" /> Swap
                        </button>
                      )}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={design.custom !== null}
                      onChange={(e) =>
                        update({
                          custom: e.target.checked
                            ? { left: [...autoColors.left], right: [...autoColors.right], edge: autoColors.edge }
                            : null,
                        })
                      }
                      className="size-4 accent-brand"
                    />
                    Custom frame colors
                  </label>
                  {design.custom && (
                    <div className="grid grid-cols-1 gap-2 rounded-lg bg-zinc-50 p-2.5 sm:grid-cols-3">
                      <Field label="Left side, top → bottom">
                        <ColorStops label="Left side" colors={design.custom.left} onChange={(left) => update({ custom: { ...design.custom!, left } })} />
                      </Field>
                      <Field label="Name bar and right side">
                        <ColorStops label="Right side" colors={design.custom.right} onChange={(right) => update({ custom: { ...design.custom!, right } })} />
                      </Field>
                      <Field label="Bottom edge">
                        <ColorStops label="Bottom edge" colors={[design.custom.edge]} max={1} onChange={([edge]) => update({ custom: { ...design.custom!, edge } })} />
                      </Field>
                    </div>
                  )}
                </Section>

                <Section title="Picture and look">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => fileRef.current?.click()} className={smallButton}>
                      <Icon name="image" className="size-3.5" /> {art ? "Change picture" : "Upload picture"}
                    </button>
                    {art && (
                      <>
                        <button type="button" onClick={() => fitArt("fit")} className={smallButton}>
                          Fit
                        </button>
                        <button type="button" onClick={() => fitArt("fill")} className={smallButton}>
                          Fill
                        </button>
                        <label className="flex min-w-40 flex-1 items-center gap-2 text-xs text-zinc-600">
                          Zoom
                          <input
                            type="range"
                            min={Math.log(MIN_ZOOM)}
                            max={Math.log(MAX_ZOOM)}
                            step={0.01}
                            value={Math.log(v.crop.zoom)}
                            onChange={(e) => setCrop({ ...v.crop, zoom: Math.exp(Number(e.target.value)) })}
                            className="flex-1 accent-brand"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => updateItem((it) => ({ ...it, art: null }))}
                          className={`${smallButton} hover:text-red-600`}
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Name font">
                      <select value={v.nameFont} onChange={(e) => updateStyle({ nameFont: e.target.value })} className={inputClass}>
                        {NAME_FONTS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Rules text">
                      <select value={v.textStyle} onChange={(e) => updateStyle({ textStyle: e.target.value as TextStyle })} className={inputClass}>
                        {TEXT_STYLES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Name color">
                      <ColorStops label="Name color" colors={v.nameFill} onChange={(nameFill) => updateStyle({ nameFill })} rainbow />
                    </Field>
                    <Field label={`Name outline: ${v.nameOutlineWidth || "none"}`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={hex6(v.nameOutline)}
                          aria-label="Name outline color"
                          onChange={(e) => updateStyle({ nameOutline: e.target.value })}
                          className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                        />
                        <input
                          type="range"
                          min={0}
                          max={12}
                          step={1}
                          value={v.nameOutlineWidth}
                          aria-label="Name outline width"
                          onChange={(e) => updateStyle({ nameOutlineWidth: Number(e.target.value) })}
                          className="flex-1 accent-brand"
                        />
                      </div>
                    </Field>
                    {v.layout !== "classic" && (
                      <>
                        <Field label="Text position" hint="where the rules end">
                          <input
                            type="range"
                            min={0.4}
                            max={0.95}
                            step={0.005}
                            value={v.textBottom}
                            onChange={(e) => updateStyle({ textBottom: Number(e.target.value) })}
                            className="accent-brand"
                          />
                        </Field>
                        <Field label={v.layout === "showcase" ? "Border and tab" : "Border"}>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={hex6(v.border || autoColors.border)}
                              aria-label="Border color"
                              onChange={(e) => updateStyle({ border: e.target.value })}
                              className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                            />
                            {v.layout === "showcase" ? (
                              <button type="button" disabled={!v.border} onClick={() => updateStyle({ border: "" })} className={smallButton}>
                                From element
                              </button>
                            ) : (
                              <>
                                {["#d9d9d9", "#000000", "#ffffff"].map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    title={c}
                                    onClick={() => updateStyle({ border: c })}
                                    className="size-7 rounded border border-zinc-300"
                                    style={{ background: c }}
                                  />
                                ))}
                                <button type="button" onClick={() => updateStyle({ border: autoColors.left[0] })} className={smallButton}>
                                  Element
                                </button>
                              </>
                            )}
                          </div>
                        </Field>
                      </>
                    )}
                    <Field label={`Tint: ${Math.round(v.tintAlpha * 100)}%`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={hex6(v.tint)}
                          aria-label="Tint color"
                          onChange={(e) => updateStyle({ tint: e.target.value })}
                          className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                        />
                        <input
                          type="range"
                          min={0}
                          max={0.9}
                          step={0.01}
                          value={v.tintAlpha}
                          aria-label="Tint strength"
                          onChange={(e) => updateStyle({ tintAlpha: Number(e.target.value) })}
                          className="flex-1 accent-brand"
                        />
                      </div>
                    </Field>
                    <Field label={`Blur: ${v.blur}`}>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        step={1}
                        value={v.blur}
                        onChange={(e) => updateStyle({ blur: Number(e.target.value) })}
                        className="accent-brand"
                      />
                    </Field>
                  </div>
                </Section>

                <Section
                  title="Rules text"
                  aside={<KeywordPicker keywords={kit.keywords} onInsert={insertKeyword} />}
                >
                  <textarea
                    ref={rulesRef}
                    value={design.rules}
                    rows={6}
                    maxLength={1200}
                    onChange={(e) => update({ rules: e.target.value })}
                    placeholder={"[Spiky] Thorn 2 damage back to the attacker\n[Evolution] This card gains +1 Attack per nutrient attached"}
                    className={`${inputClass} resize-y font-mono text-[13px] leading-snug`}
                  />
                  <p className="text-xs leading-relaxed text-zinc-500">
                    <code className="rounded bg-zinc-100 px-1">[Keyword]</code> uses the kit&apos;s colors.{" "}
                    <code className="rounded bg-zinc-100 px-1">{"{red:text}"}</code> colors any text (a color name or #hex),{" "}
                    <code className="rounded bg-zinc-100 px-1">{"{rainbow:text}"}</code> or{" "}
                    <code className="rounded bg-zinc-100 px-1">{"{#f00>#00f:text}"}</code> makes a gradient. Element names and phrases like
                    “(Applies to both sides)” are colored on their own.
                  </p>
                </Section>

                {(fields.cost || fields.attack || fields.health || fields.duration) && (
                  <Section title="Cost and stats">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {fields.cost && (
                        <>
                          <Field label="Sunlight" hint="3, X, X-1">
                            <input value={design.sun} maxLength={6} onChange={(e) => update({ sun: e.target.value })} className={inputClass} />
                          </Field>
                          <Field label="Nutrients">
                            <input value={design.nutrient} maxLength={6} onChange={(e) => update({ nutrient: e.target.value })} className={inputClass} />
                          </Field>
                        </>
                      )}
                      {fields.attack && (
                        <Field label="Attack">
                          <input value={design.attack} maxLength={6} onChange={(e) => update({ attack: e.target.value })} className={inputClass} />
                        </Field>
                      )}
                      {fields.health && (
                        <Field label={design.type === "hero" ? "Posture" : "Health"}>
                          <input value={design.health} maxLength={6} onChange={(e) => update({ health: e.target.value })} className={inputClass} />
                        </Field>
                      )}
                      {fields.duration && (
                        <Field label="Duration" hint="turns, or C">
                          <input value={design.duration} maxLength={4} onChange={(e) => update({ duration: e.target.value })} className={inputClass} />
                        </Field>
                      )}
                    </div>
                  </Section>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 px-4 py-3">
              {!editing && (
                <>
                  <button type="button" onClick={startOver} disabled={busy} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100">
                    {batch ? "Clear all" : "New card"}
                  </button>
                  <button
                    type="button"
                    onClick={() => jsonRef.current?.click()}
                    disabled={busy}
                    title="Import cards from a .json file. You can also drop or paste one here."
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
                  >
                    <Icon name="import" className="size-4" /> Import
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={exportJson}
                disabled={busy}
                title={batch ? "Save all the cards as a .json file" : "Save this card as a .json file"}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
              >
                <Icon name="export" className="size-4" /> Export
              </button>
              {(progress || error) && <p className={`min-w-0 flex-1 text-sm ${error && !progress ? "text-red-600" : "text-zinc-600"}`}>{progress ?? error}</p>}
              {editing && !progress && !error && (
                <p className="min-w-0 flex-1 text-sm text-zinc-500">Saving changes every copy of this card on the board, in piles and hands too.</p>
              )}
              <div className="ml-auto flex flex-wrap justify-end gap-2">
                {editing ? (
                  <button
                    type="button"
                    disabled={busy || !ready}
                    onClick={saveEdit}
                    className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-40"
                  >
                    {busy ? "Saving…" : "Save changes"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={create}
                    className={
                      batch
                        ? "rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
                        : "rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-40"
                    }
                  >
                    {busy && !batch ? "Creating…" : batch ? "Create this card" : "Create card"}
                  </button>
                )}
                {batch && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={createAll}
                    className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-40"
                  >
                    {busy ? "Working…" : items.some((it) => !it.created) ? `Create all (${items.filter((it) => !it.created).length})` : "Create all again"}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={(e) => {
          pickArt(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={jsonRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          importFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={picturesRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          addPictures([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
