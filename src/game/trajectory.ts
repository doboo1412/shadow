import { distanceBetween, distanceOnStage, type Point } from './math';

export type Run = {
  title: string;
  mode: 'chapter' | 'sequence';
  chapterIndex: number;
  distance: number;
  aspect?: number; // Older local records did not store their original stage proportions.
  score: number;
  targets: Point[];
  path: Point[];
};

export type SavedRun = Run & { id: string; date: string };

export function shortestRuns(runs: SavedRun[]): SavedRun[] {
  return [...runs].sort((a, b) => a.distance - b.distance).slice(0, 3);
}

export function buildTimeline(run: Run, fallbackAspect: number) {
  const { path, targets, aspect = fallbackAspect } = run;
  const cumulative = [0];
  const seats: number[] = [];
  for (let i = 1; i < path.length; i++) {
    cumulative.push(cumulative[i - 1] + distanceOnStage(path[i - 1], path[i], aspect));
    const next = targets[seats.length];
    if (next && distanceBetween(path[i], next) < 1e-6) seats.push(cumulative[i]);
  }
  return { path, cumulative, seats };
}

export function sampleTimeline(timeline: ReturnType<typeof buildTimeline>, progress: number) {
  const { path, cumulative, seats } = timeline;
  const last = path.length - 1;
  const distance = cumulative[last] * Math.max(0, Math.min(1, progress));
  const activeIndex = seats.filter(seat => seat <= distance).length;
  if (distance >= cumulative[last]) return { point: path[last], index: last, activeIndex };

  let left = 0;
  let right = last;
  while (left + 1 < right) {
    const middle = Math.floor((left + right) / 2);
    if (cumulative[middle] <= distance) left = middle;
    else right = middle;
  }
  const t = (distance - cumulative[left]) / (cumulative[right] - cumulative[left]);
  const point = {
    x: path[left].x + (path[right].x - path[left].x) * t,
    y: path[left].y + (path[right].y - path[left].y) * t,
  };
  return { point, index: right, activeIndex };
}
