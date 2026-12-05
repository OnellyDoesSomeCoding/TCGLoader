// Rules text: markup into colored runs, then word wrap that shrinks the text until it fits.
//
// Markup:
//   [Keyword]            the keyword's colors from the kit; unknown words stay plain.
//   {red:some text}      a named or #hex color, `rainbow`, or a gradient like `#f00>#00f`.
//                        Keywords inside keep their own colors.
// Element names and the kit's phrases are colored wherever they appear in plain text.
import { NAMED_COLORS, RAINBOW, type CardKit, type Colors } from "./design";

/** A stretch of text in one style. `colors` null means the default ink. */
export type Run = { text: string; colors: Colors | null };

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Colors from a markup spec such as `red`, `#c00`, `rainbow` or `red>#00f`, or null if it isn't one. */
export function parseColorSpec(spec: string): Colors | null {
  const s = spec.trim().toLowerCase();
  if (s === "rainbow") return RAINBOW;
  const parts = s.split(">").map((p) => p.trim());
  const colors = parts.map((p) => (HEX.test(p) ? p : NAMED_COLORS[p]));
  return colors.length > 0 && colors.every(Boolean) ? colors : null;
}

type Phrase = { text: string; lower: string; colors: Colors };

function phrasesOf(kit: CardKit): Phrase[] {
  const list = [
    ...kit.phrases.map((p) => ({ text: p.word, colors: p.colors })),
    ...kit.elements.map((e) => ({ text: e.name, colors: [e.text] })),
  ]
    .filter((p) => p.text.trim() && p.colors.length > 0)
    .map((p) => ({ ...p, lower: p.text.toLowerCase() }));
  // Longest first, so "coin flips" wins over "coin flip".
  return list.sort((a, b) => b.text.length - a.text.length);
}

const isWordChar = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/** Plain text split where kit phrases appear, each phrase in its colors. */
function colorPhrases(text: string, base: Colors | null, phrases: Phrase[], out: Run[]) {
  // Inside a {color:…} block, the block's color wins.
  if (base) {
    out.push({ text, colors: base });
    return;
  }
  const lower = text.toLowerCase();
  let plainFrom = 0;
  let i = 0;
  while (i < text.length) {
    const hit = phrases.find(
      (p) =>
        lower.startsWith(p.lower, i) &&
        // Whole words only: "Flora" but not "Floral".
        !(isWordChar(p.text[0]) && isWordChar(text[i - 1])) &&
        !(isWordChar(p.text[p.text.length - 1]) && isWordChar(text[i + p.text.length])),
    );
    if (!hit) {
      i++;
      continue;
    }
    if (i > plainFrom) out.push({ text: text.slice(plainFrom, i), colors: null });
    out.push({ text: text.slice(i, i + hit.text.length), colors: hit.colors });
    i += hit.text.length;
    plainFrom = i;
  }
  if (plainFrom < text.length) out.push({ text: text.slice(plainFrom), colors: null });
}

/** Rules text as runs, with keywords, color markup and phrases resolved. */
export function parseRules(source: string, kit: CardKit): Run[] {
  const keywords = new Map(kit.keywords.map((k) => [k.word.trim().toLowerCase(), k.colors]));
  const phrases = phrasesOf(kit);
  const out: Run[] = [];

  function parse(text: string, base: Colors | null) {
    let plain = "";
    const flush = () => {
      if (plain) colorPhrases(plain, base, phrases, out);
      plain = "";
    };
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === "[") {
        const end = text.indexOf("]", i + 1);
        const newline = text.indexOf("\n", i + 1);
        if (end !== -1 && (newline === -1 || end < newline)) {
          flush();
          const word = text.slice(i + 1, end).trim().toLowerCase();
          const colors = keywords.get(word);
          out.push({ text: text.slice(i, end + 1), colors: colors && colors.length > 0 ? colors : base });
          i = end + 1;
          continue;
        }
      } else if (ch === "{" && !base) {
        const colon = text.indexOf(":", i + 1);
        const end = text.indexOf("}", i + 1);
        const colors = colon !== -1 && end > colon ? parseColorSpec(text.slice(i + 1, colon)) : null;
        if (colors) {
          flush();
          parse(text.slice(colon + 1, end), colors);
          i = end + 1;
          continue;
        }
      }
      plain += ch;
      i++;
    }
    flush();
  }

  parse(source.replace(/\r\n?/g, "\n"), null);
  return out;
}

// ---- Layout ---------------------------------------------------------------

type Segment = { text: string; run: number; width: number };
type Word = { segments: Segment[]; width: number };
type Token = Word | "space" | "newline";

/** A placed piece of text: drawn at (x, baseline) in its run's colors. */
export type PlacedSegment = { text: string; run: number; x: number; width: number };
export type PlacedLine = { segments: PlacedSegment[]; width: number };
export type TextLayout = { lines: PlacedLine[]; size: number; lineHeight: number; fits: boolean };

function tokenize(runs: Run[]): { run: number; text: string }[][] {
  // Words are made of pieces that may come from several runs ("[Spiky]," is two runs, one word).
  const words: { run: number; text: string }[][] = [];
  let current: { run: number; text: string }[] = [];
  const push = () => {
    if (current.length) words.push(current);
    current = [];
  };
  runs.forEach((r, run) => {
    for (const part of r.text.split(/(\n| +)/)) {
      if (!part) continue;
      if (part === "\n") {
        push();
        words.push([{ run: -2, text: "\n" }]);
      } else if (part.startsWith(" ")) {
        push();
        words.push([{ run: -1, text: " " }]);
      } else current.push({ run, text: part });
    }
  });
  push();
  return words;
}

function measureTokens(ctx: CanvasRenderingContext2D, words: { run: number; text: string }[][]): Token[] {
  return words.map((pieces) => {
    if (pieces[0].run === -2) return "newline";
    if (pieces[0].run === -1) return "space";
    const segments = pieces.map((p) => ({ ...p, width: ctx.measureText(p.text).width }));
    return { segments, width: segments.reduce((sum, s) => sum + s.width, 0) };
  });
}

function wrap(tokens: Token[], spaceWidth: number, maxWidth: number) {
  const lines: PlacedLine[] = [{ segments: [], width: 0 }];
  let overflow = false;
  let pendingSpace = false;
  for (const t of tokens) {
    const line = lines[lines.length - 1];
    if (t === "newline") {
      lines.push({ segments: [], width: 0 });
      pendingSpace = false;
    } else if (t === "space") {
      pendingSpace = line.segments.length > 0;
    } else {
      const gap = pendingSpace ? spaceWidth : 0;
      let target = line;
      let x = line.width + gap;
      if (line.segments.length > 0 && x + t.width > maxWidth) {
        target = { segments: [], width: 0 };
        lines.push(target);
        x = 0;
      }
      if (t.width > maxWidth) overflow = true;
      for (const s of t.segments) {
        target.segments.push({ text: s.text, run: s.run, x, width: s.width });
        x += s.width;
      }
      target.width = x;
      pendingSpace = false;
    }
  }
  return { lines, overflow };
}

/**
 * Lays out runs in a box `maxWidth` wide and at most `maxHeight` tall, shrinking from `size` down
 * to half of it until the text fits. `font` is the family list.
 */
export function layoutText(
  ctx: CanvasRenderingContext2D,
  runs: Run[],
  font: string,
  size: number,
  maxWidth: number,
  maxHeight: number,
  lineHeightEm: number,
): TextLayout {
  const words = tokenize(runs);
  let s = size;
  for (;;) {
    ctx.font = `${s}px ${font}`;
    const tokens = measureTokens(ctx, words);
    const { lines, overflow } = wrap(tokens, ctx.measureText(" ").width, maxWidth);
    // Trailing empty lines don't take room.
    while (lines.length > 1 && lines[lines.length - 1].segments.length === 0) lines.pop();
    const lineHeight = s * lineHeightEm;
    const fits = !overflow && lines.length * lineHeight <= maxHeight;
    if (fits || s <= size * 0.5) return { lines, size: s, lineHeight, fits };
    s = Math.max(size * 0.5, s * 0.96);
  }
}

export type InkStyle = { ink: string; outline: string | null; outlineWidth: number };

function paintFor(ctx: CanvasRenderingContext2D, colors: Colors, x0: number, x1: number): string | CanvasGradient {
  if (colors.length === 1 || x1 - x0 < 1) return colors[0];
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
}

/**
 * Draws laid-out text with its first line's top at `top` and lines starting at `left`. Outlines
 * are all drawn before any fill, so one word's outline never covers the next word.
 */
export function drawLayout(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  runs: Run[],
  font: string,
  left: number,
  top: number,
  style: InkStyle,
) {
  ctx.save();
  ctx.font = `${layout.size}px ${font}`;
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  // Norwester's capitals are 0.7 em tall; centering them in the line looks like the cards.
  const baselineOffset = layout.lineHeight / 2 + layout.size * 0.35;
  const placed = layout.lines.map((line, i) => ({ line, y: top + i * layout.lineHeight + baselineOffset }));

  if (style.outline && style.outlineWidth > 0) {
    ctx.strokeStyle = style.outline;
    ctx.lineWidth = style.outlineWidth * 2;
    for (const { line, y } of placed) for (const s of line.segments) ctx.strokeText(s.text, left + s.x, y);
  }
  for (const { line, y } of placed) {
    // A run's gradient spans all of it on this line, even across spaces.
    const extents = new Map<number, [number, number]>();
    for (const s of line.segments) {
      const e = extents.get(s.run);
      extents.set(s.run, e ? [Math.min(e[0], s.x), Math.max(e[1], s.x + s.width)] : [s.x, s.x + s.width]);
    }
    for (const s of line.segments) {
      const colors = runs[s.run]?.colors;
      const [x0, x1] = extents.get(s.run)!;
      ctx.fillStyle = colors ? paintFor(ctx, colors, left + x0, left + x1) : style.ink;
      ctx.fillText(s.text, left + s.x, y);
    }
  }
  ctx.restore();
}

/**
 * One line of text, shrunk to fit `maxWidth`, filled with `colors` (a gradient with 2 or more) and
 * outlined if `outlineWidth` > 0.
 */
export function drawLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
  size: number,
  x: number,
  baseline: number,
  maxWidth: number,
  colors: Colors,
  outline: string,
  outlineWidth: number,
) {
  ctx.save();
  ctx.font = `${size}px ${font}`;
  let width = ctx.measureText(text).width;
  let s = size;
  if (width > maxWidth && width > 0) {
    s = Math.max(size * 0.45, (size * maxWidth) / width);
    ctx.font = `${s}px ${font}`;
    width = ctx.measureText(text).width;
  }
  // Still too wide at the smallest size: squeeze it sideways.
  const squeeze = width > maxWidth ? maxWidth / width : 1;
  ctx.translate(x, baseline);
  ctx.scale(squeeze, 1);
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  if (outlineWidth > 0) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = outlineWidth * 2;
    ctx.strokeText(text, 0, 0);
  }
  ctx.fillStyle = paintFor(ctx, colors.length ? colors : ["#111"], 0, width);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
