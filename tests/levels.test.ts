import { describe, expect, it } from 'vitest';
import { makeDailyTargets, sequenceTarget } from '../src/game/levels';
import {
  clampLampToOrbit, distanceBetween, initialShadowForTarget, lampForShadow,
  shadowFromLamp, TARGET_HIT_RADIUS, utcDaySeed,
} from '../src/game/math';

describe('每日影序', () => {
  it('同一 UTC 日内重试顺序相同，跨日重新排列', () => {
    const date = new Date('2026-12-28T00:00:00Z');
    const route = makeDailyTargets(12, date);
    expect(makeDailyTargets(12, new Date('2026-12-28T23:59:59Z'))).toEqual(route);
    expect(makeDailyTargets(3, date)).toEqual(route.slice(0, 3));
    const { seed } = utcDaySeed(date);
    expect(route.map((_, index) => sequenceTarget(index, seed))).toEqual(route);
    expect(makeDailyTargets(12, new Date('2026-12-29T00:00:00Z'))).not.toEqual(route);
  });

  it('连续一年每天的十二张影座都不会重合，原地松手无法命中下一座', () => {
    let minGap = Infinity;
    for (let day = 0; day < 365; day += 1) {
      const targets = makeDailyTargets(12, new Date(Date.UTC(2026, 11, 28 + day)));
      expect(targets.length).toBe(12);
      targets.forEach((point, index) => {
        for (let i = 0; i < index; i += 1) {
          minGap = Math.min(minGap, distanceBetween(point, targets[i]));
        }
      });
    }
    expect(minGap).toBeGreaterThan(TARGET_HIT_RADIUS);
  });

  it('任一影座作为首座时都能从舞台内起步，并且在灯珠可达范围内', () => {
    for (const target of makeDailyTargets(12, new Date('2026-12-28T00:00:00Z'))) {
      const start = initialShadowForTarget(target);
      expect(start.y).toBeGreaterThan(0.44);
      expect(distanceBetween(start, target)).toBeGreaterThan(TARGET_HIT_RADIUS);
      for (const point of [start, target]) {
        const mapped = shadowFromLamp(clampLampToOrbit(lampForShadow(point)));
        expect(distanceBetween(mapped, point)).toBeCloseTo(0, 6);
      }
    }
  });
});
