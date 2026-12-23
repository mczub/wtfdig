import { describe, expect, test } from 'vitest';
import {
  addCard,
  COLS,
  decodeSheet,
  dropCard,
  encodeSheet,
  findGap,
  isValidLayout,
  MAX_CARD_ID,
  readingOrder,
  removeCard,
  reorderCards,
  resizeEdge,
  ROWS,
  setPictures,
  sheetPictures,
  sortCards,
  type SheetCard
} from '../../src/lib/cheatsheet';
import { ucobCheatsheet } from '../../src/routes/ultimates/ucob/cheatsheetData';

const area = (cards: SheetCard[]) => cards.reduce((sum, c) => sum + c.w * c.h, 0);
const byId = (cards: SheetCard[], id: number) => cards.find((c) => c.id === id)!;

// Two rows: 1 | 2 over 3 | 4 | 5
const full: SheetCard[] = [
  { id: 1, x: 0, y: 0, w: 12, h: 6 },
  { id: 2, x: 12, y: 0, w: 12, h: 6 },
  { id: 3, x: 0, y: 6, w: 8, h: 6 },
  { id: 4, x: 8, y: 6, w: 8, h: 6 },
  { id: 5, x: 16, y: 6, w: 8, h: 6 }
];

describe('share links', () => {
  test('round-trips layout, view, picture size and title', () => {
    const cards = full.map((c) =>
      c.id === 2 ? { ...c, view: 'image' as const, split: 15 } : c.id === 4 ? { ...c, split: 3 } : c
    );
    const title = "Tuesday static (v2) - it's_fine ~ ok. 日本";
    expect(decodeSheet(encodeSheet({ cards, title }))).toEqual({ cards: sortCards(cards), title });
  });

  test('round-trips gaps and the empty sheet', () => {
    const cards = [
      { id: MAX_CARD_ID, x: 5, y: 3, w: 4, h: 3 },
      { id: 1, x: 20, y: 10, w: 4, h: 2 }
    ];
    expect(decodeSheet(encodeSheet({ cards }))).toEqual({ cards });
    expect(decodeSheet(encodeSheet({ cards: [] }))).toEqual({ cards: [] });
  });

  test('rejects damaged links instead of showing a wrong sheet', () => {
    const code = encodeSheet({ cards: full });
    expect(decodeSheet('')).toBeNull();
    expect(decodeSheet('nope')).toBeNull();
    expect(decodeSheet('9' + code.slice(1))).toBeNull();
    // The check character catches ~98% of damage; this sheet's truncations are all caught.
    expect(decodeSheet(code.slice(0, -1))).toBeNull();
    expect(decodeSheet(code + '%')).toBeNull();
  });

  // If this fails, links people have already shared are broken: add a new version instead.
  test('version 1 format is frozen', () => {
    expect(encodeSheet({ cards: full, title: 'My sheet' })).toMatchInlineSnapshot(
      `"1n10tHoUOm9QCu1~My_sheet"`
    );
  });
});

describe('layout', () => {
  test('dragging a shared edge moves both cards and keeps the sheet full', () => {
    const next = resizeEdge(full, 1, 'e', 3);
    expect(byId(next, 1).w).toBe(15);
    expect(byId(next, 2)).toMatchObject({ x: 15, w: 9 });
    expect(area(next)).toBe(COLS * ROWS);
  });

  test('dragging a row boundary moves every card it runs through', () => {
    const next = resizeEdge(full, 4, 'n', -2);
    expect(next.map((c) => c.h)).toEqual([4, 4, 8, 8, 8]);
    expect(isValidLayout(next)).toBe(true);
  });

  test('stops at minimum sizes and sheet bounds', () => {
    expect(byId(resizeEdge(full, 1, 'e', 99), 2).w).toBe(3);
    expect(resizeEdge(full, 1, 'w', -4)).toBe(full);
  });

  test('removing a card lets neighbours fill the hole', () => {
    expect(area(removeCard(full, 4))).toBe(COLS * ROWS);
    expect(isValidLayout(removeCard(full, 4))).toBe(true);
  });

  test('adding prefers gaps, then splits, then gives up', () => {
    const gappy = full.filter((c) => c.id !== 2);
    expect(byId(addCard(gappy, 9)!, 9)).toMatchObject({ x: 12, y: 0 });

    let cards = full;
    for (let id = 6; id <= MAX_CARD_ID; id++) {
      const next = addCard(cards, id);
      if (!next) break;
      expect(isValidLayout(next)).toBe(true);
      cards = next;
    }
    expect(addCard(cards, 1)).toBeNull();
  });

  test('dropping swaps, splits, replaces or places', () => {
    const swap = dropCard(full, 1, 12, 9)!;
    expect(swap.kind).toBe('swap');
    expect(byId(swap.cards, 1)).toMatchObject({ x: 8, y: 6, w: 8 });
    expect(byId(swap.cards, 4)).toMatchObject({ x: 0, y: 0, w: 12 });

    const split = dropCard(full, 3, 23.5, 3)!;
    expect(split.kind).toBe('split');
    expect(byId(split.cards, 3)).toMatchObject({ x: 18, y: 0, w: 6 });
    expect(isValidLayout(split.cards)).toBe(true);

    const replace = dropCard(full, 9, 6, 3)!;
    expect(replace.kind).toBe('replace');
    expect(replace.cards.some((c) => c.id === 1)).toBe(false);

    const place = dropCard(full.slice(0, 2), 9, 1, 11)!;
    expect(place.kind).toBe('place');
    expect(isValidLayout(place.cards)).toBe(true);
    expect(dropCard(full, 1, 6, 3)).toBeNull();
  });

  test('reordering moves cards between boxes and keeps the layout', () => {
    const cards = full.map((c) => (c.id === 5 ? { ...c, split: 3 } : c));
    const next = reorderCards(cards, [5, 4, 3, 2, 1]);
    expect(readingOrder(next).map((c) => c.id)).toEqual([5, 4, 3, 2, 1]);
    expect(byId(next, 5)).toEqual({ id: 5, x: 0, y: 0, w: 12, h: 6, split: 3 });
    expect(isValidLayout(next)).toBe(true);
    expect(area(next)).toBe(COLS * ROWS);
    expect(reorderCards(next, [5, 4, 3, 2, 1])).toBe(next);
  });

  test('stacked cards are read down before the next column', () => {
    const cards: SheetCard[] = [
      { id: 1, x: 0, y: 0, w: 8, h: 6 },
      { id: 4, x: 16, y: 0, w: 8, h: 6 },
      { id: 2, x: 8, y: 0, w: 8, h: 3 },
      { id: 3, x: 8, y: 3, w: 8, h: 3 },
      { id: 5, x: 0, y: 6, w: 24, h: 6 }
    ];
    expect(readingOrder(cards).map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
  });

  test('switching pictures skips text-only cards and cards without a choice', () => {
    const both = { title: '', phase: '', notes: [], diagram: {} as never, image: '/a.webp' };
    const defs = new Map(full.map((c) => [c.id, { ...both, id: c.id }]));
    defs.set(3, { ...both, id: 3, image: undefined as never });
    const cards = full.map((c) =>
      c.id === 1 ? { ...c, view: 'notes' as const } : c.id === 2 ? { ...c, split: 4 } : c
    );
    const next = setPictures(cards, defs, 'image');
    expect(next.map((c) => c.view)).toEqual(['notes', 'image', undefined, 'image', 'image']);
    expect(byId(next, 2).split).toBe(4);
    expect(sheetPictures(cards, defs)).toBe('diagram');
    expect(sheetPictures(next, defs)).toBe('image');
    expect(sheetPictures([next[1], cards[3]], defs)).toBeUndefined();
    expect(encodeSheet({ cards: setPictures(next, defs, 'diagram') })).toBe(encodeSheet({ cards }));
  });

  test('findGap reports a full sheet', () => {
    expect(findGap(full)).toBeNull();
  });
});

describe('UCOB cheatsheet', () => {
  const { cards, presets, phases } = ucobCheatsheet;

  test('card ids are unique and fit the link format', () => {
    const ids = cards.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id >= 1 && id <= MAX_CARD_ID)).toBe(true);
    expect(cards.every((c) => phases[c.phase])).toBe(true);
  });

  test('the default sheet is the full fight poster', () => {
    expect(encodeSheet({ cards: presets[0].cards })).toBe('1kRVZztGYuFnlpuTk44guCxQQpGBxF1Ngdl');
  });

  test.each(presets.map((p) => [p.key, p] as const))('preset %s is a full sheet', (key, preset) => {
    expect(key).toMatch(/^[a-z][a-z-]*$/);
    expect(isValidLayout(preset.cards)).toBe(true);
    expect(area(preset.cards)).toBe(COLS * ROWS);
    expect(preset.cards.every((c) => cards.some((d) => d.id === c.id))).toBe(true);
    const code = encodeSheet({ cards: preset.cards });
    expect(decodeSheet(code)).toEqual({ cards: sortCards(preset.cards) });
    expect(code.length).toBeLessThan(70);
  });
});
