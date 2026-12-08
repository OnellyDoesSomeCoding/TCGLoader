"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ColorSample } from "./controls";
import { keywordTemplate, type KeywordDef } from "./design";

/** A template as it reads on the card: `{red:Head}` → `Head`. */
function plainText(template: string) {
  return template.replace(/\{[^{}:]+:([^{}]*)\}/g, "$1");
}

/**
 * "Insert keyword…": a searchable list of the kit's keywords. Hovering one (or moving to it with the
 * arrow keys) shows what it does. Clicking inserts `[Word]`; "+ text" inserts its template too.
 */
export function KeywordPicker({
  keywords,
  onInsert,
}: {
  keywords: KeywordDef[];
  onInsert: (word: string, template: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // Where the tooltip sits, in pixels from the top of the list, next to the active keyword.
  const [tipTop, setTipTop] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  // The active keyword, for the scroll handler, which can run before a re-render.
  const activeRef = useRef(0);

  const sorted = useMemo(() => keywords.filter((k) => k.word.trim()).sort((a, b) => a.word.localeCompare(b.word)), [keywords]);
  const q = query.trim().toLowerCase();
  const shown = q ? sorted.filter((k) => k.word.toLowerCase().includes(q)) : sorted;
  const index = Math.min(active, shown.length - 1);
  const current = index >= 0 ? shown[index] : undefined;
  const template = current ? keywordTemplate(current) : "";

  // A press anywhere else closes the list.
  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function activate(i: number, scroll = false) {
    activeRef.current = i;
    setActive(i);
    if (scroll) itemRefs.current[i]?.scrollIntoView({ block: "nearest" });
    placeTip(i);
  }

  /** Lines the tooltip up with keyword `i`, as the list is scrolled now. */
  function placeTip(i: number) {
    const item = itemRefs.current[i];
    const list = listRef.current;
    if (item && list) setTipTop(Math.max(0, item.offsetTop - list.scrollTop));
  }

  function reset() {
    activeRef.current = 0;
    setActive(0);
    setTipTop(0);
  }

  function insert(k: KeywordDef, withText: boolean) {
    onInsert(k.word, withText ? keywordTemplate(k) : "");
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          reset();
        }}
        className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 text-xs text-zinc-700 hover:bg-zinc-50"
      >
        Insert keyword… <span aria-hidden className="text-[9px] text-zinc-400">▼</span>
      </button>

      {open && (
        <div
          className="absolute right-0 top-full z-20 mt-1 flex w-60 flex-col rounded-lg border border-zinc-200 bg-white shadow-lg"
          onKeyDown={(e) => {
            // Escape closes the list, not the whole card maker.
            if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <input
            autoFocus
            value={query}
            placeholder="Find a keyword…"
            aria-label="Find a keyword"
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (shown.length) activate((index + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length, true);
              } else if (e.key === "Enter" && current) {
                e.preventDefault();
                insert(current, e.shiftKey);
              }
            }}
            className="m-1.5 rounded-md border border-zinc-300 px-2 py-1 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
          <div className="relative">
            <ul
              ref={listRef}
              role="listbox"
              aria-label="Keywords"
              onScroll={() => placeTip(activeRef.current)}
              className="relative max-h-64 overflow-y-auto border-t border-zinc-100 py-1"
            >
              {shown.length === 0 && <li className="px-3 py-2 text-xs text-zinc-500">No keyword matches.</li>}
              {shown.map((k, i) => (
                <li
                  key={k.word}
                  ref={(el) => {
                    itemRefs.current[i] = el;
                  }}
                  role="option"
                  aria-selected={i === index}
                  onPointerEnter={() => activate(i)}
                  className={`flex items-center gap-1 px-1 ${i === index ? "bg-zinc-100" : ""}`}
                >
                  <button type="button" onClick={() => insert(k, false)} className="min-w-0 flex-1 truncate px-2 py-1 text-left text-sm">
                    <ColorSample text={k.word} colors={k.colors} />
                  </button>
                  {i === index && keywordTemplate(k) && (
                    <button
                      type="button"
                      title="Insert the keyword with its text"
                      onClick={() => insert(k, true)}
                      className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-brand hover:bg-white"
                    >
                      + text
                    </button>
                  )}
                </li>
              ))}
            </ul>
  
            {current && (
              // Beside the list on wider screens, under it on phones.
              <div
                role="tooltip"
                className="pointer-events-none mx-1.5 mb-1.5 rounded-lg border border-zinc-200 bg-white p-2.5 text-xs leading-relaxed text-zinc-700 shadow-lg sm:absolute sm:right-full sm:m-0 sm:mr-2 sm:w-72"
                style={{ top: tipTop }}
              >
                <span className="font-semibold">
                  [<ColorSample text={current.word} colors={current.colors} />]
                </span>{" "}
                {template ? plainText(template) : <em className="text-zinc-400">No template yet. Add one in Edit kit.</em>}
              </div>
            )}
          </div>
          <p className="border-t border-zinc-100 px-2.5 py-1.5 text-[11px] leading-snug text-zinc-400">
            Click to insert the keyword. <span className="pointer-coarse:hidden">Shift + Enter or </span>+ text adds what it does too.
          </p>
        </div>
      )}
    </div>
  );
}
