<!-- @ts-nocheck -->

<script lang="ts">
  // @ts-nocheck
  import { Accordion, Tabs } from '$lib/components/ui';
  import { Button } from '$lib/components/ui/button';
  import {
    ChevronsUpDown,
    CircleAlert,
    CircleQuestionMark,
    Play,
    Expand,
    ExternalLink,
    NotepadText,
    PictureInPicture,
    PictureInPicture2,
    Shield,
    TriangleAlert
  } from '@lucide/svelte/icons';
  import PipPortal from '$lib/components/PipPortal.svelte';
  import { browser } from '$app/environment';
  import ImagePreview from '../ImagePreview.svelte';
  import SpotlightOverlay from '../SpotlightOverlay.svelte';
  import RaidplanImage from '../RaidplanImage.svelte';
  import { isRaidplanImage } from '$lib/raidplan/image';
  import TimelineIcon from '$lib/components/TimelineIcon.svelte';
  import RoleIcon from '$lib/components/RoleIcon.svelte';
  import MechDiffWarning from '$lib/components/MechDiffWarning.svelte';
  import type { TimelineItem, SpotlightMask } from '$lib/types';
  import { msToTime } from '$lib/utils';
  import { renderDebuffTokens } from '$lib/debuffs';
  import * as Collapsible from '$lib/components/ui/collapsible';

  interface Props {
    timeline: TimelineItem[];
    [propName: string]: any;
  }

  let {
    timeline,
    strat,
    stratName,
    stratState,
    getStratMechs,
    individualStrat,
    spotlight,
    alignment,
    separateDescriptionAction = false,
    showDescriptions = true,
    stratDifferences = [],
    tabTags = null,
    inProgressTabs = null,
    useMainPageTabs = false,
    role = null,
    /** Cap the mech grid at two columns (while the mit panel takes a third of the width). */
    maxTwoColumns = false,
    // Mit panel: the "Mits" toggle renders only when `onToggleMits` is set; `mitPanel`
    // and `mitControls` are snippets for the panel and the plan selector.
    mitsOpen = false,
    onToggleMits = undefined,
    mitPanel = undefined,
    mitControls = undefined,
    paused = false,
    currentTab = $bindable()
  }: Props = $props();

  // Defer strat re-renders while a fullscreen modal (e.g. cheatsheet) covers the page.
  let pausedStrat = $state.raw<typeof individualStrat>();
  $effect(() => {
    if (!paused) pausedStrat = individualStrat;
  });
  let activeStrat = $derived(paused ? (pausedStrat ?? individualStrat) : individualStrat);

  // The mit panel scrolls with the page until its sticky wrapper sticks (it has been
  // pushed below the in-flow sentinel before it); only then is its height capped and
  // its list made scrollable.
  // Mit panel pop-out (Document Picture-in-Picture), driven from the button in its row.
  let mitPopOut = $state<() => Promise<void>>(async () => {});
  let mitPopIn = $state<() => void>(() => {});
  let mitPopped = $state(false);
  let mitPipSupported = $state(false);

  let mitSentinel = $state<HTMLDivElement | null>(null);
  let mitWrapper = $state<HTMLDivElement | null>(null);
  let mitStuck = $state(false);
  $effect(() => {
    if (!browser || !mitsOpen) {
      mitStuck = false;
      return;
    }
    const update = () => {
      if (!mitSentinel || !mitWrapper) return;
      mitStuck =
        mitWrapper.getBoundingClientRect().top > mitSentinel.getBoundingClientRect().bottom + 0.5;
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  });

  function phaseKey(phase: any, index: number): string {
    // Recurring phase names (e.g. "Towers" appearing twice in EX6) need a
    // unique key per occurrence so each Collapsible's state is independent.
    return `${phase?.phaseName ?? ''}-${index}`;
  }

  // Collapsible key for the "What's the difference" pane (participates in Collapse All).
  const STRATDIFF_KEY = '__stratdiff__';

  function getDefaultCollapsibleState() {
    const newState: Record<string, boolean> = {};
    activeStrat.forEach((phase: any, index: number) => {
      if (phase?.phaseName) {
        newState[phaseKey(phase, index)] = true;
      }
    });
    // The "What's the difference" pane defaults closed.
    newState[STRATDIFF_KEY] = false;
    return newState;
  }

  let collapsibleState = $state<Record<string, boolean>>(getDefaultCollapsibleState());

  $effect(() => {
    activeStrat;
    collapsibleState = getDefaultCollapsibleState();
  });

  // Helper to safely get/set collapsible state, ensuring we never pass undefined to bind:open
  function getCollapsibleOpen(key: string): boolean {
    return collapsibleState[key] ?? true;
  }

  function setCollapsibleOpen(key: string, value: boolean) {
    collapsibleState[key] = value;
  }

  let imageOpenState = $state(false);
  let imageModalProps = $state({
    phase: null,
    mech: null
  });

  function openImageModal(phase: any, mech?: any) {
    imageModalProps = {
      phase: phase,
      mech: mech
    };
    imageOpenState = true;
  }

  let timelineValue = $state(['']);

  let tab = $state('');

  // Initialize tab on mount and reset whenever the current value isn't valid
  // for the new tabTags (e.g. after fightKey change).
  $effect(() => {
    if (!tabTags) {
      tab = '';
      return;
    }
    const keys = Object.keys(tabTags);
    if (keys.length === 0) {
      tab = '';
      return;
    }
    if (!tab || !keys.includes(tab)) {
      tab = keys[0];
    }
  });

  // Sync internal tab state with bindable currentTab
  $effect(() => {
    currentTab = tab;
  });

  // Strat-difference entries relevant to the active tab (untagged show everywhere).
  let visibleStratDifferences = $derived(
    (stratDifferences ?? []).filter((d: any) => !d.tab || d.tab === tab)
  );

  // Group consecutive entries by sub-category so each group renders under a heading.
  let groupedStratDifferences = $derived.by(() => {
    const groups: { category: string | undefined; items: any[] }[] = [];
    for (const d of visibleStratDifferences) {
      const last = groups[groups.length - 1];
      if (!last || last.category !== d.category) groups.push({ category: d.category, items: [d] });
      else last.items.push(d);
    }
    return groups;
  });

  // True when a difference entry maps to the currently-selected strat or toggle option.
  function isStratDiffSelected(diff: any): boolean {
    if (diff?.value == null) return false;
    if (!diff.tag) return stratName === diff.value;
    const current = stratState?.[diff.tag] ?? getStratMechs?.(stratName)?.[diff.tag] ?? stratName;
    return current === diff.value;
  }

  function isPhaseVisible(phase: any) {
    if (tabTags && tabTags[tab] && useMainPageTabs) {
      return tabTags[tab].includes(phase.tag);
    }
    return true;
  }

  let isAllExpanded = $derived(
    (visibleStratDifferences.length === 0 || (collapsibleState[STRATDIFF_KEY] ?? true)) &&
      activeStrat
        .map((phase: any, index: number) => ({ phase, index }))
        .filter(({ phase }) => isPhaseVisible(phase))
        .every(({ phase, index }) => collapsibleState[phaseKey(phase, index)])
  );

  function toggleAll() {
    const newState = !isAllExpanded;
    if (visibleStratDifferences.length > 0) collapsibleState[STRATDIFF_KEY] = newState;
    activeStrat.forEach((phase: any, index: number) => {
      if (!phase?.phaseName || !isPhaseVisible(phase)) return;
      collapsibleState[phaseKey(phase, index)] = newState;
    });
  }
</script>

<ImagePreview
  bind:imageOpenState
  mech={imageModalProps.mech}
  phase={imageModalProps.phase}
  {spotlight}
  {role}
  {alignment}
  {separateDescriptionAction}
/>

{#if strat?.notes}
  <div
    class="card preset-outlined-primary-500 p-4 flex flex-row gap-4 my-6 shadow-lg rounded-xl border-l-primary-500 items-center"
  >
    <CircleAlert size={32} class="text-primary-500 shrink-0" />
    <div class="whitespace-pre-wrap text-base lg:text-lg">{strat.notes}</div>
  </div>
{/if}

{#if timeline.length > 0}
  <div class="card border border-surface-200-800 mb-8 shadow-sm rounded-xl overflow-hidden">
    <Accordion value={timelineValue} onValueChange={(e) => (timelineValue = e.value)} collapsible>
      <Accordion.Item value="timeline">
        {#snippet control()}
          <div class="flex flex-row grow items-center justify-between">
            <div class="font-semibold text-xl">Timeline</div>
            <ChevronsUpDown size={24} />
          </div>
        {/snippet}
        {#snippet panel()}
          <div
            class="grid lg:grid-flow-col grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-2 p-2"
            style:grid-template-rows={`repeat(${Math.floor(timeline.length / 3) + 1}, minmax(0, 1fr))`}
          >
            {#each timeline as item, index}
              <div
                class="flex flex-row gap-3 items-center text-sm border-b border-surface-800/50 pb-1 last:border-0"
              >
                <div class="w-5 shrink-0">
                  <TimelineIcon mechType={item.mechType} variant="md" />
                </div>
                <div class="w-12 font-mono text-surface-400">
                  {msToTime(item.startTimeMs)}
                </div>
                <div class="font-medium">
                  {item.mechName}
                </div>
              </div>
            {/each}
          </div>
        {/snippet}
      </Accordion.Item>
    </Accordion>
  </div>
{/if}

{#snippet mitsButton()}
  <button
    type="button"
    aria-pressed={mitsOpen}
    onclick={onToggleMits}
    class={mitsOpen
      ? 'btn px-6 py-2 text-lg rounded-sm w-fit preset-filled-primary-500 border border-primary-300 shadow-md ring-2 ring-primary-400/60 transition-all cursor-pointer'
      : 'btn px-6 py-2 text-lg rounded-sm mb-2 mr-2 w-fit bg-transparent border border-surface-700 hover:bg-surface-700 transition-all cursor-pointer'}
  >
    <Shield class="size-5" />Mits
  </button>
{/snippet}

<div class="flex flex-col lg:flex-row gap-x-6 w-full min-w-0">
  {#if onToggleMits && mitsOpen}
    <div class="w-full lg:basis-1/2 xl:basis-1/3 lg:shrink-0 flex flex-col">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 mb-2">
        {@render mitsButton()}
        {@render mitControls?.()}
        {#if mitPipSupported}
          <button
            type="button"
            onclick={() => (mitPopped ? mitPopIn() : mitPopOut())}
            class={mitPopped
              ? 'btn px-4 py-2 rounded-sm preset-filled-primary-500 border border-primary-300 shadow-lg shadow-primary-500/40 font-semibold ring-2 ring-primary-400/60 transition-colors cursor-pointer'
              : 'btn px-4 py-2 rounded-sm preset-tonal-secondary border border-secondary-500/50 hover:border-secondary-500 transition-colors cursor-pointer'}
          >
            {#if mitPopped}
              <PictureInPicture size={18} />Restore
            {:else}
              <PictureInPicture2 size={18} />Overlay
            {/if}
          </button>
        {/if}
      </div>
      <div bind:this={mitSentinel} aria-hidden="true"></div>
      <div
        bind:this={mitWrapper}
        data-stuck={mitStuck}
        class="group/mit lg:sticky lg:top-[calc(var(--sticky-header-h,0px)+1rem)] lg:data-[stuck=true]:max-h-[calc(100vh-var(--sticky-header-h,0px)-2rem)] flex flex-col min-h-0 mb-6 lg:mb-0"
      >
        <PipPortal
          bind:popOut={mitPopOut}
          bind:popIn={mitPopIn}
          bind:isPopped={mitPopped}
          bind:isSupported={mitPipSupported}
          title="Mitigation"
          width={420}
          height={640}
          rootFontSize={14}
          hostClass="flex flex-col min-h-0"
          contentClass="flex flex-col min-h-0"
        >
          {#snippet children({ isPopped })}
            <div
              class={isPopped
                ? 'min-h-screen w-screen bg-surface-950 text-surface-50'
                : 'flex flex-col min-h-0'}
            >
              {@render mitPanel?.(isPopped)}
            </div>
          {/snippet}
          {#snippet placeholder()}
            <div
              class="card border border-surface-700/50 bg-surface-900/30 rounded-md p-4 text-sm text-surface-400"
            >
              Mitigation panel is open in the overlay window.
            </div>
          {/snippet}
        </PipPortal>
      </div>
    </div>
  {/if}

  <div class="flex-1 min-w-0 w-full">
    <div class="flex w-full items-start flex-wrap lg:flex-nowrap">
      {#if onToggleMits && !mitsOpen}
        {@render mitsButton()}
      {/if}
      {#if tabTags && useMainPageTabs}
        <Tabs
          value={tab}
          onValueChange={(e) => (tab = e.value)}
          classes="mb-2"
          listClasses="flex-wrap gap-2"
        >
          {#snippet list()}
            {#each Object.keys(tabTags) as tabName}
              <Tabs.Control
                value={tabName}
                labelBase="btn bg-transparent hover:bg-surface-700"
                classes="px-6 py-2 text-lg rounded-sm transition-all border-surface-700 data-[state=active]:bg-surface-700 data-[state=active]:text-foreground data-[state=active]:border-surface-400 data-[state=active]:shadow-md"
              >
                <span class="inline-flex items-center gap-1.5">
                  {#if inProgressTabs?.includes(tabName)}<TriangleAlert
                      class="size-4 shrink-0 text-warning-500"
                    />{/if}{tabName}
                </span>
              </Tabs.Control>
            {/each}
          {/snippet}
        </Tabs>
      {:else}
        <div class="flex grow"></div>
      {/if}

      <div class="flex justify-end lg:mb-4 w-full lg:w-auto">
        <Button
          class="border border-border bg-surface-1000/60 text-foreground shadow-sm hover:bg-muted/60 cursor-pointer"
          size="sm"
          onclick={toggleAll}
        >
          {isAllExpanded ? 'Collapse All' : 'Expand All'}
        </Button>
      </div>
    </div>

    {#if visibleStratDifferences.length > 0}
      <Collapsible.Root
        class="w-full max-w-4xl mb-6"
        open={getCollapsibleOpen(STRATDIFF_KEY)}
        onOpenChange={(open) => setCollapsibleOpen(STRATDIFF_KEY, open)}
      >
        <div class="card preset-outlined-secondary-500 p-4 flex flex-col gap-2 w-full">
          <Collapsible.Trigger
            class="flex flex-row gap-4 items-center text-sm md:text-lg font-semibold cursor-pointer w-full"
          >
            <CircleQuestionMark size={24} class="shrink-0" />
            <span>What's the difference between the strats?</span>
            <ChevronsUpDown size={18} class="ml-auto shrink-0" />
          </Collapsible.Trigger>
          <Collapsible.Content>
            <!-- Below md the rows stack (name over description, description indented);
                 at md+ they render as a real two-column table. -->
            <table
              class="mt-2 block w-full text-sm md:table md:border-separate md:border-spacing-x-0 md:border-spacing-y-1 md:text-base"
            >
              <tbody class="block md:table-row-group">
                {#each groupedStratDifferences as group}
                  {#if group.category}
                    <tr class="block md:table-row">
                      <td
                        colspan="2"
                        class="block pt-2 pb-0.5 text-xs font-bold tracking-wide text-secondary-300 uppercase md:table-cell"
                      >
                        {group.category}
                      </td>
                    </tr>
                  {/if}
                  {#each group.items as diff}
                    {@const selected = isStratDiffSelected(diff)}
                    <tr class="mb-2 block transition-colors md:mb-0 md:table-row">
                      <!-- md:w-px + nowrap collapses the name column to the widest label so
                           every name cell shares one uniform width (table mode only). -->
                      <td
                        class="block rounded-t-md py-1 pl-2 align-top font-semibold whitespace-nowrap md:table-cell md:w-px md:rounded-t-none md:rounded-l-md md:pr-4 {selected
                          ? 'bg-secondary-500/20 text-foreground'
                          : 'text-surface-200'}"
                      >
                        <div class="flex items-center gap-2">
                          {#if diff.badges}
                            {#each diff.badges as badge}
                              <span class="badge {badge.class} px-1.5 align-middle">{badge.text}</span>
                            {/each}
                          {/if}
                          {diff.label}
                        </div>
                      </td>
                      <td
                        class="block rounded-b-md pr-2 pb-1 pl-6 align-top md:table-cell md:rounded-r-md md:rounded-b-none md:py-1 md:pl-0 {selected
                          ? 'bg-secondary-500/20 text-foreground'
                          : 'text-surface-200'}"
                      >
                        {diff.description}
                      </td>
                    </tr>
                  {/each}
                {/each}
              </tbody>
            </table>
          </Collapsible.Content>
        </div>
      </Collapsible.Root>
    {/if}

    <div class="space-y-8 lg:space-y-12 mt-4">
      {#each activeStrat as phase, i (phase.phaseName + '-' + i)}
        {#if tabTags && tabTags[tab] && useMainPageTabs ? tabTags[tab].includes(phase.tag) : true}
          {#if phase?.mechs}
            <Collapsible.Root
              class="space-y-4 w-full"
              open={getCollapsibleOpen(phaseKey(phase, i))}
              onOpenChange={(open) => setCollapsibleOpen(phaseKey(phase, i), open)}
            >
              <!-- Phase Header -->
              <div
                class="flex items-center gap-3 border-b border-surface-700 pb-2 w-full justify-between"
              >
                <div class="flex flex-row space-x-2 items-center">
                  {#if typeof phase.url === 'string'}
                    <a
                      href={phase.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="preset-typo-headline font-bold tracking-tight text-surface-50 capitalize hover:text-secondary-400 hover:bg-surface-800/50 rounded-sm px-1 -mx-1 transition-colors inline-flex items-center gap-2"
                      onclick={(e) => e.stopPropagation()}
                    >
                      {phase.phaseName}
                      <ExternalLink size={18} class="inline-block" />
                    </a>
                  {:else}
                    <h2
                      class="preset-typo-headline font-bold tracking-tight text-surface-50 capitalize"
                    >
                      {phase.phaseName}
                    </h2>
                    {#if typeof phase.url === 'object'}
                      {#each Object.entries(phase.url) as [linkName, linkUrl]}
                        <a
                          href={linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="text-sm text-blue-400 hover:text-blue-300 hover:underline inline-flex items-center gap-1"
                          onclick={(e) => e.stopPropagation()}
                        >
                          {linkName}
                          <ExternalLink size={12} />
                        </a>
                      {/each}
                    {/if}
                  {/if}
                  {#if phase?.tag && stratState[phase.tag] !== getStratMechs(stratName)[phase.tag]}
                    <MechDiffWarning
                      size={24}
                      message="This mechanic differs from what's in the selected guide."
                    />
                  {/if}
                </div>
                <Collapsible.Trigger
                  class="rounded-sm border border-border bg-surface-1000/60 p-1 shadow-sm hover:bg-muted/60 cursor-pointer"
                >
                  <ChevronsUpDown class="size-4 lg:size-6" />
                </Collapsible.Trigger>
              </div>

              <Collapsible.Content class="space-y-4">
                {#if phase?.description}
                  <div
                    class="text-base lg:text-lg text-surface-200 leading-relaxed max-w-4xl whitespace-pre-wrap"
                  >
                    {@html renderDebuffTokens(phase.description)}
                  </div>
                {/if}

                {#if phase?.imageUrl}
                  <div
                    class="rounded-xl overflow-hidden shadow-lg border border-surface-700/50 bg-surface-900/50 inline-block"
                  >
                    <button
                      type="button"
                      class="block cursor-zoom-in relative group"
                      onclick={() => openImageModal(phase)}
                    >
                      {#if isRaidplanImage(phase.imageUrl)}
                        <RaidplanImage
                          src={phase.imageUrl}
                          alt={phase.phaseName}
                          {spotlight}
                          mask={phase.mask}
                          maxHeight="500px"
                          class="transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      {:else}
                        <img
                          class="max-h-[500px] w-auto object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                          style:mask-image={spotlight && phase.mask}
                          src={phase.imageUrl}
                          alt={phase.phaseName}
                          loading={i === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                        />
                      {/if}
                      <div
                        class="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100"
                      >
                        <Expand size={48} class="text-white drop-shadow-lg" />
                      </div>
                    </button>
                  </div>
                {/if}

                <div
                  class={maxTwoColumns
                    ? 'grid grid-cols-1 2xl:grid-cols-2 gap-6'
                    : 'grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-6'}
                >
                  {#each phase.mechs as mech}
                    {@const hasOtherContent =
                      mech?.action ||
                      mech?.notes ||
                      mech?.imageUrl ||
                      (mech?.alignmentImages && mech.alignmentImages[alignment]) ||
                      (mech?.strats && mech.strats.length > 0 && mech.strats[0]?.description) ||
                      (mech?.strats && mech.strats[0]?.imageUrl)}
                    <!-- With descriptions hidden, a tile with nothing else to show would
                     render as just a title - hide it instead. -->
                    {#if showDescriptions || !separateDescriptionAction || hasOtherContent}
                      <article
                        class="card border border-surface-700/50 shadow-md hover:shadow-xl transition-all duration-300 rounded-xl overflow-hidden flex flex-col h-full group relative"
                        class:col-span-2={mech.alignmentImages && mech.alignmentImages[alignment]}
                        class:xl:col-span-2={mech.alignmentImages &&
                          mech.alignmentImages[alignment]}
                      >
                          <button
                            class="flex flex-col h-full text-left w-full"
                            type="button"
                            onclick={() => openImageModal(phase, mech)}
                          >
                            <div class="p-3 flex flex-col h-full gap-1 lg:gap-2">
                              <div class="flex justify-between items-start">
                                {#if typeof mech.url === 'string'}
                                  <a
                                    href={mech.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="text-lg lg:text-xl font-bold capitalize text-surface-100 hover:text-secondary-400 hover:bg-surface-800/50 rounded-sm px-1 -mx-1 transition-colors inline-flex items-center gap-2"
                                    onclick={(e) => e.stopPropagation()}
                                  >
                                    {mech.mechanic}
                                    <ExternalLink size={16} class="inline-block" />
                                  </a>
                                {:else}
                                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <h3
                                      class="text-lg lg:text-xl font-bold capitalize text-surface-100 group-hover:text-secondary-400 transition-colors"
                                    >
                                      {mech.mechanic}
                                    </h3>
                                    {#if typeof mech.url === 'object'}
                                      {#each Object.entries(mech.url) as [linkName, linkUrl]}
                                        <a
                                          href={linkUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          class="text-sm text-blue-400 hover:text-blue-300 hover:underline inline-flex items-center gap-1"
                                          onclick={(e) => e.stopPropagation()}
                                        >
                                          {linkName}
                                          <ExternalLink size={12} />
                                        </a>
                                      {/each}
                                    {/if}
                                  </div>
                                {/if}
                                <Expand
                                  size={20}
                                  class="text-surface-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                />
                              </div>

                              {#if mech?.notes}
                                <div
                                  class="bg-primary-500/10 border border-primary-500/20 rounded-lg p-3 flex gap-3 text-sm text-primary-200"
                                >
                                  <CircleAlert size={20} class="shrink-0 mt-0.5" />
                                  <div class="whitespace-pre-wrap">{mech.notes}</div>
                                </div>
                              {/if}

                              {#if separateDescriptionAction}
                                {#if mech?.description && showDescriptions}
                                  <div
                                    class="flex gap-2 text-surface-200 text-base leading-relaxed"
                                  >
                                    <NotepadText size={18} class="shrink-0 mt-1 text-surface-400" />
                                    <p class="whitespace-pre-wrap">
                                      {@html renderDebuffTokens(mech.description)}
                                    </p>
                                  </div>
                                {/if}
                                {#if mech?.action}
                                  <div
                                    class="flex gap-2 text-surface-100 text-base leading-relaxed"
                                  >
                                    <Play size={18} class="shrink-0 mt-1 text-primary-400" />
                                    <p class="whitespace-pre-wrap">
                                      {@html renderDebuffTokens(mech.action)}
                                    </p>
                                  </div>
                                {/if}
                              {:else if mech?.description}
                                <p
                                  class="text-surface-200 text-base leading-relaxed whitespace-pre-wrap"
                                >
                                  {@html renderDebuffTokens(mech.description)}
                                </p>
                              {/if}

                              <div class="flex items-start gap-1.5 text-base text-surface-100">
                                {#if mech.strats && mech.strats.length > 0 && mech.strats[0].description}
                                  {#if mech.strats[0].toggleKey}
                                    <span class="shrink-0">⏩</span>
                                  {:else if role}
                                    <RoleIcon {role} class="w-5 h-5 mt-0.5" />
                                  {/if}
                                {/if}
                                <div class="whitespace-pre-wrap">
                                  {@html mech?.strats
                                    ? renderDebuffTokens(mech.strats[0].description)
                                    : ''}
                                </div>
                              </div>

                              {#if mech?.imageUrl}
                                {@const tf =
                                  mech.alignmentTransforms?.[alignment] ?? mech.transform}
                                <!-- When the image is shared across all roles it lives at the
                                     mech level; the per-role mask (if any) overlays it, unless a
                                     role-specific strat image is also present (rendered below). -->
                                {@const mechMask = mech?.strats?.[0]?.imageUrl
                                  ? undefined
                                  : mech?.strats?.[0]?.mask}
                                {#if isRaidplanImage(mech.imageUrl)}
                                  <div class="mt-2 overflow-hidden rounded-sm">
                                    <RaidplanImage
                                      src={mech.imageUrl}
                                      alt={mech.mechanic}
                                      {spotlight}
                                      mask={mechMask}
                                      maxHeight="350px"
                                      class="transition-transform duration-300 origin-center"
                                      style={tf ? `transform: ${tf}` : ''}
                                    />
                                  </div>
                                {:else}
                                  <div class="mt-2 overflow-hidden relative w-fit h-fit">
                                    <img
                                      class="block rounded-sm max-w-full max-h-[350px] transition-transform duration-300 origin-center"
                                      style:transform={tf || undefined}
                                      src={mech.imageUrl}
                                      alt={mech.mechanic}
                                      loading={i === 0 ? 'eager' : 'lazy'}
                                      decoding="async"
                                    />
                                    {#if spotlight && mechMask}
                                      <SpotlightOverlay mask={mechMask} />
                                    {/if}
                                  </div>
                                {/if}
                              {/if}

                              {#if mech?.strats && mech.strats[0]?.imageUrl}
                                {#if isRaidplanImage(mech.strats[0].imageUrl)}
                                  <div class="mt-2 overflow-hidden rounded-sm">
                                    <RaidplanImage
                                      src={mech.strats[0].imageUrl}
                                      alt={`${mech.mechanic} strategy`}
                                      {spotlight}
                                      mask={mech.strats[0].mask}
                                      maxHeight="350px"
                                    />
                                  </div>
                                {:else}
                                  <div class="mt-2 overflow-hidden relative w-fit h-fit">
                                    <img
                                      class="block rounded-sm max-w-full max-h-[350px]"
                                      src={mech.strats[0].imageUrl}
                                      alt={`${mech.mechanic} strategy`}
                                      loading={i === 0 ? 'eager' : 'lazy'}
                                      decoding="async"
                                    />
                                    {#if spotlight && mech.strats[0]?.mask}
                                      <SpotlightOverlay mask={mech.strats[0].mask} />
                                    {/if}
                                  </div>
                                {/if}
                              {/if}
                            </div>
                          </button>
                        </article>
                    {/if}
                  {/each}
                </div>
              </Collapsible.Content>
            </Collapsible.Root>
          {:else}
            <!-- Fallback for simple phases without mechs array -->
            <Collapsible.Root
              class="overflow-hidden"
              open={getCollapsibleOpen(phaseKey(phase, i))}
              onOpenChange={(open) => setCollapsibleOpen(phaseKey(phase, i), open)}
            >
              <div class="flex justify-between items-center border-b border-surface-700 pb-2">
                <div class="flex flex-row space-x-2 items-center">
                  {#if typeof phase.url === 'string'}
                    <a
                      href={phase.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="preset-typo-headline font-bold tracking-tight text-surface-50 capitalize hover:text-secondary-400 hover:bg-surface-800/50 rounded-sm px-1 -mx-1 transition-colors inline-flex items-center gap-2"
                      onclick={(e) => e.stopPropagation()}
                    >
                      {phase.phaseName}
                      <ExternalLink size={18} class="inline-block" />
                    </a>
                  {:else}
                    <h2
                      class="preset-typo-headline font-bold tracking-tight text-surface-50 capitalize"
                    >
                      {phase.phaseName}
                    </h2>
                    {#if typeof phase.url === 'object'}
                      {#each Object.entries(phase.url) as [linkName, linkUrl]}
                        <a
                          href={linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="text-sm text-blue-400 hover:text-blue-300 hover:underline inline-flex items-center gap-1"
                          onclick={(e) => e.stopPropagation()}
                        >
                          {linkName}
                          <ExternalLink size={12} />
                        </a>
                      {/each}
                    {/if}
                  {/if}
                </div>
                <Collapsible.Trigger
                  class="rounded-sm border border-border bg-surface-1000/60 p-1 shadow-sm hover:bg-muted/60 cursor-pointer"
                >
                  <ChevronsUpDown class="size-4 lg:size-6" />
                </Collapsible.Trigger>
              </div>
              <Collapsible.Content class="space-y-4 group">
                <button
                  class="w-full text-left flex flex-col gap-3"
                  onclick={() => openImageModal(phase)}
                >
                  <div class="flex flex-row mt-4">
                    <div class="flex grow">
                      {#if phase?.tag && stratState[phase.tag] !== getStratMechs(stratName)[phase.tag]}
                        <div
                          class="flex items-center gap-2 text-warning-500 bg-warning-500/10 p-2 rounded-md w-fit"
                        >
                          <TriangleAlert size={20} />
                          <span class="text-sm font-medium">Variation from guide</span>
                        </div>
                      {/if}

                      {#if phase?.description}
                        <div
                          class="text-base lg:text-lg text-surface-200 leading-relaxed whitespace-pre-wrap"
                        >
                          {@html renderDebuffTokens(phase.description)}
                        </div>
                      {/if}
                    </div>
                    <Expand
                      size={24}
                      class="text-surface-500 opacity-0 group-hover:opacity-100 transition-opacity justify-self-end"
                    />
                  </div>
                  {#if phase?.imageUrl}
                    <div
                      class="rounded-xl overflow-hidden shadow-lg border border-surface-700/50 bg-black/20 self-start"
                    >
                      {#if isRaidplanImage(phase.imageUrl)}
                        <RaidplanImage
                          src={phase.imageUrl}
                          alt={phase.phaseName}
                          {spotlight}
                          mask={phase.mask}
                          maxHeight="500px"
                        />
                      {:else}
                        <div class="relative w-fit h-fit">
                          <img
                            class="max-h-[500px] block"
                            src={phase.imageUrl}
                            alt={phase.phaseName}
                            loading={i === 0 ? 'eager' : 'lazy'}
                            decoding="async"
                          />
                          {#if spotlight && phase.mask}
                            <SpotlightOverlay mask={phase.mask} />
                          {/if}
                        </div>
                      {/if}
                    </div>
                  {/if}
                </button>
              </Collapsible.Content>
            </Collapsible.Root>
          {/if}
        {/if}
      {/each}
    </div>
  </div>
</div>
