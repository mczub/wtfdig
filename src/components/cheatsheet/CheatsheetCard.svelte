<script lang="ts" module>
  export interface PictureLayout {
    /** Picture sits left of the notes instead of above them. */
    side: boolean;
    /** Current picture length along the split axis, in px. */
    media: number;
    /** Length of the split axis, in px. */
    length: number;
  }
</script>

<script lang="ts">
  import { base } from '$app/paths';
  import { jobMatchesRole, type PlayerJob } from '$lib/arena';
  import {
    splitToShare,
    type CardDef,
    type CardView,
    type CheatsheetPhase,
    type SheetCard
  } from '$lib/cheatsheet';
  import type { Snippet } from 'svelte';
  import ArenaRenderer from '../poster/ArenaRenderer.svelte';
  import CardNotes from './CardNotes.svelte';

  interface Props {
    def: CardDef;
    phase: CheatsheetPhase;
    card: Pick<SheetCard, 'view' | 'split'>;
    /** Card size in px. Omit `height` to stack content at its natural height. */
    width: number;
    height?: number;
    role?: PlayerJob;
    /** Rendered on the boundary between picture and notes. */
    divider?: Snippet<[PictureLayout]>;
  }

  let { def, phase, card, width, height, role, divider }: Props = $props();

  const HEADER = 28;
  const PAD = 8;
  const GAP = 10;

  let view = $derived.by<CardView>(() => {
    if (card.view === 'image' && def.image) return 'image';
    if (card.view === 'notes' && def.notes.length) return 'notes';
    return def.diagram ? 'diagram' : 'notes';
  });

  let roleNote = $derived.by(() => {
    if (!role || !def.roles) return undefined;
    const key = (Object.keys(def.roles) as PlayerJob[]).find((k) => jobMatchesRole(k, role));
    return key && def.roles[key];
  });

  let layout = $derived.by(() => {
    const w = width - PAD * 2;
    if (height === undefined) {
      const size = Math.min(w, 420);
      return { side: false, w, h: size, media: size, notes: undefined, full: false };
    }
    const h = height - HEADER - PAD * 2;
    const side = w > h * 1.15;
    const length = side ? w : h;
    // Pictures stop growing once they fill the short side.
    const maxShare = Math.min(1, ((side ? h : w) * (view === 'image' ? 16 / 9 : 1)) / length);
    const auto = side ? Math.min(maxShare, 0.62) : Math.min(maxShare, 0.68);
    const share = card.split ? splitToShare(card.split) : auto;
    const full = share > 0.97;
    const media = full ? length : Math.round(Math.min(share, maxShare) * length);
    return { side, w, h, media, notes: length - media - GAP, full };
  });

  // Raidplan images are 16:9 with the arena in the middle: crop towards the arena
  // instead of shrinking when the box is narrower.
  let imageBox = $derived.by(() => {
    const boxW = layout.side ? layout.media : layout.w;
    const boxH = layout.side ? layout.h : layout.media;
    const ratio = Math.min(16 / 9, Math.max(1, boxW / boxH));
    const w = Math.min(boxW, boxH * ratio);
    return { w, h: w / ratio };
  });
</script>

<article
  class="card-root"
  style:width={`${width}px`}
  style:height={height === undefined ? undefined : `${height}px`}
  style:--phase={phase.color}
>
  <header style:height={`${HEADER}px`}>
    <span class="phase">{phase.label}</span>
    <h3>{def.title}</h3>
  </header>
  <div
    class="body"
    class:side={layout.side}
    style:padding={`${PAD}px`}
    style:gap={`${GAP}px`}
    style:height={height === undefined ? undefined : `${height - HEADER}px`}
  >
    {#if view !== 'notes'}
      <div
        class="media"
        style:width={`${layout.side ? layout.media : layout.w}px`}
        style:height={`${layout.side ? layout.h : layout.media}px`}
      >
        {#if view === 'image'}
          <img
            src="{base}{def.image}"
            alt="{def.title} raidplan"
            style:width={`${imageBox.w}px`}
            style:height={`${imageBox.h}px`}
            draggable="false"
          />
        {:else if def.diagram}
          <ArenaRenderer data={def.diagram} gridW={4} gridH={4} highlightJob={role} />
        {/if}
      </div>
      {#if divider && height !== undefined}
        <div
          class="divider"
          style:left={layout.side ? `${PAD + layout.media + (layout.full ? -4 : GAP / 2)}px` : '0'}
          style:top={layout.side ? '0' : `${PAD + layout.media + (layout.full ? -4 : GAP / 2)}px`}
        >
          {@render divider({
            side: layout.side,
            media: layout.media,
            length: layout.side ? layout.w : layout.h
          })}
        </div>
      {/if}
    {/if}
    {#if view === 'notes' || !layout.full}
      <CardNotes
        notes={def.notes}
        {roleNote}
        {role}
        accent={phase.color}
        width={height === undefined
          ? undefined
          : view !== 'notes' && layout.side
            ? layout.notes
            : layout.w}
        height={height === undefined
          ? undefined
          : view !== 'notes' && !layout.side
            ? layout.notes
            : layout.h}
      />
    {/if}
  </div>
</article>

<style>
  .card-root {
    position: relative;
    overflow: hidden;
    border-radius: 7px;
    background: #171a24;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--phase) 34%, transparent);
  }
  header {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 0 6px;
    background: color-mix(in srgb, var(--phase) 15%, transparent);
    font-family: 'Roboto Condensed', sans-serif;
  }
  .phase {
    padding: 1px 5px;
    border-radius: 3px;
    background: var(--phase);
    color: #11131c;
    font-size: 12px;
    font-weight: 700;
    line-height: 15px;
  }
  h3 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: #fff;
    font-size: 17px;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .body {
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
  }
  .side {
    flex-direction: row;
  }
  .media {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }
  img {
    max-width: none;
    border-radius: 4px;
    object-fit: cover;
  }
  .divider {
    position: absolute;
    right: 0;
    bottom: 0;
    pointer-events: none;
  }
</style>
