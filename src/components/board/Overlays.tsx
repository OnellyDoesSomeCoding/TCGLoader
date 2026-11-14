"use client";

import { shallow, useOthersMapped, useStorage } from "@liveblocks/react/suspense";
import { memo } from "react";
import { frameBox, frameOf, isStroke, normalizeAngle, rotatePoint, smoothPath, type Frame } from "./geometry";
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
