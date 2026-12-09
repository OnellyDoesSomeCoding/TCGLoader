"use client";

import { useStorage } from "@liveblocks/react/suspense";
import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { cardsToJson } from "./cardJson";
import { kitOrDefault, upgradeDesign, type CardDesign, type CardKit } from "./design";

/** Puts text on the clipboard. Falls back to the old way where the clipboard API is missing (plain http). */
async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("The browser didn't allow copying.");
}

/**
 * Copies cards' details to the clipboard as card JSON (the card maker's import format), without their
 * pictures. Pasted into Create a card, they come back as new cards. Rejects if copying isn't allowed.
 */
export function copyCardsJson(designs: readonly CardDesign[], kit: CardKit): Promise<void> {
  const cards = designs.flatMap((saved) => {
    const design = upgradeDesign(saved);
    return design ? [{ design, picture: "" }] : [];
  });
  return writeClipboard(cardsToJson(cards, kit));
}

/**
 * A button that copies the card at `url` as JSON, for cards made with Create a card on this board.
 * Shows nothing for other cards. `compact`: an icon button.
 */
export function CopyCardJsonButton({ url, compact = false }: { url: string; compact?: boolean }) {
  const design = useStorage((root) => (root.madeCards?.[url]?.design as CardDesign | undefined) ?? null);
  const storedKit = useStorage((root) => root.cardKit ?? null);
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  if (!design) return null;
  const card = design;

  async function copy() {
    try {
      await copyCardsJson([card], kitOrDefault(storedKit as CardKit | null));
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }

  const label = copied === "done" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy JSON";
  const title = "Copy this card's details (without its picture), to paste into Create a card as a new card";
  if (compact) {
    return (
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? label : "Copy card JSON"}
        title={copied ? label : title}
        className={`grid size-8 place-items-center rounded-md hover:bg-zinc-100 ${copied === "failed" ? "text-red-600" : copied ? "text-brand" : "text-zinc-500 hover:text-zinc-800"}`}
      >
        <Icon name={copied === "done" ? "check" : "copy"} className="size-[18px]" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={copy}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50 ${copied === "failed" ? "text-red-600" : ""}`}
    >
      <Icon name={copied === "done" ? "check" : "copy"} className="size-4" />
      {label}
    </button>
  );
}
