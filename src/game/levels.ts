import type { Point } from './math';
import { seededRandom, utcDaySeed } from './math';

export type Chapter = {
  title: string;
  subtitle: string;
  targets: Point[];
  laneWidth: number;
  hazards: Array<[Point, Point]>;
  orbitSweep?: number;
};

export const CHAPTERS: Chapter[] = [
  {
    title: '纸偶醒来', subtitle: '让影子找到第一张空椅', laneWidth: 0.075,
    targets: [{ x: 0.19, y: 0.625 }], hazards: [],
  },
  {
    title: '三步入席', subtitle: '影子认得回家的路', laneWidth: 0.073,
    targets: [{ x: 0.19, y: 0.62 }, { x: 0.79, y: 0.65 }, { x: 0.69, y: 0.79 }], hazards: [],
  },
  {
    title: '藏在细缝', subtitle: '沿着墨线拐过幕布', laneWidth: 0.064,
    targets: [{ x: 0.18, y: 0.62 }, { x: 0.29, y: 0.73 }, { x: 0.72, y: 0.78 }, { x: 0.83, y: 0.65 }], hazards: [],
  },
  {
    title: '长短借位', subtitle: '远一点，影子便更长', laneWidth: 0.067,
    targets: [{ x: 0.18, y: 0.62 }, { x: 0.35, y: 0.79 }, { x: 0.78, y: 0.81 }, { x: 0.83, y: 0.6 }], hazards: [],
  },
  {
    title: '炽光窗棂', subtitle: '在暖光的窗格间转身', laneWidth: 0.07,
    targets: [{ x: 0.18, y: 0.62 }, { x: 0.34, y: 0.78 }, { x: 0.66, y: 0.76 }, { x: 0.83, y: 0.62 }],
    hazards: [[{ x: 0.45, y: 0.65 }, { x: 0.56, y: 0.72 }]],
  },
  {
    title: '逆光回廊', subtitle: '回头时，灯还在等你', laneWidth: 0.063,
    targets: [{ x: 0.19, y: 0.61 }, { x: 0.78, y: 0.62 }, { x: 0.71, y: 0.8 }, { x: 0.3, y: 0.79 }, { x: 0.8, y: 0.7 }], hazards: [],
  },
  {
    title: '摇曳幕布', subtitle: '等光栅过去，再向前一步', laneWidth: 0.066, orbitSweep: 0.04,
    targets: [{ x: 0.18, y: 0.63 }, { x: 0.35, y: 0.8 }, { x: 0.75, y: 0.82 }, { x: 0.82, y: 0.64 }, { x: 0.53, y: 0.74 }],
    hazards: [[{ x: 0.59, y: 0.62 }, { x: 0.75, y: 0.7 }]],
  },
  {
    title: '最后一席', subtitle: '整座剧场，只等这一次落座', laneWidth: 0.06, orbitSweep: 0.055,
    targets: [{ x: 0.18, y: 0.62 }, { x: 0.38, y: 0.8 }, { x: 0.78, y: 0.81 }, { x: 0.83, y: 0.62 }, { x: 0.52, y: 0.71 }, { x: 0.25, y: 0.77 }],
    hazards: [[{ x: 0.58, y: 0.59 }, { x: 0.68, y: 0.67 }], [{ x: 0.33, y: 0.69 }, { x: 0.43, y: 0.75 }]],
  },
];

function shuffledTargets(seed: number): Point[] {
  const random = seededRandom(seed);
  const pattern: Point[] = [
    { x: 0.18, y: 0.62 }, { x: 0.30, y: 0.79 }, { x: 0.49, y: 0.67 }, { x: 0.68, y: 0.80 },
    { x: 0.83, y: 0.63 }, { x: 0.70, y: 0.56 }, { x: 0.43, y: 0.57 }, { x: 0.20, y: 0.78 },
    { x: 0.52, y: 0.83 }, { x: 0.80, y: 0.77 }, { x: 0.61, y: 0.70 }, { x: 0.34, y: 0.69 },
  ];
  for (let i = pattern.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [pattern[i], pattern[j]] = [pattern[j], pattern[i]];
  }
  return pattern;
}

export function sequenceTarget(index: number, seed: number): Point {
  const targets = shuffledTargets(seed);
  return targets[index % targets.length];
}

export function makeDailyTargets(count: number, date = new Date()): Point[] {
  const { seed } = utcDaySeed(date);
  const targets = shuffledTargets(seed);
  return Array.from({ length: count }, (_, index) => ({ ...targets[index % targets.length] }));
}
