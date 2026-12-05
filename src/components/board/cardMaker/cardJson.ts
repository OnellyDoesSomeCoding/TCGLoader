// Cards as JSON: everything about a card except its picture, which a card can name by file name so a
// batch of pictures can be matched to the cards. Written to be easy to type by hand: names instead of
// ids, matched without caring about case, and every field but `type` and `name` optional.
import {
  CARD_TYPES,
  LAYOUTS,
  MAX_ELEMENTS,
  NAMED_COLORS,
  RAINBOW,
  frameColors,
  layoutDefaults,
  newDesign,
  typeFields,
  typeLayout,
  type ArtCrop,
  type CardDesign,
  type CardKit,
  type CardStyle,
  type CardType,
  type Colors,
  type Layout,
  type TextStyle,
} from "./design";
import { NAME_FONTS } from "./fonts";

export const CARDS_FORMAT = "tcgloader-cards";
export const CARDS_VERSION = 1;
export const MAX_IMPORT_CARDS = 300;
export const MAX_IMPORT_BYTES = 1024 * 1024;

const MAX_NAME = 60;
const MAX_RULES = 1200;
const MAX_VALUE = 6;
const MAX_DURATION = 4;
const MAX_NAME_COLORS = 6;
const MAX_FRAME_COLORS = 4;

/** A card read from JSON, with the file name of its picture if it gave one. */
export type ImportedCard = { design: CardDesign; picture: string };

export type ImportResult = {
  cards: ImportedCard[];
  // Anything here and nothing should be loaded.
  errors: string[];
  // Things that were fixed up or ignored on the way in.
  warnings: string[];
};

// ---- Reading ----------------------------------------------------------------

type Json = Record<string, unknown>;

const CARD_KEYS = ["type", "name", "elements", "rules", "cost", "stats", "duration", "frameColors", "style", "picture", "crop"];
const STYLE_KEYS = ["layout", "nameFont", "nameColor", "nameOutline", "textStyle", "textPosition", "border", "tint", "blur"];
const TEXT_STYLES: TextStyle[] = ["dark", "dark-outline", "light-outline"];

/** Lowercase letters and digits only, for matching names loosely: "Full art" = "full-art" = "fullart". */
export function looseKey(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function describe(value: unknown) {
  if (Array.isArray(value)) return "a list";
  if (value === null) return "null";
  return typeof value === "object" ? "an object" : `${typeof value} ${JSON.stringify(value)}`;
}

/** "#abc", "#aabbcc" or a color name from rules markup, as "#aabbcc". */
function parseColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join("")}`;
  return NAMED_COLORS[looseKey(v)] ?? null;
}

/** Reads one card. Problems go into `errors` and `warnings`, each starting with `label`. */
function readCard(raw: unknown, label: string, kit: CardKit, errors: string[], warnings: string[]): ImportedCard | null {
  const error = (text: string) => errors.push(`${label}: ${text}`);
  const warn = (text: string) => warnings.push(`${label}: ${text}`);
  if (!isObject(raw)) {
    error(`should be an object like { "type": "minion", "name": "…" }, not ${describe(raw)}.`);
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!CARD_KEYS.includes(key)) warn(`unknown field "${key}" was ignored.`);
  }
  const errorsBefore = errors.length;

  // Type and name.
  let type: CardType | null = null;
  if (typeof raw.type !== "string") error(`"type" is missing. Use one of ${CARD_TYPES.map((t) => t.id).join(", ")}.`);
  else {
    type = CARD_TYPES.find((t) => looseKey(t.id) === looseKey(raw.type as string) || looseKey(t.name) === looseKey(raw.type as string))?.id ?? null;
    if (!type) error(`no card type called "${raw.type}". Use one of ${CARD_TYPES.map((t) => t.id).join(", ")}.`);
  }
  let name = "";
  if (typeof raw.name !== "string" || !raw.name.trim()) error(`"name" is missing.`);
  else {
    name = raw.name.trim();
    if (name.length > MAX_NAME) {
      warn(`the name was cut to ${MAX_NAME} characters.`);
      name = name.slice(0, MAX_NAME);
    }
  }
  if (!type) return null;
  const design = newDesign(kit, type);
  design.name = name;
  const fields = typeFields(type);

  // Elements, by name or id.
  if (raw.elements !== undefined) {
    const list = typeof raw.elements === "string" ? [raw.elements] : raw.elements;
    if (!Array.isArray(list)) error(`"elements" should be a list of element names, like ["Ember", "Dew"].`);
    else {
      for (const item of list) {
        const el = typeof item === "string" ? kit.elements.find((e) => looseKey(e.id) === looseKey(item) || looseKey(e.name) === looseKey(item)) : undefined;
        if (!el) {
          error(`no element called ${JSON.stringify(item)}. This board's elements are ${kit.elements.map((e) => e.name).join(", ")}.`);
        } else if (design.elements.includes(el.id)) {
          warn(`${el.name} is listed twice; it's used once.`);
        } else if (design.elements.length >= MAX_ELEMENTS) {
          warn(`a card has at most ${MAX_ELEMENTS} elements; ${el.name} was left out.`);
        } else {
          design.elements.push(el.id);
        }
      }
    }
  }

  // Rules text: one string, or a list of lines.
  if (raw.rules !== undefined) {
    const rules = Array.isArray(raw.rules) && raw.rules.every((l) => typeof l === "string") ? raw.rules.join("\n") : raw.rules;
    if (typeof rules !== "string") error(`"rules" should be text.`);
    else if (rules.length > MAX_RULES) {
      warn(`the rules text was cut to ${MAX_RULES} characters.`);
      design.rules = rules.slice(0, MAX_RULES);
    } else design.rules = rules;
  }

  // Costs, stats and duration: numbers, or short text like "X+1".
  const value = (v: unknown, field: string, max: number): string | null => {
    if (v === undefined || v === null || v === "") return "";
    if (typeof v !== "number" && typeof v !== "string") {
      error(`"${field}" should be a number or short text, not ${describe(v)}.`);
      return null;
    }
    const text = String(v).trim();
    if (text.length > max) {
      warn(`"${field}" was cut to ${max} characters.`);
      return text.slice(0, max);
    }
    return text;
  };
  const group = (key: "cost" | "stats", allowed: Record<string, keyof CardDesign | null>) => {
    const g = raw[key];
    if (g === undefined) return;
    if (!isObject(g)) {
      error(`"${key}" should be an object, like ${key === "cost" ? `{ "sun": 3 }` : `{ "attack": 1, "health": 5 }`}.`);
      return;
    }
    for (const [k, v] of Object.entries(g)) {
      if (!(k in allowed)) {
        warn(`unknown field "${key}.${k}" was ignored.`);
        continue;
      }
      const target = allowed[k];
      const text = value(v, `${key}.${k}`, MAX_VALUE);
      if (text === null || text === "") continue;
      if (!target) warn(`${CARD_TYPES.find((t) => t.id === type)!.name.toLowerCase()} cards have no ${k}; it was ignored.`);
      else (design[target] as string) = text;
    }
  };
  group("cost", {
    sun: fields.cost ? "sun" : null,
    sunlight: fields.cost ? "sun" : null,
    nutrient: fields.cost ? "nutrient" : null,
    nutrients: fields.cost ? "nutrient" : null,
  });
  group("stats", {
    attack: fields.attack ? "attack" : null,
    health: fields.health ? "health" : null,
    posture: fields.health ? "health" : null,
  });
  if (raw.duration !== undefined) {
    const text = value(raw.duration, "duration", MAX_DURATION);
    if (text && !fields.duration) warn(`only domains have a duration; it was ignored.`);
    else if (text) design.duration = text;
  }

  // Frame colors by hand; parts left out come from the elements.
  if (raw.frameColors !== undefined) {
    const f = raw.frameColors;
    if (!isObject(f)) error(`"frameColors" should be an object like { "left": ["#f3763e", "#963e15"], "right": "#c2f3b7", "edge": "#973f15" }.`);
    else {
      const auto = frameColors({ elements: design.elements, custom: null }, kit);
      const stops = (v: unknown, field: string, fallback: Colors): Colors => {
        if (v === undefined) return [...fallback];
        const list = Array.isArray(v) ? v : [v];
        const colors = list.map(parseColor);
        if (colors.length === 0 || colors.some((c) => c === null)) {
          error(`"frameColors.${field}" should be a color like "#f3763e", or a list of them for a gradient.`);
          return [...fallback];
        }
        if (colors.length > MAX_FRAME_COLORS) warn(`"frameColors.${field}" keeps its first ${MAX_FRAME_COLORS} colors.`);
        return (colors as string[]).slice(0, MAX_FRAME_COLORS);
      };
      for (const key of Object.keys(f)) {
        if (!["left", "right", "edge"].includes(key)) warn(`unknown field "frameColors.${key}" was ignored.`);
      }
      design.custom = { left: stops(f.left, "left", auto.left), right: stops(f.right, "right", auto.right), edge: stops(f.edge, "edge", [auto.edge])[0] };
    }
  }

  // Style: the layout first, since it sets the defaults the rest changes.
  if (raw.style !== undefined) {
    if (!isObject(raw.style)) error(`"style" should be an object, like { "layout": "full" }.`);
    else design.style = readStyle(raw.style, type, kit, error, warn);
  }

  if (raw.crop !== undefined) {
    const c = raw.crop;
    if (!isObject(c) || [c.x, c.y, c.zoom].some((n) => n !== undefined && typeof n !== "number")) {
      error(`"crop" should be like { "x": 0.5, "y": 0.5, "zoom": 1 }.`);
    } else {
      const crop: ArtCrop = { ...design.style.crop };
      const fit = (n: unknown, lo: number, hi: number, field: string, fallback: number) => {
        if (typeof n !== "number") return fallback;
        if (n < lo || n > hi) warn(`"crop.${field}" should be between ${lo} and ${hi}.`);
        return Math.min(hi, Math.max(lo, n));
      };
      crop.cx = fit(c.x, 0, 1, "x", crop.cx);
      crop.cy = fit(c.y, 0, 1, "y", crop.cy);
      crop.zoom = fit(c.zoom, 0.2, 6, "zoom", crop.zoom);
      design.style = { ...design.style, crop };
    }
  }

  let picture = "";
  if (raw.picture !== undefined) {
    if (typeof raw.picture !== "string") error(`"picture" should be a file name, like "snapjaw.png".`);
    else picture = raw.picture.trim().slice(0, 200);
  }

  return errors.length > errorsBefore ? null : { design, picture };
}

function readStyle(s: Json, type: CardType, kit: CardKit, error: (t: string) => void, warn: (t: string) => void): CardStyle {
  for (const key of Object.keys(s)) {
    if (!STYLE_KEYS.includes(key)) warn(`unknown field "style.${key}" was ignored.`);
  }
  let layout: Layout = typeLayout(type);
  if (s.layout !== undefined) {
    const found = typeof s.layout === "string" ? LAYOUTS.find((l) => looseKey(l.id) === looseKey(s.layout as string) || looseKey(l.name) === looseKey(s.layout as string)) : undefined;
    if (found) layout = found.id;
    else error(`no layout called ${JSON.stringify(s.layout)}. Use classic, full or showcase.`);
  }
  const style: CardStyle = { ...newStyleFor(layout, kit) };
  const range = (n: unknown, lo: number, hi: number, field: string): number | null => {
    if (n === undefined) return null;
    if (typeof n !== "number" || Number.isNaN(n)) {
      error(`"style.${field}" should be a number from ${lo} to ${hi}.`);
      return null;
    }
    if (n < lo || n > hi) warn(`"style.${field}" should be from ${lo} to ${hi}; ${n} was changed to ${Math.min(hi, Math.max(lo, n))}.`);
    return Math.min(hi, Math.max(lo, n));
  };
  const color = (v: unknown, field: string): string | null => {
    const c = parseColor(v);
    if (!c) error(`"style.${field}" should be a color like "#111111" or a color name.`);
    return c;
  };

  if (s.nameFont !== undefined) {
    const key = typeof s.nameFont === "string" ? looseKey(s.nameFont) : "";
    const font = NAME_FONTS.find((f) => looseKey(f.id) === key || looseKey(f.label) === key || looseKey(f.label.replace(/\(.*\)/, "")) === key);
    if (font) style.nameFont = font.id;
    else warn(`no name font called ${JSON.stringify(s.nameFont)}; the layout's font is used. Fonts: ${NAME_FONTS.map((f) => f.label.replace(/ \(.*\)/, "")).join(", ")}.`);
  }
  if (s.nameColor !== undefined) {
    if (typeof s.nameColor === "string" && looseKey(s.nameColor) === "rainbow") style.nameFill = [...RAINBOW];
    else {
      const list = Array.isArray(s.nameColor) ? s.nameColor : [s.nameColor];
      const colors = list.map(parseColor);
      if (colors.length === 0 || colors.some((c) => c === null)) error(`"style.nameColor" should be a color, a list of colors for a gradient, or "rainbow".`);
      else {
        if (colors.length > MAX_NAME_COLORS) warn(`"style.nameColor" keeps its first ${MAX_NAME_COLORS} colors.`);
        style.nameFill = (colors as string[]).slice(0, MAX_NAME_COLORS);
      }
    }
  }
  if (s.nameOutline !== undefined) {
    const o = typeof s.nameOutline === "number" ? { width: s.nameOutline } : s.nameOutline;
    if (!isObject(o)) error(`"style.nameOutline" should be like { "color": "#111111", "width": 5 }.`);
    else {
      if (o.color !== undefined) style.nameOutline = color(o.color, "nameOutline.color") ?? style.nameOutline;
      const width = range(o.width, 0, 12, "nameOutline.width");
      if (width !== null) style.nameOutlineWidth = Math.round(width);
    }
  }
  if (s.textStyle !== undefined) {
    const found = typeof s.textStyle === "string" ? TEXT_STYLES.find((t) => looseKey(t) === looseKey(s.textStyle as string)) : undefined;
    if (found) style.textStyle = found;
    else error(`"style.textStyle" should be dark, dark-outline or light-outline.`);
  }
  const position = range(s.textPosition, 0.4, 0.95, "textPosition");
  if (position !== null) style.textBottom = position;
  if (s.border !== undefined) {
    if (s.border === "" || (typeof s.border === "string" && looseKey(s.border) === "auto")) style.border = "";
    else style.border = color(s.border, "border") ?? style.border;
  }
  if (s.tint !== undefined) {
    if (!isObject(s.tint)) error(`"style.tint" should be like { "color": "#000000", "strength": 0.3 }.`);
    else {
      if (s.tint.color !== undefined) style.tint = color(s.tint.color, "tint.color") ?? style.tint;
      const strength = range(s.tint.strength, 0, 0.9, "tint.strength");
      if (strength !== null) style.tintAlpha = strength;
    }
  }
  const blur = range(s.blur, 0, 30, "blur");
  if (blur !== null) style.blur = Math.round(blur);
  return style;
}

function newStyleFor(layout: Layout, kit: CardKit): CardStyle {
  return { layout, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, tint: "#000000", tintAlpha: 0, blur: 0, ...layoutDefaults(layout, kit) };
}

/**
 * Reads cards from JSON text: a file with a "cards" list, a bare list of cards, or a single card.
 * If there are any errors, `cards` is empty.
 */
export function parseCards(text: string, kit: CardKit): ImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fail = (message: string): ImportResult => ({ cards: [], errors: [message], warnings: [] });
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return fail(`This isn't valid JSON: ${(e as Error).message}`);
  }

  let list: unknown[];
  if (Array.isArray(data)) list = data;
  else if (isObject(data) && "cards" in data) {
    if (data.format !== undefined && data.format !== CARDS_FORMAT) warnings.push(`The file's "format" is ${JSON.stringify(data.format)}, not "${CARDS_FORMAT}"; reading it anyway.`);
    if (typeof data.version === "number" && data.version > CARDS_VERSION) {
      return fail(`This file was made by a newer version of TCGLoader (format version ${data.version}). Reload the page to update, then try again.`);
    }
    if (!Array.isArray(data.cards)) return fail(`"cards" should be a list of cards.`);
    list = data.cards;
  } else if (isObject(data) && ("type" in data || "name" in data)) list = [data];
  else return fail(`Expected a card, a list of cards, or { "cards": [ … ] }.`);

  if (list.length === 0) return fail("There are no cards in this file.");
  if (list.length > MAX_IMPORT_CARDS) return fail(`This file has ${list.length} cards; at most ${MAX_IMPORT_CARDS} can be imported at once.`);

  const cards: ImportedCard[] = [];
  list.forEach((raw, i) => {
    const name = isObject(raw) && typeof raw.name === "string" && raw.name.trim() ? ` "${raw.name.trim()}"` : "";
    const card = readCard(raw, list.length === 1 ? `Card${name}` : `Card ${i + 1}${name}`, kit, errors, warnings);
    if (card) cards.push(card);
  });
  return errors.length ? { cards: [], errors, warnings } : { cards, errors, warnings };
}

// ---- Writing ----------------------------------------------------------------

/** "3" as the number 3, so files read naturally; anything else ("X+1") stays text. */
function numberOrText(value: string): number | string {
  return /^-?\d+$/.test(value) ? Number(value) : value;
}

function sameColors(a: Colors, b: Colors) {
  return a.length === b.length && a.every((c, i) => c.toLowerCase() === b[i].toLowerCase());
}

/** One card as a JSON-ready object, leaving out whatever matches the defaults. */
export function cardToJson(design: CardDesign, kit: CardKit, picture = ""): Json {
  const fields = typeFields(design.type);
  const card: Json = { type: design.type, name: design.name };
  const elements = design.elements.map((id) => kit.elements.find((e) => e.id === id)?.name ?? id);
  if (elements.length) card.elements = elements;
  if (design.rules.trim()) card.rules = design.rules;

  const cost: Json = {};
  if (fields.cost && design.sun.trim()) cost.sun = numberOrText(design.sun.trim());
  if (fields.cost && design.nutrient.trim()) cost.nutrients = numberOrText(design.nutrient.trim());
  if (Object.keys(cost).length) card.cost = cost;
  const stats: Json = {};
  if (fields.attack && design.attack.trim()) stats.attack = numberOrText(design.attack.trim());
  if (fields.health && design.health.trim()) stats[design.type === "hero" ? "posture" : "health"] = numberOrText(design.health.trim());
  if (Object.keys(stats).length) card.stats = stats;
  if (fields.duration && design.duration.trim()) card.duration = numberOrText(design.duration.trim());

  if (design.custom) {
    const one = (c: Colors) => (c.length === 1 ? c[0] : c);
    card.frameColors = { left: one(design.custom.left), right: one(design.custom.right), edge: design.custom.edge };
  }

  const s = design.style;
  const base = newStyleFor(s.layout, kit);
  const style: Json = {};
  if (s.layout !== typeLayout(design.type)) style.layout = s.layout;
  if (s.nameFont !== base.nameFont) style.nameFont = NAME_FONTS.find((f) => f.id === s.nameFont)?.label.replace(/ \(.*\)/, "") ?? s.nameFont;
  if (!sameColors(s.nameFill, base.nameFill)) style.nameColor = sameColors(s.nameFill, RAINBOW) ? "rainbow" : s.nameFill.length === 1 ? s.nameFill[0] : s.nameFill;
  if (s.nameOutline.toLowerCase() !== base.nameOutline.toLowerCase() || s.nameOutlineWidth !== base.nameOutlineWidth) {
    style.nameOutline = { color: s.nameOutline, width: s.nameOutlineWidth };
  }
  if (s.textStyle !== base.textStyle) style.textStyle = s.textStyle;
  if (s.layout !== "classic" && Math.abs(s.textBottom - base.textBottom) > 1e-6) style.textPosition = Math.round(s.textBottom * 1000) / 1000;
  if (s.border.toLowerCase() !== base.border.toLowerCase()) style.border = s.border || "auto";
  if (s.tintAlpha > 0) style.tint = { color: s.tint, strength: Math.round(s.tintAlpha * 100) / 100 };
  if (s.blur > 0) style.blur = s.blur;
  if (Object.keys(style).length) card.style = style;

  if (picture) card.picture = picture;
  const c = s.crop;
  if (c.cx !== 0.5 || c.cy !== 0.5 || c.zoom !== 1) {
    const r = (n: number) => Math.round(n * 1000) / 1000;
    card.crop = { x: r(c.cx), y: r(c.cy), zoom: r(c.zoom) };
  }
  return card;
}

/** Cards as the text of a .json file. */
export function cardsToJson(cards: { design: CardDesign; picture: string }[], kit: CardKit): string {
  return JSON.stringify(
    { format: CARDS_FORMAT, version: CARDS_VERSION, cards: cards.map((c) => cardToJson(c.design, kit, c.picture)) },
    null,
    2,
  );
}
