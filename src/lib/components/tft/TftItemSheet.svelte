<script lang="ts">
  import type { TftItem } from "../../types";
  import {
    tftItems,
    tftInventoryComponents,
    addInventoryComponent,
    removeInventoryComponent,
    clearInventoryComponents,
    tftSearchQuery,
  } from "../../stores/tft";
  import { getTftItemIcon } from "../../utils/tftAssets";

  $: components = $tftItems.filter((i) => i.is_component);
  $: completedItems = $tftItems.filter((i) => !i.is_component);

  // Check which completed items can be forged from a given component list
  function canCraft(recipe: string[] | undefined, inventory: string[]): boolean {
    if (!recipe || recipe.length < 2) return false;
    const invCopy = [...inventory];
    for (const compId of recipe) {
      const idx = invCopy.indexOf(compId);
      if (idx === -1) return false;
      invCopy.splice(idx, 1);
    }
    return true;
  }

  // Planned / Built items state (list of item IDs chosen by the user)
  let plannedItemIds: string[] = [];

  // Re-validate planned items whenever bench components change
  $: {
    let invTest = [...$tftInventoryComponents];
    let validPlanned: string[] = [];
    for (const pId of plannedItemIds) {
      const item = completedItems.find((i) => i.id === pId);
      if (!item || !item.recipe || item.recipe.length < 2) continue;
      let ok = true;
      let temp = [...invTest];
      for (const rId of item.recipe) {
        const idx = temp.indexOf(rId);
        if (idx === -1) {
          ok = false;
          break;
        }
        temp.splice(idx, 1);
      }
      if (ok) {
        invTest = temp;
        validPlanned.push(pId);
      }
    }
    if (validPlanned.length !== plannedItemIds.length) {
      plannedItemIds = validPlanned;
    }
  }

  // Remaining free components on bench after subtracting planned items
  let remainingComponents: string[] = [];
  $: {
    let leftovers = [...$tftInventoryComponents];
    for (const pId of plannedItemIds) {
      const item = completedItems.find((i) => i.id === pId);
      if (item && item.recipe) {
        for (const rId of item.recipe) {
          const idx = leftovers.indexOf(rId);
          if (idx !== -1) {
            leftovers.splice(idx, 1);
          }
        }
      }
    }
    remainingComponents = leftovers;
  }

  $: usedComponentsCount = $tftInventoryComponents.length - remainingComponents.length;

  // What can still be crafted from remaining components
  $: craftableFromRemaining = completedItems.filter((item) =>
    canCraft(item.recipe, remainingComponents)
  );

  // Resolved objects for planned items
  $: plannedItemsList = plannedItemIds
    .map((id) => completedItems.find((i) => i.id === id))
    .filter((i): i is TftItem => i !== undefined);

  function planItem(itemId: string) {
    const item = completedItems.find((i) => i.id === itemId);
    if (!item || !item.recipe) return;
    if (canCraft(item.recipe, remainingComponents)) {
      plannedItemIds = [...plannedItemIds, itemId];
    }
  }

  function refundItem(index: number) {
    plannedItemIds = plannedItemIds.filter((_, i) => i !== index);
  }

  function removeOneRemainingComponent(compId: string) {
    const idx = $tftInventoryComponents.lastIndexOf(compId);
    if (idx !== -1) {
      removeInventoryComponent(idx);
    }
  }

  function handleClearAll() {
    plannedItemIds = [];
    clearInventoryComponents();
  }

  function resetPlannedOnly() {
    plannedItemIds = [];
  }

  type CatalogCategory = "all" | "standard" | "radiant" | "artifact" | "emblem";
  let selectedCategory: CatalogCategory = "all";
  let selectedComponentFilter: string | null = null;

  function getItemCategory(item: TftItem): "standard" | "radiant" | "artifact" | "emblem" {
    const nameLow = item.name.toLowerCase();
    const idLow = item.id.toLowerCase();
    if (nameLow.includes("radiant") || idLow.includes("radiant") || nameLow.includes("prismatic")) return "radiant";
    if (idLow.includes("artifact") || nameLow.includes("artifact")) return "artifact";
    if (nameLow.includes("emblem") || item.is_spatula) return "emblem";
    return "standard";
  }

  $: filteredCompletedItems = completedItems.filter((item) => {
    const cat = getItemCategory(item);
    if (selectedCategory !== "all" && cat !== selectedCategory) {
      return false;
    }
    const q = $tftSearchQuery.trim().toLowerCase();
    if (q && !item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
      return false;
    }
    if (selectedComponentFilter && (!item.recipe || !item.recipe.includes(selectedComponentFilter))) {
      return false;
    }
    return true;
  });

  function getComponentById(id: string): TftItem | undefined {
    return components.find((c) => c.id === id);
  }

  $: componentCounts = $tftInventoryComponents.reduce<Record<string, number>>((acc, id) => {
    acc[id] = (acc[id] || 0) + 1;
    return acc;
  }, {});

  function handleComponentLeftClick(compId: string) {
    addInventoryComponent(compId);
  }

  function handleComponentRightClick(compId: string, event?: MouseEvent) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const idx = $tftInventoryComponents.lastIndexOf(compId);
    if (idx !== -1) {
      removeInventoryComponent(idx);
    }
  }
</script>

<div class="flex flex-col gap-6 w-full animate-fade-in select-none">
  <!-- TOP WORKBENCH: Left = Component Picker & Live Bench | Right = Planned & Craftable Items -->
  <div class="rounded-xl border border-purple-500/25 bg-void-950/80 p-5 backdrop-blur-md shadow-xl">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-500/15 pb-3.5 mb-4">
      <div>
        <h2 class="text-sm font-black uppercase tracking-wider text-white">
          Item Workbench &amp; Simulator
        </h2>
        <p class="text-xs text-slate-400 mt-0.5">
          Add components on the left to see what you can forge on the right and plan your leftovers.
        </p>
      </div>

      <div class="flex items-center gap-2 self-start sm:self-auto">
        {#if plannedItemIds.length > 0}
          <button
            type="button"
            on:click={resetPlannedOnly}
            class="rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
          >
            Reset Built ({plannedItemIds.length})
          </button>
        {/if}
        {#if $tftInventoryComponents.length > 0}
          <button
            type="button"
            on:click={handleClearAll}
            class="rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-1 text-xs font-bold text-red-200 transition hover:bg-red-500/25"
          >
            Clear Bench ({$tftInventoryComponents.length})
          </button>
        {/if}
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <!-- LEFT COLUMN (5/12): 1. Components Palette + Live Bench Slots -->
      <div class="lg:col-span-5 flex flex-col gap-3 rounded-xl border border-slate-400/20 bg-void-900/60 p-3.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-black uppercase tracking-wider text-slate-200">
            1. Add Components
          </span>
          <span class="text-[10px] text-slate-400">
            Click +1 · Right-click -1
          </span>
        </div>

        <!-- Clean 5x2 Grid of 10 Base Components -->
        <div class="grid grid-cols-5 gap-2">
          {#each components as comp (comp.id)}
            {@const count = componentCounts[comp.id] ?? 0}
            <button
              type="button"
              on:click={() => handleComponentLeftClick(comp.id)}
              on:contextmenu|preventDefault|stopPropagation={(e) => handleComponentRightClick(comp.id, e)}
              class="group relative flex h-12 items-center justify-center rounded-xl border {count > 0
                ? 'border-slate-300/70 bg-slate-600/35 shadow-sm'
                : 'border-slate-400/25 bg-slate-800/35 hover:border-slate-300/60 hover:bg-slate-700/40'} p-1.5 transition-all duration-150 hover:scale-105 active:scale-95 focus:outline-none"
              title="{comp.name}{comp.stats ? ` (${comp.stats})` : ''} — Left-click: +1 | Right-click: -1"
            >
              <img
                src={getTftItemIcon(comp.id)}
                alt={comp.name}
                class="h-8 w-8 rounded-md object-cover"
                on:error={(e) => {
                  const target = e.currentTarget as HTMLImageElement;
                  target.src = comp.image_url;
                }}
              />
              {#if count > 0}
                <span
                  class="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-200 border border-slate-900 px-1 text-[9px] font-black text-slate-950 shadow-sm"
                >
                  ×{count}
                </span>
              {/if}
            </button>
          {/each}
        </div>

        <!-- Live Bench Slots (always visible so the flow is immediately clear) -->
        <div class="mt-auto rounded-lg border border-slate-400/20 bg-void-950/75 p-2.5">
          <div class="flex items-center justify-between mb-2">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Free on Bench ({remainingComponents.length})
            </span>
            {#if usedComponentsCount > 0}
              <span class="text-[10px] font-semibold text-emerald-400/90">
                {usedComponentsCount} allocated
              </span>
            {/if}
          </div>

          {#if $tftInventoryComponents.length === 0}
            <div class="flex min-h-[42px] items-center justify-center rounded-md border border-dashed border-slate-400/25 px-3 py-2 text-center text-[11px] text-slate-400">
              Click components above to place them on your bench.
            </div>
          {:else if remainingComponents.length === 0}
            <div class="flex min-h-[42px] items-center justify-center rounded-md border border-dashed border-amber-400/30 bg-amber-950/15 px-3 py-2 text-center text-[11px] text-amber-200/90">
              All bench components are allocated to built items.
            </div>
          {:else}
            <div class="flex flex-wrap items-center gap-1.5 min-h-[42px]">
              {#each remainingComponents as compId}
                {@const comp = getComponentById(compId)}
                <button
                  type="button"
                  on:click={() => removeOneRemainingComponent(compId)}
                  class="group relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-400/35 bg-slate-800/50 p-1 transition hover:border-red-400/60 hover:bg-red-950/30 active:scale-95 focus:outline-none"
                  title="{comp ? comp.name : compId} — Click to remove"
                >
                  {#if comp}
                    <img
                      src={getTftItemIcon(comp.id)}
                      alt={comp.name}
                      class="h-6 w-6 rounded object-cover transition group-hover:opacity-75"
                      on:error={(e) => {
                        const target = e.currentTarget as HTMLImageElement;
                        target.src = comp.image_url;
                      }}
                    />
                  {:else}
                    <span class="text-[10px] font-bold text-slate-200">{compId}</span>
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <!-- RIGHT COLUMN (7/12): 2. Built Queue + Craftable Items Grid -->
      <div class="lg:col-span-7 flex flex-col gap-3 rounded-xl border border-slate-400/20 bg-void-900/60 p-3.5">
        <!-- Built / Reserved Items Strip -->
        <div class="rounded-lg border border-slate-400/20 bg-void-950/75 p-2.5">
          <div class="flex items-center justify-between mb-2">
            <div class="flex items-center gap-1.5">
              <span class="h-2 w-2 rounded-full {plannedItemsList.length > 0 ? 'bg-emerald-400' : 'bg-slate-500'}"></span>
              <span class="text-[11px] font-black uppercase tracking-wider text-slate-200">
                2. Built Items ({plannedItemsList.length})
              </span>
            </div>
            {#if plannedItemsList.length > 0}
              <span class="text-[10px] text-slate-400">Click an item to refund</span>
            {/if}
          </div>

          {#if plannedItemsList.length === 0}
            <div class="flex min-h-[40px] items-center justify-center rounded-md border border-dashed border-slate-400/20 px-3 py-1.5 text-center text-[11px] text-slate-400">
              Click any craftable item below to build it and reserve its components.
            </div>
          {:else}
            <div class="flex flex-wrap items-center gap-2">
              {#each plannedItemsList as item, idx}
                <button
                  type="button"
                  on:click={() => refundItem(idx)}
                  class="group flex items-center gap-2 rounded-lg border border-slate-300/35 bg-slate-700/35 px-2 py-1 text-left transition hover:border-red-400/55 hover:bg-red-950/30 active:scale-95 focus:outline-none"
                  title="Click to refund {item.name}"
                >
                  <img
                    src={getTftItemIcon(item.id)}
                    alt={item.name}
                    class="h-6 w-6 rounded object-cover ring-1 ring-slate-300/40"
                    on:error={(e) => {
                      const target = e.currentTarget as HTMLImageElement;
                      target.src = item.image_url;
                    }}
                  />
                  <span class="text-xs font-bold text-white group-hover:text-red-200 transition">
                    {item.name}
                  </span>
                  {#if item.recipe && item.recipe.length >= 2}
                    <div class="flex items-center gap-0.5 rounded bg-void-950/70 px-1 py-0.5 border border-slate-400/20">
                      {#each item.recipe as rId, rIdx}
                        {@const rc = getComponentById(rId)}
                        {#if rc}
                          <img src={getTftItemIcon(rc.id)} alt={rc.name} class="h-3.5 w-3.5 rounded-sm object-cover" />
                        {/if}
                        {#if rIdx === 0}<span class="text-[9px] text-slate-400 font-bold">+</span>{/if}
                      {/each}
                    </div>
                  {/if}
                  <span class="text-[10px] font-bold text-slate-400 group-hover:text-red-300 ml-0.5">✕</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Craftable Items Compact Icon Grid -->
        <div class="flex-1 flex flex-col">
          <div class="flex items-center justify-between mb-2">
            <span class="text-[11px] font-black uppercase tracking-wider {craftableFromRemaining.length > 0 ? 'text-emerald-300' : 'text-slate-300'}">
              3. Craftable Now ({craftableFromRemaining.length})
            </span>
            {#if craftableFromRemaining.length > 0}
              <span class="text-[10px] text-emerald-300/75 font-medium">Click to build</span>
            {/if}
          </div>

          {#if remainingComponents.length < 2}
            <div class="flex flex-1 min-h-[112px] items-center justify-center rounded-lg border border-dashed border-slate-400/20 bg-void-950/40 p-4 text-center text-xs text-slate-400">
              Add at least 2 free components on the left to see craftable combinations.
            </div>
          {:else if craftableFromRemaining.length === 0}
            <div class="flex flex-1 min-h-[112px] items-center justify-center rounded-lg border border-dashed border-slate-400/20 bg-void-950/40 p-4 text-center text-xs text-slate-400">
              No completed items can be crafted from your current leftover components.
            </div>
          {:else}
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[230px] overflow-y-auto pr-1">
              {#each craftableFromRemaining as item (item.id)}
                <button
                  type="button"
                  on:click={() => planItem(item.id)}
                  class="group flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-950/20 p-2 text-left transition hover:border-emerald-300/70 hover:bg-emerald-900/30 active:scale-95 focus:outline-none"
                  title="{item.name}{item.stats ? ` (${item.stats})` : ''} — {item.description}"
                >
                  <img
                    src={getTftItemIcon(item.id)}
                    alt={item.name}
                    class="h-8 w-8 shrink-0 rounded-md object-cover ring-1 ring-emerald-400/50 shadow"
                    on:error={(e) => {
                      const target = e.currentTarget as HTMLImageElement;
                      target.src = item.image_url;
                    }}
                  />
                  <div class="min-w-0 flex-1">
                    <div class="text-[11px] font-bold text-white group-hover:text-emerald-200 transition truncate">
                      {item.name}
                    </div>
                    {#if item.recipe && item.recipe.length >= 2}
                      <div class="flex items-center gap-1 mt-0.5">
                        {#each item.recipe as rId, rIdx}
                          {@const rc = getComponentById(rId)}
                          {#if rc}
                            <img
                              src={getTftItemIcon(rc.id)}
                              alt={rc.name}
                              title={rc.name}
                              class="h-3.5 w-3.5 rounded-sm object-cover"
                            />
                          {/if}
                          {#if rIdx === 0}<span class="text-[9px] text-slate-400 font-bold leading-none">+</span>{/if}
                        {/each}
                      </div>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>

  <!-- BOTTOM SECTION: Complete Item Catalog & Cheat-Sheet -->
  <div class="rounded-xl border border-purple-500/20 bg-void-950/80 p-5 backdrop-blur-md shadow-lg">
    <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-purple-500/15 pb-4 mb-4">
      <div>
        <h3 class="text-sm font-black uppercase tracking-wider text-white">
          Item Catalog &amp; Cheat-Sheet
        </h3>
        <p class="text-xs text-slate-400">
          Browse all Set 19 completed items, artifacts, radiants, and emblems.
        </p>
      </div>

      <!-- Category & Component Filter controls -->
      <div class="flex flex-col sm:flex-row items-start sm:items-center gap-2">
        <!-- Category switch tabs (consistent Silver / Gold / Prismatic palette) -->
        <div class="flex items-center gap-1 rounded-lg border border-purple-500/20 bg-void-900/60 p-1">
          {#each [
            { id: 'all', label: 'All' },
            { id: 'standard', label: 'Standard' },
            { id: 'radiant', label: 'Radiant' },
            { id: 'artifact', label: 'Artifact' },
            { id: 'emblem', label: 'Emblems' },
          ] as cat}
            <button
              type="button"
              on:click={() => {
                selectedCategory = cat.id as CatalogCategory;
                if (cat.id !== 'all' && cat.id !== 'standard' && cat.id !== 'emblem') {
                  selectedComponentFilter = null;
                }
              }}
              class="rounded px-2.5 py-1 text-[11px] font-bold tracking-wide transition border {selectedCategory === cat.id
                ? cat.id === 'standard'
                  ? 'border-slate-300/60 bg-slate-500/35 text-white shadow-sm'
                  : cat.id === 'artifact'
                    ? 'border-amber-400/65 bg-amber-500/30 text-amber-100 shadow-sm'
                    : cat.id === 'radiant'
                      ? 'border-fuchsia-400/65 bg-gradient-to-r from-purple-600/50 via-fuchsia-500/45 to-cyan-500/40 text-white shadow-sm'
                      : 'border-purple-400/60 bg-purple-600 text-white shadow-sm'
                : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.04]'}"
            >
              {cat.label}
            </button>
          {/each}
        </div>

        <!-- Component filter icons -->
        {#if selectedCategory === 'all' || selectedCategory === 'standard' || selectedCategory === 'emblem'}
          <div class="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
            <button
              type="button"
              on:click={() => (selectedComponentFilter = null)}
              class="rounded-md px-2 py-1 text-[11px] font-bold transition border {selectedComponentFilter === null
                ? 'bg-slate-500/35 text-white border-slate-300/60'
                : 'border border-slate-400/20 bg-void-900/60 text-slate-400 hover:text-white'}"
            >
              All
            </button>
            {#each components as comp}
              <button
                type="button"
                on:click={() => (selectedComponentFilter = selectedComponentFilter === comp.id ? null : comp.id)}
                class="flex items-center justify-center rounded-md p-1 transition border {selectedComponentFilter === comp.id
                  ? 'bg-slate-500/40 border-slate-300/70 text-white'
                  : 'border border-slate-400/20 bg-void-900/60 hover:bg-white/[0.08] hover:border-slate-300/50'}"
                title={comp.name}
              >
                <img
                  src={getTftItemIcon(comp.id)}
                  alt={comp.name}
                  class="h-5 w-5 rounded object-cover"
                  on:error={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    target.src = comp.image_url;
                  }}
                />
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>

    <!-- Items Grid -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
      {#each filteredCompletedItems as item (item.id)}
        {@const itemCat = getItemCategory(item)}
        {@const isRadiant = itemCat === 'radiant'}
        {@const isArtifact = itemCat === 'artifact'}
        {@const isEmblem = itemCat === 'emblem'}
        <div class="flex flex-col justify-between rounded-lg border {isRadiant
          ? 'border-fuchsia-400/45 bg-gradient-to-br from-purple-500/20 via-fuchsia-500/15 to-cyan-500/15 hover:border-fuchsia-300/70'
          : isArtifact
            ? 'border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-amber-900/20 to-void-950/85 hover:border-amber-300/65 hover:bg-amber-900/30'
            : isEmblem
              ? 'border-purple-400/35 bg-purple-950/20 hover:border-purple-400/60 hover:bg-purple-950/30'
              : 'border-slate-400/35 bg-gradient-to-br from-slate-500/15 via-slate-700/20 to-void-950/85 hover:border-slate-300/60 hover:bg-slate-700/30'} p-2.5 transition">
          <div>
            <div class="flex items-start justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-2 min-w-0">
                <img
                  src={getTftItemIcon(item.id)}
                  alt={item.name}
                  class="h-8 w-8 shrink-0 rounded-md object-cover ring-1 {isRadiant ? 'ring-fuchsia-400/60' : isArtifact ? 'ring-amber-400/55' : isEmblem ? 'ring-purple-400/50' : 'ring-slate-300/45'} shadow"
                  on:error={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    target.src = item.image_url;
                  }}
                />
                <div class="min-w-0">
                  <h4 class="text-xs font-bold text-white truncate" title={item.name}>{item.name}</h4>
                  {#if item.stats}
                    <div class="text-[9px] font-semibold {isRadiant ? 'text-fuchsia-200' : isArtifact ? 'text-amber-300' : isEmblem ? 'text-purple-200' : 'text-slate-300'} truncate">{item.stats}</div>
                  {/if}
                </div>
              </div>
            </div>

            <p class="text-[11px] text-slate-300 leading-snug line-clamp-2 mb-2">
              {item.description}
            </p>
          </div>

          <!-- Clean Icon-Only Recipe Footer -->
          <div class="border-t {isRadiant ? 'border-fuchsia-400/20' : isArtifact ? 'border-amber-400/20' : isEmblem ? 'border-purple-400/20' : 'border-slate-400/20'} pt-1.5 mt-auto flex items-center justify-between gap-1.5 text-[10px]">
            <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 shrink-0">Recipe:</span>
            <div class="flex items-center gap-1 shrink-0">
              {#if item.recipe && item.recipe.length > 0}
                {#each item.recipe as rId, rIdx}
                  {@const rc = getComponentById(rId)}
                  {#if rc}
                    <div
                      class="flex items-center justify-center rounded bg-void-900/90 border border-slate-400/25 p-0.5"
                      title={rc.name}
                    >
                      <img
                        src={getTftItemIcon(rc.id)}
                        alt={rc.name}
                        class="h-4 w-4 rounded-sm object-cover"
                        on:error={(e) => {
                          const target = e.currentTarget as HTMLImageElement;
                          target.src = rc.image_url;
                        }}
                      />
                    </div>
                  {/if}
                  {#if rIdx === 0}<span class="text-[10px] text-slate-300 font-bold">+</span>{/if}
                {/each}
              {:else}
                <span class="text-[9px] font-semibold {isRadiant ? 'text-fuchsia-200/90' : isArtifact ? 'text-amber-300/90' : isEmblem ? 'text-purple-300/90' : 'text-slate-300/90'}">Uncraftable</span>
              {/if}
            </div>
          </div>
        </div>
      {/each}
    </div>
  </div>
</div>
