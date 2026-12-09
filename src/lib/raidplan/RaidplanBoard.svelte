<!--
  Renders one step of a raidplan.io plan onto a <canvas>, from a snapshot made
  by scripts/import-raidplan.ts. `highlight` takes marker labels (e.g. ['H2'])
  and spotlights the matching player markers.
-->
<script lang="ts" module>
  const fontsStateByDoc = new WeakMap<Document, 'settled' | Promise<void>>();

  function whenFontsReady(doc: Document | null | undefined): Promise<void> | null {
    const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
    if (!targetDoc || !targetDoc.fonts) return null;
    const state = fontsStateByDoc.get(targetDoc);
    if (state === 'settled') return null;
    if (targetDoc.fonts.status === 'loaded') {
      fontsStateByDoc.set(targetDoc, 'settled');
      return null;
    }
    if (state) return state;
    const promise = targetDoc.fonts.ready.then(() => {
      fontsStateByDoc.set(targetDoc, 'settled');
    });
    fontsStateByDoc.set(targetDoc, promise);
    return promise;
  }
</script>

<script lang="ts">
  import { base } from '$app/paths';
  import { onDestroy } from 'svelte';
  import {
    areImagesReady,
    cancelCanvasPaint,
    collectStepImageUrls,
    drawBoardToCanvas,
    preloadImages,
    scheduleCanvasPaint,
    stepHasText
  } from './canvas';
  import { CANVAS_H, CANVAS_W, canvasSizeForWidth, nodesForStep } from './render';
  import type { RaidplanPlan } from './types';

  interface Props {
    plan: RaidplanPlan;
    /** Zero-based; raidplan URLs (#1, #2, ...) are one-based. */
    step: number;
    highlight?: string[];
    /** 'width': fill the width at 16:9. 'contain': letterbox inside a sized box, like object-contain. */
    fit?: 'width' | 'contain';
    /** Accessible name; defaults to the plan name and step */
    label?: string;
    class?: string;
  }

  let {
    plan,
    step,
    highlight = [],
    fit = 'width',
    label: ariaLabel,
    class: className = ''
  }: Props = $props();

  let wrapEl = $state<HTMLDivElement>();
  let canvasEl = $state<HTMLCanvasElement>();
  let nearViewport = $state(false);
  let hasMeasured = false;
  let targetSize = $state(canvasSizeForWidth(0));

  const view = $derived(nodesForStep(plan, step));
  const highlightKey = $derived(highlight.join('|'));
  const assetUrl = (rel: string) => `${base}/raidplan/${rel}`;

  function measureTargetSize() {
    if (!wrapEl) return;
    const cw = wrapEl.clientWidth;
    const ch = wrapEl.clientHeight;
    if (cw <= 0) return;
    const effectiveW = fit === 'contain' && ch > 0 ? Math.min(cw, ch * (CANVAS_W / CANVAS_H)) : cw;
    const win =
      wrapEl.ownerDocument?.defaultView ?? (typeof window !== 'undefined' ? window : undefined);
    const dpr = win ? Math.min(2, win.devicePixelRatio || 1) : 1;
    const next = canvasSizeForWidth(effectiveW * dpr);
    // Only upgrade resolution bucket after initial measure; shrinking or staying
    // in-bucket needs zero redraws and scales purely on the GPU.
    if (!hasMeasured || next.width > targetSize.width) {
      hasMeasured = true;
      targetSize = next;
    }
  }

  // Lazy-activate when approaching the viewport so offscreen boards allocate no
  // canvas backing store and do no image decoding until needed.
  $effect(() => {
    const el = wrapEl;
    if (!el) return;
    const doc = el.ownerDocument;
    const win = doc?.defaultView;
    // Boards mounted inside a secondary document (e.g. PipPortal overlay window)
    // cannot be observed by the host window's IntersectionObserver in Firefox,
    // and only show a single board anyway — activate immediately.
    if (!win || doc !== document || typeof win.IntersectionObserver !== 'function') {
      measureTargetSize();
      nearViewport = true;
      return;
    }
    const r = el.getBoundingClientRect();
    const margin = 400;
    if (
      (r.width > 0 || r.height > 0) &&
      r.bottom >= -margin &&
      r.top <= win.innerHeight + margin &&
      r.right >= -margin &&
      r.left <= win.innerWidth + margin
    ) {
      measureTargetSize();
      nearViewport = true;
      return;
    }
    const io = new win.IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          measureTargetSize();
          nearViewport = true;
        }
      },
      { rootMargin: `${margin}px` }
    );
    io.observe(el);
    return () => io.disconnect();
  });

  // Upgrade canvas bucket if a card grows significantly (e.g. toggling 2x2 in cheatsheet).
  $effect(() => {
    const el = wrapEl;
    const RO =
      el?.ownerDocument?.defaultView?.ResizeObserver ??
      (typeof ResizeObserver !== 'undefined' ? ResizeObserver : undefined);
    if (!el || !nearViewport || !RO) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new RO(() => {
      clearTimeout(timer);
      timer = setTimeout(measureTargetSize, 150);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  });

  let drawToken = 0;

  $effect(() => {
    const canvas = canvasEl;
    const currentView = view;
    const currentHighlight = highlightKey ? highlight : [];
    const { width, height } = targetSize;
    if (!nearViewport || !canvas) return;

    const doc = canvas.ownerDocument;
    const token = ++drawToken;
    const urls = collectStepImageUrls(currentView, assetUrl, doc);

    const enqueuePaint = () => {
      if (token !== drawToken) return;
      scheduleCanvasPaint(canvas, () => {
        if (token !== drawToken) return;
        drawBoardToCanvas(canvas, currentView, currentHighlight, assetUrl, width, height);
      });
    };

    if (areImagesReady(urls)) {
      enqueuePaint();
    } else {
      preloadImages(urls).then(enqueuePaint);
    }

    if (stepHasText(currentView)) {
      const pendingFonts = whenFontsReady(doc);
      if (pendingFonts) {
        pendingFonts.then(() => {
          if (token === drawToken && areImagesReady(urls)) enqueuePaint();
        });
      }
    }
  });

  onDestroy(() => {
    drawToken++;
    if (canvasEl) {
      cancelCanvasPaint(canvasEl);
      // Release the backing-store bitmap immediately rather than waiting for GC.
      canvasEl.width = 0;
      canvasEl.height = 0;
    }
  });
</script>

<div
  bind:this={wrapEl}
  class="relative overflow-hidden bg-black {fit === 'width' ? 'aspect-video' : ''} {className}"
  role="img"
  aria-label={ariaLabel ?? `${plan.name} - step ${step + 1}`}
>
  {#if nearViewport}
    <canvas
      bind:this={canvasEl}
      class={fit === 'contain' ? 'block w-full h-full object-contain' : 'block w-full h-full'}
      aria-hidden="true"
    ></canvas>
  {/if}
</div>
