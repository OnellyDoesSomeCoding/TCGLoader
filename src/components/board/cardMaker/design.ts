// What a made card is (CardDesign) and the board's style for made cards (CardKit). Plain JSON, so
// the kit can live in Liveblocks storage and a draft in the browser.

/** One card of a 4 × 4 grid on an A3 sheet (297 × 420 mm). */
export const CARD_MM = { width: 74.25, height: 105 };
/** The card at 300 DPI. Four across is 3508 px, exactly A3's width at 300 DPI. */
export const CARD_PX = { width: 877, height: 1240 };

export type CardType = "minion" | "edict" | "domain" | "hero" | "trinket";
export type Layout = "classic" | "full" | "showcase";
/** Rules text: dark ink, dark ink with a white outline, or white ink with a black outline. */
export type TextStyle = "dark" | "dark-outline" | "light-outline";

export const CARD_TYPES: { id: CardType; name: string }[] = [
  { id: "minion", name: "Minion" },
  { id: "edict", name: "Edict" },
  { id: "domain", name: "Domain" },
  { id: "hero", name: "Hero" },
  { id: "trinket", name: "Trinket" },
];

export const LAYOUTS: { id: Layout; name: string }[] = [
  { id: "classic", name: "Classic" },
  { id: "full", name: "Full art" },
  { id: "showcase", name: "Showcase" },
];

/** A color or, with 2 or more, a gradient from left to right (text) or top to bottom (frames). */
export type Colors = string[];

export type ElementDef = {
  id: string;
  name: string;
  icon: string;
  // The frame, top to bottom. The first color is the name bar.
  frame: Colors;
  // The strip under the rules box.
  edge: string;
  // Showcase cards' border and corner tab.
  border: string;
  // The element's name in rules text.
  text: string;
};

export type KeywordDef = {
  word: string;
  colors: Colors;
  // What the keyword does, as a pattern for rules text ("X" stands for a number). Keywords only.
  // Missing on kits saved before templates: the preset's template for the same word is used then.
  template?: string;
};

export type IconSlot = CardType | "sun" | "nutrient" | "attack" | "health" | "duration";

export type CardKit = {
  version: 1;
  elements: ElementDef[];
  // Frame for cards without an element.
  neutral: Pick<ElementDef, "frame" | "edge" | "border">;
  icons: Record<IconSlot, string>;
  // `[Word]` in rules text takes the keyword's colors; unknown bracketed words stay plain.
  keywords: KeywordDef[];
  // Text colored wherever it appears, like "(Applies to both sides)". Element names are added too.
  phrases: KeywordDef[];
  // Name font for new cards.
  nameFont: string;
};

export type ArtCrop = {
  // Center of the picture shown, as fractions of the picture.
  cx: number;
  cy: number;
  // 1 fills the window; smaller fits more of the picture in, bigger zooms in.
  zoom: number;
};

/** How the card looks: its layout, picture crop and name and text styling. */
export type CardStyle = {
  layout: Layout;
  crop: ArtCrop;
  tint: string;
  // 0 (no tint) to 1.
  tintAlpha: number;
  // In card pixels.
  blur: number;
  nameFont: string;
  nameFill: Colors;
  nameOutline: string;
  // 0 means no outline.
  nameOutlineWidth: number;
  textStyle: TextStyle;
  // Full art and showcase: where the rules text ends, as a fraction of the card's height.
  textBottom: number;
  // Full art: the thin border. Showcase: the border and tab. Empty means automatic.
  border: string;
};

export type CustomColors = { left: Colors; right: Colors; edge: string };

export type CardDesign = {
  type: CardType;
  name: string;
  // Element ids, in print order. The first is the frame's left side and edge, the last the name bar.
  elements: string[];
  // Set to color the frame by hand instead of from the elements.
  custom: CustomColors | null;
  rules: string;
  sun: string;
  nutrient: string;
  attack: string;
  health: string;
  duration: string;
  style: CardStyle;
};

export const MAX_ELEMENTS = 3;

const icon = (name: string) => `/cardmaker/icons/${name}.png`;

export const RAINBOW: Colors = ["#e03131", "#f08c00", "#f2c94c", "#2f9e44", "#1c7ed6", "#7048e8"];

/** Names usable in `{name:text}` rules markup, besides hex colors. */
export const NAMED_COLORS: Record<string, string> = {
  red: "#cc0000",
  darkred: "#a82222",
  blue: "#004aad",
  navy: "#1800ad",
  green: "#32961d",
  darkgreen: "#2e6417",
  olive: "#69984d",
  purple: "#7c4485",
  lavender: "#9a7bb0",
  orange: "#c25928",
  yellow: "#edb04a",
  gold: "#c79800",
  brown: "#a87a34",
  pink: "#e64980",
  cyan: "#15a2a4",
  gray: "#6b6b6b",
  grey: "#6b6b6b",
  black: "#1a1a1a",
  white: "#ffffff",
};

// Colors measured from the MeekTCG card sheets; Zephyr has no cards yet, so it's a guess.
const ELEMENTS: ElementDef[] = [
  { id: "ember", name: "Ember", icon: icon("ember"), frame: ["#f3763e", "#963e15"], edge: "#973f15", border: "#c4501f", text: "#c25928" },
  { id: "dew", name: "Dew", icon: icon("dew"), frame: ["#b3fdf8", "#035049"], edge: "#014e49", border: "#004aad", text: "#47938e" },
  { id: "clay", name: "Clay", icon: icon("clay"), frame: ["#f4e7ad", "#c19484", "#45302e"], edge: "#3e2827", border: "#c29f78", text: "#a37c6f" },
  { id: "zephyr", name: "Zephyr", icon: icon("zephyr"), frame: ["#eef3f7", "#7d8fa3"], edge: "#5f7085", border: "#9fb3c8", text: "#7f93a8" },
  { id: "gloom", name: "Gloom", icon: icon("gloom"), frame: ["#d6b1dc", "#4a0655"], edge: "#460151", border: "#630f7e", text: "#662870" },
  { id: "lume", name: "Lume", icon: icon("lume"), frame: ["#fefefc", "#cba640"], edge: "#cca83d", border: "#e0b20c", text: "#c79800" },
  { id: "iron", name: "Iron", icon: icon("iron"), frame: ["#a3a6ad", "#e8eff2"], edge: "#e8eff2", border: "#d9d9d9", text: "#7d8691" },
  { id: "flora", name: "Flora", icon: icon("flora"), frame: ["#c2f3b7", "#256418"], edge: "#246316", border: "#2e6417", text: "#34961d" },
];

const kw = (word: string, ...colors: string[]): KeywordDef => ({ word, colors });
const BLUE = "#004aad";
const RED = "#cc0000";
const DARK_RED = "#a82222";
const OLIVE = "#69984d";
const LAVENDER = "#9a7bb0";
const BROWN_FADE = ["#532521", "#b36753"];
const GREEN_OLIVE = ["#50742d", "#775708"];

// What each keyword does, from the MeekTCG card sheets. Numbers that change from card to card are X.
const KEYWORD_TEMPLATES: Record<string, string> = {
  Taunting: "Attackers may only target this card while it is present",
  Snipe: "This card ignores [Taunting]",
  Wakeful: "This unit doesn't sleep upon summon",
  Pacifist: "This card cannot attack",
  Bulwark: "Can resist X instance of damage",
  Spiky: "Thorn X Damage back to the attacker",
  Fiery: "Every instance of attacks caused by this card, inflict receiver with Burning status for X turns",
  Venomous: "Every instance of attacks caused by this card, inflict receiver with Poison status for X turns",
  Scaredy: "Upon taking X instances of damage, the card will be removed and instantly put in the drop pile",
  Jolting: "When this card is attacked, flip a coin, this card will only take damage if the coin land on {red:Head}",
  Prosper: "If this card is on the board and awake, gain +X Sunlight at the start of your turn",
  Scavenger: "At the start of your turn, if this card is on the field, gain X nutrient",
  Hunter: "Gain X extra nutrient if this card kills another card",
  Evolution: "This card gains +X Attack per nutrition attached",
  Feast: "If this card kills another card, this card gains +X Health",
  Swarm: "If there are X or more of this card on the board, every card under the same name gains +X Attack",
  "Home Turf": "If the field contains a [Sunflower], gain +X Sunlight at the start of your turn for each copy that is present and awake",
  Rebellious: "If this card is awake, it may choose to attack any cards, including teammates {red:(Not immune to [Taunting])}",
  Bounty: "If this minion dies, give its ender +X Sunlight",
  "Bad Luck": "Any coin flips done while this card is awake and on board will fail",
  Potential: "Attach X Nutrients to this card to give it [Taunting]",
  Smelly: "Upon awake, choose 1 summon, it loses -X attack",
  Nutritious: "All of your Plant and fungi cards gain +X Health and gains [Wakeful]",
  "Super Effective": "Every instance of damage this card does, it does x2 Damage to Flora enemies",
  Predator: "This card deals x2 Damage to cards with {darkred:“Ant”} in its name",
  Obstructed: "Players may not place any summons until the end of the domain's duration",
  Delayed: "This card will activate on the opponent's upcoming turn",
  Dusty: "If a card without Clay tries to attack, flip a coin, it may attack successfully if the coin land on {red:Head} (Applies to both sides)",
  Juggernaut: "For every card with {darkred:“Ant”} in its name, this card gains +X Attack and +X Health",
  Leadership:
    "If this card is awake and is on the board, all card with {darkred:“Ant”} in its name that costs X sunlights or over has their cost reduced by 1 sunlight",
  Anthill: "For each health lost, draw X card, if the card has {darkred:“Ant”} in its name, instantly places it onto the board",
  Hardy: "This card is immune to all domain effects",
  Jolly: "Every card on your side of the board that has Ember typing gains +X Attack and +X Health",
  Camouflage: "Upon awaken, select 1 type that is present on field, this card may now also possess that type",
  "Master of Disguise": "This card gains a type from every attacker and every card that this card attacks",
  Colorful: "This card gains +X Attack for every Type the card has",
  Sunlit: "Gain +X Health for every 2 sunlight the player has",
  "Exploding Corpse": "If this card is killed, the attacker is inflicted with Burning status for X turns",
  Agitating: "All summons may target this card, including allies",
  Soggy: "For all cards without Dew and Flora typings, They loses -X Attack",
  Night: "Cards {darkred:without} Gloom typing gains +X Attacks and +X Health but are put to sleep (Applies to both sides)",
  Starry: "Cards with Gloom typing gains [Wakeful] and [Unstoppable] (Applies to both sides)",
  Drought: "Cards with Flora typing loses -X Attack and cards with Ember typing gains +X attack",
  "Morning Sun": "Cards with Ember typing gains [Wakeful] and [Unstoppable]",
  Tangled: "For all cards without {black:Lume} or {black:Flora} typing, they gain [Confused]",
  Steelcasted: "Every cards with Ember, Clay and Iron typing gains +X Attack and +X Health (Applies to both sides)",
  "Immense Intelligence": "Player may pick to shuffle their hand into the deck and redraw on the first turn of a cycle",
  "Hunter's Instinct": "Player may kill one card with {darkred:“Ant”} in its name, gain X extra nutrients and X posture {red:(Works once per turn)}",
  "Gigantic Slurp":
    "You may pick one card from the board if it's your card, bring it up onto your hand, if it's on the enemy side, roll a {yellow:d6}, if you get {yellow:6}, bring it up onto your hand (Works once per turn)",
  "Hurricane Blow":
    "Once per cycle, you may roll a {yellow:d4} on all your opponent's cards, for all cards that got {yellow:4}, bring it up to the opponent's hand",
  Battlefront: "The player is instantly summoned onto the field and sleep for X turns, the player also act as a summon",
  "Glimpse of Peace": "Loses -X Attack if this card kills a card {red:(Reset every cycle)}",
  Adaptability: "When awakened, pick one present typing on the field, this card receives -X Attack from that typing",
  Patriarchy: "This deck may not contain cards with {#3d8fd1:“Queen”} in its name",
  Expertise: "Player may spend X nutrient to pull an enemy's cards on their hand into your's (Works twice per cycle)",
  "Gardening Expert":
    "Player may spend X nutrient to instantly wake a card up, Card also gains +X Attack and +X Health if they possess Flora typing {red:(work once per card)}",
  "Tyrant of the Sea": "Cards with Dew typing costs +X sunlight (Capped at 6) and gains +X Attack and +X Health",
  "Colony of Gloom": "Player gains X extra nutrient if their card dies while possessing Gloom typing",
  Overgrown: "Removes player's hard cap on nutrients, player may also trade X nutrients for 1 sunlight on their turn",
  "Brewing Potential":
    "Once per cycle, you may choose to {red:destroy} one of your fungi or plant card, select 1 passive from the cards to give to any other card on board for the rest of the game",
  "Chef Kiss": "Once per turn, you may spend X nutrients and gain X Player Posture",
  "Hand of the Fallen": "Spend all your nutrients and draw a card for each nutrients spent, discard any card without Flora typing (Works once per cycle)",
  "There are no gods": "If you draw a card with Flora typing, replace it with Gloom typing, the card loses -X Health if it has more than 1 Health",
  Mournful: "For each dead cards (Including enemies) in this cycle, attack an additional time",
  Enrooted: "Player may spend X nutrients to grant a summon [Bulwark] (Works twice per cycle)",
  Spring: "Be shuffled into the deck, upon drawn, double the next X sunlight payouts",
  Autumn: "Act as a passive, upon killing a card with attached nutrients, gain the attached amount (Ignores cap)",
};

const DEFAULT_TEMPLATES = new Map(Object.entries(KEYWORD_TEMPLATES).map(([word, text]) => [word.toLowerCase(), text]));

/**
 * What a keyword does, for its tooltip: the kit's own template, or else the preset's for the same
 * word. An empty template (cleared in the kit) means none.
 */
export function keywordTemplate(keyword: Pick<KeywordDef, "word" | "template">): string {
  return keyword.template ?? DEFAULT_TEMPLATES.get(keyword.word.trim().toLowerCase()) ?? "";
}

// The rulebook's glossary plus the keywords on the cards so far, colored like the cards.
const RAW_KEYWORDS: KeywordDef[] = [
  kw("Taunting", RED),
  kw("Snipe", BLUE),
  kw("Wakeful", BLUE),
  kw("Unstoppable", "#1800ad"),
  kw("Pacifist", OLIVE),
  kw("Bulwark", BLUE),
  kw("Spiky", RED),
  kw("Fiery", "#ff8d4c", "#ffaf69"),
  kw("Venomous", LAVENDER),
  kw("Scaredy", "#7c4485"),
  kw("Jolting", "#6f789f"),
  kw("Prosper", "#3c2c07", "#a77a12"),
  kw("Scavenger", "#9d84ab"),
  kw("Hunter", "#2e6417"),
  kw("Evolution", BLUE),
  kw("Feast", DARK_RED),
  kw("Swarm", RED),
  kw("Home Turf", BLUE),
  kw("Rebellious", "#32961d"),
  kw("Bounty", "#a87a34"),
  kw("Bad Luck", "#4d0000", "#e60000", "#6f0000"),
  kw("Confused", "#aafe4f", "#a068fa", "#e64ee3"),
  kw("Potential", OLIVE),
  kw("Smelly", ...GREEN_OLIVE),
  kw("Nutritious", ...GREEN_OLIVE),
  kw("Super Effective", RED),
  kw("Predator", RED),
  kw("Obstructed", DARK_RED),
  kw("Delayed", OLIVE),
  kw("Dusty", "#a87a34"),
  kw("Juggernaut", "#f0566d", "#cd55a1", "#9853ef"),
  kw("Leadership", ...BROWN_FADE),
  kw("Anthill", ...BROWN_FADE),
  kw("Hardy", ...BROWN_FADE),
  kw("Jolly", "#802502", "#314601", "#3c7b1b"),
  kw("Camouflage", "#8e1d02", "#234c01", "#458523"),
  kw("Master of Disguise", "#f59d07", "#e75326", "#438cf3"),
  kw("Colorful", "#15a2a4", "#65cc6a"),
  kw("Sunlit", "#bc5c2a"),
  kw("Exploding Corpse", "#c55d2b"),
  kw("Agitating", "#a3424f"),
  kw("Soggy", "#2e4078"),
  kw("Night", BLUE),
  kw("Starry", "#f2b705", "#f08c00"),
  kw("Drought", "#e8590c"),
  kw("Morning Sun", "#e03131", "#f08c00"),
  kw("Tangled", "#6b6b2a"),
  kw("Steelcasted", "#5c636a", "#adb5bd"),
  kw("Immense Intelligence", "#2ec4e6", "#5ad1a0", "#a7e86b"),
  kw("Hunter's Instinct", "#1f2a6b", "#cc2a2a"),
  kw("Gigantic Slurp", "#1e88e5", "#5ec8d8"),
  kw("Hurricane Blow", "#5d6f8f", "#8aa4c8"),
  kw("Battlefront", "#8a6a2a"),
  kw("Glimpse of Peace", "#29b6c6", "#7ccf6a", "#e48ad8"),
  kw("Adaptability", "#3b5bdb", "#9c36b5"),
  kw("Patriarchy", "#1c3faa"),
  kw("Expertise", "#f08c00"),
  kw("Gardening Expert", "#2f9e44", "#22b8cf"),
  kw("Tyrant of the Sea", "#22b8cf", "#1c7ed6"),
  kw("Colony of Gloom", "#9bd16b", "#c9a227"),
  kw("Overgrown", "#2f9e44"),
  kw("Brewing Potential", "#3b5bdb", "#7048e8"),
  kw("Chef Kiss", "#e64980"),
  kw("Hand of the Fallen", "#2f6b1f", "#c9a227"),
  kw("There are no gods", "#4c6ef5", "#e64980"),
  kw("Mournful", "#7048e8", "#b197fc"),
  kw("Enrooted", "#5c940d"),
  kw("Spring", "#40c057"),
  kw("Autumn", "#e8590c"),
];

const KEYWORDS: KeywordDef[] = RAW_KEYWORDS.map((k) => (KEYWORD_TEMPLATES[k.word] ? { ...k, template: KEYWORD_TEMPLATES[k.word] } : k));

const PHRASES: KeywordDef[] = [
  kw("Burning", "#c05c2b"),
  kw("Poison", LAVENDER),
  kw("flip a coin", "#edb04a"),
  kw("coin flips", "#edb04a"),
  kw("coin flip", "#edb04a"),
  ...[
    "(Works once per cycle)",
    "(Works once per turn)",
    "(Works once per card)",
    "(Works twice per turn)",
    "(Works twice per cycle)",
    "(Applies to both sides)",
    "(Reset every cycle)",
    "(Ignores cap)",
    "(Capped at 6)",
    "(Including your enemy's)",
  ].map((text) => kw(text, RED)),
];

export const DEFAULT_KIT: CardKit = {
  version: 1,
  elements: ELEMENTS,
  neutral: { frame: ["#a6a6a6", "#a6a6a6"], edge: "#a6a6a6", border: "#a6a6a6" },
  icons: {
    minion: icon("minion"),
    edict: icon("edict"),
    domain: icon("domain"),
    hero: icon("character"),
    trinket: icon("trinket"),
    sun: icon("sun"),
    nutrient: icon("nutrient"),
    attack: icon("damage"),
    health: icon("health"),
    duration: icon("duration"),
  },
  keywords: KEYWORDS,
  phrases: PHRASES,
  nameFont: "norwester",
};

/** The kit a board uses: its own, or the MeekTCG preset until someone saves one. */
export function kitOrDefault(kit: Readonly<CardKit> | null | undefined): CardKit {
  return kit && kit.version === 1 ? (kit as CardKit) : DEFAULT_KIT;
}

export const CARD_GRAY = "#d9d9d9";

/** The card's look when it switches to `layout`. */
export function layoutDefaults(layout: Layout, kit: CardKit): Omit<CardStyle, "layout" | "crop" | "tint" | "tintAlpha" | "blur"> {
  switch (layout) {
    case "classic":
      return {
        nameFont: kit.nameFont,
        nameFill: ["#111111"],
        nameOutline: "#ffffff",
        nameOutlineWidth: 0,
        textStyle: "dark",
        textBottom: 0.87,
        border: "",
      };
    case "full":
      // As on the MeekTCG sheets: black name and rules text, outlined in white.
      return {
        nameFont: kit.nameFont,
        nameFill: ["#111111"],
        nameOutline: "#ffffff",
        nameOutlineWidth: 4,
        textStyle: "dark-outline",
        textBottom: 0.85,
        border: CARD_GRAY,
      };
    case "showcase":
      return {
        nameFont: "chewy",
        nameFill: ["#111111"],
        nameOutline: "#ffffff",
        nameOutlineWidth: 6,
        textStyle: "dark-outline",
        textBottom: 0.875,
        border: "",
      };
  }
}

export function newStyle(layout: Layout, kit: CardKit): CardStyle {
  return {
    layout,
    crop: { cx: 0.5, cy: 0.5, zoom: 1 },
    tint: "#000000",
    tintAlpha: 0,
    blur: 0,
    ...layoutDefaults(layout, kit),
  };
}

/** The layout a card type starts with. */
export function typeLayout(type: CardType): Layout {
  return type === "hero" || type === "trinket" ? "showcase" : "classic";
}

export function newDesign(kit: CardKit, type: CardType = "minion"): CardDesign {
  return {
    type,
    name: "",
    elements: [],
    custom: null,
    rules: "",
    sun: "",
    nutrient: "",
    attack: "",
    health: "",
    duration: "",
    style: newStyle(typeLayout(type), kit),
  };
}

/** Which costs and stats a card type shows. */
export function typeFields(type: CardType) {
  return {
    cost: type === "minion" || type === "edict" || type === "domain",
    attack: type === "minion" || type === "hero",
    health: type === "minion" || type === "hero",
    duration: type === "domain",
  };
}

export type FrameColors = {
  // The first element's side (left strip, band under the art, edge) and the last one's (name bar, right side).
  left: Colors;
  right: Colors;
  edge: string;
  border: string;
};

/** The frame's colors from the card's elements, or its custom colors. */
export function frameColors(design: Pick<CardDesign, "elements" | "custom">, kit: CardKit): FrameColors {
  const elements = design.elements
    .map((id) => kit.elements.find((e) => e.id === id))
    .filter((e): e is ElementDef => e !== undefined);
  const first = elements[0] ?? kit.neutral;
  const last = elements[elements.length - 1] ?? kit.neutral;
  if (design.custom) return { ...design.custom, border: first.border };
  return { left: first.frame, right: last.frame, edge: first.edge, border: first.border };
}

/**
 * How a card from the card maker was made, kept in the board's storage so its details can be copied
 * as JSON. Cards made while editing was possible also carry `art`, their uploaded picture; it's unused.
 */
export type MadeCardRecord = { design: CardDesign; art?: string | null };

/** A file name for the card's image. */
export function fileNameFor(name: string) {
  return name.trim().replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "card";
}

/** A saved design in the current shape. Older drafts had a normal and an alt art version; the normal one is kept. */
export function upgradeDesign(saved: unknown): CardDesign | null {
  if (!saved || typeof saved !== "object") return null;
  const d = saved as CardDesign & { variants?: { normal?: CardStyle & { name?: string } } };
  if (d.style) return d;
  const old = d.variants?.normal;
  if (!old) return null;
  const style: CardStyle & { name?: string } = { ...old };
  delete style.name;
  const rest: typeof d = { ...d };
  delete rest.variants;
  return { ...rest, style };
}
