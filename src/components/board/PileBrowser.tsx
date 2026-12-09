"use client";

import { useSelf, useStorage } from "@liveblocks/react/suspense";
import { useEffect, useRef, useState } from "react";
import { CardImage } from "./CardArt";
import { CopyCardJsonButton } from "./cardMaker/copyJson";
import { Icon } from "./Icon";
import type { Card } from "./types";

const THUMB_HEIGHT = 96;
// The preview is this tall, or under half the window on short screens, and never wider than PREVIEW_MAX_WIDTH.
const PREVIEW_HEIGHT = 380;
const PREVIEW_MAX_WIDTH = 480;
// Swiping the preview at least this far moves to the next or previous card.
const SWIPE_DISTANCE = 40;
const HAND_THUMB_HEIGHT = 80;

// Where a card from your hand goes into the pile.
type Where = "top" | "bottom" | "random" | "at";
const WHERE_OPTIONS: { id: Where; name: string }[] = [
  { id: "top", name: "Top" },
  { id: "at", name: "Position…" },
  { id: "bottom", name: "Bottom" },
  { id: "random", name: "Random" },
];

function previewSize(card: Card, maxHeight: number) {
  const scale = Math.min(maxHeight / card.height, PREVIEW_MAX_WIDTH / card.width);
  return { width: Math.round(card.width * scale), height: Math.round(card.height * scale) };
}

/**
 * Shows every card in a pile, top first, so you can take any of them, or put a card from your hand
 * in at any position. Only you see this.
 */
export function PileBrowser({
  pileId,
  startWithInsert = false,
  onClose,
  onTake,
  onInsert,
}: {
  pileId: string;
  // Opened to insert a card: starts scrolled to that part.
  startWithInsert?: boolean;
  onClose: () => void;
  onTake: (index: number, to: "hand" | "board") => void;
  // Moves your hand's card `handIndex` into the pile, `position` cards from the top (null = random).
  onInsert: (handIndex: number, position: number | null) => void;
}) {
  const pile = useStorage((root) => {
    const l = root.layers[pileId];
    return l?.type === "pile" ? l : null;
  });
  const cards = useStorage((root) => root.piles?.[pileId]) ?? [];
  // Position counted from the top of the pile. Clamped below because cards can be taken while this is open.
  const [position, setPosition] = useState(0);
  const [previewHeight] = useState(() => Math.min(PREVIEW_HEIGHT, Math.round(window.innerHeight * 0.45)));
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const swipeStartX = useRef<number | null>(null);
  const myId = useSelf((me) => me.id);
  const hand = useStorage((root) => root.hands?.[myId]) ?? [];
  const [where, setWhere] = useState<Where>(startWithInsert ? "at" : "top");
  // "Position…": the inserted card becomes this many cards from the top, counting from 1.
  const [at, setAt] = useState(1);
  const [inserted, setInserted] = useState<string | null>(null);
  const insertRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (startWithInsert) insertRef.current?.scrollIntoView({ block: "nearest" });
  }, [startWithInsert]);

  // Someone else deleted the pile while it was open.
  useEffect(() => {
    if (pile === null) onClose();
  }, [pile, onClose]);

  const count = cards.length;
  const current = Math.max(0, Math.min(position, count - 1));

  useEffect(() => {
    thumbRefs.current[current]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [current]);

  if (!pile) return null;

  // Top first: position 0 is the last card in storage.
  const index = count - 1 - current;
  const card = count > 0 ? cards[index] : null;
  const size = card ? previewSize(card, previewHeight) : null;

  // The position the inserted card will take, counted from the top starting at 0; null for random.
  const atPosition = Math.max(0, Math.min(at - 1, count));
  const insertAt = where === "top" ? 0 : where === "bottom" ? count : where === "at" ? atPosition : null;

  function insert(handIndex: number) {
    onInsert(handIndex, insertAt);
    if (insertAt === null) {
      setInserted("Put in at a random spot.");
      return;
    }
    // Shows the card where it went.
    setPosition(insertAt);
    setInserted(insertAt === 0 ? "Put on top." : insertAt === count ? "Put at the bottom." : `Put in as card ${insertAt + 1} from the top.`);
  }

  /** Moves `step` cards down the pile (up when negative), stopping at either end. */
  function moveBy(step: number) {
    setPosition(Math.max(0, Math.min(current + step, count - 1)));
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        // The slider moves itself with the arrow keys.
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          moveBy(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-labelledby="browse-title"
        className="flex max-h-full w-full max-w-4xl flex-col overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6"
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 id="browse-title" className="text-lg font-semibold">
            {pile.name} · {count} card{count === 1 ? "" : "s"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100">
            <Icon name="close" />
          </button>
        </div>
        <p className="mb-5 text-sm text-zinc-500">
          Slide or click through the pile, top card first. Only you can see this
          {pile.faceDown ? ", even though the pile is face down" : ""}.
        </p>

        {!card || !size ? (
          <p className="py-10 text-center text-sm text-zinc-500">This pile is empty.</p>
        ) : (
          <>
            <div className="flex flex-col items-center gap-5 rounded-xl bg-zinc-50 p-3 sm:flex-row sm:justify-center sm:gap-10 sm:p-5">
              {/* Swipe left for the next card down, right to go back up. */}
              <div
                className="relative shrink-0 touch-pan-y overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-black/10"
                style={{ width: size.width, height: size.height }}
                onPointerDown={(e) => {
                  swipeStartX.current = e.clientX;
                }}
                onPointerUp={(e) => {
                  const start = swipeStartX.current;
                  swipeStartX.current = null;
                  if (start === null || Math.abs(e.clientX - start) < SWIPE_DISTANCE) return;
                  moveBy(e.clientX < start ? 1 : -1);
                }}
                onPointerCancel={() => {
                  swipeStartX.current = null;
                }}
              >
                <CardImage card={card} width={size.width} height={size.height} />
                {current === 0 && (
                  <span className="absolute left-2 top-2 rounded bg-zinc-900/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    TOP
                  </span>
                )}
              </div>

              <div className="flex flex-col items-center gap-4 sm:items-start">
                <div className="text-center sm:text-left">
                  <p className="text-3xl font-semibold tabular-nums">
                    {current + 1}
                    <span className="text-base font-medium text-zinc-400"> of {count}</span>
                  </p>
                  <p className="mt-1 text-sm text-zinc-500">
                    {current === 0
                      ? "Top of the pile"
                      : current === count - 1
                        ? "Bottom of the pile"
                        : `${current} card${current === 1 ? "" : "s"} above it`}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                  <button
                    type="button"
                    onClick={() => onTake(index, "hand")}
                    className="rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-strong"
                  >
                    To hand
                  </button>
                  <button
                    type="button"
                    onClick={() => onTake(index, "board")}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50"
                  >
                    To board
                  </button>
                  <CopyCardJsonButton key={index} url={card.url} />
                </div>
                <p className="text-xs text-zinc-400">
                  <span className="pointer-coarse:hidden">← → or swipe the card to move through the pile</span>
                  <span className="hidden pointer-coarse:inline">Swipe the card to move through the pile</span>
                </p>
              </div>
            </div>

            {count > 1 && (
              <label className="mt-5 flex items-center gap-3 text-xs font-medium text-zinc-500">
                <span>Top</span>
                <input
                  type="range"
                  min={0}
                  max={count - 1}
                  value={current}
                  onChange={(e) => setPosition(Number(e.target.value))}
                  aria-label="Position in the pile"
                  aria-valuetext={`Card ${current + 1} of ${count}`}
                  className="h-2 flex-1 cursor-pointer accent-brand"
                />
                <span>Bottom</span>
              </label>
            )}

            <ul className="mt-4 flex shrink-0 gap-2 overflow-x-auto px-1 pb-2 pt-1">
              {cards
                .map((c, i) => ({ card: c, index: i }))
                .reverse()
                .map(({ card: c, index: i }, p) => (
                  <li key={i} className="shrink-0">
                    <button
                      ref={(el) => {
                        thumbRefs.current[p] = el;
                      }}
                      type="button"
                      onClick={() => setPosition(p)}
                      aria-label={`Card ${p + 1} of ${count}`}
                      aria-current={p === current}
                      className={`block overflow-hidden rounded-md shadow ring-1 transition ${
                        p === current
                          ? "ring-2 ring-brand ring-offset-2"
                          : "ring-black/10 opacity-60 hover:-translate-y-0.5 hover:opacity-100"
                      }`}
                    >
                      <CardImage card={c} width={Math.round((THUMB_HEIGHT * c.width) / c.height)} height={THUMB_HEIGHT} />
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}

        <section ref={insertRef} aria-labelledby="insert-title" className="mt-5 rounded-xl border border-zinc-200 p-3 sm:p-4">
          <h3 id="insert-title" className="text-sm font-semibold">
            Insert a card from your hand
          </h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Where the card goes" className="flex flex-wrap gap-1 rounded-lg bg-zinc-100 p-0.5">
              {WHERE_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={where === o.id}
                  onClick={() => setWhere(o.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${where === o.id ? "bg-white text-brand shadow-sm ring-1 ring-black/5" : "text-zinc-600 hover:text-zinc-900"}`}
                >
                  {o.name}
                </button>
              ))}
            </div>
            {where === "at" && (
              <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                Card
                <input
                  type="number"
                  min={1}
                  max={count + 1}
                  value={at}
                  onChange={(e) => setAt(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                  className="w-16 rounded-md border border-zinc-300 px-2 py-1 text-sm tabular-nums outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
                from the top
                {count > 0 && (
                  <button
                    type="button"
                    onClick={() => setAt(current + 1)}
                    title="Put it where the card shown above is, just above it"
                    className="ml-1 rounded-md px-1.5 py-1 font-medium text-brand hover:bg-brand/10"
                  >
                    Card shown ({current + 1})
                  </button>
                )}
              </label>
            )}
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            {where === "top"
              ? "The card goes on top of the pile."
              : where === "bottom"
                ? "The card goes at the bottom of the pile."
                : where === "random"
                  ? "The card goes in at a random spot."
                  : atPosition === 0
                    ? "The card goes on top of the pile."
                    : atPosition >= count
                      ? "The card goes at the bottom of the pile."
                      : `The card goes in with ${atPosition} card${atPosition === 1 ? "" : "s"} above it.`}{" "}
            Click a card in your hand to put it in.
          </p>
          {hand.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-zinc-300 px-4 py-5 text-center text-xs text-zinc-500">Your hand is empty.</p>
          ) : (
            <ul aria-label="Your hand" className="mt-3 flex gap-2 overflow-x-auto px-1 pb-2 pt-1">
              {hand.map((c, i) => (
                <li key={i} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => insert(i)}
                    aria-label={`Insert card ${i + 1} of your hand`}
                    className="block overflow-hidden rounded-md shadow ring-1 ring-black/10 transition hover:-translate-y-0.5 hover:ring-2 hover:ring-brand"
                  >
                    <CardImage card={c} width={Math.round((HAND_THUMB_HEIGHT * c.width) / c.height)} height={HAND_THUMB_HEIGHT} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {inserted && (
            <p role="status" className="mt-1 text-xs font-medium text-emerald-700">
              {inserted}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
