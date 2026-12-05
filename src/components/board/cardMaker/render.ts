// Draws a made card on a canvas. The live preview and the exported image use the same code, at the
// same 877 × 1240 size, so what you see is what you get. Measurements come from the MeekTCG sheets.
import {
  CARD_GRAY,
  CARD_PX,
  frameColors,
  typeFields,
  type CardDesign,
  type CardKit,
  type Colors,
  type CardStyle,
  type Layout,
} from "./design";
import { RULES_FONT, fontStack, nameFont } from "./fonts";
import { drawLayout, drawLine, layoutText, parseRules, type InkStyle } from "./richText";

const W = CARD_PX.width;
const H = CARD_PX.height;

type Rect = { x: number; y: number; w: number; h: number };

// The colored frame inside the light gray margin that every classic and full-art card has.
const FRAME: Rect = { x: 25, y: 25, w: 827, h: 1188 };
// Classic: the art's light border, and the picture 9 px inside it.
const ART_BORDER: Rect = { x: 56, y: 137, w: 764, h: 508 };
const CLASSIC_ART: Rect = { x: 65, y: 146, w: 746, h: 490 };
const RULES_BOX: Rect = { x: 43, y: 670, w: 788, h: 518 };
const EDGE_TOP = RULES_BOX.y + RULES_BOX.h;
// Showcase: the picture inside the thick border.
const SHOWCASE_ART: Rect = { x: 27, y: 27, w: 823, h: 1182 };

const RULES_SIZE = 41.5;
const LINE_HEIGHT = 1.35;
const BADGE_FONT = 44;

/** Where a layout's picture goes. The crop box in the editor has this shape. */
export function artRect(layout: Layout): Rect {
  if (layout === "classic") return CLASSIC_ART;
  if (layout === "showcase") return SHOWCASE_ART;
  return FRAME;
}

export type ArtImage = { image: CanvasImageSource; width: number; height: number };

export type DrawOptions = {
  art: ArtImage | null;
  // Loaded icons by URL; missing ones are skipped.
  icon: (url: string) => HTMLImageElement | null;
  // Preview only: a hint where the picture goes when there's none.
  hint?: string;
};

function verticalGradient(ctx: CanvasRenderingContext2D, colors: Colors, top: number, bottom: number) {
  if (colors.length === 1) return colors[0];
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
}

function polygon(ctx: CanvasRenderingContext2D, points: number[][]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

/** The picture, cropped to `rect`, with its tint and blur. */
function drawArt(ctx: CanvasRenderingContext2D, rect: Rect, v: CardStyle, opts: DrawOptions) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.fillStyle = "#c4c4c4";
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  const art = opts.art;
  if (art) {
    const scale = Math.max(rect.w / art.width, rect.h / art.height) * v.crop.zoom;
    const x = rect.x + rect.w / 2 - v.crop.cx * art.width * scale;
    const y = rect.y + rect.h / 2 - v.crop.cy * art.height * scale;
    if (v.blur > 0 && "filter" in ctx) ctx.filter = `blur(${v.blur}px)`;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(art.image, x, y, art.width * scale, art.height * scale);
    ctx.filter = "none";
  } else if (opts.hint) {
    ctx.fillStyle = "#6b6b6b";
    ctx.font = `36px ${RULES_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.hint, rect.x + rect.w / 2, rect.y + rect.h / 2);
  }
  if (v.tintAlpha > 0) {
    ctx.globalAlpha = Math.min(1, v.tintAlpha);
    ctx.fillStyle = v.tint;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  ctx.restore();
}

/** Classic frame: the last element on the right and name bar, the first on the left and edge. */
function drawClassicFrame(ctx: CanvasRenderingContext2D, design: CardDesign, kit: CardKit) {
  const colors = frameColors(design, kit);
  const top = FRAME.y;
  const bottom = FRAME.y + FRAME.h;
  ctx.fillStyle = verticalGradient(ctx, colors.right, top, bottom);
  ctx.fillRect(FRAME.x, FRAME.y, FRAME.w, FRAME.h);
  // The first element's side: a wedge at the top left, the left strip, and the band under the art.
  ctx.fillStyle = verticalGradient(ctx, colors.left, top, bottom);
  polygon(ctx, [
    [FRAME.x, 93],
    [93, ART_BORDER.y],
    [93, ART_BORDER.y + ART_BORDER.h],
    [428, ART_BORDER.y + ART_BORDER.h],
    [465, RULES_BOX.y],
    [465, EDGE_TOP],
    [FRAME.x, EDGE_TOP],
  ]);
  ctx.fill();
  ctx.fillStyle = colors.edge;
  polygon(ctx, [
    [FRAME.x, EDGE_TOP],
    [818, EDGE_TOP],
    [FRAME.x + FRAME.w, bottom],
    [FRAME.x, bottom],
  ]);
  ctx.fill();
}

type IconRow = { left: number; centerY: number };

// Icons sit in square slots SLOT_UNITS art pixels wide, so narrow icons (iron) take the same room as
// wide ones (dew). The built-in icons are pixel art at most 10 pixels across, drawn `unit` card pixels
// per art pixel. Bigger uploaded icons are scaled down to fit the slot, and smoothed if they're large.
const SLOT_UNITS = 10;

function iconBox(img: HTMLImageElement, unit: number) {
  const size = Math.max(img.naturalWidth, img.naturalHeight);
  const k = size > SLOT_UNITS ? SLOT_UNITS / size : 1;
  return { w: img.naturalWidth * k * unit, h: img.naturalHeight * k * unit, smooth: size > 32 };
}

function drawIcon(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, cy: number, unit: number) {
  const { w, h, smooth } = iconBox(img, unit);
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(img, Math.round(x), Math.round(cy - h / 2), Math.round(w), Math.round(h));
}

function loadedIcons(urls: string[], opts: DrawOptions) {
  return urls.map((u) => opts.icon(u)).filter((i): i is HTMLImageElement => i !== null);
}

function iconRowWidth(count: number, unit: number, gap: number) {
  return count * SLOT_UNITS * unit + gap * Math.max(0, count - 1);
}

/** The element and card type icons, one slot each, right-aligned at `right`. Returns where the row starts. */
function drawIcons(ctx: CanvasRenderingContext2D, urls: string[], right: number, centerY: number, unit: number, gap: number, opts: DrawOptions): IconRow {
  const icons = loadedIcons(urls, opts);
  const slot = SLOT_UNITS * unit;
  let x = right - iconRowWidth(icons.length, unit, gap);
  const left = x;
  ctx.save();
  icons.forEach((img) => {
    drawIcon(ctx, img, x + (slot - iconBox(img, unit).w) / 2, centerY, unit);
    x += slot + gap;
  });
  ctx.restore();
  return { left: icons.length ? left : right, centerY };
}

// The cost and stat numbers: black with a white outline, sized like the name outline (5 = 5 px outside the letters).
const BADGE_OUTLINE = 5;

/** An icon centered on (cx, cy) with its value on top, like the cost and stats. */
function drawBadge(ctx: CanvasRenderingContext2D, url: string, value: string, cx: number, cy: number, unit: number, opts: DrawOptions, dy = 0) {
  const img = opts.icon(url);
  ctx.save();
  if (img) drawIcon(ctx, img, cx - iconBox(img, unit).w / 2, cy, unit);
  const text = value.trim();
  if (text) {
    ctx.font = `${BADGE_FONT}px ${RULES_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const y = cy + dy + BADGE_FONT * 0.35;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = BADGE_OUTLINE * 2;
    ctx.strokeText(text, cx, y);
    ctx.fillStyle = "#111111";
    ctx.fillText(text, cx, y);
  }
  ctx.restore();
}

function iconWidth(opts: DrawOptions, url: string, unit: number, fallback: number) {
  const img = opts.icon(url);
  return img ? iconBox(img, unit).w : fallback;
}

const COST_Y = 1133;
const STAT_Y = 1139;
// Card pixels per art pixel.
const ICON_UNIT = 8.6;
const COST_UNIT = 10;
const DURATION_UNIT = 10.4;
const STAT_UNIT = 8.8;
// Heroes' stats sit a little left of the middle on the cards.
const HERO_STATS_X = 405;

/** Costs at the bottom left, and stats or duration at the bottom right (or centered for heroes). */
function drawBottomRow(ctx: CanvasRenderingContext2D, design: CardDesign, kit: CardKit, opts: DrawOptions) {
  const fields = typeFields(design.type);
  if (fields.cost) {
    let x = 77;
    ctx.font = `${BADGE_FONT}px ${RULES_FONT}`;
    for (const [url, value] of [
      [kit.icons.sun, design.sun],
      [kit.icons.nutrient, design.nutrient],
    ] as const) {
      if (!value.trim()) continue;
      // Long values like "X+1" are wider than the icon; the next badge goes after the wider one.
      const w = Math.max(iconWidth(opts, url, COST_UNIT, 70), ctx.measureText(value.trim()).width + BADGE_OUTLINE * 2);
      drawBadge(ctx, url, value, x + w / 2, COST_Y, COST_UNIT, opts);
      x += w + 14;
    }
  }
  if (fields.duration && design.duration.trim()) {
    drawBadge(ctx, kit.icons.duration, design.duration, 794, COST_Y, DURATION_UNIT, opts);
  }
  // [icon, value, how far to nudge the value up or down]
  type Stat = [string, string, number];
  const stats: Stat[] = [];
  if (fields.attack && design.attack.trim()) stats.push([kit.icons.attack, design.attack, 0]);
  // The heart's middle is above its center.
  if (fields.health && design.health.trim()) stats.push([kit.icons.health, design.health, -4]);
  if (stats.length === 0) return;
  const widths = stats.map(([url]) => iconWidth(opts, url, STAT_UNIT, 80));
  const gap = 0;
  const total = widths.reduce((a, b) => a + b, 0) + gap * (stats.length - 1);
  // Heroes have their Posture in the middle; minions their stats at the bottom right.
  let x = design.type === "hero" ? HERO_STATS_X - total / 2 : 804 - total;
  const y = design.type === "hero" ? 1128 : STAT_Y;
  stats.forEach(([url, value, dy], i) => {
    drawBadge(ctx, url, value, x + widths[i] / 2, y, STAT_UNIT, opts, dy);
    x += widths[i] + gap;
  });
}

function inkFor(style: CardStyle["textStyle"]): InkStyle {
  if (style === "dark-outline") return { ink: "#111111", outline: "#ffffff", outlineWidth: 4 };
  if (style === "light-outline") return { ink: "#ffffff", outline: "#111111", outlineWidth: 4 };
  return { ink: "#1a1a1a", outline: null, outlineWidth: 0 };
}

function iconUrls(design: CardDesign, kit: CardKit) {
  const elements = design.elements
    .map((id) => kit.elements.find((e) => e.id === id)?.icon)
    .filter((u): u is string => !!u);
  return [...elements, kit.icons[design.type]];
}

/** Draws a card onto a canvas of CARD_PX size. */
export function drawCard(ctx: CanvasRenderingContext2D, design: CardDesign, kit: CardKit, opts: DrawOptions) {
  const v = design.style;
  const layout = v.layout;
  const colors = frameColors(design, kit);
  ctx.save();
  ctx.clearRect(0, 0, W, H);

  // Background, frame and picture.
  if (layout === "classic") {
    ctx.fillStyle = CARD_GRAY;
    ctx.fillRect(0, 0, W, H);
    drawClassicFrame(ctx, design, kit);
    ctx.fillStyle = "#e2e2e2";
    ctx.fillRect(ART_BORDER.x, ART_BORDER.y, ART_BORDER.w, ART_BORDER.h);
    drawArt(ctx, artRect("classic"), v, opts);
    ctx.fillStyle = CARD_GRAY;
    ctx.fillRect(RULES_BOX.x, RULES_BOX.y, RULES_BOX.w, RULES_BOX.h);
    ctx.strokeStyle = "rgb(255 255 255 / 0.45)";
    ctx.lineWidth = 2;
    ctx.strokeRect(RULES_BOX.x + 1, RULES_BOX.y + 1, RULES_BOX.w - 2, RULES_BOX.h - 2);
  } else {
    ctx.fillStyle = v.border || (layout === "showcase" ? colors.border : CARD_GRAY);
    ctx.fillRect(0, 0, W, H);
    drawArt(ctx, artRect(layout), v, opts);
  }

  // Icons, in the corner tab on showcase cards.
  const urls = iconUrls(design, kit);
  let row: IconRow;
  if (layout === "showcase") {
    const gap = 8;
    const total = iconRowWidth(loadedIcons(urls, opts).length, ICON_UNIT, gap);
    const tabLeft = Math.min(W - 160, 850 - total - 50);
    ctx.fillStyle = v.border || colors.border;
    ctx.beginPath();
    ctx.roundRect(tabLeft, -60, W - tabLeft + 60, 167 + 60, [0, 0, 0, 110]);
    ctx.fill();
    row = drawIcons(ctx, urls, 850, 90, ICON_UNIT, gap, opts);
    row = { ...row, left: tabLeft };
  } else {
    row = drawIcons(ctx, urls, 838, 83, ICON_UNIT, 4, opts);
  }

  // Name.
  const font = nameFont(v.nameFont);
  const name = design.name.trim() || (opts.hint ? "Card name" : "");
  if (name) {
    const showcase = layout === "showcase";
    const x = showcase ? 40 : 44;
    drawLine(
      ctx,
      name,
      fontStack(font),
      (showcase ? 64 : 50) * font.scale,
      x,
      showcase ? 104 : 99,
      row.left - (showcase ? 14 : 20) - x,
      v.nameFill,
      v.nameOutline,
      v.nameOutlineWidth,
    );
  }

  // Rules text.
  if (design.rules.trim()) {
    const runs = parseRules(design.rules, kit);
    const ink = inkFor(v.textStyle);
    if (layout === "classic") {
      const top = 694;
      const layoutBox = layoutText(ctx, runs, RULES_FONT, RULES_SIZE, 746, 1082 - top, LINE_HEIGHT);
      drawLayout(ctx, layoutBox, runs, RULES_FONT, 66, top, ink);
    } else {
      const bottom = Math.min(H - 60, Math.max(H * 0.4, v.textBottom * H));
      const minTop = H * 0.2;
      const left = layout === "showcase" ? 60 : 62;
      const layoutBox = layoutText(ctx, runs, RULES_FONT, RULES_SIZE, 755, bottom - minTop, LINE_HEIGHT);
      drawLayout(ctx, layoutBox, runs, RULES_FONT, left, bottom - layoutBox.lines.length * layoutBox.lineHeight, ink);
    }
  }

  drawBottomRow(ctx, design, kit, opts);
  ctx.restore();
}

/** The card as an image file: WebP where the browser can make one (much smaller), else PNG. */
export async function renderCardBlob(design: CardDesign, kit: CardKit, opts: DrawOptions): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw cards.");
  drawCard(ctx, design, kit, { ...opts, hint: undefined });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
  if (blob && blob.type === "image/webp") return blob;
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) throw new Error("Couldn't make the card's image.");
  return png;
}

// ---- Images ---------------------------------------------------------------

const images = new Map<string, Promise<HTMLImageElement>>();
const loaded = new Map<string, HTMLImageElement>();

/** Loads an image once and keeps it. Rejects if it can't be loaded. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  let p = images.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      // Same-origin and data: URLs don't need it; it keeps other hosts' images from tainting the canvas.
      if (/^https?:/i.test(url)) img.crossOrigin = "anonymous";
      img.onload = () => {
        loaded.set(url, img);
        resolve(img);
      };
      img.onerror = () => {
        images.delete(url);
        reject(new Error(`Couldn't load ${url}`));
      };
      img.src = url;
    });
    images.set(url, p);
  }
  return p;
}

/** An image already loaded with loadImage, or null. */
export function loadedImage(url: string): HTMLImageElement | null {
  return loaded.get(url) ?? null;
}
