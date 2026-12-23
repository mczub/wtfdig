/**
 * Layout engine and share-link codec for customizable cheatsheets.
 *
 * A sheet is a set of cards placed on a fixed grid. Everything here is pure: each
 * layout operation takes a card list and returns a new one, or null when the
 * operation isn't possible.
 */
import type { ArenaDiagramData, PlayerJob } from '$lib/arena';

export const COLS = 24;
export const ROWS = 12;
export const MIN_W = 3;
export const MIN_H = 2;

/** Highest value of `CardDef.id`. Part of the link format. */
export const MAX_CARD_ID = 63;
export const MAX_TITLE_LENGTH = 40;

// --- Content ---

/**
 * One line of card copy.
 * - string: plain line, `**bold**` allowed
 * - warn: emphasized gotcha
 * - head: small heading inside the card
 * - row: label + value pair
 * - seq: ordered steps joined by arrows
 */
export type CardNote =
  | string
  | { warn: string }
  | { head: string }
  | { row: [label: string, value: string] }
  | { seq: string[] };

export interface CardDef {
  /**
   * Stored in share links. Never change or reuse an id, even after removing a card,
   * or existing links will show the wrong mechanic. 1 to MAX_CARD_ID.
   */
  id: number;
  title: string;
  /** Key into `CheatsheetDef.phases`. */
  phase: string;
  diagram?: ArenaDiagramData;
  /** Screenshot from the strat guide, offered as an alternative to the diagram. */
  image?: string;
  notes: CardNote[];
  /** Role-specific line. Keys can be generic (SUP, DPS, ...); the first match wins. */
  roles?: Partial<Record<PlayerJob, string>>;
}

export interface CheatsheetPhase {
  label: string;
  name: string;
  color: string;
}

export interface CheatsheetPreset {
  /** Used as the link itself (`#trios`). Must not start with a digit. */
  key: string;
  name: string;
  description: string;
  cards: SheetCard[];
}

export interface CheatsheetDef {
  fightKey: string;
  title: string;
  subtitle?: string;
  guideUrl: string;
  phases: Record<string, CheatsheetPhase>;
  cards: CardDef[];
  /** First preset is the default sheet. */
  presets: CheatsheetPreset[];
}

// --- Layout ---

export type CardView = 'diagram' | 'image' | 'notes';
/** Order is part of the link format. */
const VIEWS: CardView[] = ['diagram', 'image', 'notes'];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetCard extends Rect {
  id: number;
  /** Which media to show. Defaults to the diagram, then image, then notes only. */
  view?: CardView;
  /** Picture size, 1 to MAX_SPLIT. Unset = sized automatically. */
  split?: number;
}

export const MAX_SPLIT = 15;

/** Share of the card body given to the picture at a split level. */
export function splitToShare(split: number): number {
  return 0.2 + ((split - 1) / (MAX_SPLIT - 1)) * 0.8;
}

export function shareToSplit(share: number): number {
  const level = Math.round(((share - 0.2) / 0.8) * (MAX_SPLIT - 1)) + 1;
  return Math.min(MAX_SPLIT, Math.max(1, level));
}

export type Side = 'n' | 'e' | 's' | 'w';

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

export function isValidLayout(cards: SheetCard[]): boolean {
  return cards.every(
    (c, i) =>
      c.w >= MIN_W &&
      c.h >= MIN_H &&
      c.x >= 0 &&
      c.y >= 0 &&
      c.x + c.w <= COLS &&
      c.y + c.h <= ROWS &&
      cards.slice(i + 1).every((o) => o.id !== c.id && !overlaps(c, o))
  );
}

export function sortCards<T extends Rect>(cards: T[]): T[] {
  return [...cards].sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Order cards the way a sheet is read: rows top to bottom, each left to right. Cards
 * stacked inside a row are read down before moving on to the next column.
 */
export function readingOrder<T extends Rect>(cards: T[]): T[] {
  const cut = (pos: 'x' | 'y', size: 'w' | 'h') => {
    const groups: T[][] = [];
    let end = -1;
    for (const c of [...cards].sort((a, b) => a[pos] - b[pos])) {
      if (c[pos] >= end) groups.push([]);
      groups[groups.length - 1].push(c);
      end = Math.max(end, c[pos] + c[size]);
    }
    return groups;
  };
  if (cards.length < 2) return [...cards];
  const rows = cut('y', 'h');
  const groups = rows.length > 1 ? rows : cut('x', 'w');
  // Interlocking cards have no clean cut through them.
  return groups.length > 1 ? groups.flatMap(readingOrder) : sortCards(cards);
}

/**
 * Put cards into fight order (`order` lists ids) without changing the layout: the boxes
 * stay put and the cards move between them. Returns `cards` itself if nothing moves.
 */
export function reorderCards(cards: SheetCard[], order: number[]): SheetCard[] {
  const boxes = readingOrder(cards);
  const rank = new Map(order.map((id, i) => [id, i]));
  const sorted = [...cards].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  if (sorted.every((c, i) => c.id === boxes[i].id)) return cards;
  return sorted.map((c, i) => ({ ...c, ...pickRect(boxes[i]) }));
}

export type PictureView = Exclude<CardView, 'notes'>;

/** Whether a card is showing a picture that it could swap for the other kind. */
function hasPictureChoice(card: SheetCard, def?: CardDef): boolean {
  return !!def?.diagram && !!def.image && card.view !== 'notes';
}

/** The kind of picture every switchable card shows, or undefined if they are mixed. */
export function sheetPictures(
  cards: SheetCard[],
  defs: Map<number, CardDef>
): PictureView | undefined {
  const views = new Set(
    cards
      .filter((c) => hasPictureChoice(c, defs.get(c.id)))
      .map((c): PictureView => (c.view === 'image' ? 'image' : 'diagram'))
  );
  return views.size === 1 ? [...views][0] : undefined;
}

/**
 * Show the same kind of picture on every card. Text-only cards stay that way, and cards
 * with a single kind of picture keep it.
 */
export function setPictures(
  cards: SheetCard[],
  defs: Map<number, CardDef>,
  view: PictureView
): SheetCard[] {
  return cards.map((c) =>
    hasPictureChoice(c, defs.get(c.id)) ? { ...c, view: view === 'diagram' ? undefined : view } : c
  );
}

/**
 * Drag one edge of a card. Cards touching that edge move with it, like panes in a
 * tiling window manager, so a full sheet stays full. Stops at the last position
 * where every card involved still fits.
 */
export function resizeEdge(cards: SheetCard[], id: number, side: Side, delta: number): SheetCard[] {
  const card = cards.find((c) => c.id === id);
  if (!card || delta === 0) return cards;

  const horizontal = side === 'e' || side === 'w';
  const pos = horizontal ? 'x' : 'y';
  const size = horizontal ? 'w' : 'h';
  const crossPos = horizontal ? 'y' : 'x';
  const crossSize = horizontal ? 'h' : 'w';

  const far = side === 'e' || side === 's';
  const seam = far ? card[pos] + card[size] : card[pos];

  // Cards ending at the seam grow with a positive delta; cards starting there shrink.
  const before = new Set<number>(far ? [id] : []);
  const after = new Set<number>(far ? [] : [id]);
  const queue = [card];
  while (queue.length) {
    const cur = queue.pop()!;
    const fromBefore = before.has(cur.id);
    const opposite = fromBefore ? after : before;
    for (const c of cards) {
      if (opposite.has(c.id)) continue;
      const touches = fromBefore ? c[pos] === seam : c[pos] + c[size] === seam;
      const shared =
        c[crossPos] < cur[crossPos] + cur[crossSize] && cur[crossPos] < c[crossPos] + c[crossSize];
      if (touches && shared) {
        opposite.add(c.id);
        queue.push(c);
      }
    }
  }

  const step = Math.sign(delta);
  let best = cards;
  for (let d = step; Math.abs(d) <= Math.abs(delta); d += step) {
    const next = cards.map((c) => {
      if (before.has(c.id)) return { ...c, [size]: c[size] + d };
      if (after.has(c.id)) return { ...c, [pos]: c[pos] + d, [size]: c[size] - d };
      return c;
    });
    if (!isValidLayout(next)) break;
    best = next;
  }
  return best;
}

/** Remove a card and let neighbours that line up with the hole grow into it. */
export function removeCard(cards: SheetCard[], id: number): SheetCard[] {
  const hole = cards.find((c) => c.id === id);
  if (!hole) return cards;
  const rest = cards.filter((c) => c.id !== id);

  const sides: Side[] = ['w', 'e', 'n', 's'];
  for (const side of sides) {
    const horizontal = side === 'w' || side === 'e';
    const neighbours = rest.filter((c) => {
      const inSpan = horizontal
        ? c.y >= hole.y && c.y + c.h <= hole.y + hole.h
        : c.x >= hole.x && c.x + c.w <= hole.x + hole.w;
      if (!inSpan) return false;
      if (side === 'w') return c.x + c.w === hole.x;
      if (side === 'e') return c.x === hole.x + hole.w;
      if (side === 'n') return c.y + c.h === hole.y;
      return c.y === hole.y + hole.h;
    });
    const covered = neighbours.reduce((sum, c) => sum + (horizontal ? c.h : c.w), 0);
    if (covered !== (horizontal ? hole.h : hole.w)) continue;

    const ids = new Set(neighbours.map((c) => c.id));
    return rest.map((c) => {
      if (!ids.has(c.id)) return c;
      if (side === 'w') return { ...c, w: c.w + hole.w };
      if (side === 'e') return { ...c, x: hole.x, w: c.w + hole.w };
      if (side === 'n') return { ...c, h: c.h + hole.h };
      return { ...c, y: hole.y, h: c.h + hole.h };
    });
  }
  return rest;
}

/** Largest empty rectangle that can hold a card, optionally around a given cell. */
export function findGap(cards: Rect[], at?: { x: number; y: number }): Rect | null {
  const taken = Array.from({ length: ROWS }, () => new Array<boolean>(COLS).fill(false));
  for (const c of cards) {
    for (let y = c.y; y < c.y + c.h; y++) taken[y].fill(true, c.x, c.x + c.w);
  }
  let best: Rect | null = null;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      let maxW = COLS - x;
      for (let h = 1; y + h <= ROWS; h++) {
        let run = 0;
        while (run < maxW && !taken[y + h - 1][x + run]) run++;
        maxW = run;
        if (maxW < MIN_W) break;
        const rect = { x, y, w: maxW, h };
        if (h < MIN_H || (at && !contains(rect, at.x, at.y))) continue;
        if (!best || rect.w * rect.h > best.w * best.h) best = rect;
      }
    }
  }
  return best;
}

/** Halve a rect. Returns [kept, new], with the new half on `side`. */
function splitRect(r: Rect, side: Side): [Rect, Rect] | null {
  if (side === 'e' || side === 'w') {
    if (r.w < MIN_W * 2) return null;
    const half = Math.floor(r.w / 2);
    const left = { ...pickRect(r), w: r.w - half };
    const right = { ...pickRect(r), x: r.x + r.w - half, w: half };
    return side === 'e' ? [left, right] : [right, left];
  }
  if (r.h < MIN_H * 2) return null;
  const half = Math.floor(r.h / 2);
  const top = { ...pickRect(r), h: r.h - half };
  const bottom = { ...pickRect(r), y: r.y + r.h - half, h: half };
  return side === 's' ? [top, bottom] : [bottom, top];
}

function pickRect({ x, y, w, h }: Rect): Rect {
  return { x, y, w, h };
}

/** Add a card to the largest gap, or by halving the roomiest card on a full sheet. */
export function addCard(cards: SheetCard[], id: number): SheetCard[] | null {
  if (cards.some((c) => c.id === id)) return null;
  const gap = findGap(cards);
  if (gap) return [...cards, { id, ...gap, w: Math.min(gap.w, 8), h: Math.min(gap.h, 6) }];

  for (const target of [...cards].sort((a, b) => b.w * b.h - a.w * a.h)) {
    // Cells are close to square, so halving the longer side keeps both halves usable.
    const order: Side[] = target.w >= target.h ? ['e', 's'] : ['s', 'e'];
    for (const side of order) {
      const halves = splitRect(target, side);
      if (halves) {
        return [
          ...cards.map((c) => (c.id === target.id ? { ...c, ...halves[0] } : c)),
          { id, ...halves[1] }
        ];
      }
    }
  }
  return null;
}

export interface DropResult {
  cards: SheetCard[];
  /** Where the dropped card lands. */
  hint: Rect;
  kind: 'place' | 'swap' | 'replace' | 'split';
}

/**
 * Work out what dropping card `id` at a point (in fractional grid units) does:
 * the middle of another card swaps (or replaces, for a card coming from the library),
 * its edges split it, and empty space places the card there.
 */
export function dropCard(
  cards: SheetCard[],
  id: number,
  px: number,
  py: number
): DropResult | null {
  if (px < 0 || py < 0 || px >= COLS || py >= ROWS) return null;
  const moving = cards.find((c) => c.id === id);
  const target = cards.find((c) => contains(c, px, py));
  if (target && target.id === id) return null;

  if (!target) {
    const others = cards.filter((c) => c.id !== id);
    const at = { x: Math.floor(px), y: Math.floor(py) };
    const gap = findGap(others, at);
    if (!gap) return null;
    const w = Math.min(gap.w, moving?.w ?? 8);
    const h = Math.min(gap.h, moving?.h ?? 6);
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    const hint = {
      x: clamp(Math.round(px - w / 2), gap.x, gap.x + gap.w - w),
      y: clamp(Math.round(py - h / 2), gap.y, gap.y + gap.h - h),
      w,
      h
    };
    return { cards: [...others, { ...moving, id, ...hint }], hint, kind: 'place' };
  }

  const fx = (px - target.x) / target.w;
  const fy = (py - target.y) / target.h;
  const nearest = (
    [
      ['w', fx],
      ['e', 1 - fx],
      ['n', fy],
      ['s', 1 - fy]
    ] as [Side, number][]
  ).sort((a, b) => a[1] - b[1])[0];

  if (nearest[1] < 0.22) {
    const base = moving ? removeCard(cards, id) : cards;
    const host = base.find((c) => c.id === target.id)!;
    const halves = splitRect(host, nearest[0]);
    if (halves) {
      return {
        cards: [
          ...base.map((c) => (c.id === host.id ? { ...c, ...halves[0] } : c)),
          { ...moving, id, ...halves[1] }
        ],
        hint: halves[1],
        kind: 'split'
      };
    }
  }

  const hint = pickRect(target);
  if (!moving) {
    return {
      cards: cards.map((c) => (c.id === target.id ? { id, ...hint } : c)),
      hint,
      kind: 'replace'
    };
  }
  const from = pickRect(moving);
  return {
    cards: cards.map((c) => {
      if (c.id === id) return { ...c, ...hint };
      if (c.id === target.id) return { ...c, ...from };
      return c;
    }),
    hint,
    kind: 'swap'
  };
}

// --- Share links ---
//
// `<version><check><body>[~<title>]`, all base62 apart from the title so chat apps don't
// cut or restyle the link. The body is a single mixed-radix number: every field is stored
// in exactly as many values as it can take at that point, which works out to about two
// characters per card. The grid size, minimums, VIEWS order, MAX_SPLIT and field order are
// all part of version 1; changing any of them needs a new version character.

const VERSION = '1';
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export interface SheetState {
  cards: SheetCard[];
  title?: string;
}

function toBase62(n: bigint): string {
  let out = '';
  while (n > 0n) {
    out = ALPHABET[Number(n % 62n)] + out;
    n /= 62n;
  }
  return out;
}

function fromBase62(s: string): bigint {
  let n = 0n;
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('Invalid character');
    n = n * 62n + BigInt(v);
  }
  return n;
}

function checkChar(body: string): string {
  let sum = 7;
  for (const ch of body) sum = (sum * 31 + ch.charCodeAt(0)) % 3844;
  return ALPHABET[sum % 62];
}

function firstFree(taken: Rect[]): { x: number; y: number } {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!taken.some((r) => contains(r, x, y))) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

function freeRun(taken: Rect[], x: number, y: number): number {
  let run = 0;
  while (x + run < COLS && !taken.some((r) => contains(r, x + run, y))) run++;
  return run;
}

/** Percent-encode everything a chat app might treat as markup or trailing punctuation. */
function encodeTitle(title: string): string {
  return encodeURIComponent(title)
    .replace(/[!'()*~_.]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, '_');
}

function decodeTitle(raw: string): string {
  return decodeURIComponent(raw.replace(/_/g, '%20')).slice(0, MAX_TITLE_LENGTH);
}

export function encodeSheet({ cards, title }: SheetState): string {
  const fields: [value: number, radix: number][] = [];
  const placed: Rect[] = [];
  for (const c of sortCards(cards)) {
    fields.push([c.id, MAX_CARD_ID + 1]);
    const next = firstFree(placed);
    if (next.x === c.x && next.y === c.y) {
      fields.push([0, 2]);
    } else {
      fields.push([1, 2], [c.x, COLS], [c.y, ROWS]);
    }
    fields.push(
      [c.w - MIN_W, freeRun(placed, c.x, c.y) - MIN_W + 1],
      [c.h - MIN_H, ROWS - c.y - MIN_H + 1]
    );
    if (c.view || c.split) {
      fields.push([1, 2], [c.view ? VIEWS.indexOf(c.view) + 1 : 0, 4], [c.split ?? 0, 16]);
    } else {
      fields.push([0, 2]);
    }
    placed.push(c);
  }

  let n = 0n;
  for (let i = fields.length - 1; i >= 0; i--) {
    n = n * BigInt(fields[i][1]) + BigInt(fields[i][0]);
  }
  const body = toBase62(n);
  const trimmed = title?.trim().slice(0, MAX_TITLE_LENGTH);
  return VERSION + checkChar(body) + body + (trimmed ? '~' + encodeTitle(trimmed) : '');
}

/** Returns null for anything that isn't an intact link. */
export function decodeSheet(code: string): SheetState | null {
  try {
    const tilde = code.indexOf('~');
    const main = tilde < 0 ? code : code.slice(0, tilde);
    const body = main.slice(2);
    if (main[0] !== VERSION || main[1] !== checkChar(body)) return null;

    let n = fromBase62(body);
    const read = (radix: number) => {
      if (radix < 1) throw new Error('Impossible field');
      const v = Number(n % BigInt(radix));
      n /= BigInt(radix);
      return v;
    };

    const cards: SheetCard[] = [];
    while (n > 0n) {
      const id = read(MAX_CARD_ID + 1);
      if (id === 0) return null;
      const pos = read(2) ? { x: read(COLS), y: read(ROWS) } : firstFree(cards);
      const w = read(freeRun(cards, pos.x, pos.y) - MIN_W + 1) + MIN_W;
      const h = read(ROWS - pos.y - MIN_H + 1) + MIN_H;
      const card: SheetCard = { id, ...pos, w, h };
      if (read(2)) {
        const view = read(4);
        const split = read(16);
        if (view) card.view = VIEWS[view - 1];
        if (split) card.split = split;
      }
      cards.push(card);
    }
    if (!isValidLayout(cards)) return null;
    const title = tilde < 0 ? '' : decodeTitle(code.slice(tilde + 1));
    return title ? { cards, title } : { cards };
  } catch {
    return null;
  }
}
