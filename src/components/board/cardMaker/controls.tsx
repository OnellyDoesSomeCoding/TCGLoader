"use client";

import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { RAINBOW, type Colors } from "./design";

export const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export const smallButton =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border border-zinc-300 px-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40";

/** `#abc` → `#aabbcc`, as color inputs need. */
export function hex6(color: string) {
  const c = color.trim();
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toLowerCase();
  return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : "#000000";
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
      <span>
        {label}
        {hint && <span className="ml-1 font-normal text-zinc-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-t border-zinc-100 pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; name: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-lg bg-zinc-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
            value === o.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

/** One color, or a gradient of up to `max` colors, with + and − to add and remove stops. */
export function ColorStops({
  colors,
  onChange,
  max = 4,
  label,
  rainbow,
}: {
  colors: Colors;
  onChange: (colors: Colors) => void;
  max?: number;
  label: string;
  rainbow?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      {colors.map((c, i) => (
        <input
          key={i}
          type="color"
          value={hex6(c)}
          aria-label={`${label} color ${i + 1}`}
          onChange={(e) => onChange(colors.map((old, j) => (j === i ? e.target.value : old)))}
          className="size-7 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
        />
      ))}
      {colors.length < max && (
        <button
          type="button"
          title="Add a color (makes a gradient)"
          aria-label={`Add a color to ${label}`}
          onClick={() => onChange([...colors, colors[colors.length - 1] ?? "#000000"])}
          className="grid size-7 place-items-center rounded border border-dashed border-zinc-300 text-zinc-500 hover:bg-zinc-50"
        >
          <Icon name="plus" className="size-3.5" />
        </button>
      )}
      {colors.length > 1 && (
        <button
          type="button"
          title="Remove the last color"
          aria-label={`Remove a color from ${label}`}
          onClick={() => onChange(colors.slice(0, -1))}
          className="grid size-7 place-items-center rounded border border-dashed border-zinc-300 text-zinc-500 hover:bg-zinc-50"
        >
          <Icon name="minus" className="size-3.5" />
        </button>
      )}
      {rainbow && (
        <button type="button" title="Rainbow" onClick={() => onChange(RAINBOW)} className={smallButton}>
          Rainbow
        </button>
      )}
    </div>
  );
}

/** A sample of colored text, for keyword lists. */
export function ColorSample({ text, colors }: { text: string; colors: Colors }) {
  const style =
    colors.length > 1
      ? {
          backgroundImage: `linear-gradient(90deg, ${colors.join(", ")})`,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
        }
      : { color: colors[0] };
  return (
    <span className="truncate font-semibold" style={style}>
      {text}
    </span>
  );
}
