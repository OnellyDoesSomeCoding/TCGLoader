# TCGLoader

Collaborative whiteboards. Sign up with a username and password, create boards, invite friends by username, and draw on the same board in real time.

**Stack:** Next.js 16 (App Router) · Liveblocks (real-time) · Neon Postgres + Prisma · Vercel Blob (images) · Tailwind CSS

## Features

- **Accounts:** sign up, log in and log out with a username and password (passwords are hashed with bcrypt; sessions are signed, httpOnly cookies).
- **Dashboard:** "My boards" and "Shared with me"; create, rename, delete or leave boards.
- **Sharing:** the owner invites people by username and can remove them. Everyone invited is an editor.
- **Real-time:** live cursors with usernames, avatars of who's online, and outlines around what others have selected.
- **Canvas:**
  - Infinite canvas with pan and zoom.
  - Select by clicking or dragging a box; move, resize, duplicate, bring to front or send to back.
  - **Selection bar:** the bar at the top shows the main actions for what's selected, with the rest bundled into dropdowns: **Pile ▾** for a pile, **Card ▾** for cards, and **⋯** for Save to backpack, Group, Lock, Bring to front and Send to back. Duplicate and Delete stay on the bar. On a phone, the bar keeps the first two actions and moves the rest to the top of the first dropdown. Menus work with the arrow keys and Escape. Color and fill show as dots; click one to pick from the palette.
  - **Groups:** select several parts and click **⋯ → Group** (Ctrl+G) to keep them together. Clicking any part of a group selects all of it, so it moves, resizes and duplicates as one. **Ungroup** (Ctrl+Shift+G) splits it again.
  - The **Cards** button in the toolbar opens a menu with the card tools: upload an image, create a card, upload a card sheet, load images into a pile, new pile, new card pack and new counter.
  - Freehand pen, rectangle, ellipse, line, arrow and text boxes, with colors, fill, stroke width and font size. The eraser shows a ring under the pointer (or your finger) the size of what it takes out.
  - Upload images by file picker, drag and drop, or paste.
  - **Cut a card sheet into cards:** upload an uncut sheet with **Cards → Upload card sheet**, or select any image and click **Card ▾ → Cut into cards**. Set columns × rows (presets include 10 × 7 for Tabletop Simulator decks), plus an optional outer margin and gap between cards in pixels. Each card reuses the uploaded sheet with a crop, so cutting is instant and keeps full quality.
  - Delete, and per-user undo/redo.
- **Create a card** (**Cards → Create a card**, game boards only): design a card in the MeekTCG style and put it on the board. Cards are 74.25 × 105 mm (an A3 sheet cut 4 × 4) and export at 877 × 1240 px (300 DPI) as WebP, or PNG if the browser can't make WebP.
  - **Card types:** minion, edict, trinket, domain and hero. Each type shows its own cost and stat fields (sunlight, nutrients, attack, health or posture, duration).
  - **Elements:** pick up to 3. The first colors the left side and bottom edge of the frame, the last colors the name bar. **Swap** reverses them, and **Custom frame colors** covers hand-made exceptions. Element and card type icons each get the same square slot, so narrow icons line up with wide ones.
  - **Layout:** the switch above the preview picks classic (framed picture with a rules box), full art (for alt arts) or showcase (heroes and trinkets). Switching sets the name and text styling to suit the layout; you can still change the name font, name fill and outline, text style, text position, border, tint and blur.
  - **Picture:** upload one and drag it to move it, and use the wheel, a pinch or the slider to zoom. It always covers its window.
  - **Rules text:** `[Keyword]` uses the keyword's colors, `{red:text}` colors text with a named color, a hex color, `rainbow` or a gradient like `{#f00>#00f:text}`, and element names and phrases such as "flip a coin" are colored automatically. Text shrinks to fit the box. **Insert keyword…** lists the kit's keywords with a search box; hover one (or move to it with the arrow keys) to see what it does, click to insert `[Keyword]`, or click **+ text** (Shift + Enter) to insert what it does too, with its first `X` selected for the number.
  - **Create card** closes the dialog at once and puts a faded placeholder of the card in the middle of the view (only you see it) while the card uploads; then the real card takes its place, for everyone. If an upload fails, the placeholder says so, with **Retry** and **Remove**. The unfinished card is kept in this browser for each board, so closing the dialog loses nothing.
  - **Copy card JSON:** to change a card you made, copy its details and make it again. Select cards made with Create a card and click **Card ▾ → Copy card JSON**; in a pile's **Look through**, click **Copy JSON** under the preview; in a pack's **Edit**, click the copy button beside a card. Then paste into **Create a card** (or Import), change what you like, upload the picture again and create it as a new card. The copy leaves out the picture but keeps how it was framed. Only cards made with Create a card on this board can be copied, not uploaded images, cards made before the card maker kept their details, or cards brought from another board. Element and icon names in the copy come from this board's kit.
  - **Import and export:** **Import** reads cards from a `.json` file (you can also drop the file on the dialog or paste the JSON); **Export** saves the card, or the whole batch, in the same format, which makes a handy template. See [Card JSON format](#card-json-format).
    - One card loads into the editor. Several cards become a **batch**: a list beside the preview, with Previous and Next.
    - **Add pictures** takes many pictures at once and gives each card the one whose file name matches its `picture` field, or else its name (`snapjaw.png`, `Snapjaw Turtle.jpg`). You can still upload or re-crop each card's picture by hand.
    - **Create all** makes every card not yet on the board and places them in rows of 10, as placeholders first like a single card. A card whose upload fails stays a placeholder with **Retry**. The batch, pictures included, is kept in this browser like a single card.
  - **Edit kit:** each board has its own kit, shared by everyone on it: element names, icons and colors, the card type, cost and stat icons, the default name font, keywords (with the text each one stands for, shown when picking a keyword) and phrases. **Reset to preset** brings back the MeekTCG kit.
- **Cards, hands and piles** (any image on the board is a card):
  - **Your hand:** a tray at the bottom of the screen that only you can see. Others see how many cards you hold on your avatar. Drag cards into it, or select cards and click **Add to hand**. Drag a card out onto the board to play it face up, Shift + drag to play it face down, or drop it on a pile. Hover a card in your hand to see a bigger preview.
  - **Player 1 / Player 2:** the switch on top of your hand turns the board 180° so you can sit on the other side of the table, with your side at the bottom. Cards, text, piles and counters stay upright; drawings and arrows turn with the board. Only your view changes, and this browser remembers your side for each board.
  - **Piles** (draw piles, discard piles): create one with **Cards → New pile**, or select cards and click **Card ▾ → Make pile**. Drop cards onto a pile to put them on top. Drag the top card off to put it on the board (Shift + drag puts it face down). Drag the dark name tab to move the pile; double-click the tab to rename it.
  - **Pile actions** (select a pile): Draw, Shuffle and Look through on the bar; Draw several, Take top, Insert (put a card from your hand on top, at the bottom, at a random spot or a number of cards down), Flip, Rename and Clear (removes every card; Undo brings them back) under **Pile ▾**. Look through: only you see the cards; a large preview of one card, with a slider, a strip of small cards and the arrow keys to move through the pile. Also Duplicate (copies the cards too), Delete (deletes its cards too).
  - **Card packs** (boosters): create one with **Cards → New card pack**. A pack is a little bigger than a pile, and taller.
    - **Adding cards:** drop cards onto the pack from the board, your hand or a pile (a whole pile adds all its cards), or drop image files from your computer onto it. Each card starts with weight 1, and a pack takes each card only once.
    - **Edit** (select the pack): name, cover, cards per pack (1 to 20), whether the same card can come up twice in one pack, and each card's **weight**. Bigger weights come up more often; 0 means never. The dialog shows each card's chance per pick, and everyone on the board can see it.
    - **Guarantee:** tag cards as Guarantee in **Edit**, and every pack holds at least one of them.
    - **Finish:** give rare cards a **Foil** or **Holo** finish in **Edit**. They come out of the pack shiny.
    - **Cover:** upload your own, or keep the default foil wrapper, which shows the pack's name and recolors with the color swatches.
    - **Open** (or double-click): the pack tears open for everyone and its cards pop out face down in a ring around it. Flip them one by one with **F**. The pack is used up; **Undo** puts it back.
    - **Make copies…** (under **⋯**) prints more of a pack with the same cards, in rows beside it. **Duplicate** (Ctrl+D) copies a pack's cards too.
  - **Flipping:** press **F** while hovering a card or pile. All face-down cards share one card-back pattern.
  - **Foil and holo cards:** select cards and click the **Plain / Foil / Holo** button to switch their finish. Foil cards get a metallic sheen that sweeps across them; holo cards also get drifting rainbow colors and twinkling sparkles. In your hand and the pile browser, the shine follows your mouse. Played face up from your hand, a foil or holo card lands with a flash for everyone to see (holo ones burst with rainbow sparkles); the **Shine** switch on your hand turns this off for your cards. A card keeps its finish in piles, hands and packs, and face down it looks like any other card. With reduced motion turned on in your system settings, the shine stays still.
- **Backpack:** your own storage for anything you want to bring to other boards, tied to your account. Open it with the **Backpack** button in the toolbar.
  - **Saving:** select anything on the board (cards, piles, packs, dice, counters, drawings, or a mix) and click **⋯ → Save to backpack**, or drag it onto the open backpack. Drag cards from your hand onto it too. Saving makes a copy: what's on the board stays where it was. Piles keep their cards, face up or down, and packs keep their settings, cards, weights, guarantees and finishes.
  - **Kinds:** a lone pile is saved as a **Deck**, a lone pack as a **Pack**, and everything else as an **Asset**. Filter by kind at the top of the backpack.
  - **Placing:** click **Place**, or drag an item from the backpack onto the board. Each time places a new copy, and changing or deleting the item later never changes copies already on boards.
  - **Managing:** rename or delete items, or **Replace with selection** to swap what's inside an item for what's selected. The **Backpack** section of the dashboard does the same, and lets you upload images straight into it, as separate cards (**Upload cards**) or as one deck (**Upload a deck**).
  - **Limits:** 200 items, and each item up to 500 pieces and 1,000 cards per deck or pack.
  - **Board game kit** (the die button under **Cards**): pieces that everyone sees and that recolor with the color swatches.
    - **Die:** double-click or click **Roll** to roll it; every player sees the same result and a tumble. The **d6** action switches between d4, d6, d8, d10, d12 and d20. Select several dice and click **Roll all** to see the total.
    - **Coin:** double-click, click **Toss** or press **F** to toss it for heads or tails.
    - **Pawn:** a playing piece to move around.
    - **Marker chip:** a round token with a short label (up to 8 characters) for damage, status effects or turn order. Double-click to change the label.
    - **Sand timer:** a shared countdown of 30 s, 1 min, 2 min or 5 min. Double-click or click **Start** / **Reset**; it flashes red when time runs out.
  - Hand privacy is "honest": the app never shows other people's hands, but the data is sent to everyone on the board, so a technical user could read it in their browser's developer tools.

### Card JSON format

Everything about a card except its picture. Only `type` and `name` are required; anything left out uses the same defaults as a new card in the dialog. Names are matched without caring about case (`"Ember"`, `"ember"`), and a file can be one card, a list of cards, or this:

```json
{
  "format": "tcgloader-cards",
  "version": 1,
  "cards": [
    {
      "type": "minion",
      "name": "Snapjaw Turtle",
      "elements": ["Gloom", "Dew"],
      "cost": { "sun": 4 },
      "stats": { "attack": 0, "health": 7 },
      "rules": "[Spiky] Thorn 2 Damage back to the attacker
[Evolution] This card gains +1 Attack per nutrition attached",
      "picture": "snapjaw.png"
    },
    {
      "type": "minion",
      "name": "Panther Chameleon",
      "cost": { "sun": 6 },
      "stats": { "attack": 2, "health": 7 },
      "style": { "layout": "full", "nameColor": ["#f59d07", "#e75326"], "textPosition": 0.82, "border": "#000000" },
      "crop": { "x": 0.4, "y": 0.5, "zoom": 1.3 }
    }
  ]
}
```

| Field | Value |
|---|---|
| `type` | `minion`, `edict`, `domain`, `hero` or `trinket` (required) |
| `name` | Up to 60 characters (required) |
| `elements` | Up to 3 element names from the board's kit. The first colors the left side, the last the name bar |
| `rules` | Text with the dialog's markup (`[Keyword]`, `{red:text}`, `{rainbow:text}`); `
` or a list of lines for new lines |
| `cost` | `{ "sun", "nutrients" }`: numbers or short text like `"X+1"` |
| `stats` | `{ "attack", "health" }`, or `"posture"` for heroes |
| `duration` | Domains: a number or `"C"` |
| `frameColors` | `{ "left", "right", "edge" }`: a color or a list of colors each, like **Custom frame colors** |
| `style.layout` | `classic`, `full` or `showcase` (heroes and trinkets start as showcase) |
| `style.nameFont` | A font name from the dialog, like `"Chewy"` |
| `style.nameColor` | A color, a list of colors for a gradient, or `"rainbow"` |
| `style.nameOutline` | `{ "color", "width" }`, width 0 to 12 |
| `style.textStyle` | `dark`, `dark-outline` or `light-outline` |
| `style.textPosition` | 0.4 to 0.95: where the rules end on full art and showcase cards, as a fraction of the height |
| `style.border` | A color, or `"auto"` |
| `style.tint` | `{ "color", "strength" }`, strength 0 to 0.9 |
| `style.blur` | 0 to 30 |
| `picture` | The picture's file name, for **Add pictures** to match |
| `crop` | `{ "x", "y", "zoom" }`: where the picture is framed (`x` and `y` 0 to 1, the center of the view) |

A full example with every card type and field is in [`public/cardmaker/example-cards.json`](public/cardmaker/example-cards.json) (the running app serves it at `/cardmaker/example-cards.json`).

Colors are `#rgb`, `#rrggbb` or a color name from the rules markup. Mistakes (an unknown element, a missing type) stop the import and list every problem with its card; small things (a value out of range, an unknown field) are fixed or ignored and shown as warnings. A file holds at most 300 cards and 1 MB.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| V / H / P / T | Select / Pan / Pen / Text |
| R / O / L / A | Rectangle / Ellipse / Line / Arrow |
| Space + drag, middle mouse | Pan |
| Scroll / Ctrl + scroll | Pan / Zoom |
| Shift while drawing | Square shapes, 45° lines |
| Shift + click | Add to / remove from selection |
| Delete / Backspace | Delete selection |
| Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) | Undo / Redo |
| Ctrl+A / Ctrl+D | Select all / Duplicate |
| Ctrl+G / Ctrl+Shift+G | Group / Ungroup |
| Double-click text | Edit text |
| Double-click a pack | Open it |
| F (while hovering) | Flip a card or pile, toss a coin |
| Shift + drag from hand or pile | Play the card face down |
| Esc | Deselect |

### Phones and tablets

The board works with touch. On phones the toolbar is shorter (text and shapes share one button), and held upright it sits at the bottom under your hand.

| Gesture | Action |
| --- | --- |
| Two fingers | Pinch to zoom, drag to pan (also stops a drawing or drag the first finger started) |
| One finger on empty board | Pan; a tap deselects |
| Press and hold empty board, then drag | Select with a box |
| Double-tap | Same as double-click: roll a die, edit text, rename a pile, turn a card |
| **Select more** (with something selected) | Tap layers to add them to the selection or take them out; drag to move them all |
| **Face down** (on your hand) | Cards you play from your hand or drag off a pile land face down, like Shift + drag |
| Press and hold a card in your hand | Bigger preview |
| Swipe sideways along your hand | Scroll through it; drag a card up to play it |
| Swipe the card in **Look through** | Next or previous card |

Flip, Rotate, Group, Delete and the pile actions are all buttons on the bar that appears when something is selected.

## Setup

### 1. Create the services

1. **Neon:** create a project at [neon.tech](https://neon.tech) and copy the **pooled** connection string.
2. **Liveblocks:** create a project at [liveblocks.io](https://liveblocks.io) and copy its **secret key** (`sk_...`).
3. **Vercel Blob:** in your Vercel project, open **Storage → Create → Blob**, choose **public** access, and copy `BLOB_READ_WRITE_TOKEN`.

### 2. Configure environment variables

```bash
cp .env.example .env
```

Fill in the 4 values in `.env`. For `SESSION_SECRET`, use a long random string (`openssl rand -base64 32`).

### 3. Install and create the database tables

```bash
npm install        # also generates the Prisma client
npm run db:push    # creates the tables in Neon
npm run dev
```

Open http://localhost:3000.

> Image uploads need `BLOB_READ_WRITE_TOKEN` to be set locally too.

## Deploying to Vercel

1. Push this repo to GitHub and import it in Vercel.
2. Add the same 4 environment variables in **Project → Settings → Environment Variables**. Connecting the Blob store to the project adds `BLOB_READ_WRITE_TOKEN` automatically.
3. Deploy. `npm install` runs `prisma generate` during the build. Run `npm run db:push` from your machine whenever `prisma/schema.prisma` changes.

## Project layout

```
prisma/schema.prisma          User, Board, BoardMember, BackpackItem tables
src/proxy.ts                  Redirects signed-out users away from protected pages
src/liveblocks.config.ts      Types for Liveblocks presence and storage
src/lib/                      Database client, sessions, board access checks, backpack reads
src/app/actions/              Server actions (auth, boards, sharing, backpack)
src/app/api/liveblocks-auth/  Lets a user into a board's Liveblocks room only if they have access
src/app/api/upload/           Issues Vercel Blob upload tokens for board members and backpack uploads
src/app/dashboard/            Board list and backpack
src/app/board/[id]/           Board page
src/components/board/         Canvas, layers, toolbar, share dialog
src/components/board/cardMaker/  Create a card: design and kit (design.ts), canvas renderer (render.ts), rules markup (richText.ts), card JSON (cardJson.ts), fonts, dialog
public/cardmaker/icons/       Pixel-art icons for the default card kit
```

### How board data is stored

- **Postgres** stores users, boards, who has access, and each user's backpack (`BackpackItem`: the saved layers with their cards, in the format described in `src/components/board/backpack.ts`).
- **Liveblocks** stores each board's contents in a room called `board:<id>`. `layers` maps layer ids to shapes, and `layerIds` holds the paint order. `piles`, `hands` and `packs` hold the cards in each pile, hand and pack. `cardKit` holds the board's card maker kit, if someone has edited it, and `madeCards` holds how each made card was made (its design), keyed by its image URL, so it can be copied as JSON. Opening a pack also sends a `packOpened` room event, so everyone sees the rip, and playing a foil or holo card from a hand sends `cardPlayed`, so everyone sees it shine.
- **Vercel Blob** stores uploaded images. Layers keep only the image URL.
- **IndexedDB** (in the browser) keeps the unfinished card or batch from **Create a card**, one per board, with each picture stored once.
