import type { TftMetaDeck, TftUnit } from "../types";
import {
  getTftChampionIcon,
  getTftChampionCost,
  getTftTraitIcon,
} from "./tftAssets";
import set18ChampsRaw from "../data/set18_champions.json";
import set18TraitsRaw from "../data/set18_traits.json";

interface Set19ChampData {
  name: string;
  cost: number;
  traits: string[];
  apiName?: string;
  imageUrl?: string;
}

interface Set19TraitData {
  name: string;
  apiName?: string;
  breakpoints: number[];
  icon?: string;
}

const SET19_CHAMPS: Record<string, Set19ChampData> = set18ChampsRaw as Record<string, Set19ChampData>;
const SET19_TRAITS: Record<string, Set19TraitData> = set18TraitsRaw as Record<string, Set19TraitData>;

/**
 * Official Category Icons for Filter Buttons (Spatula, Frying Pan, Tome of Traits)
 */
export const EMBLEM_CATEGORY_ICONS = {
  spatula: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Component_Spatula.png",
  pan: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Component_FryingPan.png",
  uncraftable:
    "https://raw.communitydragon.org/latest/game/assets/characters/tft5_emblemarmorykey/hud/tft5_emblemarmorykey_square.png",
} as const;

/**
 * Unique 1-unit / special traits that should NEVER grant multi-unit synergy bonus points
 */
const UNIQUE_PERSONAL_TRAITS = new Set([
  "Mystical Instrument",
  "Freestyle",
  "Country",
  "Emo",
  "One Monster Band",
  "Record Mogul",
  "Synthwave",
  "Melodic Heart",
  "Windblessed",
  "Composer",
  "8-Bit",
  "Mariachi",
  "Disco",
  "Boy Band",
  "Beat Master",
  "Indie",
  "Rising Star",
  "Superstar",
  "Producer",
  "Hype Man",
  "Tango",
  "Goth",
]);

/**
 * Frontline / Tank traits used to match tank emblems to frontline carriers
 */
const TANK_TRAITS = new Set([
  "Bodyguard",
  "Frontman",
  "Juggernaut",
]);

/**
 * Champion name aliases used in deck data
 */
const CHAMP_ALIAS_MAP: Record<string, string> = {
  Nunu: "Nunu & Willump",
  Mundo: "Dr. Mundo",
  "Dr Mundo": "Dr. Mundo",
  Baron: "Baron Nashor",
  TF: "Twisted Fate",
  MF: "Miss Fortune",
  Akali: "Akali (K/DA)",
};

export interface EmblemInfo {
  id: string;
  name: string;
  trait: string;
  category: "spatula" | "pan" | "uncraftable";
  recipe: [string, string] | null;
  icon: string;
  description: string;
}

/**
 * Authentic Set 19 Emblems (8 Spatula + 8 Frying Pan + 6 Uncraftable)
 */
export const SET19_EMBLEMS: EmblemInfo[] = [
  // Spatula Emblems
  {
    id: "beach_pop_emblem",
    name: "Beach Pop Emblem",
    trait: "Beach Pop",
    category: "spatula",
    recipe: ["spatula", "tear_of_the_goddess"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Oceansong19_Emblem.png",
    description: "The holder gains the Beach Pop trait.",
  },
  {
    id: "classical_emblem",
    name: "Classical Emblem",
    trait: "Classical",
    category: "spatula",
    recipe: ["spatula", "recurve_bow"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Virtuosos19_Emblem.png",
    description: "The holder gains the Classical trait. Enemies hit by their Ability are Captivated for 3 seconds. Captivated enemies grant bonuses to Classical champions.",
  },
  {
    id: "heartsteel_emblem",
    name: "Heartsteel Emblem",
    trait: "Heartsteel",
    category: "spatula",
    recipe: ["spatula", "chain_vest"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Heartsteel19_Emblem.png",
    description: "The holder gains the Heartsteel trait. Bias Effect: Gain 125% of every Heartsteel bonus.",
  },
  {
    id: "illbeats_emblem",
    name: "IllBeats Emblem",
    trait: "Illbeats",
    category: "spatula",
    recipe: ["spatula", "giants_belt"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_IllBeats19_Emblem.png",
    description: "The holder gains the IllBeats trait.",
  },
  {
    id: "ionic_spark_emblem",
    name: "Ionic Spark Emblem",
    trait: "Ionic Spark",
    category: "spatula",
    recipe: ["spatula", "negatron_cloak"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_IonicSpark19_Emblem.png",
    description: "The holder gains the Ionic Spark trait.",
  },
  {
    id: "k_da_emblem",
    name: "K/DA Emblem",
    trait: "K/DA",
    category: "spatula",
    recipe: ["spatula", "needlessly_large_rod"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_KDA19_Emblem.png",
    description: "The holder gains the K/DA trait.",
  },
  {
    id: "pentakill_emblem",
    name: "Pentakill Emblem",
    trait: "Pentakill",
    category: "spatula",
    recipe: ["spatula", "bf_sword"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Pentakill19_Emblem.png",
    description: "The holder gains the Pentakill trait.",
  },
  {
    id: "rock_emblem",
    name: "Rock Emblem",
    trait: "Rock",
    category: "spatula",
    recipe: ["spatula", "sparring_gloves"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_DemonVision19_Emblem.png",
    description: "The holder gains the Rock trait.",
  },

  // Frying Pan Emblems
  {
    id: "arcanist_emblem",
    name: "Arcanist Emblem",
    trait: "Arcanist",
    category: "pan",
    recipe: ["frying_pan", "needlessly_large_rod"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Arcanist19_Emblem.png",
    description: "The holder gains the Arcanist trait. Gain 10 Mana on kill.",
  },
  {
    id: "bodyguard_emblem",
    name: "Bodyguard Emblem",
    trait: "Bodyguard",
    category: "pan",
    recipe: ["frying_pan", "chain_vest"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Bodyguard19_Emblem.png",
    description: "The holder gains the Bodyguard trait. Gain Attack Damage equal to 20% of total Armor and Ability Power equal to 20% of total Magic Resist.",
  },
  {
    id: "frontman_emblem",
    name: "Frontman Emblem",
    trait: "Frontman",
    category: "pan",
    recipe: ["frying_pan", "giants_belt"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Frontman19_Emblem.png",
    description: "The holder gains the Frontman trait. Every 5 seconds, the next attack deals 12% of the holder's max Health as magic damage.",
  },
  {
    id: "hitmaker_emblem",
    name: "Hitmaker Emblem",
    trait: "Hitmaker",
    category: "pan",
    recipe: ["frying_pan", "bf_sword"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Hitmaker19_Emblem.png",
    description: "The holder gains the Hitmaker trait. Become an additional Big Shot.",
  },
  {
    id: "prodigy_emblem",
    name: "Prodigy Emblem",
    trait: "Prodigy",
    category: "pan",
    recipe: ["frying_pan", "tear_of_the_goddess"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/TFT_Emblem_CHANGEME.png",
    description: "The holder gains the Prodigy trait. On cast, gain 1% max Health for every 10 Mana spent.",
  },
  {
    id: "renegade_emblem",
    name: "Renegade Emblem",
    trait: "Renegade",
    category: "pan",
    recipe: ["frying_pan", "sparring_gloves"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Renegade19_Emblem.png",
    description: "The holder gains the Renegade trait. Critical Strikes have a 50% chance to deal 40% bonus Critical Strike Damage.",
  },
  {
    id: "slayer_emblem",
    name: "Slayer Emblem",
    trait: "Slayer",
    category: "pan",
    recipe: ["frying_pan", "negatron_cloak"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Mosher19_Emblem.png",
    description: "The holder gains the Slayer trait. Deal up to 40% more damage to enemies based on their missing Health.",
  },
  {
    id: "swiftstriker_emblem",
    name: "Swiftstriker Emblem",
    trait: "Swiftstriker",
    category: "pan",
    recipe: ["frying_pan", "recurve_bow"],
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Swiftstriker19_Emblem.png",
    description: "The holder gains the Swiftstriker trait. Attacks deal stage-scaling bonus true damage. Damage increases based on Stage.",
  },

  // Uncraftable Emblems
  {
    id: "choreographer_emblem",
    name: "Choreographer Emblem",
    trait: "Choreographer",
    category: "uncraftable",
    recipe: null,
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Choreographer19_Emblem.png",
    description: "The holder gains the Choreographer trait and an additional bonus based on if they're placed in the front 2 rows or back 2 rows. Front: 25% increased healing and shielding. Back: 20% Attack Speed and additional movement speed. Elusive - Cannot be crafted.",
  },
  {
    id: "hyperpop_emblem",
    name: "Hyperpop Emblem",
    trait: "Hyperpop",
    category: "uncraftable",
    recipe: null,
    icon: "https://c-tft-api.op.gg/img/set/19/tft-trait/hyperpop.svg",
    description: "The holder gains the Hyperpop trait. Elusive - Cannot be crafted.",
  },
  {
    id: "jazz_emblem",
    name: "Jazz Emblem",
    trait: "Jazz",
    category: "uncraftable",
    recipe: null,
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Jazz19_Emblem.png",
    description: "The holder gains the Jazz trait. Elusive - Cannot be crafted.",
  },
  {
    id: "juggernaut_emblem",
    name: "Juggernaut Emblem",
    trait: "Juggernaut",
    category: "uncraftable",
    recipe: null,
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Juggernaut19_Emblem.png",
    description: "The holder gains the Juggernaut trait and becomes unstoppable. They also gain 5% Damage Amp per 1,000 max Health. Elusive - Cannot be crafted.",
  },
  {
    id: "manager_emblem",
    name: "Manager Emblem",
    trait: "Manager",
    category: "uncraftable",
    recipe: null,
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_Manager19_Emblem.png",
    description: "The holder gains the Manager trait. On cast, grant the ally in the Spotlight Hex 20% of Mana spent. Elusive - Cannot be crafted.",
  },
  {
    id: "true_damage_emblem",
    name: "True Damage Emblem",
    trait: "True Damage",
    category: "uncraftable",
    recipe: null,
    icon: "https://c-tft-api.op.gg/img/set/19/tft-item/DA_TrueDamage19_Emblem.png",
    description: "The holder gains the True Damage trait. Elusive - Cannot be crafted.",
  },
];

export function getEmblemById(id: string): EmblemInfo | undefined {
  return SET19_EMBLEMS.find((e) => e.id === id || e.id === `${id}_emblem`);
}

/**
 * Checks if a meta deck already requires/has an emblem item pre-baked in any unit's items.
 * Such decks are excluded from the Emblem Guide as requested.
 */
export function hasNativeEmblem(deck: TftMetaDeck): boolean {
  for (const u of deck.units) {
    if (u.items) {
      for (const it of u.items) {
        const name = typeof it === "string" ? it : (it.name || it.id || "");
        if (/emblem/i.test(name)) return true;
      }
    }
  }
  return false;
}

function lookupChampData(name: string, apiId?: string): Set19ChampData | null {
  if (apiId) {
    const byApi = Object.values(SET19_CHAMPS).find((c) => c.apiName === apiId);
    if (byApi) return byApi;
  }
  if (SET19_CHAMPS[name]) return SET19_CHAMPS[name];
  const alias = CHAMP_ALIAS_MAP[name];
  if (alias && SET19_CHAMPS[alias]) return SET19_CHAMPS[alias];
  const clean = name.toLowerCase().replace(/[^a-z]/g, "");
  for (const [k, v] of Object.entries(SET19_CHAMPS)) {
    if (k.toLowerCase().replace(/[^a-z]/g, "") === clean) {
      return v;
    }
  }
  return null;
}

function getCanonicalChampKey(name: string, apiId?: string): string {
  const c = lookupChampData(name, apiId);
  return c ? c.name : name;
}

export function getChampTraits(name: string, apiId?: string): string[] {
  const c = lookupChampData(name, apiId);
  return c ? c.traits : [];
}

/**
 * Returns exact trait count contributions for a champion.
 */
export function getChampTraitContributions(name: string, apiId?: string): Record<string, number> {
  const c = lookupChampData(name, apiId);
  if (!c) return {};
  const map: Record<string, number> = {};
  for (const t of c.traits) {
    map[t] = 1;
  }
  return map;
}

export function getChampCost(name: string, apiId?: string): number {
  const c = lookupChampData(name, apiId);
  if (c?.cost) return c.cost;
  return getTftChampionCost(apiId || name, 3);
}

export function isPersonalTrait(traitName: string): boolean {
  if (UNIQUE_PERSONAL_TRAITS.has(traitName)) return true;
  const t = SET19_TRAITS[traitName];
  if (t && t.breakpoints.length === 1 && t.breakpoints[0] === 1) return true;
  if (t && t.breakpoints.length === 0) return true;
  return false;
}

export function getTraitBreakpoints(traitName: string): number[] {
  const direct = SET19_TRAITS[traitName];
  if (direct?.breakpoints?.length) return direct.breakpoints;
  const clean = traitName.toLowerCase().replace(/[\s-]/g, "");
  for (const [k, v] of Object.entries(SET19_TRAITS)) {
    if (k.toLowerCase().replace(/[\s-]/g, "") === clean) {
      return v.breakpoints;
    }
  }
  return [2, 4, 6];
}

export function getActiveBreakpoint(count: number, breakpoints: number[]): number {
  let active = 0;
  for (const bp of breakpoints) {
    if (count >= bp) active = bp;
    else break;
  }
  return active;
}

export function getTraitTier(
  count: number,
  breakpoints: number[]
): "bronze" | "silver" | "gold" | "prismatic" | null {
  if (!breakpoints || breakpoints.length === 0) return null;
  let activeIndex = -1;
  for (let i = 0; i < breakpoints.length; i++) {
    if (count >= breakpoints[i]) {
      activeIndex = i;
    } else {
      break;
    }
  }
  if (activeIndex === -1) return null;
  const total = breakpoints.length;
  if (activeIndex === total - 1 && total >= 3) return "prismatic";
  if (activeIndex >= Math.floor(total * 0.6)) return "gold";
  if (activeIndex >= 1) return "silver";
  return "bronze";
}

export interface AdaptedUnit {
  name: string;
  cost: number;
  image_url: string;
  is_carry: boolean;
  items: { id: string; name: string; image_url?: string }[];
  emblemsEquipped: EmblemInfo[];
  status: "kept" | "added" | "cut";
}

export interface AdaptedTrait {
  name: string;
  count: number;
  tier: "bronze" | "silver" | "gold" | "prismatic";
  icon_url: string;
  isUpgraded: boolean;
  previousCount: number;
  breakpointHit: boolean;
}

export interface EmblemHolderAssignment {
  emblem: EmblemInfo;
  holderUnitName: string;
  holderIconUrl: string;
}

export interface TraitUpgradeSummary {
  trait: string;
  from: number;
  to: number;
  isBreakpoint: boolean;
}

export interface AdaptedVariant {
  id: "no_cut" | "cut_1" | "cut_2";
  label: string;
  shortBadge: string;
  score: number;
  traitUpgrades: TraitUpgradeSummary[];
  emblemAssignments: EmblemHolderAssignment[];
  cuts: { name: string; cost: number; image_url: string }[];
  additions: { name: string; cost: number; image_url: string; traits: string[] }[];
  units: AdaptedUnit[];
  traits: AdaptedTrait[];
}

export interface AdaptedComp {
  id: string;
  originalDeck: TftMetaDeck;
  tier: string;
  bestScore: number;
  matchRatingPercent: number;
  variants: AdaptedVariant[];
}

function calculateBoardTraitCounts(
  units: { name: string; id?: string }[],
  emblems: EmblemInfo[] = []
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const u of units) {
    const contrib = getChampTraitContributions(u.name, u.id);
    for (const [tr, val] of Object.entries(contrib)) {
      counts[tr] = (counts[tr] || 0) + val;
    }
  }
  for (const emb of emblems) {
    counts[emb.trait] = (counts[emb.trait] || 0) + 1;
  }
  return counts;
}

/**
 * STRICT CHECK:
 * 1. A champion can NEVER hold an emblem if they already have 3 items!
 * 2. A champion can NEVER hold an emblem for a trait they already innately possess!
 * 3. A champion can NEVER hold two emblems of the same trait!
 */
function canUnitHoldEmblem(
  unit: { name: string; id?: string; items?: unknown[] },
  emblem: EmblemInfo,
  alreadyEquipped: EmblemInfo[]
): boolean {
  const currentItemsCount = (unit.items ? unit.items.length : 0) + alreadyEquipped.length;
  if (currentItemsCount >= 3) return false;

  const innateTraits = getChampTraits(unit.name, unit.id);
  if (innateTraits.includes(emblem.trait)) return false;
  if (alreadyEquipped.some((e) => e.trait === emblem.trait)) return false;
  return true;
}

function isFrontlineUnit(u: { name: string; id?: string; cell?: { x: number; y: number } }): boolean {
  const tr = getChampTraits(u.name, u.id);
  if (tr.some((t) => TANK_TRAITS.has(t))) return true;
  if (u.cell && u.cell.y >= 3) return true;
  return false;
}

/**
 * Assigns every selected emblem to a strictly valid carrier on the board.
 * Returns null if any emblem cannot be legally equipped!
 */
function assignEmblemsToUnits(
  units: { name: string; id?: string; is_carry?: boolean; items?: unknown[]; cell?: { x: number; y: number }; image_url?: string }[],
  emblems: EmblemInfo[],
  preferredHolderNames: string[] = []
): EmblemHolderAssignment[] | null {
  const equippedByUnit = new Map<string, EmblemInfo[]>();
  const assignments: EmblemHolderAssignment[] = [];

  for (const emb of emblems) {
    const isTankEmblem = TANK_TRAITS.has(emb.trait);

    const validCandidates = units
      .filter((u) => {
        const eq = equippedByUnit.get(u.name) || [];
        return canUnitHoldEmblem(u, emb, eq);
      })
      .sort((a, b) => {
        const prefA = preferredHolderNames.includes(a.name) ? 8 : 0;
        const prefB = preferredHolderNames.includes(b.name) ? 8 : 0;
        const costA = getChampCost(a.name) * 3;
        const costB = getChampCost(b.name) * 3;
        const carryA = a.is_carry || (a.items && a.items.length >= 2) ? 10 : 0;
        const carryB = b.is_carry || (b.items && b.items.length >= 2) ? 10 : 0;
        const roleA = isTankEmblem === isFrontlineUnit(a) ? 8 : 0;
        const roleB = isTankEmblem === isFrontlineUnit(b) ? 8 : 0;
        const eqPenaltyA = (equippedByUnit.get(a.name) || []).length * 30;
        const eqPenaltyB = (equippedByUnit.get(b.name) || []).length * 30;

        return (
          prefB + costB + carryB + roleB - eqPenaltyB -
          (prefA + costA + carryA + roleA - eqPenaltyA)
        );
      });

    if (validCandidates.length === 0) {
      return null;
    }

    const holder = validCandidates[0];
    const currentEq = equippedByUnit.get(holder.name) || [];
    currentEq.push(emb);
    equippedByUnit.set(holder.name, currentEq);

    assignments.push({
      emblem: emb,
      holderUnitName: holder.name,
      holderIconUrl: holder.image_url || getTftChampionIcon(holder.name),
    });
  }

  return assignments;
}

/**
 * Scores the board's active synergies (ignoring 1-unit personal traits and 1-count Flora Fatalis).
 */
function scoreBoardSynergies(
  baseCounts: Record<string, number>,
  finalCounts: Record<string, number>,
  uniqueEmblemTraits: string[],
  baseTierScore: number,
  matchedTraitsCount: number
): { score: number; traitUpgrades: TraitUpgradeSummary[]; realSynergyGain: boolean } {
  let score = baseTierScore + matchedTraitsCount * 35;
  const traitUpgrades: TraitUpgradeSummary[] = [];
  let realSynergyGain = false;

  for (const [tr, newCnt] of Object.entries(finalCounts)) {
    if (isPersonalTrait(tr)) continue;
    const bp = getTraitBreakpoints(tr);
    const maxBp = bp[bp.length - 1] || 6;
    const oldCnt = baseCounts[tr] || 0;
    const oldBp = getActiveBreakpoint(oldCnt, bp);
    const newBp = getActiveBreakpoint(newCnt, bp);

    // Only count real multi-unit breakpoints (newBp >= 2)
    if (newBp > oldBp && newBp >= 2) {
      const isSelectedTrait = uniqueEmblemTraits.includes(tr);
      const bpBonus = isSelectedTrait ? 60 + newBp * 14 : 35 + newBp * 5;
      score += bpBonus;
      realSynergyGain = true;
      traitUpgrades.push({
        trait: tr,
        from: oldCnt,
        to: newCnt,
        isBreakpoint: true,
      });
    } else if (
      uniqueEmblemTraits.includes(tr) &&
      newCnt > oldCnt &&
      newCnt <= maxBp &&
      newBp >= 2
    ) {
      score += 15 + newBp * 5;
      traitUpgrades.push({
        trait: tr,
        from: oldCnt,
        to: newCnt,
        isBreakpoint: false,
      });
    }
  }

  traitUpgrades.sort(
    (a, b) => Number(b.isBreakpoint) - Number(a.isBreakpoint) || b.to - a.to
  );

  return { score, traitUpgrades, realSynergyGain };
}

/**
 * Main Optimization Engine:
 * Evaluates meta decks against the user's selected emblems.
 * 1. Excludes meta decks that already require native emblems.
 * 2. Never equips emblems on champions who already have 3 items.
 * 3. Enforces that Lux additions MUST hit an exact active breakpoint threshold (no wasteful ungerade counts like Solar 4).
 * 4. Produces up to 3 clean adaptation variants per comp.
 */
export function optimizeCompsForEmblems(
  allDecks: TftMetaDeck[],
  selectedEmblemIds: string[]
): AdaptedComp[] {
  if (
    !allDecks ||
    allDecks.length === 0 ||
    !selectedEmblemIds ||
    selectedEmblemIds.length === 0
  ) {
    return [];
  }

  const emblems: EmblemInfo[] = selectedEmblemIds
    .map(getEmblemById)
    .filter((e): e is EmblemInfo => Boolean(e));

  if (emblems.length === 0) return [];

  // Exclude comps that already natively require emblems
  const eligibleDecks = allDecks.filter((d) => !hasNativeEmblem(d));

  const uniqueEmblemTraits = [...new Set(emblems.map((e) => e.trait))];
  const candidates: AdaptedComp[] = [];

  for (const deck of eligibleDecks) {
    const baseCounts = calculateBoardTraitCounts(deck.units, []);

    // Check affinity: deck must naturally run at least 1 unit of a selected emblem trait
    // and reach its minimum breakpoint with the selected emblems
    let matchedTraitsCount = 0;
    for (const tr of uniqueEmblemTraits) {
      const embCountForTrait = emblems.filter((e) => e.trait === tr).length;
      const baseCnt = baseCounts[tr] || 0;
      const minBp = getTraitBreakpoints(tr)[0] || 2;
      if (baseCnt >= 1 && baseCnt + embCountForTrait >= minBp) {
        matchedTraitsCount++;
      }
    }
    if (matchedTraitsCount === 0) continue;

    const tierScores: Record<string, number> = { S: 55, A: 42, B: 28, C: 18, D: 8 };
    const baseTierScore = tierScores[deck.tier] || 15;
    const variants: AdaptedVariant[] = [];

    // =========================================================================
    // VARIANT 1: NO CUT (Direct Fit / Vertical Push)
    // =========================================================================
    const noCutAssignments = assignEmblemsToUnits(deck.units, emblems);
    if (noCutAssignments) {
      const finalCounts = calculateBoardTraitCounts(deck.units, emblems);
      let allEmblemsActive = true;
      for (const tr of uniqueEmblemTraits) {
        if (getActiveBreakpoint(finalCounts[tr] || 0, getTraitBreakpoints(tr)) === 0) {
          allEmblemsActive = false;
          break;
        }
      }

      if (allEmblemsActive) {
        const { score, traitUpgrades } = scoreBoardSynergies(
          baseCounts,
          finalCounts,
          uniqueEmblemTraits,
          baseTierScore,
          matchedTraitsCount
        );

        const adaptedUnits: AdaptedUnit[] = deck.units.map((u) => ({
          name: u.name,
          cost: getChampCost(u.name, u.id),
          image_url: u.image_url || getTftChampionIcon(u.id || u.name),
          is_carry: Boolean(u.is_carry),
          items: u.items || [],
          emblemsEquipped: noCutAssignments
            .filter((a) => a.holderUnitName === u.name)
            .map((a) => a.emblem),
          status: "kept",
        }));

        variants.push({
          id: "no_cut",
          label: "No Cut",
          shortBadge: "No Cut",
          score: score + 15,
          traitUpgrades,
          emblemAssignments: noCutAssignments,
          cuts: [],
          additions: [],
          units: adaptedUnits,
          traits: buildAdaptedTraits(finalCounts, baseCounts),
        });
      }
    }

    // Identify low-cost non-carry units that can be cut (cost <= 3, not main carry)
    const cuttableUnits = deck.units.filter((u) => {
      const cost = getChampCost(u.name, u.id);
      const isCarry = u.is_carry || (u.items && u.items.length >= 2);
      return cost <= 3 && !isCarry;
    });

    const existingCanonKeys = new Set(
      deck.units.map((u) => getCanonicalChampKey(u.name, u.id))
    );
    const flexPool = Object.entries(SET19_CHAMPS).filter(([name, data]) => {
      if (data.cost < 4) return false;
      if (existingCanonKeys.has(getCanonicalChampKey(name, data.apiName))) return false;
      return true;
    });

    // =========================================================================
    // VARIANT 2: 1-UNIT SWAP (Cut 1 Trait-Bot -> Add 1 High-Cost Unit)
    // =========================================================================
    let best1Swap: AdaptedVariant | null = null;

    for (const cutUnit of cuttableUnits) {
      const remainingUnits = deck.units.filter((u) => u.name !== cutUnit.name);

      for (const [addName, addData] of flexPool) {
        const addImg = addData.imageUrl || getTftChampionIcon(addData.apiName || addName);
        const testBoardUnits = [
          ...remainingUnits,
          {
            id: addData.apiName,
            name: addName,
            cost: addData.cost,
            is_carry: addData.cost >= 5,
            items: [],
            image_url: addImg,
          },
        ];
        const finalCounts = calculateBoardTraitCounts(testBoardUnits, emblems);

        // Rule 1: All selected emblems MUST be active
        let allActive = true;
        for (const tr of uniqueEmblemTraits) {
          if (getActiveBreakpoint(finalCounts[tr] || 0, getTraitBreakpoints(tr)) === 0) {
            allActive = false;
            break;
          }
        }
        if (!allActive) continue;

        // Rule 2: No active non-personal trait breakpoint from the original deck may be broken
        let breaksTrait = false;
        for (const [tr, origCount] of Object.entries(baseCounts)) {
          if (isPersonalTrait(tr)) continue;
          const bp = getTraitBreakpoints(tr);
          const origBp = getActiveBreakpoint(origCount, bp);
          const newBp = getActiveBreakpoint(finalCounts[tr] || 0, bp);
          if (newBp < origBp) {
            breaksTrait = true;
            break;
          }
        }
        if (breaksTrait) continue;

        // Rule 3: Legal emblem assignment (never on units with 3 items)
        const assignments = assignEmblemsToUnits(testBoardUnits, emblems, [addName]);
        if (!assignments) continue;

        const { score: synScore, traitUpgrades, realSynergyGain } = scoreBoardSynergies(
          baseCounts,
          finalCounts,
          uniqueEmblemTraits,
          baseTierScore,
          matchedTraitsCount
        );

        const cutCost = getChampCost(cutUnit.name, cutUnit.id);
        const costDiff = addData.cost - cutCost;
        if (!realSynergyGain && costDiff < 3) continue;

        const swapScore = synScore + costDiff * 6;
        if (!best1Swap || swapScore > best1Swap.score) {
          const adaptedUnits: AdaptedUnit[] = deck.units.map((u) => {
            if (u.name === cutUnit.name) {
              return {
                name: addName,
                cost: addData.cost,
                image_url: addImg,
                is_carry: addData.cost >= 5,
                items: [],
                emblemsEquipped: assignments
                  .filter((a) => a.holderUnitName === addName)
                  .map((a) => a.emblem),
                status: "added",
              };
            }
            return {
              name: u.name,
              cost: getChampCost(u.name, u.id),
              image_url: u.image_url || getTftChampionIcon(u.id || u.name),
              is_carry: Boolean(u.is_carry),
              items: u.items || [],
              emblemsEquipped: assignments
                .filter((a) => a.holderUnitName === u.name)
                .map((a) => a.emblem),
              status: "kept",
            };
          });

          best1Swap = {
            id: "cut_1",
            label: "1-Unit Swap",
            shortBadge: "1-Unit Swap",
            score: swapScore,
            traitUpgrades,
            emblemAssignments: assignments,
            cuts: [
              {
                name: cutUnit.name,
                cost: cutCost,
                image_url: cutUnit.image_url || getTftChampionIcon(cutUnit.id || cutUnit.name),
              },
            ],
            additions: [
              {
                name: addName,
                cost: addData.cost,
                image_url: addImg,
                traits: addData.traits.filter((t) => !isPersonalTrait(t)),
              },
            ],
            units: adaptedUnits,
            traits: buildAdaptedTraits(finalCounts, baseCounts),
          };
        }
      }
    }
    if (best1Swap) variants.push(best1Swap);

    // =========================================================================
    // VARIANT 3: 2-UNIT SWAP (Cut 2 Trait-Bots -> Add 2 High-Cost Units)
    // =========================================================================
    if (cuttableUnits.length >= 2) {
      let best2Swap: AdaptedVariant | null = null;
      const topFlex = flexPool
        .filter(([_name, data]) =>
          data.traits.some((t) => !isPersonalTrait(t) && (baseCounts[t] || 0) >= 1)
        )
        .slice(0, 12);

      for (let i = 0; i < cuttableUnits.length; i++) {
        for (let j = i + 1; j < cuttableUnits.length; j++) {
          const cut1 = cuttableUnits[i];
          const cut2 = cuttableUnits[j];
          const remainingUnits = deck.units.filter(
            (u) => u.name !== cut1.name && u.name !== cut2.name
          );

          for (let a = 0; a < topFlex.length; a++) {
            for (let b = a + 1; b < topFlex.length; b++) {
              const [add1Name, add1Data] = topFlex[a];
              const [add2Name, add2Data] = topFlex[b];
              if (getCanonicalChampKey(add1Name, add1Data.apiName) === getCanonicalChampKey(add2Name, add2Data.apiName)) {
                continue;
              }
              const add1Img = add1Data.imageUrl || getTftChampionIcon(add1Data.apiName || add1Name);
              const add2Img = add2Data.imageUrl || getTftChampionIcon(add2Data.apiName || add2Name);

              const testBoardUnits = [
                ...remainingUnits,
                {
                  id: add1Data.apiName,
                  name: add1Name,
                  cost: add1Data.cost,
                  is_carry: add1Data.cost >= 5,
                  items: [],
                  image_url: add1Img,
                },
                {
                  id: add2Data.apiName,
                  name: add2Name,
                  cost: add2Data.cost,
                  is_carry: add2Data.cost >= 5,
                  items: [],
                  image_url: add2Img,
                },
              ];
              const finalCounts = calculateBoardTraitCounts(testBoardUnits, emblems);

              let allActive = true;
              for (const tr of uniqueEmblemTraits) {
                if (
                  getActiveBreakpoint(finalCounts[tr] || 0, getTraitBreakpoints(tr)) === 0
                ) {
                  allActive = false;
                  break;
                }
              }
              if (!allActive) continue;

              let breaksTrait = false;
              for (const [tr, origCount] of Object.entries(baseCounts)) {
                if (isPersonalTrait(tr)) continue;
                const bp = getTraitBreakpoints(tr);
                const origBp = getActiveBreakpoint(origCount, bp);
                const newBp = getActiveBreakpoint(finalCounts[tr] || 0, bp);
                if (newBp < origBp) {
                  breaksTrait = true;
                  break;
                }
              }
              if (breaksTrait) continue;

              const assignments = assignEmblemsToUnits(testBoardUnits, emblems, [
                add1Name,
                add2Name,
              ]);
              if (!assignments) continue;

              const { score: synScore, traitUpgrades, realSynergyGain } =
                scoreBoardSynergies(
                  baseCounts,
                  finalCounts,
                  uniqueEmblemTraits,
                  baseTierScore,
                  matchedTraitsCount
                );
              if (!realSynergyGain) continue;

              const cut1Cost = getChampCost(cut1.name, cut1.id);
              const cut2Cost = getChampCost(cut2.name, cut2.id);
              const costDiff = add1Data.cost + add2Data.cost - (cut1Cost + cut2Cost);
              const swap2Score = synScore + costDiff * 5;

              if (!best2Swap || swap2Score > best2Swap.score) {
                const adaptedUnits: AdaptedUnit[] = deck.units.map((u) => {
                  if (u.name === cut1.name) {
                    return {
                      name: add1Name,
                      cost: add1Data.cost,
                      image_url: add1Img,
                      is_carry: add1Data.cost >= 5,
                      items: [],
                      emblemsEquipped: assignments
                        .filter((a) => a.holderUnitName === add1Name)
                        .map((a) => a.emblem),
                      status: "added",
                    };
                  }
                  if (u.name === cut2.name) {
                    return {
                      name: add2Name,
                      cost: add2Data.cost,
                      image_url: add2Img,
                      is_carry: add2Data.cost >= 5,
                      items: [],
                      emblemsEquipped: assignments
                        .filter((a) => a.holderUnitName === add2Name)
                        .map((a) => a.emblem),
                      status: "added",
                    };
                  }
                  return {
                    name: u.name,
                    cost: getChampCost(u.name, u.id),
                    image_url: u.image_url || getTftChampionIcon(u.id || u.name),
                    is_carry: Boolean(u.is_carry),
                    items: u.items || [],
                    emblemsEquipped: assignments
                      .filter((a) => a.holderUnitName === u.name)
                      .map((a) => a.emblem),
                    status: "kept",
                  };
                });

                best2Swap = {
                  id: "cut_2",
                  label: "2-Unit Swap",
                  shortBadge: "2-Unit Swap",
                  score: swap2Score,
                  traitUpgrades,
                  emblemAssignments: assignments,
                  cuts: [
                    {
                      name: cut1.name,
                      cost: cut1Cost,
                      image_url: cut1.image_url || getTftChampionIcon(cut1.id || cut1.name),
                    },
                    {
                      name: cut2.name,
                      cost: cut2Cost,
                      image_url: cut2.image_url || getTftChampionIcon(cut2.id || cut2.name),
                    },
                  ],
                  additions: [
                    {
                      name: add1Name,
                      cost: add1Data.cost,
                      image_url: add1Img,
                      traits: add1Data.traits.filter((t) => !isPersonalTrait(t)),
                    },
                    {
                      name: add2Name,
                      cost: add2Data.cost,
                      image_url: add2Img,
                      traits: add2Data.traits.filter((t) => !isPersonalTrait(t)),
                    },
                  ],
                  units: adaptedUnits,
                  traits: buildAdaptedTraits(finalCounts, baseCounts),
                };
              }
            }
          }
        }
      }
      if (best2Swap) variants.push(best2Swap);
    }

    if (variants.length === 0) continue;
    variants.sort((a, b) => b.score - a.score);

    candidates.push({
      id: deck.id,
      originalDeck: deck,
      tier: deck.tier,
      bestScore: variants[0].score,
      matchRatingPercent: 95,
      variants,
    });
  }

  candidates.sort((a, b) => b.bestScore - a.bestScore);

  if (candidates.length > 0) {
    const maxScore = candidates[0].bestScore;
    for (const c of candidates) {
      const ratio = maxScore > 0 ? c.bestScore / maxScore : 0.8;
      c.matchRatingPercent = Math.min(99, Math.max(72, Math.round(ratio * 96 + 3)));
    }
  }

  const seenDecks = new Set<string>();
  const results: AdaptedComp[] = [];
  for (const c of candidates) {
    if (!seenDecks.has(c.originalDeck.name)) {
      seenDecks.add(c.originalDeck.name);
      results.push(c);
      if (results.length >= 8) break;
    }
  }

  return results;
}

/**
 * Builds enriched AdaptedTrait list (filtering out 1-unit personal traits for cleaner display).
 */
function buildAdaptedTraits(
  newCounts: Record<string, number>,
  baseCounts: Record<string, number>
): AdaptedTrait[] {
  const result: AdaptedTrait[] = [];
  for (const [traitName, count] of Object.entries(newCounts)) {
    if (count <= 0) continue;
    if (isPersonalTrait(traitName)) continue;
    const bp = getTraitBreakpoints(traitName);
    const tier = getTraitTier(count, bp);
    if (!tier) continue;

    const prevCount = baseCounts[traitName] || 0;
    const prevBp = getActiveBreakpoint(prevCount, bp);
    const newBp = getActiveBreakpoint(count, bp);
    const maxBp = bp[bp.length - 1] || 6;
    const isUpgraded = count > prevCount && count <= maxBp;
    const breakpointHit = newBp > prevBp && newBp >= 2;

    result.push({
      name: traitName,
      count,
      tier,
      icon_url: getTftTraitIcon(traitName),
      isUpgraded,
      previousCount: prevCount,
      breakpointHit,
    });
  }

  const tierWeight: Record<string, number> = {
    prismatic: 4,
    gold: 3,
    silver: 2,
    bronze: 1,
  };
  result.sort(
    (a, b) =>
      Number(b.breakpointHit) - Number(a.breakpointHit) ||
      Number(b.isUpgraded) - Number(a.isUpgraded) ||
      (tierWeight[b.tier] || 0) - (tierWeight[a.tier] || 0) ||
      b.count - a.count
  );

  return result;
}
