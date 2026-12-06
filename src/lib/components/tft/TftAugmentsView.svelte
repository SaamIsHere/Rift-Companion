<script lang="ts">
  import type { TftAugment } from "../../types";
  import { tftAugments, tftSearchQuery } from "../../stores/tft";
  import { getTftAugmentIcon } from "../../utils/tftAssets";

  let selectedTier: string = "ALL";

  function getAugmentBadgeClass(tier: string): string {
    switch (tier.toLowerCase()) {
      case "silver":
        return "border-slate-300/50 bg-slate-400/20 text-slate-100";
      case "gold":
        return "border-amber-400/55 bg-amber-500/20 text-amber-200";
      case "prismatic":
        return "border-fuchsia-400/55 bg-gradient-to-r from-purple-500/25 via-fuchsia-500/25 to-cyan-500/25 text-fuchsia-100";
      default:
        return "border-slate-400/35 bg-slate-500/15 text-slate-200";
    }
  }

  function getAugmentCardClass(tier: string): string {
    switch (tier.toLowerCase()) {
      case "silver":
        return "border-slate-400/35 bg-gradient-to-br from-slate-500/15 via-slate-700/20 to-void-950/85 hover:border-slate-300/60 hover:bg-slate-700/30";
      case "gold":
        return "border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-amber-900/20 to-void-950/85 hover:border-amber-300/65 hover:bg-amber-900/30";
      case "prismatic":
        return "border-fuchsia-400/45 bg-gradient-to-br from-purple-500/20 via-fuchsia-500/15 to-cyan-500/15 hover:border-fuchsia-300/70";
      default:
        return "border-slate-400/30 bg-void-950/80 hover:border-slate-300/50";
    }
  }

  function getAugmentIconRingClass(tier: string): string {
    switch (tier.toLowerCase()) {
      case "silver":
        return "ring-slate-300/45";
      case "gold":
        return "ring-amber-400/55";
      case "prismatic":
        return "ring-fuchsia-400/60";
      default:
        return "ring-purple-400/30";
    }
  }

  function getTierFilterButtonClass(tier: string, isActive: boolean): string {
    if (!isActive) {
      return "border border-slate-400/20 bg-void-950/60 text-slate-400 hover:border-slate-300/40 hover:text-slate-200";
    }
    switch (tier) {
      case "SILVER":
        return "border border-slate-300/60 bg-slate-500/35 text-white shadow-sm";
      case "GOLD":
        return "border border-amber-400/65 bg-amber-500/30 text-amber-100 shadow-sm";
      case "PRISMATIC":
        return "border border-fuchsia-400/65 bg-gradient-to-r from-purple-600/50 via-fuchsia-500/45 to-cyan-500/40 text-white shadow-sm";
      default:
        return "border border-purple-400/60 bg-purple-600 text-white shadow-sm";
    }
  }

  $: filteredAugments = $tftAugments.filter((aug) => {
    if (selectedTier !== "ALL" && aug.tier.toUpperCase() !== selectedTier) {
      return false;
    }
    const q = $tftSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      aug.name.toLowerCase().includes(q) ||
      aug.description.toLowerCase().includes(q)
    );
  });
</script>

<div class="flex flex-col gap-5 w-full animate-fade-in">
  <!-- Tier Filters -->
  <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
    {#each ["ALL", "SILVER", "GOLD", "PRISMATIC"] as tier}
      <button
        type="button"
        on:click={() => (selectedTier = tier)}
        class="rounded-lg px-3 py-1.5 text-xs font-bold transition duration-150 {getTierFilterButtonClass(tier, selectedTier === tier)}"
      >
        {tier === "ALL" ? "All Augments" : tier.charAt(0) + tier.slice(1).toLowerCase()}
      </button>
    {/each}
  </div>

  <!-- Augments Grid -->
  {#if filteredAugments.length === 0}
    <div class="flex flex-col items-center justify-center rounded-xl border border-purple-500/20 bg-void-950/40 p-12 text-center">
      <p class="text-sm font-semibold text-slate-400">No augments matching your filter.</p>
    </div>
  {:else}
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {#each filteredAugments as aug (aug.id)}
        <div class="flex flex-col justify-between rounded-xl border p-4 backdrop-blur-md transition shadow-md {getAugmentCardClass(aug.tier)}">
          <div>
            <div class="flex items-center justify-between gap-2 mb-3">
              <div class="flex items-center gap-2.5">
                <img
                  src={getTftAugmentIcon(aug.id, aug.image_url)}
                  alt={aug.name}
                  class="h-8 w-8 rounded-lg object-cover ring-1 shadow {getAugmentIconRingClass(aug.tier)}"
                  on:error={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    target.style.display = 'none';
                  }}
                />
                <h4 class="text-xs font-bold text-white">{aug.name}</h4>
              </div>

              <span class="rounded px-2 py-0.5 text-[10px] font-black uppercase tracking-wider border {getAugmentBadgeClass(aug.tier)}">
                {aug.tier}
              </span>
            </div>

            <p class="text-xs text-slate-300 leading-relaxed">
              {aug.description}
            </p>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
