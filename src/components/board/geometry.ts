import type { Camera, Handle, Layer, Point, Points, StrokeLayer, XYWH } from "./types";

type Bounded = Pick<XYWH, "x" | "y" | "width" | "height">;
type Turnable = Bounded & { rotation?: number };

export function screenToWorld(clientX: number, clientY: number, rect: DOMRect, camera: Camera): Point {
  const scale = camera.flipped ? -camera.zoom : camera.zoom;
  return {
    x: (clientX - rect.left - camera.x) / scale,
    y: (clientY - rect.top - camera.y) / scale,
  };
}

/** Turns the camera to the other side of the table, keeping the same spot in the middle of the viewport. */
export function flipCamera(camera: Camera, viewportWidth: number, viewportHeight: number): Camera {
  return { ...camera, flipped: !camera.flipped, x: viewportWidth - camera.x, y: viewportHeight - camera.y };
}

export function boundsOf(items: readonly Bounded[]): XYWH | null {
  if (items.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const b of items) {
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function rectFromPoints(a: Point, b: Point): XYWH {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function rectsIntersect(a: XYWH, b: Bounded) {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

/** Turns absolute points into a layer origin, size and relative points. */
export function normalizePoints(absolute: Points) {
  const xs = absolute.map((p) => p[0]);
  const ys = absolute.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
    points: absolute.map((p) => [p[0] - x, p[1] - y]),
  };
}

/** Smooth SVG path through freehand points (quadratic curves between midpoints). */
export function smoothPath(points: Points) {
  if (points.length === 0) return "";
  if (points.length < 3) {
    const [first] = points;
    const last = points[points.length - 1];
    return `M ${first[0]} ${first[1]} L ${last[0]} ${last[1]}`;
  }
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += ` Q ${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}

export function arrowHeadPath(from: ReadonlyArray<number>, to: ReadonlyArray<number>, strokeWidth: number) {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const size = Math.max(12, strokeWidth * 3.5);
  const spread = Math.PI / 7;
  const a = [to[0] - size * Math.cos(angle - spread), to[1] - size * Math.sin(angle - spread)];
  const b = [to[0] - size * Math.cos(angle + spread), to[1] - size * Math.sin(angle + spread)];
  return `M ${a[0]} ${a[1]} L ${to[0]} ${to[1]} L ${b[0]} ${b[1]}`;
}

/**
 * Where the selection's new left/top edge is and how much it scales on each
 * axis while a resize handle is dragged. Scales go negative when the handle
 * is dragged past the opposite edge, which mirrors the selection.
 */
export type ResizeTransform = { left: number; top: number; sx: number; sy: number };

export function resizeTransform(initial: XYWH, handle: Handle, p: Point, keepAspect: boolean): ResizeTransform {
  const right = initial.x + initial.width;
  const bottom = initial.y + initial.height;
  let sx = 1;
  let sy = 1;

  if (initial.width > 0) {
    if (handle.includes("e")) sx = (p.x - initial.x) / initial.width;
    if (handle.includes("w")) sx = (right - p.x) / initial.width;
  }
  if (initial.height > 0) {
    if (handle.includes("s")) sy = (p.y - initial.y) / initial.height;
    if (handle.includes("n")) sy = (bottom - p.y) / initial.height;
  }

  const isCorner = handle.length === 2;
  if (keepAspect && isCorner) {
    const s = Math.max(Math.abs(sx), Math.abs(sy));
    sx = Math.sign(sx || 1) * s;
    sy = Math.sign(sy || 1) * s;
  }

  return {
    left: handle.includes("w") ? right - initial.width * sx : initial.x,
    top: handle.includes("n") ? bottom - initial.height * sy : initial.y,
    sx,
    sy,
  };
}

// ---- Turning ---------------------------------------------------------------

/** Paths, lines and arrows: their points are turned instead of the layer having a `rotation`. */
export function isStroke(layer: Pick<Layer, "type">): layer is StrokeLayer {
  return layer.type === "path" || layer.type === "line" || layer.type === "arrow";
}

/** A turn in degrees, brought into 0 up to (not including) 360. */
export function normalizeAngle(degrees: number) {
  const a = degrees % 360;
  return a < 0 ? a + 360 : a + 0;
}

/** True when a turn is nearer sideways (90° or 270°) than upright, so the footprint's width and height are swapped. */
export function isSideways(rotation: number | undefined) {
  return Math.round(normalizeAngle(rotation ?? 0) / 90) % 2 === 1;
}

/** `(x, y)` turned `degrees` clockwise about `(cx, cy)`. */
export function rotatePoint(x: number, y: number, cx: number, cy: number, degrees: number): Point {
  if (degrees === 0) return { x, y };
  const r = (degrees * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

/** A turned box: its center, its upright size, and its clockwise turn in degrees. */
export type Frame = { cx: number; cy: number; width: number; height: number; rotation: number };

/** A layer's box as a frame. */
export function frameOf(layer: Turnable): Frame {
  const sideways = isSideways(layer.rotation);
  return {
    cx: layer.x + layer.width / 2,
    cy: layer.y + layer.height / 2,
    width: sideways ? layer.height : layer.width,
    height: sideways ? layer.width : layer.height,
    rotation: layer.rotation ?? 0,
  };
}

/** A frame's box before it's turned. */
export function frameBox(f: Frame): XYWH {
  return { x: f.cx - f.width / 2, y: f.cy - f.height / 2, width: f.width, height: f.height };
}

/** The box a layer is drawn in, before it's turned about its center. */
export function uprightBox(layer: Turnable): XYWH {
  return frameBox(frameOf(layer));
}

/** What to store for a layer in frame `f`: its footprint and turn. */
export function footprintOf(f: Frame): XYWH & { rotation: number } {
  const rotation = normalizeAngle(f.rotation);
  const sideways = isSideways(rotation);
  const width = sideways ? f.height : f.width;
  const height = sideways ? f.width : f.height;
  return { x: f.cx - width / 2, y: f.cy - height / 2, width, height, rotation };
}

/** The smallest upright box around a frame. */
export function frameBounds(f: Frame): XYWH {
  const r = (f.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(r));
  const sin = Math.abs(Math.sin(r));
  const halfW = (f.width * cos + f.height * sin) / 2;
  const halfH = (f.width * sin + f.height * cos) / 2;
  return { x: f.cx - halfW, y: f.cy - halfH, width: halfW * 2, height: halfH * 2 };
}

/** The smallest upright box around a layer as it's drawn, turn included. */
export function layerBounds(layer: Readonly<Layer>): XYWH {
  if (isStroke(layer) || !layer.rotation) return { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
  return frameBounds(frameOf(layer));
}

/** True when a board point is on a layer's (turned) box. */
export function layerContains(layer: Turnable, p: Point) {
  const f = frameOf(layer);
  const local = rotatePoint(p.x, p.y, f.cx, f.cy, -f.rotation);
  return Math.abs(local.x - f.cx) <= f.width / 2 && Math.abs(local.y - f.cy) <= f.height / 2;
}

/**
 * The frame the selection box is drawn on. A single layer's box turns with it; anything else gets
 * an upright box around everything.
 */
export function selectionFrame(layers: readonly Readonly<Layer>[]): Frame | null {
  if (layers.length === 1 && !isStroke(layers[0])) return frameOf(layers[0]);
  const b = boundsOf(layers.map(layerBounds));
  return b && { cx: b.x + b.width / 2, cy: b.y + b.height / 2, width: b.width, height: b.height, rotation: 0 };
}

/** Turns one layer `degrees` clockwise about `center`, given its state when the turn started. */
export function rotateLayer(layer: Layer, center: Point, degrees: number): Partial<Layer> {
  if (isStroke(layer)) {
    return normalizePoints(
      layer.points.map((p) => {
        const q = rotatePoint(layer.x + p[0], layer.y + p[1], center.x, center.y, degrees);
        return [q.x, q.y];
      }),
    );
  }
  const f = frameOf(layer);
  const c = rotatePoint(f.cx, f.cy, center.x, center.y, degrees);
  return footprintOf({ ...f, cx: c.x, cy: c.y, rotation: f.rotation + degrees });
}

/** Gives a layer a new upright size, keeping its upright top-left corner where it is on the board. */
export function resizeUpright(layer: Turnable, width: number, height: number) {
  const f = frameOf(layer);
  const corner = rotatePoint(f.cx - f.width / 2, f.cy - f.height / 2, f.cx, f.cy, f.rotation);
  const c = rotatePoint(corner.x + width / 2, corner.y + height / 2, corner.x, corner.y, f.rotation);
  return footprintOf({ cx: c.x, cy: c.y, width, height, rotation: f.rotation });
}

/**
 * Applies a selection resize to one layer, given that layer's state when the resize started.
 * `t` works on `frame`'s upright box, in the frame's own turned coordinates.
 */
export function resizeLayer(layer: Layer, frame: Frame, t: ResizeTransform): Partial<Layer> {
  const box = frameBox(frame);
  // Board point → the frame's own coordinates → resized there → back onto the board.
  const toLocal = (x: number, y: number) => rotatePoint(x, y, frame.cx, frame.cy, -frame.rotation);
  const scale = (p: Point): Point => ({ x: t.left + (p.x - box.x) * t.sx, y: t.top + (p.y - box.y) * t.sy });
  const toBoard = (p: Point) => rotatePoint(p.x, p.y, frame.cx, frame.cy, frame.rotation);

  if (isStroke(layer)) {
    return normalizePoints(
      layer.points.map((p) => {
        const q = toBoard(scale(toLocal(layer.x + p[0], layer.y + p[1])));
        return [q.x, q.y];
      }),
    );
  }

  // The layer's footprint as the frame sees it, scaled like the frame. Its turn stays the same.
  const f = frameOf(layer);
  const center = toLocal(f.cx, f.cy);
  const relative = f.rotation - frame.rotation;
  const local = footprintOf({ ...f, cx: center.x, cy: center.y, rotation: relative });
  const scaled = rectFromPoints(scale(local), scale({ x: local.x + local.width, y: local.y + local.height }));
  const sideways = isSideways(relative);
  const c = toBoard({ x: scaled.x + scaled.width / 2, y: scaled.y + scaled.height / 2 });
  return footprintOf({
    cx: c.x,
    cy: c.y,
    width: sideways ? scaled.height : scaled.width,
    height: sideways ? scaled.width : scaled.height,
    rotation: f.rotation,
  });
}

// ---- Erasing ---------------------------------------------------------------

function pointSegmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Which side of the line through a and b the point c is on: positive, negative or 0. */
function side(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentDistance(a: Point, b: Point, c: Point, d: Point) {
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

/** True when a stroke passes within `radius` of the segment from `a` to `b` (the eraser's last move). */
export function strokeHit(layer: Readonly<StrokeLayer>, a: Point, b: Point, radius: number) {
  const r = radius + layer.strokeWidth / 2;
  if (
    Math.max(a.x, b.x) < layer.x - r ||
    Math.min(a.x, b.x) > layer.x + layer.width + r ||
    Math.max(a.y, b.y) < layer.y - r ||
    Math.min(a.y, b.y) > layer.y + layer.height + r
  ) {
    return false;
  }
  const at = (i: number) => ({ x: layer.x + layer.points[i][0], y: layer.y + layer.points[i][1] });
  if (layer.points.length === 1) return pointSegmentDistance(at(0), a, b) <= r;
  for (let i = 0; i < layer.points.length - 1; i++) {
    if (segmentDistance(a, b, at(i), at(i + 1)) <= r) return true;
  }
  return false;
}
