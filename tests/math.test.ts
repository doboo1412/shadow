import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/game/levels';
import { clampLampToOrbit, closestPointOnSegment, distanceBetween, distanceOnStage, distanceToSegment, initialShadowForTarget, isTargetReached, lampForShadow, pathDistance, shadowFromLamp, TARGET_HIT_RADIUS, utcDaySeed } from '../src/game/math';

describe('影子借位的灯影映射', () => {
  it('灯位和影子可以互相还原', () => {
    const lamp = { x: 0.69, y: 0.21 };
    const shadow = shadowFromLamp(lamp);
    const recovered = lampForShadow(shadow);
    expect(recovered.x).toBeCloseTo(lamp.x, 6);
    expect(recovered.y).toBeCloseTo(lamp.y, 6);
  });

  it('灯位超过椭圆控制区时会被限制在边界上', () => {
    const clamped = clampLampToOrbit({ x: 1.2, y: 0.8 });
    expect(clamped.x).toBeLessThan(0.84);
    expect(clamped.y).toBeLessThan(0.46);
  });

  it('开局影子位于首个影座之前的墨线上，不会预先命中', () => {
    const target = CHAPTERS[0].targets[0];
    const startingShadow = initialShadowForTarget(target);
    const startingLamp = clampLampToOrbit(lampForShadow(startingShadow));
    const mappedShadow = shadowFromLamp(startingLamp);

    expect(distanceToSegment(startingShadow, { x: 0.5, y: 0.36 }, target)).toBeCloseTo(0, 6);
    expect(distanceBetween(mappedShadow, target)).toBeGreaterThan(TARGET_HIT_RADIUS);
    expect(mappedShadow.y).toBeGreaterThan(0.44);
  });

  it('轻微朝目标拖动不会误触发，实际扫过目标时会命中', () => {
    const target = CHAPTERS[0].targets[0];
    const startingShadow = initialShadowForTarget(target);
    const slightMove = {
      x: startingShadow.x + (target.x - startingShadow.x) * 0.02,
      y: startingShadow.y + (target.y - startingShadow.y) * 0.02,
    };
    expect(isTargetReached(startingShadow, slightMove, target)).toBe(false);

    expect(isTargetReached({ x: 0.24, y: target.y }, { x: 0.14, y: target.y }, target)).toBe(true);
  });

  it('可以计算影子到墨线段的距离', () => {
    expect(distanceToSegment({ x: 0.5, y: 0.2 }, { x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 })).toBeCloseTo(0, 6);
    expect(distanceToSegment({ x: 0.5, y: 0.3 }, { x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 })).toBeCloseTo(0.1, 6);
  });

  it('脚尖路程按舞台实际宽高比累计，并可定位到移动线段上的座位', () => {
    expect(distanceOnStage({ x: 0, y: 0 }, { x: 0.3, y: 0.2 }, 2)).toBeCloseTo(0.5, 6);
    expect(pathDistance([{ x: 0, y: 0 }, { x: 0.3, y: 0.2 }], 2)).toBeCloseTo(0.5, 6);
    expect(closestPointOnSegment({ x: 0.5, y: 0.2 }, { x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 })).toEqual({ x: 0.5, y: 0.2 });
  });

  it('每日种子在同一个UTC日期内稳定', () => {
    const date = new Date('2026-12-28T23:59:59.000Z');
    expect(utcDaySeed(date)).toEqual(utcDaySeed(new Date('2026-12-28T02:00:00.000Z')));
    expect(utcDaySeed(date).key).toBe('2026-12-28');
  });
});
