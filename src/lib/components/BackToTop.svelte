<script lang="ts">
  import { browser } from '$app/environment';
  import { fade } from 'svelte/transition';
  import { ChevronUp } from '@lucide/svelte';

  interface Props {
    threshold?: number;
  }

  let { threshold = 300 }: Props = $props();
  let visible = $state(false);

  $effect(() => {
    if (!browser) return;
    const update = () => {
      const next = window.scrollY > threshold;
      if (next !== visible) visible = next;
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  });

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
</script>

{#if visible}
  <button
    transition:fade={{ duration: 200 }}
    onclick={scrollToTop}
    id="btn-back-to-top"
    class="fixed bottom-4 right-4 p-4 border text-foreground rounded-full shadow-lg z-40 bg-surface-1000 hover:bg-muted transition-colors"
    aria-label="Back to top"
  >
    <ChevronUp size={24} />
  </button>
{/if}
