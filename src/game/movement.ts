import { closestPointOnSegment, distanceToSegment, TARGET_HIT_RADIUS, type Point } from './math';

export const STAGE_BOUNDS = { left: 0.04, right: 0.96, top: 0.44, bottom: 0.90 };
const HAZARD_RADIUS = 0.032;

export function resolveMovement(
  start: Point, end: Point, target: Point, hazards: Array<[Point, Point]>,
): { kind: 'edge' | 'hazard' | 'seat' | 'move'; point: Point } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { kind: 'move', point: end };

  // All contacts use the same fraction of the drag, from 0 at start to 1 at end.
  const at = (t: number): Point => ({ x: start.x + t * dx, y: start.y + t * dy });
  function circleEntry(center: Point, radius: number): number {
    const x = center.x - start.x;
    const y = center.y - start.y;
    const along = (x * dx + y * dy) / length;
    const across = (x * dy - y * dx) / length;
    const chordSquared = radius * radius - across * across;
    if (chordSquared < -Number.EPSILON) return Infinity;
    const halfChord = Math.sqrt(Math.max(0, chordSquared));
    return along + halfChord < 0 ? Infinity : Math.max(0, (along - halfChord) / length);
  }

  const { left, right, top, bottom } = STAGE_BOUNDS;
  const edge = Math.min(
    dx === 0 ? Infinity : ((dx < 0 ? left : right) - start.x) / dx,
    dy === 0 ? Infinity : ((dy < 0 ? top : bottom) - start.y) / dy,
  );
  let hazard = Infinity;
  for (const [a, b] of hazards) {
    if (distanceToSegment(start, a, b) <= HAZARD_RADIUS) {
      hazard = 0;
      break;
    }
    // A thick segment consists of two round caps and a strip between them.
    hazard = Math.min(hazard, circleEntry(a, HAZARD_RADIUS), circleEntry(b, HAZARD_RADIUS));
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const normalSpeed = vx * dy - vy * dx;
    if (normalSpeed === 0) continue;
    const side = vx * (start.y - a.y) - vy * (start.x - a.x);
    const t = (Math.sign(side) * HAZARD_RADIUS * Math.hypot(vx, vy) - side) / normalSpeed;
    if (t < 0 || t > 1 || t >= hazard) continue;
    const point = at(t);
    const projection = (point.x - a.x) * vx + (point.y - a.y) * vy;
    if (projection >= 0 && projection <= vx * vx + vy * vy) hazard = t;
  }

  const seat = circleEntry(target, TARGET_HIT_RADIUS);
  const first = Math.min(edge, hazard, seat);
  if (first > 1) return { kind: 'move', point: end };
  if (first === edge) return { kind: 'edge', point: at(edge) };
  if (first === hazard) return { kind: 'hazard', point: at(hazard) };
  return { kind: 'seat', point: closestPointOnSegment(target, start, end) };
}
