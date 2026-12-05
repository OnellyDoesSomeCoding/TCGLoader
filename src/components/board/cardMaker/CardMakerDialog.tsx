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
  typeLayouts,
  type CardDesign,
  type CardKit,
  type ArtCrop,
  type CardType,
  type Layout,
  type TextStyle,
  type VariantDesign,
  type VariantId,
} from "./design";
import { clearDraft, loadDraft, saveDraft } from "./draft";
import { NAME_FONTS, loadFonts } from "./fonts";
import { KitEditor } from "./KitEditor";
import { artRect, drawCard, loadImage, loadedImage, renderCardBlob, type ArtImage } from "./render";

/** A finished card image, ready to upload and place. */
export type MadeCard = { blob: Blob; name: string };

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

const VARIANTS: { id: VariantId; name: string }[] = [
  { id: "normal", name: "Normal" },
  { id: "alt", name: "Alt art" },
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

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Keeps the picture covering its window: it can't be dragged so far that the background shows.
 * Zoomed out smaller than the window, it stays inside the window instead.
 */
function clampCrop(crop: ArtCrop, art: ArtImage, layout: Layout): ArtCrop {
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
  // Uploads and places the cards. Resolves false if it failed (and said why).
  onCreate: (cards: MadeCard[]) => Promise<boolean>;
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
  kit,
  customized,
  onSaveKit,
}: DialogProps & { kit: CardKit; customized: boolean; onSaveKit: (kit: CardKit) => void }) {
  const [tab, setTab] = useState<"card" | "kit">("card");
  const [design, setDesign] = useState<CardDesign>(() => newDesign(kit));
  const [arts, setArts] = useState<Partial<Record<VariantId, Art>>>({});
  const [variant, setVariant] = useState<VariantId>("normal");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped when an icon or font finishes loading, to redraw the preview.
  const [loads, setLoads] = useState(0);

  const previewRef = useRef<HTMLCanvasElement>(null);
  const rulesRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const v = design.variants[variant];
  const fields = typeFields(design.type);
  const art = arts[variant] ?? null;

  // Picks up the draft from last time.
  useEffect(() => {
    let cancelled = false;
    loadDraft(boardId).then(async (draft) => {
      if (cancelled) return;
      if (draft) {
        setDesign(draft.design);
        const loaded: Partial<Record<VariantId, Art>> = {};
        for (const id of ["normal", "alt"] as const) {
          const blob = draft.arts[id];
          if (!blob) continue;
          try {
            loaded[id] = await artFromFile(blob);
          } catch {
            // A picture that can't be read any more is just left out.
          }
        }
        if (!cancelled) setArts(loaded);
      }
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [boardId]);

  // Keeps the draft, a moment after the last change.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      saveDraft(boardId, {
        design,
        arts: { ...(arts.normal ? { normal: arts.normal.blob } : {}), ...(arts.alt ? { alt: arts.alt.blob } : {}) },
      });
    }, 400);
    return () => clearTimeout(t);
  }, [boardId, design, arts, ready]);

  // Icons and fonts load in the background; the preview redraws as each arrives.
  useEffect(() => {
    for (const url of allIconUrls(kit)) {
      if (!loadedImage(url)) loadImage(url).then(() => setLoads((n) => n + 1), () => {});
    }
  }, [kit]);
  const fontIds = `${design.variants.normal.nameFont},${design.variants.alt.nameFont}`;
  useEffect(() => {
    loadFonts(fontIds.split(",")).then(() => setLoads((n) => n + 1));
  }, [fontIds]);

  // Draws the preview.
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || tab !== "card") return;
    const frame = requestAnimationFrame(() => {
      const ctx = canvas.getContext("2d");
      if (ctx) drawCard(ctx, design, variant, kit, { art, icon: loadedImage, hint: "Upload a picture" });
    });
    return () => cancelAnimationFrame(frame);
  }, [design, variant, kit, art, loads, tab]);

  const update = useCallback((patch: Partial<CardDesign>) => setDesign((d) => ({ ...d, ...patch })), []);
  const updateVariant = useCallback(
    (patch: Partial<VariantDesign>, id: VariantId = variant) =>
      setDesign((d) => ({ ...d, variants: { ...d.variants, [id]: { ...d.variants[id], ...patch } } })),
    [variant],
  );

  function changeType(type: CardType) {
    const layouts = typeLayouts(type);
    setDesign((d) => {
      const variants = { ...d.variants };
      (["normal", "alt"] as const).forEach((id, i) => {
        if (variants[id].layout !== layouts[i]) {
          variants[id] = { ...variants[id], layout: layouts[i], ...layoutDefaults(layouts[i], kit) };
        }
      });
      return { ...d, type, variants };
    });
  }

  function changeLayout(layout: Layout) {
    const crop = { ...v.crop, zoom: Math.max(1, v.crop.zoom) };
    updateVariant({ layout, ...layoutDefaults(layout, kit), crop: art ? clampCrop(crop, art, layout) : crop });
  }

  /** Moves or zooms the picture, keeping it over its window. */
  function setCrop(crop: ArtCrop) {
    updateVariant({ crop: art ? clampCrop(crop, art, v.layout) : crop });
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
      setArts((a) => ({ ...a, [variant]: next }));
      updateVariant({ crop: { cx: 0.5, cy: 0.5, zoom: 1 } });
    } catch {
      setError("Couldn't read that picture.");
    }
  }

  function fitArt(mode: "fit" | "fill") {
    if (!art) return;
    const rect = artRect(v.layout);
    const cover = Math.max(rect.w / art.width, rect.h / art.height);
    const contain = Math.min(rect.w / art.width, rect.h / art.height);
    updateVariant({ crop: { cx: 0.5, cy: 0.5, zoom: mode === "fill" ? 1 : contain / cover } });
  }

  // ---- Dragging and zooming the picture in the preview --------------------

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ crop: VariantDesign["crop"]; x: number; y: number; distance: number } | null>(null);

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

  function insertKeyword(word: string) {
    const area = rulesRef.current;
    const text = `[${word}] `;
    const start = area?.selectionStart ?? design.rules.length;
    const end = area?.selectionEnd ?? design.rules.length;
    update({ rules: design.rules.slice(0, start) + text + design.rules.slice(end) });
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + text.length, start + text.length);
    });
  }

  // ---- Creating -------------------------------------------------------------

  async function create(which: VariantId[]) {
    setError(null);
    const bare = which.filter((id) => !arts[id]).map((id) => (id === "normal" ? "normal" : "alt art"));
    if (bare.length && !window.confirm(`The ${bare.join(" and ")} has no picture. Create it anyway?`)) return;
    setBusy(true);
    try {
      await Promise.all([
        loadFonts(which.map((id) => design.variants[id].nameFont)),
        ...allIconUrls(kit).map((url) => loadImage(url).catch(() => null)),
      ]);
      const cards: MadeCard[] = [];
      for (const id of which) {
        const blob = await renderCardBlob(design, id, kit, { art: arts[id] ?? null, icon: loadedImage });
        cards.push({ blob, name: fileNameFor(design.variants[id].name || design.name, id) });
      }
      if (await onCreate(cards)) onClose();
    } catch (err) {
      setError(
        err instanceof DOMException && err.name === "SecurityError"
          ? "An icon from another website kept the card from being saved. Upload that icon again in Edit kit."
          : `Couldn't make the card: ${(err as Error).message}`,
      );
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    if (!window.confirm("Clear this card and start a new one?")) return;
    setDesign(newDesign(kit, design.type));
    setArts({});
    setVariant("normal");
    clearDraft(boardId);
  }

  // ---- Elements -------------------------------------------------------------

  const elementOptions = kit.elements.filter((e) => !design.elements.includes(e.id));
  const autoColors = frameColors({ elements: design.elements, custom: null }, kit);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) onClose();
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
            Create a card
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
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100">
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
                  <Segmented label="Variant" value={variant} onChange={setVariant} options={VARIANTS} />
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
                  {art ? "Drag the picture to move it; scroll or pinch to zoom." : "Upload a picture for this variant below."}
                </p>
              </div>

              {/* Form */}
              <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:overflow-y-auto">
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

                <Section title={`Picture and look: ${variant === "normal" ? "Normal" : "Alt art"}`}>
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
                          onClick={() => setArts((a) => ({ ...a, [variant]: undefined }))}
                          className={`${smallButton} hover:text-red-600`}
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Layout">
                      <select value={v.layout} onChange={(e) => changeLayout(e.target.value as Layout)} className={inputClass}>
                        {LAYOUTS.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Name on this variant" hint="if different">
                      <input
                        value={v.name}
                        maxLength={60}
                        onChange={(e) => updateVariant({ name: e.target.value })}
                        placeholder={design.name || "Same as the card"}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Name font">
                      <select value={v.nameFont} onChange={(e) => updateVariant({ nameFont: e.target.value })} className={inputClass}>
                        {NAME_FONTS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Rules text">
                      <select value={v.textStyle} onChange={(e) => updateVariant({ textStyle: e.target.value as TextStyle })} className={inputClass}>
                        {TEXT_STYLES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Name color">
                      <ColorStops label="Name color" colors={v.nameFill} onChange={(nameFill) => updateVariant({ nameFill })} rainbow />
                    </Field>
                    <Field label={`Name outline: ${v.nameOutlineWidth || "none"}`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={hex6(v.nameOutline)}
                          aria-label="Name outline color"
                          onChange={(e) => updateVariant({ nameOutline: e.target.value })}
                          className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                        />
                        <input
                          type="range"
                          min={0}
                          max={12}
                          step={1}
                          value={v.nameOutlineWidth}
                          aria-label="Name outline width"
                          onChange={(e) => updateVariant({ nameOutlineWidth: Number(e.target.value) })}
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
                            onChange={(e) => updateVariant({ textBottom: Number(e.target.value) })}
                            className="accent-brand"
                          />
                        </Field>
                        <Field label={v.layout === "showcase" ? "Border and tab" : "Border"}>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={hex6(v.border || autoColors.border)}
                              aria-label="Border color"
                              onChange={(e) => updateVariant({ border: e.target.value })}
                              className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                            />
                            {v.layout === "showcase" ? (
                              <button type="button" disabled={!v.border} onClick={() => updateVariant({ border: "" })} className={smallButton}>
                                From element
                              </button>
                            ) : (
                              <>
                                {["#d9d9d9", "#000000", "#ffffff"].map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    title={c}
                                    onClick={() => updateVariant({ border: c })}
                                    className="size-7 rounded border border-zinc-300"
                                    style={{ background: c }}
                                  />
                                ))}
                                <button type="button" onClick={() => updateVariant({ border: autoColors.left[0] })} className={smallButton}>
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
                          onChange={(e) => updateVariant({ tint: e.target.value })}
                          className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
                        />
                        <input
                          type="range"
                          min={0}
                          max={0.9}
                          step={0.01}
                          value={v.tintAlpha}
                          aria-label="Tint strength"
                          onChange={(e) => updateVariant({ tintAlpha: Number(e.target.value) })}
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
                        onChange={(e) => updateVariant({ blur: Number(e.target.value) })}
                        className="accent-brand"
                      />
                    </Field>
                  </div>
                </Section>

                <Section
                  title="Rules text"
                  aside={
                    <select
                      value=""
                      aria-label="Insert a keyword"
                      onChange={(e) => e.target.value && insertKeyword(e.target.value)}
                      className="h-7 max-w-44 rounded-md border border-zinc-300 bg-white px-1.5 text-xs text-zinc-700"
                    >
                      <option value="">Insert keyword…</option>
                      {[...kit.keywords]
                        .sort((a, b) => a.word.localeCompare(b.word))
                        .map((k) => (
                          <option key={k.word} value={k.word}>
                            {k.word}
                          </option>
                        ))}
                    </select>
                  }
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
              <button type="button" onClick={startOver} disabled={busy} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100">
                New card
              </button>
              {error && <p className="min-w-0 flex-1 text-sm text-red-600">{error}</p>}
              <div className="ml-auto flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => create(["normal"])}
                  className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
                >
                  Create normal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => create(["alt"])}
                  className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
                >
                  Create alt art
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => create(["normal", "alt"])}
                  className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-40"
                >
                  {busy ? "Creating…" : "Create both"}
                </button>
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
    </div>
  );
}
