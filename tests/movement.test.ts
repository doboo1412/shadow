import { describe, expect, it } from 'vitest';
import { distanceToSegment, type Point } from '../src/game/math';
import { resolveMovement, STAGE_BOUNDS } from '../src/game/movement';

const start = { x: 0.15, y: 0.6 };
const end = { x: 0.85, y: 0.6 };
const offPath = { x: 0.5, y: 0.8 };
const fence = (x: number): [Point, Point] => [{ x, y: 0.5 }, { x, y: 0.75 }];

describe('拖动过程中的首次接触', () => {
  it('原地按下松开不触发命中或碰撞', () => {
    expect(resolveMovement(start, start, start, [fence(start.x)])).toEqual({ kind: 'move', point: start });
  });

  it('单次快速拖动穿过多道光栅，在第一道光栅表面停下', () => {
    const result = resolveMovement(start, end, end, [fence(0.7), fence(0.4)]);
    expect(result.kind).toBe('hazard');
    expect(result.point.x).toBeCloseTo(0.4 - 0.032, 8);
    expect(result.point.y).toBeCloseTo(0.6, 8);
  });

  it('斜向光栅从两个方向接近时都有相同厚度', () => {
    const diagonal: [Point, Point] = [{ x: 0.4, y: 0.5 }, { x: 0.65, y: 0.75 }];
    for (const [from, to] of [[start, end], [end, start]]) {
      const result = resolveMovement(from, to, offPath, [diagonal]);
      expect(result.kind).toBe('hazard');
      expect(distanceToSegment(result.point, ...diagonal)).toBeCloseTo(0.032, 8);
    }
  });

  it('光栅圆头可以擦碰，延长线不阻挡', () => {
    const cap = { x: 0.4, y: 0.62 };
    const result = resolveMovement(start, end, offPath, [[cap, { x: 0.4, y: 0.8 }]]);
    expect(result.kind).toBe('hazard');
    expect(result.point.x).toBeCloseTo(0.4 - Math.sqrt(0.032 ** 2 - 0.02 ** 2), 8);
    expect(resolveMovement(start, end, offPath, [[{ x: 0.4, y: 0.64 }, offPath]])).toEqual({ kind: 'move', point: end });
  });

  it('进入影座外圈早于撞栅，返回扫过时离座心最近的点', () => {
    const result = resolveMovement(start, end, { x: 0.5, y: 0.62 }, [fence(0.51)]);
    expect(result.kind).toBe('seat');
    expect(result.point.x).toBeCloseTo(0.5, 8);
    expect(result.point.y).toBeCloseTo(0.6, 8);
  });

  it('拖到影座外圈便松手时，接触点停在实际终点', () => {
    const result = resolveMovement(start, end, { x: 0.9, y: 0.6 }, []);
    expect(result.kind).toBe('seat');
    expect(result.point.x).toBeCloseTo(end.x, 8);
  });

  it('斜向出界准确停在最先触及的边界，后方光栅无效', () => {
    const result = resolveMovement(start, { x: 1.15, y: 1.2 }, end, [[{ x: 0.8, y: 0.9 }, { x: 0.8, y: 1.1 }]]);
    expect(result.kind).toBe('edge');
    expect(result.point.x).toBeCloseTo(0.65, 8);
    expect(result.point.y).toBeCloseTo(STAGE_BOUNDS.bottom, 8);
  });

  it('拖到舞台外时，先经过的影座和光栅仍然生效', () => {
    const outside = { x: 1.25, y: 0.6 };
    expect(resolveMovement(start, outside, end, []).kind).toBe('seat');
    expect(resolveMovement(start, outside, end, [fence(0.5)]).kind).toBe('hazard');
  });
});
