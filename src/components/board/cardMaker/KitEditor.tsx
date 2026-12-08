"use client";

import { useRef, useState } from "react";
import { Icon } from "../Icon";
import { ColorSample, ColorStops, Field, Section, inputClass, smallButton } from "./controls";
import { DEFAULT_KIT, keywordTemplate, type CardKit, type ElementDef, type IconSlot, type KeywordDef } from "./design";
import { NAME_FONTS } from "./fonts";

const ICON_SLOTS: { slot: IconSlot; name: string }[] = [
  { slot: "minion", name: "Minion" },
  { slot: "edict", name: "Edict" },
  { slot: "domain", name: "Domain" },
  { slot: "hero", name: "Hero" },
  { slot: "trinket", name: "Trinket" },
  { slot: "sun", name: "Sunlight" },
  { slot: "nutrient", name: "Nutrient" },
  { slot: "attack", name: "Attack" },
  { slot: "health", name: "Health" },
  { slot: "duration", name: "Duration" },
];

// Icons are kept in the kit itself as small images, so they need no upload and always draw.
const MAX_ICON_SIDE = 256;
const MAX_ICON_FILE = 2 * 1024 * 1024;

/** An icon file as a data URL, shrunk if it's big. Small pixel art keeps every pixel. */
async function iconDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_ICON_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function IconButton({ src, label, onPick }: { src: string; label: string; onPick: (dataUrl: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        title={`${label}: click to upload a new icon`}
        aria-label={`Change the ${label} icon`}
        onClick={() => ref.current?.click()}
        className="grid size-10 shrink-0 place-items-center rounded-md border border-zinc-300 bg-zinc-50 hover:border-brand"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny pixel icons, often data: URLs */}
        <img src={src} alt="" className="size-8 object-contain [image-rendering:pixelated]" />
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/png,image/gif,image/webp,image/jpeg,image/svg+xml"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > MAX_ICON_FILE) {
            window.alert("Icons can be up to 2 MB.");
            return;
          }
          try {
            onPick(await iconDataUrl(file));
          } catch {
            window.alert("Couldn't read that image.");
          }
        }}
      />
    </>
  );
}

function WordList({
  items,
  onChange,
  placeholder,
  filter,
  templates = false,
}: {
  items: KeywordDef[];
  onChange: (items: KeywordDef[]) => void;
  placeholder: string;
  filter: string;
  // Keywords have a template: what they do, shown when picking one.
  templates?: boolean;
}) {
  const q = filter.trim().toLowerCase();
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((item, i) =>
        q && !item.word.toLowerCase().includes(q) ? null : (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 p-1.5">
            <input
              value={item.word}
              placeholder={placeholder}
              aria-label="Word"
              onChange={(e) => onChange(items.map((it, j) => (j === i ? { ...it, word: e.target.value } : it)))}
              className={`${inputClass} w-44 flex-none`}
            />
            <ColorStops
              label={item.word || "Word"}
              colors={item.colors}
              rainbow
              onChange={(colors) => onChange(items.map((it, j) => (j === i ? { ...it, colors } : it)))}
            />
            <span className="min-w-0 flex-1 rounded bg-[#d9d9d9] px-2 py-1 text-sm">
              <ColorSample text={item.word || "Sample"} colors={item.colors} />
            </span>
            <button
              type="button"
              aria-label={`Delete ${item.word}`}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-600"
            >
              <Icon name="trash" className="size-4" />
            </button>
            {templates && (
              <input
                value={keywordTemplate(item)}
                placeholder="What it does, e.g. Thorn X Damage back to the attacker"
                aria-label={`What ${item.word || "the keyword"} does`}
                onChange={(e) => onChange(items.map((it, j) => (j === i ? { ...it, template: e.target.value } : it)))}
                className={`${inputClass} basis-full py-1 text-xs`}
              />
            )}
          </div>
        ),
      )}
    </div>
  );
}

/** Edits the board's kit: elements, icons, keyword colors, phrases and the default name font. */
export function KitEditor({ kit, customized, onSave }: { kit: CardKit; customized: boolean; onSave: (kit: CardKit) => void }) {
  const [draft, setDraft] = useState<CardKit>(kit);
  const [saved, setSaved] = useState(kit);
  const [filter, setFilter] = useState("");
  const dirty = draft !== saved;

  // Someone else saved the kit while this was open: show theirs unless there are unsaved edits.
  if (kit !== saved && !dirty) {
    setSaved(kit);
    setDraft(kit);
  }

  const update = (patch: Partial<CardKit>) => setDraft((k) => ({ ...k, ...patch }));
  const updateElement = (i: number, patch: Partial<ElementDef>) =>
    update({ elements: draft.elements.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  function save() {
    const clean: CardKit = {
      ...draft,
      elements: draft.elements.filter((e) => e.name.trim()),
      keywords: draft.keywords.filter((k) => k.word.trim()),
      phrases: draft.phrases.filter((k) => k.word.trim()),
    };
    onSave(clean);
    setSaved(clean);
    setDraft(clean);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <p className="text-sm text-zinc-600">
          The kit is this board&apos;s style for made cards, shared with everyone on the board. Cards already made keep their look.
          {!customized && " This board uses the MeekTCG preset until someone saves a kit."}
        </p>

        <Section
          title="Elements"
          aside={
            <button
              type="button"
              className={smallButton}
              onClick={() =>
                update({
                  elements: [
                    ...draft.elements,
                    {
                      id: `el-${Date.now().toString(36)}`,
                      name: "New element",
                      icon: draft.icons.minion,
                      frame: ["#dddddd", "#555555"],
                      edge: "#444444",
                      border: "#555555",
                      text: "#555555",
                    },
                  ],
                })
              }
            >
              <Icon name="plus" className="size-3.5" /> Element
            </button>
          }
        >
          <div className="flex flex-col gap-2">
            {draft.elements.map((el, i) => (
              <div key={el.id} className="flex flex-wrap items-end gap-3 rounded-lg border border-zinc-200 p-2">
                <IconButton src={el.icon} label={el.name} onPick={(icon) => updateElement(i, { icon })} />
                <Field label="Name">
                  <input value={el.name} onChange={(e) => updateElement(i, { name: e.target.value })} className={`${inputClass} w-28`} />
                </Field>
                <Field label="Frame, top → bottom">
                  <ColorStops label={`${el.name} frame`} colors={el.frame} onChange={(frame) => updateElement(i, { frame })} />
                </Field>
                <Field label="Edge">
                  <ColorStops label={`${el.name} edge`} colors={[el.edge]} max={1} onChange={([edge]) => updateElement(i, { edge })} />
                </Field>
                <Field label="Showcase">
                  <ColorStops label={`${el.name} border`} colors={[el.border]} max={1} onChange={([border]) => updateElement(i, { border })} />
                </Field>
                <Field label="In text">
                  <ColorStops label={`${el.name} text`} colors={[el.text]} max={1} onChange={([text]) => updateElement(i, { text })} />
                </Field>
                <div className="h-12 w-8 shrink-0 rounded border border-zinc-300" style={{ background: `linear-gradient(${el.frame.join(", ")})` }} />
                <button
                  type="button"
                  aria-label={`Delete ${el.name}`}
                  onClick={() => window.confirm(`Delete ${el.name}? Cards already made keep it.`) && update({ elements: draft.elements.filter((_, j) => j !== i) })}
                  className="ml-auto rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-600"
                >
                  <Icon name="trash" className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-2">
            <span className="w-28 text-sm text-zinc-600">No element</span>
            <Field label="Frame">
              <ColorStops label="Neutral frame" colors={draft.neutral.frame} onChange={(frame) => update({ neutral: { ...draft.neutral, frame } })} />
            </Field>
            <Field label="Edge">
              <ColorStops label="Neutral edge" colors={[draft.neutral.edge]} max={1} onChange={([edge]) => update({ neutral: { ...draft.neutral, edge } })} />
            </Field>
          </div>
        </Section>

        <Section title="Card type, cost and stat icons">
          <div className="flex flex-wrap gap-3">
            {ICON_SLOTS.map(({ slot, name }) => (
              <div key={slot} className="flex flex-col items-center gap-1 text-xs text-zinc-600">
                <IconButton src={draft.icons[slot]} label={name} onPick={(src) => update({ icons: { ...draft.icons, [slot]: src } })} />
                {name}
              </div>
            ))}
          </div>
        </Section>

        <Section title="Name font">
          <select value={draft.nameFont} onChange={(e) => update({ nameFont: e.target.value })} className={`${inputClass} max-w-xs`}>
            {NAME_FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </Section>

        <Section
          title={`Keywords (${draft.keywords.length})`}
          aside={
            <div className="flex items-center gap-2">
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find…" className={`${inputClass} w-32 py-1 text-xs`} />
              <button type="button" className={smallButton} onClick={() => update({ keywords: [{ word: "", colors: ["#cc0000"], template: "" }, ...draft.keywords] })}>
                <Icon name="plus" className="size-3.5" /> Keyword
              </button>
            </div>
          }
        >
          <p className="text-xs text-zinc-500">
            <code className="rounded bg-zinc-100 px-1">[Word]</code> in rules text takes these colors. Two or more colors make a gradient.
            The text under each keyword is what it does: it shows when picking the keyword, and can be inserted with it. Use X for numbers that
            change from card to card.
          </p>
          <WordList items={draft.keywords} onChange={(keywords) => update({ keywords })} placeholder="Keyword" filter={filter} templates />
        </Section>

        <Section
          title="Phrases"
          aside={
            <button type="button" className={smallButton} onClick={() => update({ phrases: [{ word: "", colors: ["#cc0000"] }, ...draft.phrases] })}>
              <Icon name="plus" className="size-3.5" /> Phrase
            </button>
          }
        >
          <p className="text-xs text-zinc-500">Colored wherever they appear in rules text, as whole words. Element names are colored too.</p>
          <WordList items={draft.phrases} onChange={(phrases) => update({ phrases })} placeholder="Phrase" filter="" />
        </Section>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 px-4 py-3">
        <button
          type="button"
          onClick={() => window.confirm("Put back the MeekTCG preset? Save to keep it.") && setDraft(DEFAULT_KIT)}
          className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
        >
          Reset to preset
        </button>
        <span className="ml-auto text-sm text-zinc-500">{dirty ? "Unsaved changes" : "Saved"}</span>
        <button type="button" disabled={!dirty} onClick={() => setDraft(saved)} className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-40">
          Discard
        </button>
        <button type="button" disabled={!dirty} onClick={save} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-40">
          Save kit
        </button>
      </div>
    </div>
  );
}
