"use client";

import { useStorage } from "@liveblocks/react/suspense";
import { memo, useEffect, useRef } from "react";
import { CardBack, CardFaceImage, PileView } from "./CardArt";
import { CounterView } from "./CounterView";
import { ChipView, CoinView, DieView, PawnView, TimerView } from "./GamePieces";
import { arrowHeadPath, isStroke, smoothPath, uprightBox } from "./geometry";
import { MarkdownText } from "./MarkdownText";
import { PackView } from "./PackArt";
import type { Layer, LayerType, Point } from "./types";

// Turned back upright when the board is turned for Player 2, so they stay readable.
// Drawings turn with the board so arrows and circles still point at the right things.
const UPRIGHT_TYPES = new Set<LayerType>(["text", "image", "pile", "counter", "die", "coin", "pawn", "chip", "timer", "pack"]);

/** A card that just came out of a pack: it flies out from `from`, the pack's center, after `delay` ms. */
export type Pop = { from: Point; delay: number };

type LayerViewProps = {
  id: string;
  zoom: number;
  flipped: boolean;
  isEditing: boolean;
  isDropTarget: boolean;
  pop?: Pop;
  // A foil or holo card just played from a hand: it lands with a bounce.
  landing?: boolean;
  onLayerPointerDown: (e: React.PointerEvent, id: string) => void;
  onPileBodyPointerDown: (e: React.PointerEvent, id: string) => void;
  onPileRename: (id: string) => void;
  onCounterStep: (e: React.PointerEvent, id: string, delta: number) => void;
  onCounterEdit: (id: string) => void;
  onCardRotate: (id: string) => void;
  // Double-clicking a kit piece rolls a die, tosses a coin, labels a chip, starts a timer or opens a pack.
  onPieceDoubleClick: (id: string) => void;
  onLayerDoubleClick: (id: string) => void;
  onTextChange: (id: string, text: string, height: number) => void;
  // `height`: how tall the finished text is once shown as Markdown.
  onTextEditEnd: (id: string, height: number | null) => void;
  // Ticks or unticks the task list item that starts at `offset` in the text.
  onTextToggleTask: (id: string, offset: number) => void;
};

export const LayerView = memo(function LayerView({ flipped, pop, landing, ...props }: LayerViewProps) {
  const layer = useStorage((root) => root.layers[props.id]);
  if (!layer) return null;

  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  // Turned layers are drawn upright in their own box, then turned about its center. Strokes' points
  // are already turned.
  const rotation = isStroke(layer) ? 0 : (layer.rotation ?? 0);
  const drawn = rotation ? ({ ...layer, ...uprightBox(layer) } as Readonly<Layer>) : layer;
  let content = <LayerContent layer={drawn} {...props} />;
  if (rotation) content = <g transform={`rotate(${rotation} ${cx} ${cy})`}>{content}</g>;
  // A half turn around its own center leaves the layer's footprint where it was.
  if (flipped && UPRIGHT_TYPES.has(layer.type)) content = <g transform={`rotate(180 ${cx} ${cy})`}>{content}</g>;
  if (!pop) return <g className={landing ? "animate-card-land" : undefined}>{content}</g>;
  // Outside the half turn, so the card flies the right way on a turned board too. The wrapping <g> is
  // there either way, so the card isn't remounted when its animation ends.
  const style = {
    "--pop-x": `${pop.from.x - cx}px`,
    "--pop-y": `${pop.from.y - cy}px`,
    animationDelay: `${pop.delay}ms`,
    transformBox: "fill-box",
    transformOrigin: "center",
  } as React.CSSProperties;
  return (
    <g className="animate-pack-pop" style={style}>
      {content}
    </g>
  );
});

function LayerContent({
  layer,
  id,
  zoom,
  isEditing,
  isDropTarget,
  onLayerPointerDown,
  onPileBodyPointerDown,
  onPileRename,
  onCounterStep,
  onCounterEdit,
  onCardRotate,
  onPieceDoubleClick,
  onLayerDoubleClick,
  onTextChange,
  onTextEditEnd,
  onTextToggleTask,
}: Omit<LayerViewProps, "flipped" | "pop" | "landing"> & { layer: Readonly<Layer> }) {

  const common = {
    onPointerDown: (e: React.PointerEvent) => onLayerPointerDown(e, id),
  };

  switch (layer.type) {
    case "rectangle":
      return (
        <rect
          {...common}
          x={layer.x}
          y={layer.y}
          width={layer.width}
          height={layer.height}
          rx={4}
          fill={layer.fill}
          stroke={layer.stroke}
          strokeWidth={layer.strokeWidth}
        />
      );

    case "ellipse":
      return (
        <ellipse
          {...common}
          cx={layer.x + layer.width / 2}
          cy={layer.y + layer.height / 2}
          rx={layer.width / 2}
          ry={layer.height / 2}
          fill={layer.fill}
          stroke={layer.stroke}
          strokeWidth={layer.strokeWidth}
        />
      );

    case "path":
    case "line":
    case "arrow": {
      const d =
        layer.type === "path"
          ? smoothPath(layer.points)
          : `M ${layer.points[0][0]} ${layer.points[0][1]} L ${layer.points[1][0]} ${layer.points[1][1]}`;
      const head =
        layer.type === "arrow" ? arrowHeadPath(layer.points[0], layer.points[1], layer.strokeWidth) : "";
      return (
        <g {...common} transform={`translate(${layer.x} ${layer.y})`}>
          {/* Wide invisible stroke so thin lines are easy to click. */}
          <path
            d={`${d} ${head}`}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(layer.strokeWidth, 14 / zoom)}
            strokeLinecap="round"
          />
          <path
            d={`${d} ${head}`}
            fill="none"
            stroke={layer.stroke}
            strokeWidth={layer.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case "text":
      return (
        <foreignObject
          {...common}
          onDoubleClick={() => onLayerDoubleClick(id)}
          x={layer.x}
          y={layer.y}
          width={Math.max(layer.width, 1)}
          height={Math.max(layer.height, 1)}
          overflow="visible"
        >
          {isEditing ? (
            <TextEditor
              text={layer.text}
              fontSize={layer.fontSize}
              color={layer.color}
              onChange={(text, height) => onTextChange(id, text, height)}
              onDone={(height) => onTextEditEnd(id, height)}
            />
          ) : (
            <MarkdownText
              text={layer.text}
              fontSize={layer.fontSize}
              color={layer.color}
              onToggleTask={(offset) => onTextToggleTask(id, offset)}
              className="min-h-full w-full cursor-default select-none"
            />
          )}
        </foreignObject>
      );

    case "image": {
      const box = { x: layer.x, y: layer.y, width: Math.max(layer.width, 1), height: Math.max(layer.height, 1) };
      return (
        <g onDoubleClick={() => onCardRotate(id)}>
          {layer.faceDown ? (
            <CardBack {...common} {...box} />
          ) : (
            <CardFaceImage {...common} card={layer} {...box} />
          )}
        </g>
      );
    }

    case "pile":
      return (
        <PileView
          id={id}
          layer={layer}
          zoom={zoom}
          highlighted={isDropTarget}
          onTabPointerDown={common.onPointerDown}
          onBodyPointerDown={(e) => onPileBodyPointerDown(e, id)}
          onTabDoubleClick={() => onPileRename(id)}
        />
      );

    case "counter":
      return (
        <CounterView
          layer={layer}
          onBodyPointerDown={common.onPointerDown}
          onBodyDoubleClick={() => onCounterEdit(id)}
          onStep={(e, delta) => onCounterStep(e, id, delta)}
        />
      );

    case "die":
      return <DieView layer={layer} onPointerDown={common.onPointerDown} onDoubleClick={() => onPieceDoubleClick(id)} />;

    case "coin":
      return <CoinView layer={layer} onPointerDown={common.onPointerDown} onDoubleClick={() => onPieceDoubleClick(id)} />;

    case "pawn":
      return <PawnView layer={layer} onPointerDown={common.onPointerDown} />;

    case "chip":
      return <ChipView layer={layer} onPointerDown={common.onPointerDown} onDoubleClick={() => onPieceDoubleClick(id)} />;

    case "timer":
      return <TimerView layer={layer} onPointerDown={common.onPointerDown} onDoubleClick={() => onPieceDoubleClick(id)} />;

    case "pack":
      return (
        <PackView
          id={id}
          layer={layer}
          zoom={zoom}
          highlighted={isDropTarget}
          onPointerDown={common.onPointerDown}
          onDoubleClick={() => onPieceDoubleClick(id)}
        />
      );
  }
}


function TextEditor({
  text,
  fontSize,
  color,
  onChange,
  onDone,
}: {
  text: string;
  fontSize: number;
  color: string;
  onChange: (text: string, height: number) => void;
  onDone: (renderedHeight: number | null) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // An invisible copy of the text as Markdown, to measure how tall the box is once editing ends.
  const measureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  return (
    <div className="relative h-full w-full">
      <textarea
        ref={ref}
        value={text}
        placeholder="Type something (Markdown works)"
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => {
          const el = e.currentTarget;
          el.style.height = "auto";
          onChange(el.value, el.scrollHeight);
          el.style.height = "";
        }}
        onBlur={() => onDone(measureRef.current ? measureRef.current.offsetHeight : null)}
        onKeyDown={(e) => {
          if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) e.currentTarget.blur();
        }}
        className="block h-full w-full resize-none overflow-hidden bg-transparent p-1 leading-snug outline-none placeholder:text-zinc-400"
        style={{ fontSize, color }}
      />
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0">
        <MarkdownText text={text} fontSize={fontSize} color={color} />
      </div>
    </div>
  );
}
