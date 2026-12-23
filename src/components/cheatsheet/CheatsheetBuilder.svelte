<script lang="ts">
  import { getContext, onMount, tick } from 'svelte';
  import { browser } from '$app/environment';
  import { replaceState } from '$app/navigation';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import {
    ArrowLeft,
    AlignLeft,
    Check,
    ChevronDown,
    Download,
    Image as ImageIcon,
    Link,
    ListOrdered,
    PencilRuler,
    Plus,
    Redo2,
    Target,
    Trash2,
    Undo2,
    X
  } from '@lucide/svelte';
  import { Popover } from 'bits-ui';
  import { ROLE_COLORS, type PlayerJob } from '$lib/arena';
  import {
    addCard,
    COLS,
    decodeSheet,
    dropCard,
    encodeSheet,
    MAX_SPLIT,
    MAX_TITLE_LENGTH,
    readingOrder,
    removeCard,
    reorderCards,
    resizeEdge,
    ROWS,
    setPictures,
    shareToSplit,
    sheetPictures,
    type CardDef,
    type CardView,
    type CheatsheetDef,
    type DropResult,
    type PictureView,
    type Rect,
    type SheetCard,
    type SheetState,
    type Side
  } from '$lib/cheatsheet';
  import { downloadElementAsImage, type ImageFormat } from '$lib/exportImage';
  import type { Role } from '$lib/types';
  import type { ToastLike } from '$lib/utils';
  import ArenaRenderer from '../poster/ArenaRenderer.svelte';
  import CheatsheetCard, { type PictureLayout } from './CheatsheetCard.svelte';

  let { def }: { def: CheatsheetDef } = $props();

  const toast = getContext<ToastLike | undefined>('toast');

  // --- Sheet geometry (px at 1:1, the export size) ---
  const SHEET_W = 1920;
  const SHEET_H = 1080;
  const PAD = 12;
  const TITLE_H = 44;
  const GAP = 8;
  const PITCH_X = (SHEET_W - PAD * 2 + GAP) / COLS;
  const PITCH_Y = (SHEET_H - PAD * 2 - TITLE_H + GAP) / ROWS;
  const SHEET_BG = '#0f1118';

  function toPx(r: Rect) {
    return {
      left: PAD + r.x * PITCH_X,
      top: PAD + TITLE_H + r.y * PITCH_Y,
      width: r.w * PITCH_X - GAP,
      height: r.h * PITCH_Y - GAP
    };
  }

  const defs = $derived(new Map(def.cards.map((c) => [c.id, c])));

  // --- Sheet state ---
  let sheet = $state.raw<SheetState>({ cards: [] });
  let undoStack = $state.raw<SheetState[]>([]);
  let redoStack = $state.raw<SheetState[]>([]);
  let ready = $state(false);
  let editing = $state(false);
  let selectedId = $state<number | null>(null);
  /** Live layout while a resize is in progress. */
  let draft = $state.raw<SheetCard[] | null>(null);

  const cards = $derived(
    (draft ?? sheet.cards).flatMap((card) => {
      const cardDef = defs.get(card.id);
      return cardDef ? [{ card, cardDef }] : [];
    })
  );
  const usedIds = $derived(new Set(sheet.cards.map((c) => c.id)));

  function codeFor(state: SheetState): string {
    const code = encodeSheet(state);
    return def.presets.find((p) => encodeSheet({ cards: p.cards }) === code)?.key ?? code;
  }
  const code = $derived(codeFor(sheet));
  const activePreset = $derived(def.presets.find((p) => p.key === code));

  function writeUrl() {
    replaceState(`${page.url.pathname}#${codeFor(sheet)}`, {});
  }

  function commit(next: SheetState) {
    if (encodeSheet(next) === encodeSheet(sheet)) return;
    undoStack = [...undoStack.slice(-99), sheet];
    redoStack = [];
    sheet = next;
    writeUrl();
    saveRecent();
  }
  const commitCards = (next: SheetCard[]) => commit({ ...sheet, cards: next });

  function undo() {
    const prev = undoStack.at(-1);
    if (!prev) return;
    redoStack = [...redoStack, sheet];
    undoStack = undoStack.slice(0, -1);
    sheet = prev;
    writeUrl();
    saveRecent();
  }

  function redo() {
    const next = redoStack.at(-1);
    if (!next) return;
    undoStack = [...undoStack, sheet];
    redoStack = redoStack.slice(0, -1);
    sheet = next;
    writeUrl();
    saveRecent();
  }

  // --- Your sheets: every edited sheet is kept on this device ---
  interface RecentSheet {
    id: string;
    code: string;
    name: string;
  }
  const RECENT_LIMIT = 8;
  let recentKey = $derived(`cheatsheet:${def.fightKey}:recent`);
  let recent = $state.raw<RecentSheet[]>([]);
  let recentId = '';
  let sourceName = '';

  function saveRecent() {
    const entry = {
      id: recentId,
      code: codeFor(sheet),
      name: sheet.title || `Edited ${sourceName}`
    };
    storeRecent([entry, ...recent.filter((r) => r.id !== recentId)].slice(0, RECENT_LIMIT));
  }

  function storeRecent(next: RecentSheet[]) {
    recent = next;
    try {
      localStorage.setItem(recentKey, JSON.stringify(recent));
    } catch {
      // Storage full or blocked: the link still holds the sheet.
    }
  }

  /** The last deleted entry, restorable until the menu closes. */
  let deleted = $state.raw<{ item: RecentSheet; index: number } | null>(null);
  let undoDeleteButton = $state<HTMLButtonElement>();

  async function deleteRecent(item: RecentSheet) {
    deleted = { item, index: recent.indexOf(item) };
    storeRecent(recent.filter((r) => r !== item));
    // The clicked button is gone, so keep keyboard focus inside the menu.
    await tick();
    undoDeleteButton?.focus();
  }

  function undoDelete() {
    if (!deleted) return;
    storeRecent(recent.toSpliced(deleted.index, 0, deleted.item));
    deleted = null;
  }

  function loadRecent() {
    try {
      const saved = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
      if (Array.isArray(saved)) recent = saved;
    } catch {
      // Ignore corrupt entries.
    }
  }

  /** Open a preset key or share code. Returns false if it can't be read. */
  function openCode(value: string, fromRecent?: RecentSheet): boolean {
    const preset = def.presets.find((p) => p.key === value);
    const next = preset ? { cards: preset.cards } : decodeSheet(value);
    if (!next) return false;
    sheet = next;
    undoStack = [];
    redoStack = [];
    selectedId = null;
    recentId = fromRecent?.id ?? Math.random().toString(36).slice(2);
    sourceName = preset?.name ?? 'shared sheet';
    return true;
  }

  function openFromHash() {
    const hash = window.location.hash.slice(1);
    if (hash && openCode(hash)) return;
    if (hash) {
      // On first load the toaster mounts after this page does.
      setTimeout(() =>
        toast?.create({
          description: 'That link is incomplete. Showing the default sheet instead.',
          type: 'error'
        })
      );
    } else if (recent[0] && openCode(recent[0].code, recent[0])) {
      return;
    }
    openCode(def.presets[0].key);
  }

  function pick(value: string, fromRecent?: RecentSheet) {
    sheetsOpen = false;
    if (openCode(value, fromRecent)) writeUrl();
  }

  // --- Role highlight, shared with the fight page's role selection ---
  const JOBS: { job: PlayerJob; role: Role; party: number }[] = [
    { job: 'MT', role: 'Tank', party: 1 },
    { job: 'OT', role: 'Tank', party: 2 },
    { job: 'H1', role: 'Healer', party: 1 },
    { job: 'H2', role: 'Healer', party: 2 },
    { job: 'M1', role: 'Melee', party: 1 },
    { job: 'M2', role: 'Melee', party: 2 },
    { job: 'R1', role: 'Ranged', party: 1 },
    { job: 'R2', role: 'Ranged', party: 2 }
  ];
  let role = $state<PlayerJob | undefined>(undefined);

  function loadRole() {
    try {
      const savedRole = JSON.parse(localStorage.getItem(`${def.fightKey}-role`) ?? 'null');
      const savedParty = JSON.parse(localStorage.getItem(`${def.fightKey}-party`) ?? 'null');
      role = JOBS.find((j) => j.role === savedRole && j.party === savedParty)?.job;
    } catch {
      role = undefined;
    }
  }

  function setRole(job: PlayerJob | undefined) {
    role = job;
    const entry = JOBS.find((j) => j.job === job);
    if (!entry) return;
    localStorage.setItem(`${def.fightKey}-role`, JSON.stringify(entry.role));
    localStorage.setItem(`${def.fightKey}-party`, JSON.stringify(entry.party));
  }

  onMount(() => {
    loadRecent();
    loadRole();
    openFromHash();
    ready = true;
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  });

  // --- Viewport ---
  let innerWidth = $state(browser ? window.innerWidth : 1920);
  let stageW = $state(0);
  let stageH = $state(0);
  const scale = $derived(Math.max(0.1, Math.min(stageW / SHEET_W, stageH / SHEET_H)));
  /** Phones get the same cards as a scrolling list. */
  const stacked = $derived(innerWidth < 900);
  $effect(() => {
    if (stacked) editing = false;
  });

  // --- Dragging ---
  type Drag =
    | { kind: 'pending' | 'card'; id: number; fromLibrary: boolean; x: number; y: number }
    | { kind: 'resize'; id: number; sides: Side[]; x: number; y: number }
    | { kind: 'split'; id: number; layout: PictureLayout; x: number; y: number };

  let sheetEl: HTMLDivElement | undefined = $state();
  let drag = $state.raw<Drag | null>(null);
  let pointer = $state.raw({ x: 0, y: 0 });
  let drop = $state.raw<DropResult | null>(null);
  let suppressClick = false;

  function startDrag(e: PointerEvent, next: Drag) {
    if (!editing || e.button !== 0) return;
    e.stopPropagation();
    if (!('fromLibrary' in next && next.fromLibrary)) selectedId = next.id;
    pointer = { x: e.clientX, y: e.clientY };
    suppressClick = false;
    drag = next;
  }

  function gridPoint(clientX: number, clientY: number) {
    const rect = sheetEl!.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / scale - PAD) / PITCH_X,
      y: ((clientY - rect.top) / scale - PAD - TITLE_H) / PITCH_Y
    };
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag) return;
    pointer = { x: e.clientX, y: e.clientY };
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;

    if (drag.kind === 'pending') {
      if (Math.hypot(dx, dy) < 5) return;
      drag = { ...drag, kind: 'card' };
      suppressClick = true;
    }
    if (drag.kind === 'card') {
      const p = gridPoint(e.clientX, e.clientY);
      drop = dropCard(sheet.cards, drag.id, p.x, p.y);
    } else if (drag.kind === 'resize') {
      let next = sheet.cards;
      for (const side of drag.sides) {
        const horizontal = side === 'e' || side === 'w';
        const cells = horizontal ? dx / scale / PITCH_X : dy / scale / PITCH_Y;
        next = resizeEdge(next, drag.id, side, Math.round(cells));
      }
      draft = next;
    } else if (drag.kind === 'split') {
      const { side, media, length } = drag.layout;
      const split = shareToSplit((media + (side ? dx : dy) / scale) / length);
      draft = patched(drag.id, { split });
    }
  }

  function endDrag() {
    if (!drag) return;
    if (drag.kind === 'card' && drop) {
      commitCards(matchPictures(drop.cards));
      selectedId = drag.id;
    } else if (draft) {
      commitCards(draft);
    }
    cancelDrag();
  }

  function cancelDrag() {
    drag = null;
    drop = null;
    draft = null;
  }

  // --- Card actions ---
  function patched(id: number, patch: Partial<SheetCard>): SheetCard[] {
    return sheet.cards.map((c) => (c.id === id ? { ...c, ...patch } : c));
  }

  // Library order is fight order.
  const reordered = $derived(
    reorderCards(
      sheet.cards,
      def.cards.map((c) => c.id)
    )
  );

  const PICTURE_OPTIONS: { view: PictureView; label: string }[] = [
    { view: 'diagram', label: 'Diagrams' },
    { view: 'image', label: 'Raidplans' }
  ];
  const pictures = $derived(sheetPictures(sheet.cards, defs));

  /** Cards added to an all-raidplan sheet start on their raidplan too. */
  function matchPictures(next: SheetCard[]): SheetCard[] {
    if (pictures !== 'image') return next;
    return next.map((c) => (usedIds.has(c.id) ? c : setPictures([c], defs, 'image')[0]));
  }

  function remove(id: number) {
    if (selectedId === id) selectedId = null;
    commitCards(removeCard(sheet.cards, id));
  }

  function toggleFromLibrary(id: number) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (usedIds.has(id)) return remove(id);
    const next = addCard(sheet.cards, id);
    if (!next) {
      toast?.create({
        description: 'The sheet is full. Remove a card, or drag this one onto the card to replace.',
        type: 'warning'
      });
      return;
    }
    commitCards(matchPictures(next));
    selectedId = id;
  }

  const VIEW_LABELS: Record<CardView, string> = {
    diagram: 'Diagram',
    image: 'Raidplan',
    notes: 'Text'
  };
  const VIEW_ICONS = { diagram: Target, image: ImageIcon, notes: AlignLeft };

  /** The parts a card can show, and which are on. One picture at most, text is independent. */
  function partsFor(card: SheetCard, cardDef: CardDef) {
    const current = card.view ?? (cardDef.diagram ? 'diagram' : 'notes');
    const parts: { view: CardView; on: boolean }[] = [];
    if (cardDef.diagram) parts.push({ view: 'diagram', on: current === 'diagram' });
    if (cardDef.image) parts.push({ view: 'image', on: current === 'image' });
    if (cardDef.notes.length) {
      parts.push({ view: 'notes', on: current === 'notes' || card.split !== MAX_SPLIT });
    }
    return parts;
  }

  function togglePart(card: SheetCard, part: { view: CardView; on: boolean }, only: boolean) {
    // A card always shows something, so its last part stays on.
    if (only) return;
    if (part.view === 'notes') {
      commitCards(patched(card.id, { split: part.on ? MAX_SPLIT : undefined }));
      return;
    }
    const view = part.on ? 'notes' : part.view === 'diagram' ? undefined : part.view;
    // Coming back from text only, keep the text next to the picture.
    const split = card.view === 'notes' && card.split === MAX_SPLIT ? undefined : card.split;
    commitCards(patched(card.id, { view, split }));
  }

  function onKeydown(e: KeyboardEvent) {
    if (!editing) return;
    if (e.key === 'Escape') {
      if (drag) cancelDrag();
      else selectedId = null;
      return;
    }
    if ((e.target as HTMLElement).closest('input, textarea')) return;

    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && (key === 'z' || key === 'y')) {
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
      return;
    }

    const card = sheet.cards.find((c) => c.id === selectedId);
    if (!card || mod) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(card.id);
      return;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    };
    const dir = arrows[e.key];
    if (!dir) return;
    e.preventDefault();
    const [dx, dy] = dir;
    if (e.shiftKey) {
      // Resize from the right/bottom edge, or the opposite one when that's the sheet border.
      const side: Side = dx
        ? card.x + card.w < COLS
          ? 'e'
          : 'w'
        : card.y + card.h < ROWS
          ? 's'
          : 'n';
      commitCards(resizeEdge(sheet.cards, card.id, side, dx || dy));
      return;
    }
    const target = sheet.cards.find(
      (c) =>
        c.id !== card.id &&
        overlapsPoint(
          c,
          dx ? card.x + (dx > 0 ? card.w : -1) : card.x,
          dy ? card.y + (dy > 0 ? card.h : -1) : card.y
        )
    );
    if (!target) return;
    const result = dropCard(sheet.cards, card.id, target.x + target.w / 2, target.y + target.h / 2);
    if (result) commitCards(result.cards);
  }

  function overlapsPoint(r: Rect, x: number, y: number) {
    return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  }

  // --- Share and export ---
  let sheetsOpen = $state(false);
  $effect(() => {
    if (!sheetsOpen) deleted = null;
  });
  let exportOpen = $state(false);
  let exporting = $state(false);
  let copied = $state(false);

  async function copyLink() {
    const url = `${window.location.origin}${page.url.pathname}#${code}`;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      setTimeout(() => (copied = false), 1800);
      toast?.create({ description: 'Link copied', type: 'success' });
    } catch {
      writeUrl();
      toast?.create({
        description: "Couldn't reach the clipboard. Copy the link from the address bar.",
        type: 'warning'
      });
    }
  }

  async function exportSheet(format: ImageFormat, pixelRatio: number) {
    exportOpen = false;
    if (!sheetEl || exporting) return;
    exporting = true;
    selectedId = null;
    const wasEditing = editing;
    editing = false;
    await tick();
    try {
      await downloadElementAsImage(sheetEl, {
        filename: `${def.fightKey}-cheatsheet`,
        format,
        width: SHEET_W,
        height: SHEET_H,
        backgroundColor: SHEET_BG,
        pixelRatio
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'unknown error';
      toast?.create({ description: `Image export failed: ${reason}`, type: 'error' });
    } finally {
      exporting = false;
      editing = wasEditing;
    }
  }

  const HANDLES: { sides: Side[]; class: string }[] = [
    { sides: ['n'], class: 'inset-x-2 -top-1.5 h-3 cursor-ns-resize' },
    { sides: ['s'], class: 'inset-x-2 -bottom-1.5 h-3 cursor-ns-resize' },
    { sides: ['w'], class: 'inset-y-2 -left-1.5 w-3 cursor-ew-resize' },
    { sides: ['e'], class: 'inset-y-2 -right-1.5 w-3 cursor-ew-resize' },
    { sides: ['n', 'w'], class: '-top-2 -left-2 size-5 cursor-nwse-resize' },
    { sides: ['n', 'e'], class: '-top-2 -right-2 size-5 cursor-nesw-resize' },
    { sides: ['s', 'w'], class: '-bottom-2 -left-2 size-5 cursor-nesw-resize' },
    { sides: ['s', 'e'], class: '-bottom-2 -right-2 size-5 cursor-nwse-resize' }
  ];
  const DROP_LABELS = { place: 'Place here', swap: 'Swap', replace: 'Replace', split: 'Split' };
</script>

<svelte:head>
  <title>WTFDIG!? {def.title}</title>
</svelte:head>

<svelte:window
  bind:innerWidth
  onpointermove={onPointerMove}
  onpointerup={endDrag}
  onpointercancel={cancelDrag}
  onkeydown={onKeydown}
/>

{#snippet sheetHeading()}
  <span class="sheet-title">{sheet.title || def.title}</span>
  {#if def.subtitle}<span class="sheet-subtitle">{def.subtitle}</span>{/if}
  {#if role}
    <span class="sheet-role" style:background={ROLE_COLORS[role]}>{role}</span>
  {/if}
{/snippet}

<div class="fixed inset-0 z-40 flex flex-col bg-surface-1000 text-foreground">
  <!-- Toolbar -->
  <div
    class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-surface-800 px-3 py-2"
  >
    <a
      href="{base}{def.guideUrl}"
      class="btn-icon btn-icon-sm preset-tonal-surface"
      aria-label="Back to the fight guide"
      title="Back to the fight guide"
    >
      <ArrowLeft size={18} />
    </a>

    <Popover.Root bind:open={sheetsOpen}>
      <Popover.Trigger class="btn btn-sm preset-tonal-surface">
        <span class="max-w-44 truncate"
          >{activePreset?.name ?? (sheet.title || 'Custom sheet')}</span
        >
        <ChevronDown size={16} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          class="z-60 rounded-md border border-border text-foreground outline-none bg-surface-900 p-2 shadow-xl w-80 max-h-[80vh] overflow-y-auto"
        >
          <div class="px-2 py-1 text-xs font-semibold text-surface-400">Ready-made sheets</div>
          {#each def.presets as preset}
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface-800"
              onclick={() => pick(preset.key)}
            >
              <span class="preset-map" aria-hidden="true">
                {#each preset.cards as c}
                  <span
                    style:left={`${(c.x / COLS) * 100}%`}
                    style:top={`${(c.y / ROWS) * 100}%`}
                    style:width={`calc(${(c.w / COLS) * 100}% - 1px)`}
                    style:height={`calc(${(c.h / ROWS) * 100}% - 1px)`}
                    style:background={def.phases[defs.get(c.id)?.phase ?? '']?.color}
                  ></span>
                {/each}
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold">{preset.name}</span>
                <span class="block text-xs text-surface-400">{preset.description}</span>
              </span>
              {#if preset.key === code}<Check size={16} class="shrink-0" />{/if}
            </button>
          {/each}
          {#if recent.length || deleted}
            <div class="mt-2 border-t border-surface-800 px-2 pt-3 pb-1 text-xs text-surface-400">
              <span class="font-semibold">Your sheets</span> (saved on this device)
            </div>
            {#each recent as item (item.id)}
              <div class="flex items-center rounded-md hover:bg-surface-800">
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left text-sm"
                  onclick={() => pick(item.code, item)}
                >
                  <span class="min-w-0 flex-1 truncate">{item.name}</span>
                  {#if item.code === code}<Check size={16} class="shrink-0" />{/if}
                </button>
                <button
                  type="button"
                  class="grid size-8 shrink-0 place-items-center rounded-md text-surface-400 hover:bg-surface-700 hover:text-foreground"
                  aria-label="Delete {item.name}"
                  title="Delete"
                  onclick={() => deleteRecent(item)}><Trash2 size={15} /></button
                >
              </div>
            {/each}
            {#if deleted}
              <div class="flex items-center gap-3 px-2 py-1.5 text-sm text-surface-400">
                <span class="min-w-0 flex-1 truncate">Deleted {deleted.item.name}</span>
                <button
                  type="button"
                  class="shrink-0 rounded-sm px-1 font-semibold text-foreground hover:underline"
                  bind:this={undoDeleteButton}
                  onclick={undoDelete}>Undo</button
                >
              </div>
            {/if}
          {/if}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>

    <!-- Role highlight -->
    <div
      class="flex items-center gap-0.5 rounded-md bg-surface-900 p-0.5"
      role="group"
      aria-label="Highlight a role"
    >
      <button
        type="button"
        class="role-btn"
        class:active={!role}
        aria-pressed={!role}
        style:--role="hsl(var(--surface-700))"
        onclick={() => setRole(undefined)}>All</button
      >
      {#each JOBS as { job }}
        <button
          type="button"
          class="role-btn"
          class:active={role === job}
          aria-pressed={role === job}
          style:--role={ROLE_COLORS[job]}
          onclick={() => setRole(job)}>{job}</button
        >
      {/each}
    </div>

    {#if editing}
      <input
        class="h-9 w-56 rounded-md border border-surface-700 bg-surface-900 px-3 text-sm"
        placeholder={def.title}
        maxlength={MAX_TITLE_LENGTH}
        value={sheet.title ?? ''}
        aria-label="Sheet title"
        onchange={(e) => commit({ ...sheet, title: e.currentTarget.value.trim() || undefined })}
      />
      <div class="flex gap-1">
        <button
          type="button"
          class="btn-icon btn-icon-sm preset-tonal-surface"
          onclick={undo}
          disabled={!undoStack.length}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"><Undo2 size={17} /></button
        >
        <button
          type="button"
          class="btn-icon btn-icon-sm preset-tonal-surface"
          onclick={redo}
          disabled={!redoStack.length}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"><Redo2 size={17} /></button
        >
      </div>
      <button
        type="button"
        class="btn btn-sm preset-tonal-surface"
        onclick={() => commitCards(reordered)}
        disabled={reordered === sheet.cards}
        title={reordered === sheet.cards
          ? 'Mechanics are already in fight order'
          : 'Put mechanics in fight order, keeping the layout'}
      >
        <ListOrdered size={16} /> Reorder
      </button>
      <div
        class="flex items-center gap-0.5 rounded-md bg-surface-900 p-0.5"
        role="group"
        aria-label="Pictures on every card"
      >
        {#each PICTURE_OPTIONS as { view, label } (view)}
          {@const Icon = VIEW_ICONS[view]}
          <button
            type="button"
            class="role-btn flex items-center gap-1.5"
            class:active={pictures === view}
            aria-pressed={pictures === view}
            style:--role="hsl(var(--surface-700))"
            title="Show {label.toLowerCase()} on every card"
            onclick={() => {
              if (pictures !== view) commitCards(setPictures(sheet.cards, defs, view));
            }}><Icon size={14} /> {label}</button
          >
        {/each}
      </div>
    {/if}

    <div class="ml-auto flex items-center gap-2">
      {#if !stacked}
        <button
          type="button"
          class="btn btn-sm {editing ? 'preset-filled-primary-500' : 'preset-tonal-surface'}"
          onclick={() => {
            editing = !editing;
            selectedId = null;
          }}
        >
          {#if editing}<Check size={16} /> Done{:else}<PencilRuler size={16} /> Customize{/if}
        </button>
        <Popover.Root bind:open={exportOpen}>
          <Popover.Trigger class="btn btn-sm preset-tonal-surface">
            <Download size={16} />
            {exporting ? 'Rendering...' : 'Image'}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={8}
              class="z-60 rounded-md border border-border text-foreground outline-none bg-surface-900 p-1 shadow-xl"
            >
              {#each [['JPG 1080p', 'jpg', 1], ['PNG 1080p', 'png', 1], ['PNG 4K', 'png', 2]] as const as [name, format, ratio]}
                <button
                  type="button"
                  class="block w-full rounded-sm px-4 py-2 text-left text-sm hover:bg-surface-800"
                  onclick={() => exportSheet(format, ratio)}>{name}</button
                >
              {/each}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      {/if}
      <button type="button" class="btn btn-sm preset-filled-primary-500" onclick={copyLink}>
        {#if copied}<Check size={16} />{:else}<Link size={16} />{/if} Copy link
      </button>
    </div>
  </div>

  <div class="flex min-h-0 flex-1">
    <!-- Mechanic library -->
    {#if editing}
      <aside
        class="w-60 shrink-0 overflow-y-auto border-r border-surface-800 p-2 select-none"
        aria-label="Mechanics"
      >
        <p class="px-1 pb-2 text-xs text-surface-400">
          Click to add or remove. Drag onto a card to replace it, or onto its edge to split it.
        </p>
        {#each Object.entries(def.phases) as [key, phase]}
          <h2 class="flex items-center gap-2 px-1 pt-3 pb-1 text-sm font-semibold">
            <span class="size-2.5 rounded-xs" style:background={phase.color}></span>
            {phase.name}
          </h2>
          {#each def.cards.filter((c) => c.phase === key) as item (item.id)}
            {@const used = usedIds.has(item.id)}
            <button
              type="button"
              class="group flex w-full touch-pan-y items-center gap-2 rounded-md p-1 text-left text-sm hover:bg-surface-800"
              aria-pressed={used}
              onpointerdown={(e) => {
                if (used) suppressClick = false;
                else
                  startDrag(e, {
                    kind: 'pending',
                    id: item.id,
                    fromLibrary: true,
                    x: e.clientX,
                    y: e.clientY
                  });
              }}
              onclick={() => toggleFromLibrary(item.id)}
            >
              <span class="thumb" class:opacity-40={used}>
                {#if item.diagram}
                  <ArenaRenderer data={item.diagram} gridW={4} gridH={4} />
                {:else}
                  <AlignLeft size={18} />
                {/if}
              </span>
              <span class="min-w-0 flex-1 leading-tight" class:text-surface-400={used}
                >{item.title}</span
              >
              {#if used}
                <Check size={15} class="shrink-0 text-surface-400 group-hover:hidden" />
                <X size={15} class="hidden shrink-0 group-hover:block" />
              {:else}
                <Plus size={15} class="shrink-0 opacity-0 group-hover:opacity-100" />
              {/if}
            </button>
          {/each}
        {/each}
      </aside>
    {/if}

    <!-- Sheet -->
    {#if stacked}
      <div class="min-w-0 flex-1 overflow-y-auto p-2" style:background={SHEET_BG}>
        {#if ready}
          <div class="flex items-baseline gap-3 px-1 pt-1 pb-3">{@render sheetHeading()}</div>
          <div class="flex flex-col items-center gap-3">
            {#each readingOrder(sheet.cards) as card (card.id)}
              {@const cardDef = defs.get(card.id)}
              {#if cardDef}
                <CheatsheetCard
                  def={cardDef}
                  phase={def.phases[cardDef.phase]}
                  card={{ view: card.view }}
                  width={Math.min(innerWidth - 16, 560)}
                  {role}
                />
              {/if}
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <div class="min-w-0 flex-1 p-3">
        <div class="relative h-full w-full" bind:clientWidth={stageW} bind:clientHeight={stageH}>
          {#if ready && stageW}
            <!-- The scaled wrapper keeps the export node itself untransformed. -->
            <div
              class="absolute origin-top-left"
              style:left={`${(stageW - SHEET_W * scale) / 2}px`}
              style:top={`${(stageH - SHEET_H * scale) / 2}px`}
              style:transform={`scale(${scale})`}
            >
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                bind:this={sheetEl}
                class="relative select-none"
                style:width={`${SHEET_W}px`}
                style:height={`${SHEET_H}px`}
                style:background={SHEET_BG}
                onpointerdown={() => (selectedId = null)}
              >
                <div
                  class="absolute flex items-center gap-4"
                  style:left={`${PAD + 4}px`}
                  style:right={`${PAD + 4}px`}
                  style:top={`${PAD - 4}px`}
                  style:height={`${TITLE_H - 4}px`}
                >
                  {@render sheetHeading()}
                  <span class="sheet-credit">wtfdig.info</span>
                </div>

                {#if editing}
                  <div
                    class="cells"
                    style:left={`${PAD}px`}
                    style:top={`${PAD + TITLE_H}px`}
                    style:background-size={`${PITCH_X}px ${PITCH_Y}px`}
                  ></div>
                {/if}

                {#if !cards.length}
                  <div
                    class="absolute inset-0 grid place-content-center text-center text-2xl text-white/70"
                  >
                    {editing
                      ? 'Add mechanics from the list on the left.'
                      : 'This sheet is empty. Pick a ready-made sheet or customize it.'}
                  </div>
                {/if}

                {#each cards as { card, cardDef } (card.id)}
                  {@const px = toPx(card)}
                  {@const selected = editing && selectedId === card.id}
                  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
                  <div
                    class="slot"
                    class:editing
                    class:selected
                    class:lifted={drag?.kind === 'card' && drag.id === card.id}
                    class:resizing={drag?.kind === 'resize'}
                    style:left={`${px.left}px`}
                    style:top={`${px.top}px`}
                    style:width={`${px.width}px`}
                    style:height={`${px.height}px`}
                    role="group"
                    aria-label={cardDef.title}
                    tabindex={editing ? 0 : undefined}
                    onfocus={() => editing && (selectedId = card.id)}
                    onpointerdown={(e) =>
                      startDrag(e, {
                        kind: 'pending',
                        id: card.id,
                        fromLibrary: false,
                        x: e.clientX,
                        y: e.clientY
                      })}
                  >
                    <CheatsheetCard
                      def={cardDef}
                      phase={def.phases[cardDef.phase]}
                      {card}
                      width={px.width}
                      height={px.height}
                      {role}
                      divider={editing ? pictureDivider : undefined}
                    />

                    {#snippet pictureDivider(layout: PictureLayout)}
                      <!-- Pointer shortcut for the size buttons in the card toolbar. -->
                      <div
                        class="picture-divider {layout.side ? 'vertical' : 'horizontal'}"
                        title="Drag to resize the picture, double-click to reset"
                        onpointerdown={(e) =>
                          startDrag(e, {
                            kind: 'split',
                            id: card.id,
                            layout,
                            x: e.clientX,
                            y: e.clientY
                          })}
                        ondblclick={() => commitCards(patched(card.id, { split: undefined }))}
                      ></div>
                    {/snippet}

                    {#if editing}
                      {#each HANDLES as handle}
                        <div
                          class="absolute {handle.class}"
                          title="Drag to resize"
                          data-handle={handle.sides.join('')}
                          onpointerdown={(e) =>
                            startDrag(e, {
                              kind: 'resize',
                              id: card.id,
                              sides: handle.sides,
                              x: e.clientX,
                              y: e.clientY
                            })}
                        ></div>
                      {/each}
                      <div class="tools" onpointerdown={(e) => e.stopPropagation()}>
                        {#if partsFor(card, cardDef).length > 1}
                          {@const parts = partsFor(card, cardDef)}
                          {#each parts as part (part.view)}
                            {@const Icon = VIEW_ICONS[part.view]}
                            {@const only = part.on && parts.filter((p) => p.on).length === 1}
                            <button
                              type="button"
                              class:active={part.on}
                              aria-pressed={part.on}
                              aria-disabled={only}
                              aria-label={VIEW_LABELS[part.view]}
                              title={only
                                ? `${VIEW_LABELS[part.view]} (a card needs at least one)`
                                : `${part.on ? 'Hide' : 'Show'} ${VIEW_LABELS[part.view].toLowerCase()}`}
                              onclick={() => togglePart(card, part, only)}
                              ><Icon size={16} /></button
                            >
                          {/each}
                        {/if}
                        <button
                          type="button"
                          aria-label="Remove {cardDef.title}"
                          title="Remove"
                          onclick={() => remove(card.id)}><X size={17} /></button
                        >
                      </div>
                    {/if}
                  </div>
                {/each}

                {#if drop}
                  {@const px = toPx(drop.hint)}
                  <div
                    class="drop-hint"
                    style:left={`${px.left}px`}
                    style:top={`${px.top}px`}
                    style:width={`${px.width}px`}
                    style:height={`${px.height}px`}
                  >
                    {DROP_LABELS[drop.kind]}
                  </div>
                {/if}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>

  {#if drag?.kind === 'card'}
    <div
      class="pointer-events-none fixed z-50 rounded-md bg-surface-800 px-3 py-1.5 text-sm font-semibold shadow-xl"
      style:left={`${pointer.x + 14}px`}
      style:top={`${pointer.y + 14}px`}
    >
      {defs.get(drag.id)?.title}
    </div>
  {/if}
</div>

<style>
  .sheet-title,
  .sheet-subtitle,
  .sheet-role,
  .sheet-credit {
    font-family: 'Roboto Condensed', sans-serif;
    white-space: nowrap;
  }
  .sheet-title {
    color: #fff;
    font-size: 27px;
    font-weight: 700;
  }
  .sheet-subtitle,
  .sheet-credit {
    color: #98a2b8;
    font-size: 18px;
  }
  .sheet-credit {
    margin-left: auto;
  }
  .sheet-role {
    padding: 1px 10px;
    border-radius: 5px;
    color: #fff;
    font-size: 17px;
    font-weight: 700;
  }

  .role-btn {
    min-width: 2rem;
    padding: 0.3rem 0.35rem;
    border-radius: 0.3rem;
    font-size: 0.75rem;
    font-weight: 700;
    transition: background-color 120ms;
  }
  .role-btn:hover {
    background: color-mix(in srgb, var(--role) 25%, transparent);
  }
  .role-btn.active {
    background: var(--role);
  }
  .role-btn.active:not(:first-child) {
    color: #fff;
  }
  .role-btn:focus-visible {
    outline: 2px solid hsl(var(--ring));
  }

  .preset-map {
    position: relative;
    flex-shrink: 0;
    width: 64px;
    height: 36px;
  }
  .preset-map > span {
    position: absolute;
    border-radius: 1px;
    opacity: 0.85;
  }

  .thumb {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 5px;
    background: #171a24;
    color: #98a2b8;
  }

  .cells {
    position: absolute;
    right: 12px;
    bottom: 12px;
    background-image: radial-gradient(circle at 1px 1px, #3a4157 1.5px, transparent 1.6px);
  }

  .slot {
    position: absolute;
    border-radius: 7px;
  }
  .slot.editing {
    cursor: grab;
    touch-action: none;
  }
  .slot.editing:hover,
  .slot.selected {
    z-index: 2;
  }
  .slot.editing:hover {
    outline: 2px solid #ffffff55;
  }
  .slot.selected,
  .slot.editing:focus-visible {
    outline: 2.5px solid #fff;
  }
  .slot.lifted {
    opacity: 0.35;
  }

  .tools {
    position: absolute;
    top: 1px;
    right: 2px;
    display: none;
    align-items: center;
    gap: 2px;
    border-radius: 5px;
    background: #2b3142;
    color: #dfe4ee;
    cursor: default;
  }
  .slot:hover > .tools,
  .slot.selected > .tools {
    display: flex;
  }
  .tools button {
    display: grid;
    place-items: center;
    min-width: 28px;
    height: 26px;
    padding: 0 6px;
    border-radius: 4px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .tools button:hover {
    background: #ffffff26;
  }
  .tools button.active {
    background: #fff;
    color: #11131c;
  }

  .picture-divider {
    position: absolute;
    pointer-events: auto;
    touch-action: none;
  }
  .picture-divider::after {
    content: '';
    position: absolute;
    border-radius: 2px;
    background: #fff;
    opacity: 0;
    transition: opacity 120ms;
  }
  .slot:hover .picture-divider::after,
  .slot.selected .picture-divider::after {
    opacity: 0.45;
  }
  .picture-divider:hover::after {
    opacity: 1;
  }
  .vertical {
    top: 0;
    bottom: 0;
    left: -8px;
    width: 16px;
    cursor: col-resize;
  }
  .vertical::after {
    top: calc(50% - 22px);
    left: 6px;
    width: 4px;
    height: 44px;
  }
  .horizontal {
    top: -8px;
    right: 0;
    left: 0;
    height: 16px;
    cursor: row-resize;
  }
  .horizontal::after {
    top: 6px;
    left: calc(50% - 22px);
    width: 44px;
    height: 4px;
  }

  .drop-hint {
    position: absolute;
    z-index: 5;
    display: grid;
    place-items: center;
    border: 3px solid #fff;
    border-radius: 7px;
    background: #6d4aff66;
    color: #fff;
    font-size: 24px;
    font-weight: 700;
    pointer-events: none;
  }
</style>
