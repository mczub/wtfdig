<script lang="ts">
  import { ROLE_COLORS, type PlayerJob } from '$lib/arena';
  import type { CardNote } from '$lib/cheatsheet';

  interface Props {
    notes: CardNote[];
    roleNote?: string;
    role?: PlayerJob;
    accent: string;
    /** Box to fill, in px. Omit to flow at a fixed size and natural height. */
    width?: number;
    height?: number;
  }

  let { notes, roleNote, role, accent, width, height }: Props = $props();

  const MIN_FONT = 11;
  /** Roomier cards get larger type. */
  let maxFont = $derived(Math.min(26, Math.max(20, (height ?? 0) / 15)));
  let box: HTMLDivElement | undefined = $state();
  let clipped = $state(false);

  // Consecutive rows share one grid so their values line up.
  type Row = Extract<CardNote, { row: unknown }>;
  let blocks = $derived.by(() => {
    const out: (Exclude<CardNote, Row> | { rows: Row['row'][] })[] = [];
    for (const note of notes) {
      if (typeof note === 'string' || !('row' in note)) {
        out.push(note);
        continue;
      }
      const last = out.at(-1);
      if (last && typeof last === 'object' && 'rows' in last) last.rows.push(note.row);
      else out.push({ rows: [note.row] });
    }
    return out;
  });

  // Largest text size that fits the box, so copy grows and shrinks with the card.
  function fit() {
    if (!box || width === undefined || height === undefined) return;
    const fits = (size: number) => {
      box!.style.fontSize = `${size}px`;
      return box!.scrollHeight <= height! + 1 && box!.scrollWidth <= width! + 1;
    };
    let lo = MIN_FONT * 2;
    let hi = Math.floor(maxFont * 2);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(mid / 2)) lo = mid;
      else hi = mid - 1;
    }
    clipped = !fits(lo / 2);
  }

  $effect(() => {
    void [width, height, notes, roleNote];
    fit();
  });

  // Metrics change once Roboto Condensed arrives.
  $effect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
    };
  });
</script>

{#snippet rich(value: string)}
  {#each value.split('**') as part, i}{#if i % 2}<strong>{part}</strong>{:else}{part}{/if}{/each}
{/snippet}

<div
  bind:this={box}
  class="notes"
  class:flow={width === undefined}
  class:clipped
  style:width={width === undefined ? undefined : `${width}px`}
  style:height={height === undefined ? undefined : `${height}px`}
  style:--accent={accent}
>
  {#if roleNote && role}
    <div class="role" style:--role={ROLE_COLORS[role]}>{@render rich(roleNote)}</div>
  {/if}
  {#each blocks as note}
    {#if typeof note === 'string'}
      <div>{@render rich(note)}</div>
    {:else if 'warn' in note}
      <div class="warn">{@render rich(note.warn)}</div>
    {:else if 'head' in note}
      <div class="head">{note.head}</div>
    {:else if 'rows' in note}
      <div class="rows">
        {#each note.rows as [key, value]}
          <span class="key">{key}</span>
          <span>{@render rich(value)}</span>
        {/each}
      </div>
    {:else}
      <div>
        {#each note.seq as step, i}{#if i}<span class="arrow">→</span>{/if}{step}{/each}
      </div>
    {/if}
  {/each}
</div>

<style>
  .notes {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.4em;
    overflow: hidden;
    font-family: 'Roboto Condensed', sans-serif;
    font-size: 15px;
    line-height: 1.22;
    color: #dfe4ee;
    text-wrap: pretty;
  }
  /* Centering would push overflow off both ends; keep the first lines visible. */
  .clipped {
    justify-content: flex-start;
  }
  .flow {
    font-size: 17px;
  }
  .notes > * {
    flex-shrink: 0;
  }
  .notes :global(strong) {
    color: #fff;
    font-weight: 700;
  }
  .role {
    padding: 0.28em 0.5em;
    border-radius: 5px;
    background: color-mix(in srgb, var(--role) 30%, #171a24);
    color: #fff;
    font-weight: 700;
  }
  .warn {
    color: #ffcf6b;
    font-weight: 700;
  }
  .head {
    margin-top: 0.15em;
    color: var(--accent);
    font-weight: 700;
  }
  .rows {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.4em 0.6em;
  }
  .key {
    color: var(--accent);
    font-weight: 700;
  }
  .arrow {
    margin: 0 0.3em;
    color: var(--accent);
  }
</style>
