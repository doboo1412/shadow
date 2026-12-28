import { describe, expect, it } from 'vitest';
import { buildTimeline, sampleTimeline, shortestRuns, type SavedRun } from '../src/game/trajectory';

const path = [{ x: 0.1, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.7 }];
const run: SavedRun = {
  title: '剧目', chapterIndex: 1, mode: 'chapter', id: 'a', date: '2026-12-28',
  score: 200, aspect: 2, distance: 0.8, path, targets: path.slice(1),
};

describe('影路回放和榜单', () => {
  it('按原舞台比例和累计影程插值，中途点亮已到达的座位', () => {
    const timeline = buildTimeline(run, 0.8);
    expect(sampleTimeline(timeline, 0).point).toEqual(path[0]);
    const quarter = sampleTimeline(timeline, 0.25);
    expect(quarter.point.x).toBeCloseTo(0.3);
    expect(quarter.activeIndex).toBe(0);
    const later = sampleTimeline(timeline, 0.75);
    expect(later.point.y).toBeCloseTo(0.6);
    expect(later.activeIndex).toBe(1);
    expect(sampleTimeline(timeline, 1)).toEqual({ point: path[2], index: 2, activeIndex: 2 });
  });

  it('失败回放停在最后一个点，不会把未按顺序经过的影座点亮', () => {
    const timeline = buildTimeline({ ...run, path: [path[0], path[2]] }, 1);
    expect(sampleTimeline(timeline, 1)).toEqual({ point: path[2], index: 1, activeIndex: 0 });
  });

  it('只保留按真实影程排序的前三场，并保留各自的回放数据', () => {
    const runs = [0.8, 0.7, 0.2, 0.20001, 0.45].map((distance, index) => ({
      ...run, distance, id: String(index), path: path.slice(),
    }));
    const best = shortestRuns(runs);
    expect(best.map(item => item.id)).toEqual(['2', '3', '4']);
    expect(best[0].path).toBe(runs[2].path);
    expect(runs).toHaveLength(5);
  });
});
