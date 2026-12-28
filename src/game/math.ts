export type Point = { x: number; y: number };

export const SHADOW_ANCHOR: Point = { x: 0.5, y: 0.36 };
export const SHADOW_SCALE = 1.72;
export const TARGET_HIT_RADIUS = 0.064;
const INITIAL_SHADOW_PROGRESS = 0.5;

export function shadowFromLamp(lamp: Point, anchor = SHADOW_ANCHOR, scale = SHADOW_SCALE): Point {
  return {
    x: anchor.x - (lamp.x - anchor.x) * scale,
    y: anchor.y - (lamp.y - anchor.y) * scale,
  };
}

export function lampForShadow(shadow: Point, anchor = SHADOW_ANCHOR, scale = SHADOW_SCALE): Point {
  return {
    x: anchor.x - (shadow.x - anchor.x) / scale,
    y: anchor.y - (shadow.y - anchor.y) / scale,
  };
}

export function initialShadowForTarget(target: Point, anchor = SHADOW_ANCHOR): Point {
  return {
    x: anchor.x + (target.x - anchor.x) * INITIAL_SHADOW_PROGRESS,
    y: anchor.y + (target.y - anchor.y) * INITIAL_SHADOW_PROGRESS,
  };
}

export function clampLampToOrbit(point: Point): Point {
  const center = { x: 0.5, y: 0.245 };
  const radius = { x: 0.33, y: 0.205 };
  const dx = (point.x - center.x) / radius.x;
  const dy = (point.y - center.y) / radius.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1) return point;
  return {
    x: center.x + (dx / distance) * radius.x,
    y: center.y + (dy / distance) * radius.y,
  };
}

export function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distanceOnStage(a: Point, b: Point, aspect = 1): number {
  return Math.hypot(a.x - b.x, (a.y - b.y) * aspect);
}

export function pathDistance(points: Point[], aspect = 1): number {
  return points.slice(1).reduce((total, point, index) => total + distanceOnStage(points[index], point, aspect), 0);
}

export function closestPointOnSegment(point: Point, start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return { ...start };
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return { x: start.x + dx * t, y: start.y + dy * t };
}

export function distanceToSegment(point: Point, start: Point, end: Point): number {
  return distanceBetween(point, closestPointOnSegment(point, start, end));
}

export function isTargetReached(previousShadow: Point, shadow: Point, target: Point, radius = TARGET_HIT_RADIUS): boolean {
  return Math.min(distanceBetween(shadow, target), distanceToSegment(target, previousShadow, shadow)) < radius;
}

export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

export function utcDaySeed(date = new Date()): { key: string; seed: number } {
  const key = date.toISOString().slice(0, 10);
  let seed = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    seed ^= key.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }
  return { key, seed: seed >>> 0 };
}
