// Fonts for made cards. Only the card maker imports this, and nothing is preloaded, so the board
// doesn't download any of them until a card is drawn with it.
import {
  Bangers,
  Bungee,
  Chewy,
  Creepster,
  DM_Serif_Display,
  Great_Vibes,
  Lilita_One,
  Lobster,
  Luckiest_Guy,
  Oswald,
  Permanent_Marker,
  Pixelify_Sans,
  Press_Start_2P,
  Silkscreen,
} from "next/font/google";
import localFont from "next/font/local";

const norwester = localFont({ src: "./fonts/norwester.otf", preload: false, adjustFontFallback: false });
// Norwester has no [ ] < > * { } | ~, so those come from Oswald, which is condensed like it.
const oswald = Oswald({ subsets: ["latin"], preload: false });
const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], preload: false });
const chewy = Chewy({ weight: "400", subsets: ["latin"], preload: false });
const lobster = Lobster({ weight: "400", subsets: ["latin"], preload: false });
const greatVibes = Great_Vibes({ weight: "400", subsets: ["latin"], preload: false });
const dmSerif = DM_Serif_Display({ weight: "400", subsets: ["latin"], preload: false });
const bangers = Bangers({ weight: "400", subsets: ["latin"], preload: false });
const luckiest = Luckiest_Guy({ weight: "400", subsets: ["latin"], preload: false });
const lilita = Lilita_One({ weight: "400", subsets: ["latin"], preload: false });
const bungee = Bungee({ weight: "400", subsets: ["latin"], preload: false });
const creepster = Creepster({ weight: "400", subsets: ["latin"], preload: false });
const pixelify = Pixelify_Sans({ subsets: ["latin"], preload: false });
const silkscreen = Silkscreen({ weight: "400", subsets: ["latin"], preload: false });
const pressStart = Press_Start_2P({ weight: "400", subsets: ["latin"], preload: false });

/** The font's own family, without next/font's fallbacks, so ours can follow it. */
function family(font: { style: { fontFamily: string } }) {
  return font.style.fontFamily.split(",")[0].trim();
}

const OSWALD = family(oswald);

export type CardFont = { id: string; label: string; family: string; scale: number };

// `scale` evens out how big each font looks at the same size, so switching fonts keeps the name
// about as tall.
export const NAME_FONTS: CardFont[] = [
  { id: "norwester", label: "Norwester", family: family(norwester), scale: 1 },
  { id: "marker", label: "Permanent Marker", family: family(marker), scale: 0.95 },
  { id: "chewy", label: "Chewy", family: family(chewy), scale: 1 },
  { id: "lobster", label: "Lobster", family: family(lobster), scale: 1 },
  { id: "greatvibes", label: "Great Vibes (script)", family: family(greatVibes), scale: 1.2 },
  { id: "dmserif", label: "DM Serif Display", family: family(dmSerif), scale: 0.95 },
  { id: "bangers", label: "Bangers", family: family(bangers), scale: 1.05 },
  { id: "luckiest", label: "Luckiest Guy", family: family(luckiest), scale: 0.9 },
  { id: "lilita", label: "Lilita One", family: family(lilita), scale: 0.95 },
  { id: "bungee", label: "Bungee", family: family(bungee), scale: 0.8 },
  { id: "creepster", label: "Creepster", family: family(creepster), scale: 1 },
  { id: "pixelify", label: "Pixelify Sans", family: family(pixelify), scale: 0.95 },
  { id: "silkscreen", label: "Silkscreen", family: family(silkscreen), scale: 0.8 },
  { id: "pressstart", label: "Press Start 2P", family: family(pressStart), scale: 0.62 },
];

export function nameFont(id: string): CardFont {
  return NAME_FONTS.find((f) => f.id === id) ?? NAME_FONTS[0];
}

/** A CSS font family list with fallbacks for characters the font lacks. */
export function fontStack(font: CardFont) {
  return `${font.family}, ${OSWALD}, sans-serif`;
}

/** Rules text, costs and stats. */
export const RULES_FONT = `${family(norwester)}, ${OSWALD}, sans-serif`;

/** Loads the fonts a card needs before it's drawn, so it never comes out in a fallback font. */
export async function loadFonts(nameFontIds: readonly string[]) {
  const families = new Set([family(norwester), OSWALD, ...nameFontIds.map((id) => nameFont(id).family)]);
  // Brackets and the like make sure Oswald's glyphs are fetched as well as the letters'.
  await Promise.all([...families].map((f) => document.fonts.load(`40px ${f}`, "Aa1[]{}").catch(() => [])));
}
