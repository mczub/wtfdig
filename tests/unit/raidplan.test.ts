import { describe, expect, test, vi } from 'vitest';

vi.mock('$lib/raidplan/abilities.generated', () => ({
  ABILITY_TEMPLATES: {
    'ff-test': '<circle id="%P%RaidPlan_01_1" fill="%A%"/><path fill="%B%"/>',
    'ff-grad':
      '<g fill="none"><path d="M0 0L100 100" fill="url(#%P%g1)"/><image x="27" y="26" width="46" height="47.8" href="%CDN%game/ffxiv/ability/ff-boss-icon.png"/><defs><radialGradient id="%P%g1" cx="0" cy="0" r="1" gradientTransform="translate(50 50) rotate(90) scale(50)"><stop offset="0.77" stop-color="%B%" stop-opacity="0"/><stop offset="1" stop-color="%B%"/></radialGradient></defs></g>'
  }
}));

import { emojiCodepoints, markerAssetPath } from '$lib/raidplan/assets';
import { cancelCanvasPaint, scheduleCanvasPaint } from '$lib/raidplan/canvas';
import { isRaidplanImage, parseRaidplanImage, raidplanImage } from '$lib/raidplan/image';
import {
  abilityMarkup,
  canvasSizeForWidth,
  fitImageRect,
  nodesForStep,
  normalizeNode,
  parseAbility,
  placement,
  polygonPoints,
  smoothPath,
  spotlightsForStep,
  styledLines,
  withAlpha
} from '$lib/raidplan/render';
import type { RaidplanNode } from '$lib/raidplan/types';

const node = (type: string, attr = {}, meta = {}): RaidplanNode => ({ type, attr, meta });

describe('placement', () => {
  test('center origin puts the object center at pos', () => {
    const p = placement({ pos: { x: 100, y: 50 }, scale: { x: 2, y: 2 }, angle: 90 }, 64, 64);
    expect([p.cx, p.cy]).toEqual([100, 50]);
    expect(p.transform).toBe('translate(100 50) rotate(90) scale(2 2)');
  });

  test('left/top origin offsets the center by half the scaled box, rotated', () => {
    const p = placement(
      { pos: { x: 0, y: 0 }, origin: { x: 'left', y: 'top' }, angle: 90 },
      100,
      40
    );
    // Unrotated center would be (50, 20); rotating 90deg clockwise maps it to (-20, 50)
    expect(p.cx).toBeCloseTo(-20);
    expect(p.cy).toBeCloseTo(50);
  });

  test('flip folds into scale', () => {
    const p = placement({ pos: { x: 0, y: 0 }, flip: { x: true, y: false } }, 10, 10);
    expect(p.transform).toBe('translate(0 0) scale(-1 1)');
  });
});

describe('raidplan image references', () => {
  test('round-trip, with the one-based step stored zero-based', () => {
    const src = raidplanImage('c2L5iJfuYIWXk1v7', 6);
    expect(src).toBe('raidplan:c2L5iJfuYIWXk1v7#6');
    expect(parseRaidplanImage(src)).toEqual({ code: 'c2L5iJfuYIWXk1v7', step: 5 });
  });

  test('ordinary image paths are not references', () => {
    expect(isRaidplanImage('./m9s/toxic-vamp-1.webp')).toBe(false);
    expect(isRaidplanImage(undefined)).toBe(false);
    expect(isRaidplanImage('raidplan:missing-step')).toBe(false);
  });
});

describe('nodesForStep', () => {
  test('picks the step arena, keeps z-order, honors all/hidden', () => {
    const plan = {
      code: 'x',
      name: 'x',
      steps: 2,
      nodes: [
        node('marker', { text: 'a' }, { step: 0 }),
        node('arena', {}, { step: 1 }),
        node('marker', { text: 'b' }, { step: 1 }),
        node('marker', { text: 'c' }, { step: 0, all: 1 }),
        node('marker', { text: 'd' }, { step: 1, hidden: 1 })
      ]
    };
    const v = nodesForStep(plan, 1);
    expect(v.arena).toBe(plan.nodes[1]);
    expect(v.nodes.map((n) => n.attr.text)).toEqual(['b', 'c']);
  });
});

describe('normalizeNode', () => {
  test('legacy text bakes scale into font size', () => {
    const n = normalizeNode(
      node('itext', { text: 'hi' }, { scale: { x: 0.5, y: 0.5 }, size: { w: 200, h: 46 } })
    );
    expect(n.attr.fontSize).toBe(20);
    expect(n.meta.scale).toEqual({ x: 1, y: 1 });
    expect(n.meta.size).toEqual({ w: 100, h: 23 });
  });

  test('legacy shapes fold opacity into colors', () => {
    const n = normalizeNode(node('rect', { fill: '#ff0000', opacity: 0.5, labelBackground: null }));
    expect(n.attr.fill).toBe('#ff000080');
    expect(n.attr.strokePosition).toBe('inside');
  });

  test('current nodes pass through untouched', () => {
    const n = node('rect', { fill: '#fff', strokePosition: 'inside', labelBackground: null });
    expect(normalizeNode(n)).toBe(n);
  });
});

describe('helpers', () => {
  test('withAlpha', () => {
    expect(withAlpha('#abc', 1)).toBe('#aabbcc');
    expect(withAlpha('#d0021bbf', 1)).toBe('#d0021bbf');
    expect(withAlpha('rgba(255,0,0,0.5)', 0.5)).toBe('#ff000040');
  });

  test('triangle fills its box', () => {
    expect(polygonPoints(undefined, 64, 64)).toBe('0,-32 32,32 -32,32');
  });

  test('smoothPath unpacks x10 points and centers on the curve', () => {
    const sp = smoothPath([0, 0, 100, 0, 200, 0]);
    expect(sp.d).toBe('M0,0 Q0,0 5,0 Q10,0 15,0 L20,0');
    expect(sp.cx).toBe(10);
    expect(sp.cy).toBe(0);
  });

  test('styledLines skips newlines when indexing styles', () => {
    const lines = styledLines('ab\ncd', [{ start: 1, end: 3, style: { fill: 'red' } }]);
    expect(lines).toEqual([
      [{ text: 'a' }, { text: 'b', style: { fill: 'red' } }],
      [{ text: 'c', style: { fill: 'red' } }, { text: 'd' }]
    ]);
  });

  test('abilityMarkup fills colors and id prefix', () => {
    expect(abilityMarkup('ff-test', '#111', '#222', 'n1-')).toBe(
      '<circle id="n1-RaidPlan_01_1" fill="#111"/><path fill="#222"/>'
    );
    expect(abilityMarkup('ff-missing', '#111', '#222', 'n1-')).toBeNull();
  });

  test('asset paths', () => {
    expect(markerAssetPath('gamedata/ffxiv/icon_hd/215903.png')).toBe(
      'ffxiv/legacy/icon_hd/215903.png'
    );
    expect(emojiCodepoints('⚽')).toBe('26bd');
    expect(emojiCodepoints('❤️')).toBe('2764');
  });

  test('parseAbility extracts ops, radial gradients, and externalized images', () => {
    const parsed = parseAbility('ff-grad');
    expect(parsed).not.toBeNull();
    expect(parsed!.cdnPaths).toEqual(['game/ffxiv/ability/ff-boss-icon.png']);
    expect(parsed!.gradients.get('%P%g1')).toEqual({
      cx: 50,
      cy: 50,
      r: 50,
      stops: [
        { offset: 0.77, color: '%B%', opacity: 0 },
        { offset: 1, color: '%B%', opacity: 1 }
      ]
    });
    expect(parsed!.ops).toEqual([
      {
        kind: 'path',
        d: 'M0 0L100 100',
        fill: { gradientId: '%P%g1' },
        stroke: undefined,
        strokeWidth: undefined
      },
      {
        kind: 'image',
        x: 27,
        y: 26,
        w: 46,
        h: 47.8,
        cdnPath: 'game/ffxiv/ability/ff-boss-icon.png'
      }
    ]);
    expect(parseAbility('ff-missing')).toBeNull();
  });

  test('fitImageRect matches SVG meet/slice/none alignment', () => {
    // 100x100 square centered inside 200x100 box
    expect(fitImageRect(100, 100, -100, -50, 200, 100, 'meet', 'center', 'center')).toEqual({
      x: -50,
      y: -50,
      w: 100,
      h: 100
    });
    // 100x100 square sliced to cover 200x100 box, aligned to bottom
    expect(fitImageRect(100, 100, -100, -50, 200, 100, 'slice', 'center', 'bottom')).toEqual({
      x: -100,
      y: -150,
      w: 200,
      h: 200
    });
    expect(fitImageRect(100, 100, 0, 0, 200, 100, 'none')).toEqual({ x: 0, y: 0, w: 200, h: 100 });
  });

  test('canvasSizeForWidth picks exact 16:9 buckets', () => {
    expect(canvasSizeForWidth(500)).toEqual({ width: 800, height: 450, scale: 800 / 1200 });
    expect(canvasSizeForWidth(1000)).toEqual({ width: 1200, height: 675, scale: 1 });
    expect(canvasSizeForWidth(1800)).toEqual({ width: 1600, height: 900, scale: 1600 / 1200 });
    expect(canvasSizeForWidth(0)).toEqual({ width: 1200, height: 675, scale: 1 });
  });

  test('spotlightsForStep resolves role aliases', () => {
    const view = {
      arena: undefined,
      nodes: [
        node('marker', { text: 'T2' }, { pos: { x: 300, y: 200 }, size: { w: 84, h: 84 } }),
        node('marker', { text: 'H1' }, { pos: { x: 500, y: 400 }, size: { w: 84, h: 84 } })
      ]
    };
    expect(spotlightsForStep(view, ['OT'])).toEqual([{ x: 300, y: 206, r: 64 }]);
  });
});

describe('scheduleCanvasPaint', () => {
  test('uses each canvas ownerDocument window rAF and isolates paint errors', () => {
    const callbacksA: FrameRequestCallback[] = [];
    const callbacksB: FrameRequestCallback[] = [];
    const winA = {
      requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => callbacksA.push(cb)),
      cancelAnimationFrame: vi.fn()
    } as unknown as Window;
    const winB = {
      requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => callbacksB.push(cb)),
      cancelAnimationFrame: vi.fn()
    } as unknown as Window;

    const canvasA1 = { ownerDocument: { defaultView: winA } } as unknown as HTMLCanvasElement;
    const canvasA2 = { ownerDocument: { defaultView: winA } } as unknown as HTMLCanvasElement;
    const canvasB = { ownerDocument: { defaultView: winB } } as unknown as HTMLCanvasElement;

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const drawn: string[] = [];

    scheduleCanvasPaint(canvasA1, () => {
      throw new Error('boom');
    });
    scheduleCanvasPaint(canvasA2, () => {
      drawn.push('A2');
    });
    scheduleCanvasPaint(canvasB, () => {
      drawn.push('B');
    });

    expect(winA.requestAnimationFrame).toHaveBeenCalledTimes(1);
    expect(winB.requestAnimationFrame).toHaveBeenCalledTimes(1);

    // Flushing window B paints B independently of window A.
    callbacksB.shift()!(0);
    expect(drawn).toEqual(['B']);

    // Flushing window A catches the error in A1 and still paints A2.
    callbacksA.shift()!(0);
    expect(drawn).toEqual(['B', 'A2']);
    expect(errorSpy).toHaveBeenCalledTimes(1);

    // Cancelling an un-flushed canvas cancels that window's rAF.
    scheduleCanvasPaint(canvasB, () => drawn.push('cancelled'));
    cancelCanvasPaint(canvasB);
    expect(winB.cancelAnimationFrame).toHaveBeenCalledTimes(1);

    errorSpy.mockRestore();
  });
});
