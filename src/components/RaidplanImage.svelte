<!--
  Stand-in for a strat <img> whose imageUrl is a raidplan reference (see
  $lib/raidplan/image). Loads the plan snapshot; spotlight masks are drawn over
  it the same way as over a screenshot.
-->
<script lang="ts" module>
  import { base } from '$app/paths';
  import { localPaths } from '$lib/raidplan/assets';
  import type { RaidplanPlan } from '$lib/raidplan/types';

  const planCache = new Map<string, Promise<RaidplanPlan>>();
  const resolvedPlanCache = new Map<string, RaidplanPlan>();

  /** Fetch a plan snapshot from static/raidplan, once per page load. */
  function loadPlan(code: string): Promise<RaidplanPlan> {
    let cached = planCache.get(code);
    if (!cached) {
      cached = fetch(`${base}/raidplan/${localPaths.plan(code)}`)
        .then((r) => {
          if (!r.ok) throw new Error(`raidplan snapshot ${code}: ${r.status}`);
          return r.json() as Promise<RaidplanPlan>;
        })
        .then((p) => {
          resolvedPlanCache.set(code, p);
          return p;
        });
      cached.catch(() => planCache.delete(code));
      planCache.set(code, cached);
    }
    return cached;
  }
</script>

<script lang="ts">
  import RaidplanBoard from '$lib/raidplan/RaidplanBoard.svelte';
  import { RAIDPLAN_ASPECT, parseRaidplanImage } from '$lib/raidplan/image';
  import { CANVAS_H, CANVAS_W } from '$lib/raidplan/render';
  import type { SpotlightMask } from '$lib/types';
  import SpotlightOverlay from './SpotlightOverlay.svelte';

  interface Props {
    src: string;
    alt?: string;
    spotlight?: boolean;
    mask?: SpotlightMask | string | null;
    /** 'width': size like an image with this max height. 'contain': fill a sized box. */
    fit?: 'width' | 'contain';
    maxHeight?: string;
    /** Extra cap on width, e.g. '90vw' in the modal */
    maxWidth?: string;
    class?: string;
    style?: string;
  }

  let {
    src,
    alt = '',
    spotlight = false,
    mask = null,
    fit = 'width',
    maxHeight,
    maxWidth = '100%',
    class: className = '',
    style = ''
  }: Props = $props();

  const ref = $derived(parseRaidplanImage(src));
  // Synchronous cache hit avoids a placeholder flash and double mount when
  // switching tabs or opening the cheatsheet/modal for an already-loaded plan.
  const cachedPlan = $derived(ref ? resolvedPlanCache.get(ref.code) : undefined);
  // Raw: plans are large read-only JSON, and a deep proxy makes every node read slow
  let loadedPlan = $state.raw<RaidplanPlan>();
  let loadedCode = $state<string>();
  let failed = $state(false);
  const plan = $derived(cachedPlan ?? (ref && loadedCode === ref.code ? loadedPlan : undefined));

  $effect(() => {
    const code = ref?.code;
    if (!code) return;
    if (resolvedPlanCache.has(code)) {
      failed = false;
      return;
    }
    let cancelled = false;
    failed = false;
    loadPlan(code)
      .then((p) => {
        if (!cancelled) {
          loadedPlan = p;
          loadedCode = code;
        }
      })
      .catch((e) => {
        console.warn(e);
        if (!cancelled) failed = true;
      });
    return () => (cancelled = true);
  });

  // Width-fit boards size like an image capped at maxHeight, keeping 16:9. An
  // empty svg does the sizing: like an <img>, a replaced element reports its
  // full width to shrink-to-fit parents (inline-block, w-fit) but can still
  // shrink below it. A sized div can't, and pushes mobile pages wider than the
  // screen.
  const sizerStyle = $derived(
    `width: ${maxHeight ? `calc(${maxHeight} * ${RAIDPLAN_ASPECT})` : '100%'}; max-width: ${maxWidth};`
  );
</script>

<div
  class="relative {fit === 'contain'
    ? 'w-full h-full'
    : maxHeight
      ? 'w-fit max-w-full'
      : 'w-full'} {className}"
  {style}
>
  {#if fit === 'width'}
    <svg
      class="block h-auto"
      style={sizerStyle}
      width={CANVAS_W}
      height={CANVAS_H}
      viewBox="0 0 {CANVAS_W} {CANVAS_H}"
      aria-hidden="true"
    ></svg>
  {/if}
  <div class={fit === 'width' ? 'absolute inset-0' : 'w-full h-full'}>
    {#if plan && ref}
      <RaidplanBoard {plan} step={ref.step} {fit} label={alt || undefined} class="w-full h-full" />
    {:else}
      <div
        class="w-full h-full flex items-center justify-center text-sm text-surface-400"
        class:bg-surface-900={fit === 'width'}
      >
        {failed ? 'Diagram unavailable' : ''}
      </div>
    {/if}
  </div>
  {#if spotlight && mask}
    <!-- In contain mode the board is letterboxed, so the mask needs the canvas size to line up -->
    <SpotlightOverlay
      {mask}
      imageWidth={fit === 'contain' ? CANVAS_W : undefined}
      imageHeight={fit === 'contain' ? CANVAS_H : undefined}
    />
  {/if}
</div>
