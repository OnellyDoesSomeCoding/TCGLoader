"use client";

import { shallow, useOthersMapped, useStorage } from "@liveblocks/react/suspense";
import { memo, useCallback } from "react";
import { frameBox, frameOf, isStroke, normalizeAngle, rotatePoint, selectionFrame, smoothPath, type Frame } from "./geometry";
import { COARSE_QUERY, useMediaQuery } from "./touch";
import type { Handle, XYWH } from "./types";

const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

// Which way each handle points, in degrees clockwise from east.
const HANDLE_ANGLES: Record<Handle, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
const RESIZE_CURSORS = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
// How far the turn handle sits from the box, in screen pixels.
const ROTATE_HANDLE_GAP = 26;

/** The resize cursor for a handle on a box turned `rotation` degrees. Half turns of the board don't change it. */
function handleCursor(h: Handle, rotation: number) {
  return RESIZE_CURSORS[Math.round(normalizeAngle(HANDLE_ANGLES[h] + rotation) / 45) % 4];
}

function handlePosition(b: XYWH, h: Handle) {
  const x = h.includes("w") ? b.x : h.includes("e") ? b.x + b.width : b.x + b.width / 2;
  const y = h.includes("n") ? b.y : h.includes("s") ? b.y + b.height : b.y + b.height / 2;
  return { x, y };
}

/**
 * The SelectionBox around the layers in `selection`, following them in storage itself, so dragging
 * them redraws only the box and the layers, not the whole board. `turningFrame`, while turning, is
 * drawn instead (the box turns as one, even around several layers). The handlers get the frame
 * pressed on.
 */
export function LiveSelectionBox({
  selection,
  turningFrame,
  onHandlePointerDown,
  onRotatePointerDown,
  ...rest
}: {
  selection: readonly string[];
  turningFrame: Frame | null;
  zoom: number;
  flipped: boolean;
  showHandles: boolean;
  locked: boolean;
  onHandlePointerDown: (e: React.PointerEvent, handle: Handle, frame: Frame) => void;
  onRotatePointerDown: (e: React.PointerEvent, frame: Frame) => void;
}) {
  const stored = useStorage(
    useCallback((root) => selectionFrame(selection.map((id) => root.layers[id]).filter((l) => l !== undefined)), [selection]),
    shallow,
  );
  const frame = turningFrame ?? stored;
  if (!frame) return null;
  return (
    <SelectionBox
      frame={frame}
      angle={turningFrame?.rotation ?? null}
      onHandlePointerDown={(e, handle) => onHandlePointerDown(e, handle, frame)}
      onRotatePointerDown={(e) => onRotatePointerDown(e, frame)}
      {...rest}
    />
  );
}

/**
 * The selection's box, turned with it, with resize handles and a turn handle. The turn handle sits
 * past the box's top edge, or past its bottom when the board is turned for Player 2, so it starts
 * out at the top of their screen too. `angle` is shown beside it while turning.
 */
export function SelectionBox({
  frame,
  zoom,
  flipped,
  showHandles,
  locked,
  angle,
  onHandlePointerDown,
  onRotatePointerDown,
}: {
  frame: Frame;
  zoom: number;
  flipped: boolean;
  showHandles: boolean;
  // A locked selection gets a lock badge on its corner instead of handles.
  locked: boolean;
  angle: number | null;
  onHandlePointerDown: (e: React.PointerEvent, handle: Handle) => void;
  onRotatePointerDown: (e: React.PointerEvent) => void;
}) {
  const size = 9 / zoom;
  // Fingers get a bigger, invisible target around each handle.
  const coarse = useMediaQuery(COARSE_QUERY);
  const hitSize = 32 / zoom;
  const box = frameBox(frame);
  const edgeY = flipped ? box.y + box.height : box.y;
  const knob = { x: frame.cx, y: edgeY + ((flipped ? 1 : -1) * ROTATE_HANDLE_GAP) / zoom };
  const knobOnBoard = rotatePoint(knob.x, knob.y, frame.cx, frame.cy, frame.rotation);
  const stroke = 1.5 / zoom;
  // The corner that's top right on screen, whichever way the board is turned.
  const badgeCorner = flipped ? { x: box.x, y: box.y + box.height } : { x: box.x + box.width, y: box.y };
  const badge = rotatePoint(badgeCorner.x, badgeCorner.y, frame.cx, frame.cy, frame.rotation);
  const handles = showHandles && !locked;
  return (
    <g>
      <g transform={frame.rotation ? `rotate(${frame.rotation} ${frame.cx} ${frame.cy})` : undefined}>
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill="none"
          stroke="#4f46e5"
          strokeWidth={stroke}
          pointerEvents="none"
        />
        {handles && (
          <g style={{ cursor: angle === null ? "grab" : "grabbing" }} onPointerDown={onRotatePointerDown}>
            <title>Drag to turn (Shift: 15° steps)</title>
            <line x1={knob.x} y1={edgeY} x2={knob.x} y2={knob.y} stroke="#4f46e5" strokeWidth={stroke} pointerEvents="none" />
            <circle cx={knob.x} cy={knob.y} r={(coarse ? 16 : 9) / zoom} fill="transparent" />
            <circle cx={knob.x} cy={knob.y} r={5.5 / zoom} fill="white" stroke="#4f46e5" strokeWidth={stroke} />
          </g>
        )}
        {handles &&
          HANDLES.map((h) => {
            const p = handlePosition(box, h);
            return (
              <g
                key={h}
                style={{ cursor: handleCursor(h, frame.rotation) }}
                onPointerDown={(e) => onHandlePointerDown(e, h)}
              >
                {coarse && (
                  <rect x={p.x - hitSize / 2} y={p.y - hitSize / 2} width={hitSize} height={hitSize} fill="transparent" />
                )}
                <rect
                  x={p.x - size / 2}
                  y={p.y - size / 2}
                  width={size}
                  height={size}
                  rx={2 / zoom}
                  fill="white"
                  stroke="#4f46e5"
                  strokeWidth={stroke}
                />
              </g>
            );
          })}
      </g>
      {locked && (
        <g
          transform={`translate(${badge.x} ${badge.y})${flipped ? " rotate(180)" : ""} scale(${1 / zoom})`}
          pointerEvents="none"
        >
          <circle r={12} fill="#27272a" />
          <path
            d="M-5 -1h10v7h-10zM-3.2 -1v-2.6a3.2 3.2 0 0 1 6.4 0v2.6"
            fill="none"
            stroke="white"
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </g>
      )}
      {angle !== null && (
        // Screen-sized and upright, beside the turn handle.
        <g
          transform={`translate(${knobOnBoard.x} ${knobOnBoard.y})${flipped ? " rotate(180)" : ""} scale(${1 / zoom})`}
          pointerEvents="none"
        >
          <rect x={14} y={-11} width={44} height={22} rx={6} fill="#27272a" />
          <text
            x={36}
            y={0}
            textAnchor="middle"
            dominantBaseline="central"
            fill="white"
            fontSize={12}
            fontWeight={600}
            fontFamily="var(--font-geist-sans)"
          >
            {`${Math.round(normalizeAngle(angle)) % 360}°`}
          </text>
        </g>
      )}
    </g>
  );
}

/** Outlines the layers other people have selected, in their color. */
export function OthersSelections({ zoom }: { zoom: number }) {
  const others = useOthersMapped(
    (o) => ({ selection: o.presence.selection, color: o.info.color }),
    shallow,
  );
  return (
    <>
      {others.flatMap(([connectionId, o]) =>
        o.selection.map((id) => (
          <LayerOutline key={`${connectionId}-${id}`} id={id} color={o.color} zoom={zoom} />
        )),
      )}
    </>
  );
}

const LayerOutline = memo(function LayerOutline({ id, color, zoom }: { id: string; color: string; zoom: number }) {
  const frame = useStorage((root) => {
    const l = root.layers[id];
    if (!l) return null;
    return isStroke(l) ? { ...frameOf(l), rotation: 0 } : frameOf(l);
  }, shallow);
  if (!frame) return null;
  const pad = 3 / zoom;
  const box = frameBox(frame);
  return (
    <rect
      x={box.x - pad}
      y={box.y - pad}
      width={box.width + pad * 2}
      height={box.height + pad * 2}
      transform={frame.rotation ? `rotate(${frame.rotation} ${frame.cx} ${frame.cy})` : undefined}
      fill="none"
      stroke={color}
      strokeWidth={2 / zoom}
      pointerEvents="none"
    />
  );
});

/** Strokes other people are drawing right now. */
export function OthersDrafts() {
  const others = useOthersMapped(
    (o) => ({ draft: o.presence.pencilDraft, color: o.presence.pencilColor, width: o.presence.pencilWidth }),
    shallow,
  );
  return (
    <>
      {others.map(([connectionId, o]) =>
        o.draft ? <DraftPath key={connectionId} points={o.draft} color={o.color} width={o.width} /> : null,
      )}
    </>
  );
}

export function DraftPath({
  points,
  color,
  width,
}: {
  points: ReadonlyArray<ReadonlyArray<number>>;
  color: string;
  width: number;
}) {
  return (
    <path
      d={smoothPath(points)}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      pointerEvents="none"
    />
  );
}

/** Other people's cursors with their usernames, kept the same size at any zoom and upright when the board is turned. */
export function Cursors({ zoom, flipped }: { zoom: number; flipped: boolean }) {
  const others = useOthersMapped((o) => ({ cursor: o.presence.cursor, info: o.info }), shallow);
  return (
    <>
      {others.map(([connectionId, { cursor, info }]) => {
        if (!cursor) return null;
        const labelWidth = info.name.length * 7.5 + 16;
        return (
          <g
            key={connectionId}
            transform={`translate(${cursor.x} ${cursor.y})${flipped ? " rotate(180)" : ""} scale(${1 / zoom})`}
            pointerEvents="none"
            style={{ transition: "transform 80ms linear" }}
          >
            <path
              d="M0 0 L0 17 L4.5 12.5 L8 20 L11 18.7 L7.6 11.5 L13.5 11.5 Z"
              fill={info.color}
              stroke="white"
              strokeWidth={1.5}
            />
            <rect x={12} y={18} width={labelWidth} height={22} rx={6} fill={info.color} />
            <text x={20} y={33} fill="white" fontSize={12.5} fontWeight={600} fontFamily="var(--font-geist-sans)">
              {info.name}
            </text>
          </g>
        );
      })}
    </>
  );
}

/**
 * A card from the card maker that isn't on the board yet, seen only by whoever made it: faded while
 * it's drawn and uploaded, with what went wrong (and Retry and Remove) if that fails. The label is
 * kept at screen size and upright, whatever the zoom and whichever way the board is turned.
 */
export function PendingCard({
  box,
  preview,
  failed,
  zoom,
  flipped,
  onRetry,
  onRemove,
}: {
  box: XYWH;
  preview: string | null;
  failed: string | null;
  zoom: number;
  flipped: boolean;
  onRetry?: () => void;
  onRemove: () => void;
}) {
  const { x, y, width, height } = box;
  const color = failed ? "#dc2626" : "#4f46e5";
  return (
    <g
      data-pending-card={failed ? "failed" : "creating"}
      transform={flipped ? `rotate(180 ${x + width / 2} ${y + height / 2})` : undefined}
      pointerEvents={failed ? undefined : "none"}
    >
      <rect x={x} y={y} width={width} height={height} rx={6} fill="rgb(255 255 255 / 0.7)" />
      {preview && (
        <image
          href={preview}
          x={x}
          y={y}
          width={width}
          height={height}
          preserveAspectRatio="none"
          opacity={failed ? 0.35 : 0.6}
          className={failed ? undefined : "animate-pulse"}
        />
      )}
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={6}
        fill="none"
        stroke={color}
        strokeWidth={2 / zoom}
        strokeDasharray={`${6 / zoom} ${4 / zoom}`}
      />
      <foreignObject x={0} y={0} width={width * zoom} height={height * zoom} transform={`translate(${x} ${y}) scale(${1 / zoom})`}>
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-2 p-2 text-center"
          // Buttons here aren't a press on the board.
          onPointerDown={(e) => e.stopPropagation()}
        >
          {failed ? (
            <>
              <span className="rounded-md bg-white/95 px-2 py-1 text-xs font-medium text-red-700 shadow">{failed}</span>
              <span className="flex gap-1.5">
                {onRetry && (
                  <button type="button" onClick={onRetry} className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white shadow hover:bg-zinc-700">
                    Retry
                  </button>
                )}
                <button type="button" onClick={onRemove} className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 shadow hover:bg-zinc-100">
                  Remove
                </button>
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-zinc-700 shadow">
              <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-zinc-300" style={{ borderTopColor: color }} />
              Creating…
            </span>
          )}
        </div>
      </foreignObject>
    </g>
  );
}
