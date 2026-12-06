import fs from "node:fs/promises";
import path from "node:path";
import { McpClient } from "./opgg.js";

const DDRAGON = "https://ddragon.leagueoflegends.com";
const ALL_POSITIONS = ["top", "jungle", "mid", "adc", "support"];
const SYNERGY_POSITIONS = ["top", "jungle", "mid", "adc", "support"];
const MIN_TIER_SAMPLE_GAMES = 300;

export const SUPPORTED_TIERS = [
  "diamond_plus",
  "emerald_plus",
  "platinum_plus",
  "gold_plus",
  "silver_plus",
  "bronze_plus",
  "iron_plus",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round3 = (x) => Math.round(x * 10000) / 10000;
const round4 = (x) => Math.round(x * 10000) / 10000;
const mapDamage = (d) => (d === "AP" ? "magic" : d === "BOTH" ? "mixed" : "physical");

// Data Dragon CamelCase key -> OP.GG UPPER_SNAKE champion argument (e.g. XinZhao -> XIN_ZHAO).
export function championArg(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toUpperCase();
}

/**
 * Executes async tasks with bounded concurrency.
 */
async function asyncPool(concurrency, items, fn) {
  const ret = [];
  const executing = new Set();
  for (const item of items) {
    const p = Promise.resolve().then(() => fn(item));
    ret.push(p);
    executing.add(p);
    const clean = () => executing.delete(p);
    p.then(clean).catch(clean);
    if (executing.size >= concurrency) {
      await Promise.race(executing);
    }
  }
  return Promise.all(ret);
}

export async function fetchLatestDdragonVersion() {
  const res = await fetch(`${DDRAGON}/api/versions.json`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RiftServer/1.0" },
  });
  const versions = await res.json();
  return versions[0];
}

export async function loadDataDragon() {
  const version = await fetchLatestDdragonVersion();
  const res = await fetch(`${DDRAGON}/cdn/${version}/data/en_US/champion.json`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RiftServer/1.0" },
  });
  const champ: any = await res.json();
  const byId = new Map();
  const resolve = new Map();
  const norm = (s: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  for (const e of Object.values<any>(champ.data)) {
    const id = Number(e.key);
    const rec = { id, key: e.id, name: e.name, tags: e.tags || [] };
    byId.set(id, rec);
    resolve.set(e.id, id);
    resolve.set(e.name, id);
    resolve.set(championArg(e.id), id);
    resolve.set(norm(e.id), id);
    resolve.set(norm(e.name), id);
  }

  // Load item.json for canonical item names
  const itemRes = await fetch(`${DDRAGON}/cdn/${version}/data/en_US/item.json`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RiftServer/1.0" },
  }).catch(() => null);
  const itemJson: any = itemRes?.ok ? await itemRes.json() : null;
  const itemsById = new Map();
  if (itemJson?.data) {
    for (const [idStr, item] of Object.entries<any>(itemJson.data)) {
      itemsById.set(Number(idStr), item.name);
    }
  }

  // Load summoner.json for canonical summoner spell names
  const summonerRes = await fetch(`${DDRAGON}/cdn/${version}/data/en_US/summoner.json`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RiftServer/1.0" },
  }).catch(() => null);
  const summonerJson: any = summonerRes?.ok ? await summonerRes.json() : null;
  const spellsById = new Map();
  if (summonerJson?.data) {
    for (const spell of Object.values<any>(summonerJson.data)) {
      spellsById.set(Number(spell.key), spell.name);
    }
  }

  return { version, byId, resolve, norm, itemsById, spellsById };
}

/**
 * Fetches the full counter matchup table directly from OP.GG's webpage
 * (which renders 30-60 matchups per champion & position).
 */
export async function fetchOpggHtmlCounters(championKey, role, tier, dd) {
  const slug = championKey.toLowerCase();
  const url = `https://op.gg/lol/champions/${slug}/counters/${role}?tier=${tier}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return {};
    const html = await res.text();
    const ulStart = html.indexOf('<ul class="border-t border-t-gray-200">');
    if (ulStart === -1) return {};
    const ulEnd = html.indexOf("</ul>", ulStart);
    const ulContent = html.slice(ulStart, ulEnd + 5);
    const liMatches = [...ulContent.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
    const matchups = {};

    for (const li of liMatches) {
      const text = li[1];
      const nameMatch = text.match(/<span class="[^"]*text-xs font-bold[^"]*">([^<]+)<\/span>/);
      const wrMatch = text.match(/<strong class="[^"]*">([0-9.]+)%<\/strong>/);
      const gamesMatch = text.match(/<span class="[^"]*text-gray-600[^"]*">([^<]+)<\/span>/);
      if (nameMatch && wrMatch) {
        const oppName = nameMatch[1].trim();
        const oppId = dd.resolve.get(oppName) || dd.resolve.get(dd.norm(oppName));
        if (oppId) {
          const wr = round4(parseFloat(wrMatch[1]) / 100);
          const games = gamesMatch ? parseInt(gamesMatch[1].replace(/,/g, ""), 10) || 0 : 0;
          matchups[oppId] = { winrate: wr, games };
        }
      }
    }
    return matchups;
  } catch {
    return {};
  }
}

/**
 * Fetches the full synergy pairing table directly from OP.GG's webpage
 * (which renders 30-50 synergies across other roles with exact 2-decimal winrates).
 */
export async function fetchOpggHtmlSynergies(championKey, role, tier, dd) {
  const slug = championKey.toLowerCase();
  const url = `https://op.gg/lol/champions/${slug}/synergies/${role}?tier=${tier}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return {};
    const html = await res.text();
    const trMatches = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    const synergies = {};

    for (const tr of trMatches) {
      const rowHtml = tr[1];
      const champMatch =
        rowHtml.match(/<strong class="[^"]*group-hover:underline[^"]*">([^<]+)<\/strong>/) ||
        rowHtml.match(/href="\/lol\/champions\/([^\/]+)\/build/);
      const gamesMatch = rowHtml.match(/<div class="text-gray-500">([0-9,]+)<\/div>/);
      const wrMatches = [...rowHtml.matchAll(/<strong[^>]*class="[^"]*tabular-nums[^"]*"[^>]*>([0-9.]+)%<\/strong>/g)];

      if (champMatch && wrMatches.length >= 2) {
        const allyName = champMatch[1].trim();
        const allyId = dd.resolve.get(allyName) || dd.resolve.get(dd.norm(allyName));
        if (allyId) {
          const wr = round4(parseFloat(wrMatches[1][1]) / 100);
          const games = gamesMatch ? parseInt(gamesMatch[1].replace(/,/g, ""), 10) || 0 : 0;
          synergies[allyId] = { winrate: wr, games };
        }
      }
    }
    return synergies;
  } catch {
    return {};
  }
}

/**
 * Fetches and parses full build recommendations (runes, summoner spells,
 * skill order, starter items, boots, core item builds, 4th, 5th, 6th items)
 * directly from OP.GG's webpage for a champion & position.
 */
export async function fetchOpggBuildData(championKey, role, tier, dd) {
  const slug = championKey.toLowerCase();
  const url = `https://www.op.gg/champions/${slug}/build/${role}?tier=${tier}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();

    const chunkRegex = /self\.__next_f\.push\(\[1,"(.*?[^\\])"\]\)/gs;
    const chunkMap = new Map();
    let fullStream = "";
    for (const m of html.matchAll(chunkRegex)) {
      try {
        const unescaped = JSON.parse(`"${m[1]}"`);
        fullStream += unescaped;
      } catch {}
    }

    if (!fullStream) return null;

    const lines = fullStream.split("\n");
    let curId = null;
    let curContent = [];
    for (const line of lines) {
      const m = line.match(/^([0-9a-f]+):(.*)$/);
      if (m) {
        if (curId !== null) chunkMap.set(curId, curContent.join("\n"));
        curId = m[1];
        curContent = [m[2]];
      } else {
        if (curId !== null) curContent.push(line);
      }
    }
    if (curId !== null) chunkMap.set(curId, curContent.join("\n"));

    const parsedChunks = new Map();
    function getParsedChunk(id) {
      if (parsedChunks.has(id)) return parsedChunks.get(id);
      const raw = chunkMap.get(id);
      if (!raw) return null;
      try {
        const val = JSON.parse(raw);
        parsedChunks.set(id, val);
        return val;
      } catch {
        return null;
      }
    }

    function resolveNode(node, depth = 0) {
      if (depth > 75 || node == null) return node;
      if (typeof node === "string") {
        const m = node.match(/^\$L([0-9a-f]+)$/);
        if (m) {
          const resolved = getParsedChunk(m[1]);
          return resolveNode(resolved, depth + 1);
        }
        return node;
      }
      if (Array.isArray(node)) {
        return node.map((item) => resolveNode(item, depth + 1));
      }
      if (typeof node === "object") {
        const res = {};
        for (const [k, v] of Object.entries(node)) {
          res[k] = resolveNode(v, depth + 1);
        }
        return res;
      }
      return node;
    }

    function findRows(node, keyPrefix) {
      const rows = [];
      function walk(n) {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) {
          if (
            n[0] === "$" &&
            n[1] === "tr" &&
            typeof n[2] === "string" &&
            n[2].startsWith(keyPrefix)
          ) {
            rows.push({ key: n[2], content: n[3] });
          }
          for (const item of n) walk(item);
        } else {
          for (const v of Object.values(n)) walk(v);
        }
      }
      walk(node);
      return rows;
    }

    function getItemName(id, alt) {
      return dd?.itemsById?.get(id) || alt || `Item ${id}`;
    }

    function getSpellName(id, alt) {
      return dd?.spellsById?.get(id) || alt || `Spell ${id}`;
    }

    function parseRowStats(str) {
      const prMatch = str.match(/"tabular-nums","children":"([0-9.]+)%"\}/);
      const wrMatch = str.match(/tabular-nums text-[^"]*","children":"([0-9.]+)%"\}/);
      let games = null;
      const gMatch1 = str.match(/"children":"([0-9,]+)\s+games"\}/i);
      const gMatch2 = str.match(/"children":\["([0-9,]+)",(?:"\s*",)?\s*"games"\]/i);
      if (gMatch1) games = parseInt(gMatch1[1].replace(/,/g, ""), 10);
      else if (gMatch2) games = parseInt(gMatch2[1].replace(/,/g, ""), 10);

      return {
        pick_rate: prMatch ? round3(parseFloat(prMatch[1]) / 100) : null,
        win_rate: wrMatch ? round3(parseFloat(wrMatch[1]) / 100) : null,
        play: games,
      };
    }

    function parseRow(rowNode) {
      const str = JSON.stringify(rowNode);
      const itemIds = [];
      const itemNames = [];
      const itemRegex = /"metaType":"item","metaId":(\d+)[^}]*?(?:"alt":"([^"]+)")?/g;
      let m;
      while ((m = itemRegex.exec(str)) !== null) {
        const id = parseInt(m[1], 10);
        itemIds.push(id);
        itemNames.push(getItemName(id, m[2]));
      }

      return {
        ids: itemIds,
        names: itemNames,
        ...parseRowStats(str),
      };
    }

    const result = {
      runes: [],
      summoner_spells: [],
      skill_order: null,
      starter_items: [],
      support_items: [],
      boots: [],
      core_items: [],
      fourth_items: [],
      fifth_items: [],
      sixth_items: [],
    };

    // 1. Runes from {"data":{"rune_pages":[...
    const runeMatch = fullStream.match(/\{"data":\{"rune_pages":\[/);
    if (runeMatch) {
      let braceCount = 0;
      let started = false;
      let endIdx = -1;
      for (let i = runeMatch.index; i < fullStream.length; i++) {
        if (fullStream[i] === "{") {
          braceCount++;
          started = true;
        } else if (fullStream[i] === "}") {
          braceCount--;
          if (braceCount === 0 && started) {
            endIdx = i;
            break;
          }
        }
      }
      if (endIdx !== -1) {
        try {
          const runeData = JSON.parse(fullStream.slice(runeMatch.index, endIdx + 1));
          const pages = runeData.data?.rune_pages || [];
          for (const page of pages.slice(0, 2)) {
            const b = page.builds?.[0];
            if (!b) continue;

            const primaryRunes = [];
            for (const row of b.main_runes || []) {
              const active = row.find((r) => r.isActive);
              if (active) primaryRunes.push({ id: active.id, name: active.name });
            }

            const secondaryRunes = [];
            for (const row of b.sub_runes || []) {
              const active = row.find((r) => r.isActive);
              if (active) secondaryRunes.push({ id: active.id, name: active.name });
            }

            const shards = [];
            for (const row of b.shards || []) {
              const active = row.find((r) => r.isActive);
              if (active) shards.push({ id: active.id, name: active.name });
            }

            result.runes.push({
              id: page.id,
              play: page.play,
              pick_rate: page.pick_rate != null ? round4(page.pick_rate) : null,
              win_rate: (page.win_rate ?? b.win_rate) != null
                ? round4(page.win_rate ?? b.win_rate)
                : (page.win != null && page.play ? round4(page.win / page.play) : null),
              primary_style: {
                id: b.primary_perk_style?.id,
                name: b.primary_perk_style?.name,
              },
              secondary_style: {
                id: b.perk_sub_style?.id,
                name: b.perk_sub_style?.name,
              },
              primary_runes: primaryRunes,
              secondary_runes: secondaryRunes,
              shards: shards,
            });
          }
        } catch {}
      }
    }

    // 2. Summoner Spells from spell chunks / table
    for (const [id, raw] of chunkMap.entries()) {
      if (raw.includes("spells_table_0") || raw.includes("spells_table_1")) {
        const resolved = resolveNode(getParsedChunk(id));
        const str = JSON.stringify(resolved);
        const spellMatches = [
          ...str.matchAll(
            /"metaType":"spell"[^}]*?"metaId":(\d+)[^}]*?(?:"alt":"([^"]+)")?|"metaId":(\d+)[^}]*?"metaType":"spell"[^}]*?(?:"alt":"([^"]+)")?/g
          ),
        ];
        const spellIds = [];
        const spellNames = [];
        for (const sm of spellMatches) {
          const sId = sm[1] || sm[3];
          const sName = sm[2] || sm[4];
          if (sId) {
            const numId = parseInt(sId, 10);
            spellIds.push(numId);
            spellNames.push(getSpellName(numId, sName));
          }
        }
        if (spellIds.length >= 2) {
          result.summoner_spells.push({
            ids: spellIds.slice(0, 2),
            names: spellNames.slice(0, 2),
            ...parseRowStats(str),
          });
        }
      }
    }

    // 3. Starter items, Boots, Core builds, 4th, 5th, 6th items
    const prefixes = [
      { prefix: "starter_items_", field: "starter_items", max: 2 },
      { prefix: "support_items_", field: "support_items", max: 2 },
      { prefix: "boots_", field: "boots", max: 2 },
      { prefix: "core_items_", field: "core_items", max: 5 },
      { prefix: "depth_4_item_", field: "fourth_items", max: 5 },
      { prefix: "depth_5_item_", field: "fifth_items", max: 5 },
      { prefix: "depth_6_item_", field: "sixth_items", max: 5 },
    ];

    for (const [id, raw] of chunkMap.entries()) {
      if (
        raw.includes("starter_items_") ||
        raw.includes("support_items_") ||
        raw.includes("boots_") ||
        raw.includes("core_items_") ||
        raw.includes("depth_")
      ) {
        const resolved = resolveNode(getParsedChunk(id));
        for (const { prefix, field, max } of prefixes) {
          const rows = findRows(resolved, prefix);
          for (const r of rows) {
            if (result[field].length < max) {
              const parsed = parseRow(r.content);
              if (parsed.ids.length > 0) {
                if (
                  field === "fourth_items" ||
                  field === "fifth_items" ||
                  field === "sixth_items" ||
                  field === "boots"
                ) {
                  result[field].push({
                    id: parsed.ids[0],
                    name: parsed.names[0],
                    pick_rate: parsed.pick_rate,
                    win_rate: parsed.win_rate,
                    play: parsed.play,
                  });
                } else {
                  result[field].push(parsed);
                }
              }
            }
          }
        }
      }
    }

    // 4. Skill Order
    for (const [id, raw] of chunkMap.entries()) {
      if (raw.includes("SkillOrder Table")) {
        const resolved = resolveNode(getParsedChunk(id));
        const str = JSON.stringify(resolved);
        const prioMatches = [...str.matchAll(/"extraData":"([QWER])"/g)].map((m) => m[1]);
        const prio = [];
        for (const p of prioMatches) {
          if (!prio.includes(p)) prio.push(p);
        }

        result.skill_order = {
          priority: prio.slice(0, 3),
          order: null, // enriched via MCP
          ...parseRowStats(str),
        };
      }
    }

    const hasData =
      result.runes.length > 0 ||
      result.starter_items.length > 0 ||
      result.support_items.length > 0 ||
      result.core_items.length > 0 ||
      result.summoner_spells.length > 0;

    return hasData ? result : null;
  } catch (err) {
    return null;
  }
}

/**
 * Fallback build extractor from MCP lol_get_champion_analysis payload
 */
export function extractMcpBuildFallback(d, dd) {
  if (!d) return null;

  const result = {
    runes: [],
    summoner_spells: [],
    skill_order: null,
    starter_items: [],
    support_items: [],
    boots: [],
    core_items: [],
    fourth_items: [],
    fifth_items: [],
    sixth_items: [],
  };

  if (d.runes?.primary_rune_ids?.length) {
    const r = d.runes;
    result.runes.push({
      id: r.id,
      play: r.play | 0,
      pick_rate: r.pick_rate != null ? round3(r.pick_rate) : null,
      win_rate: r.win != null && r.play ? round3(r.win / r.play) : null,
      primary_style: { id: r.primary_page_id, name: r.primary_page_name },
      secondary_style: { id: r.secondary_page_id, name: r.secondary_page_name },
      primary_runes: (r.primary_rune_ids || []).map((id, i) => ({
        id,
        name: r.primary_rune_names?.[i] || String(id),
      })),
      secondary_runes: (r.secondary_rune_ids || []).map((id, i) => ({
        id,
        name: r.secondary_rune_names?.[i] || String(id),
      })),
      shards: (r.stat_mod_ids || []).map((id, i) => ({
        id,
        name: String(r.stat_mod_names?.[i] || id),
      })),
    });
  }

  if (d.summoner_spells?.ids?.length) {
    const sp = d.summoner_spells;
    result.summoner_spells.push({
      ids: sp.ids,
      names: sp.ids.map((id) => dd.spellsById?.get(id) || String(id)),
      pick_rate: sp.pick_rate != null ? round3(sp.pick_rate) : null,
      win_rate: sp.win != null && sp.play ? round3(sp.win / sp.play) : null,
      play: sp.play | 0,
    });
  }

  if (d.skill_masteries?.ids?.length || d.skills?.order?.length) {
    result.skill_order = {
      priority: d.skill_masteries?.ids || [],
      order: d.skills?.order || null,
      pick_rate: d.skills?.pick_rate != null ? round3(d.skills.pick_rate) : null,
      win_rate: d.skills?.win != null && d.skills?.play ? round3(d.skills.win / d.skills.play) : null,
      play: d.skills?.play | 0,
    };
  }

  if (d.starter_items?.ids?.length) {
    const si = d.starter_items;
    result.starter_items.push({
      ids: si.ids,
      names: si.ids.map((id) => dd.itemsById?.get(id) || String(id)),
      pick_rate: si.pick_rate != null ? round3(si.pick_rate) : null,
      win_rate: si.win != null && si.play ? round3(si.win / si.play) : null,
      play: si.play | 0,
    });
  }

  if (d.boots?.ids?.length) {
    const b = d.boots;
    const bId = b.ids[0];
    result.boots.push({
      id: bId,
      name: dd.itemsById?.get(bId) || b.ids_names?.[0] || `Item ${bId}`,
      pick_rate: b.pick_rate != null ? round3(b.pick_rate) : null,
      win_rate: b.win != null && b.play ? round3(b.win / b.play) : null,
      play: b.play | 0,
    });
  }

  if (d.core_items?.ids?.length) {
    const ci = d.core_items;
    result.core_items.push({
      ids: ci.ids,
      names: ci.ids.map((id) => dd.itemsById?.get(id) || String(id)),
      pick_rate: ci.pick_rate != null ? round3(ci.pick_rate) : null,
      win_rate: ci.win != null && ci.play ? round3(ci.win / ci.play) : null,
      play: ci.play | 0,
    });
  }

  for (const depthField of ["fourth_items", "fifth_items", "sixth_items"]) {
    for (const item of d[depthField] || []) {
      if (item?.ids?.length) {
        const id = item.ids[0];
        result[depthField].push({
          id,
          name: dd.itemsById?.get(id) || item.ids_names?.[0] || `Item ${id}`,
          pick_rate: item.pick_rate != null ? round3(item.pick_rate) : null,
          win_rate: item.win != null && item.play ? round3(item.win / item.play) : null,
          play: item.play | 0,
        });
      }
    }
  }

  const SUPPORT_UPGRADE_IDS = new Set([3869, 3870, 3871, 3876, 3877]);
  for (const item of d.last_items || []) {
    if (item?.ids?.length && SUPPORT_UPGRADE_IDS.has(item.ids[0])) {
      if (result.support_items.length < 2) {
        result.support_items.push({
          ids: item.ids,
          names: item.ids.map((id) => dd?.itemsById?.get(id) || item.ids_names?.[0] || String(id)),
          pick_rate: item.pick_rate != null ? round3(item.pick_rate) : null,
          win_rate: item.win != null && item.play ? round3(item.win / item.play) : null,
          play: item.play | 0,
        });
      }
    }
  }

  const hasData =
    result.runes.length > 0 ||
    result.starter_items.length > 0 ||
    result.support_items.length > 0 ||
    result.core_items.length > 0 ||
    result.summoner_spells.length > 0;

  return hasData ? result : null;
}

/**
 * Mathematically combines two champion datasets into a single weighted dataset.
 */
export function combineChampionDatasets(dataA: any[], dataB: any[]) {
  const mapB = new Map((dataB || []).map((c: any) => [c.champion_id, c]));
  const combined: any[] = [];

  for (const cA of dataA || []) {
    const cB = mapB.get(cA.champion_id);
    if (!cB) {
      combined.push(JSON.parse(JSON.stringify(cA)));
      continue;
    }

    const rec: any = {
      champion_id: cA.champion_id,
      name: cA.name,
      image: cA.image,
      damage: cA.damage || cB.damage,
      frontline: cA.frontline || cB.frontline,
      roles: [...new Set([...(cA.roles || []), ...(cB.roles || [])])],
      stats: {},
    };

    const allPositions = [
      ...new Set([
        ...Object.keys(cA.stats || {}),
        ...Object.keys(cB.stats || {}),
      ]),
    ];

    for (const pos of allPositions) {
      const sA = cA.stats?.[pos];
      const sB = cB.stats?.[pos];

      if (!sA) {
        rec.stats[pos] = JSON.parse(JSON.stringify(sB));
        continue;
      }
      if (!sB) {
        rec.stats[pos] = JSON.parse(JSON.stringify(sA));
        continue;
      }

      const games = (sA.games || 0) + (sB.games || 0);
      const wrA = sA.global_winrate ?? 0.5;
      const wrB = sB.global_winrate ?? 0.5;
      const global_winrate =
        games > 0 ? round4((wrA * sA.games + wrB * sB.games) / games) : wrA;

      // Combine matchups
      const matchups = {};
      const allOpponents = [
        ...new Set([
          ...Object.keys(sA.matchups || {}),
          ...Object.keys(sB.matchups || {}),
        ]),
      ];
      for (const oppId of allOpponents) {
        const mA = sA.matchups?.[oppId];
        const mB = sB.matchups?.[oppId];
        if (!mA) matchups[oppId] = mB;
        else if (!mB) matchups[oppId] = mA;
        else {
          const mGames = (mA.games || 0) + (mB.games || 0);
          const mWr =
            mGames > 0
              ? round4((mA.winrate * mA.games + mB.winrate * mB.games) / mGames)
              : mA.winrate;
          matchups[oppId] = { winrate: mWr, games: mGames };
        }
      }

      // Combine synergies
      const synergies = {};
      const allAllies = [
        ...new Set([
          ...Object.keys(sA.synergies || {}),
          ...Object.keys(sB.synergies || {}),
        ]),
      ];
      for (const allyId of allAllies) {
        const synA = sA.synergies?.[allyId];
        const synB = sB.synergies?.[allyId];
        if (!synA) synergies[allyId] = synB;
        else if (!synB) synergies[allyId] = synA;
        else {
          const sGames = (synA.games || 0) + (synB.games || 0);
          const sWr =
            sGames > 0
              ? round4((synA.winrate * synA.games + synB.winrate * synB.games) / sGames)
              : synA.winrate;
          synergies[allyId] = { winrate: sWr, games: sGames };
        }
      }

      const build = sB.build || sA.build || null;

      rec.stats[pos] = {
        global_winrate,
        games,
        matchups,
        synergies,
        ...(build ? { build } : {}),
      };
    }

    rec.roles.sort(
      (a, b) => (rec.stats[b]?.games || 0) - (rec.stats[a]?.games || 0)
    );
    combined.push(rec);
  }

  return combined;
}

/**
 * Crawls OP.GG champion data directly for an OP.GG recognized tier string.
 */
export async function crawlBaseTier(opggTier = "emerald_plus", options: Record<string, any> = {}) {
  const {
    concurrency = 6,
    delayMs = 50,
    onProgress = () => {},
    ddragonData = null,
    tierLabel = opggTier,
  } = options;

  const dd = ddragonData || (await loadDataDragon());
  const client = new McpClient();
  await client.initialize();

  const champs = new Map();
  const work = [];

  // 1) Per-position roster via lol_list_lane_meta_champions
  for (const pos of ALL_POSITIONS) {
    const fields = ["champion", "win_rate", "play", "role_rate", "tier"].map(
      (f) => `data.positions.${pos}[].${f}`
    );
    const meta = await client.callTool("lol_list_lane_meta_champions", {
      position: pos,
      desired_output_fields: fields,
    });
    const list = meta?.data?.positions?.[pos] || [];
    for (const row of list) {
      const id = typeof row.champion === "number" ? row.champion : dd.resolve.get(row.champion);
      const meta2 = dd.byId.get(id);
      if (!id || !meta2) continue;

      if (!champs.has(id)) {
        champs.set(id, {
          champion_id: id,
          name: meta2.name,
          image: meta2.key,
          damage: "physical",
          frontline: meta2.tags.includes("Tank"),
          roles: [],
          stats: {},
        });
      }
      const rec = champs.get(id);
      if (!rec.roles.includes(pos)) rec.roles.push(pos);
      rec.stats[pos] = {
        global_winrate: round3(row.win_rate),
        games: row.play | 0,
        matchups: {},
        synergies: {},
      };
      work.push({ id, role: pos, key: meta2.key, name: meta2.name });
    }
    await sleep(delayMs);
  }

  let completed = 0;
  const total = work.length;
  onProgress({ done: 0, total, tier: tierLabel, status: "fetching_analysis" });

  const analysisFields = [
    "data.damage_type",
    "data.summary.average_stats.play",
    "data.summary.average_stats.win_rate",
    "data.strong_counters[].champion_id", "data.strong_counters[].win_rate", "data.strong_counters[].play",
    "data.weak_counters[].champion_id", "data.weak_counters[].win_rate", "data.weak_counters[].play",
    "data.summary.positions[].name",
    "data.summary.positions[].stats.play",
    "data.summary.positions[].stats.win_rate",
    "data.summary.positions[].stats.role_rate",
    "data.summary.positions[].counters[].champion_id", "data.summary.positions[].counters[].win", "data.summary.positions[].counters[].play",
    "data.runes.{id,pick_rate,play,primary_page_id,primary_page_name,primary_rune_ids[],primary_rune_names[],secondary_page_id,secondary_page_name,secondary_rune_ids[],secondary_rune_names[],stat_mod_ids[],stat_mod_names[],win}",
    "data.summoner_spells.{ids[],ids_names[],pick_rate,play,win}",
    "data.skills.{order[],pick_rate,play,win}",
    "data.skill_masteries.{ids[],pick_rate,play,win}",
    "data.starter_items.{ids[],ids_names[],pick_rate,play,win}",
    "data.boots.{ids[],ids_names[],pick_rate,play,win}",
    "data.core_items.{ids[],ids_names[],pick_rate,play,win}",
    "data.fourth_items[].{ids[],ids_names[],pick_rate,play,win}",
    "data.fifth_items[].{ids[],ids_names[],pick_rate,play,win}",
    "data.sixth_items[].{ids[],ids_names[],pick_rate,play,win}",
  ];

  // 2) Per (champion, role): Bounded concurrent crawl of analysis, HTML counters & synergies
  await asyncPool(concurrency, work, async ({ id, role, key, name }) => {
    const rec = champs.get(id);
    if (!rec) return;

    try {
      // Primary fetch at selected OP.GG tier
      let an = await client.callTool("lol_get_champion_analysis", {
        game_mode: "ranked",
        champion: championArg(key),
        position: role,
        tier: opggTier,
        desired_output_fields: analysisFields,
      });

      // Sample-size gate: fallback to emerald_plus if too thin
      const sampleGames = an?.data?.summary?.average_stats?.play || 0;
      if (sampleGames < MIN_TIER_SAMPLE_GAMES && opggTier !== "emerald_plus" && opggTier !== "all") {
        try {
          const fallback = await client.callTool("lol_get_champion_analysis", {
            game_mode: "ranked",
            champion: championArg(key),
            position: role,
            tier: "emerald_plus",
            desired_output_fields: analysisFields,
          });
          if (fallback?.data) {
            an = fallback;
          }
        } catch {}
      }

      const d = an?.data || {};
      if (d.damage_type) rec.damage = mapDamage(d.damage_type);
      const rs = rec.stats[role];

      // Update games and winrate specifically for this role & tier!
      const posInfo = d.summary?.positions?.find(
        (p) => p.name?.toLowerCase() === role
      );
      if (posInfo?.stats?.play != null) {
        rs.games = posInfo.stats.play | 0;
      } else if (d.summary?.average_stats?.play != null) {
        rs.games = d.summary.average_stats.play | 0;
      }

      if (posInfo?.stats?.win_rate != null) {
        rs.global_winrate = round3(posInfo.stats.win_rate);
      } else if (d.summary?.average_stats?.win_rate != null) {
        rs.global_winrate = round3(d.summary.average_stats.win_rate);
      }

      if (posInfo?.stats?.role_rate != null) {
        rs.role_rate = round3(posInfo.stats.role_rate);
      }

      // Fetch full OP.GG counter matchup table directly (30-60 matchups)
      try {
        const htmlMatchups = await fetchOpggHtmlCounters(key, role, opggTier, dd);
        for (const [oppIdStr, matchData] of Object.entries(htmlMatchups)) {
          rs.matchups[Number(oppIdStr)] = matchData;
        }
      } catch {}

      // Gap-fill strong counters from MCP
      for (const sc of d.strong_counters || []) {
        if (sc?.champion_id != null && rs.matchups[sc.champion_id] == null) {
          rs.matchups[sc.champion_id] = { winrate: round3(sc.win_rate), games: sc.play | 0 };
        }
      }

      // Gap-fill weak counters from MCP (inverted)
      for (const wc of d.weak_counters || []) {
        if (wc?.champion_id != null && rs.matchups[wc.champion_id] == null) {
          rs.matchups[wc.champion_id] = { winrate: round3(1 - wc.win_rate), games: wc.play | 0 };
        }
      }

      // Gap-fill summary counters for matching role
      if (posInfo?.counters) {
        for (const c of posInfo.counters) {
          if (c?.champion_id != null && c.play && rs.matchups[c.champion_id] == null) {
            rs.matchups[c.champion_id] = { winrate: round3((c.win | 0) / c.play), games: c.play | 0 };
          }
        }
      }

      // Dedicated synergies tool for all 5 lanes
      for (const sp of SYNERGY_POSITIONS) {
        if (sp === role) continue;
        try {
          const syn = await client.callTool("lol_get_champion_synergies", {
            champion: championArg(key),
            my_position: role,
            synergy_position: sp,
            desired_output_fields: [
              "data.synergies[].synergy_champion_id",
              "data.synergies[].win_rate",
              "data.synergies[].play",
            ],
          });
          for (const s of syn?.data?.synergies || []) {
            if (s?.synergy_champion_id != null) {
              rs.synergies[s.synergy_champion_id] = { winrate: round4(s.win_rate), games: s.play | 0 };
            }
          }
        } catch {}
        await sleep(delayMs);
      }

      // Fetch rich OP.GG HTML synergy table (with exact 2-decimal winrates)
      try {
        const htmlSynergies = await fetchOpggHtmlSynergies(key, role, opggTier, dd);
        for (const [allyIdStr, synData] of Object.entries(htmlSynergies)) {
          rs.synergies[Number(allyIdStr)] = synData;
        }
      } catch {}

      // Fetch rich OP.GG build data (runes, spells, skills, items)
      try {
        let buildData = await fetchOpggBuildData(key, role, opggTier, dd);

        // Fallback / enrich with MCP analysis data
        if (!buildData) {
          buildData = extractMcpBuildFallback(d, dd);
        } else {
          // Merge full 1-15 level order from MCP if available
          if (d.skills?.order && Array.isArray(d.skills.order)) {
            if (!buildData.skill_order) {
              buildData.skill_order = {};
            }
            buildData.skill_order.order = d.skills.order;
            if (buildData.skill_order.pick_rate == null && d.skills.pick_rate != null) {
              buildData.skill_order.pick_rate = round3(d.skills.pick_rate);
            }
            if (buildData.skill_order.play == null && d.skills.play != null) {
              buildData.skill_order.play = d.skills.play | 0;
            }
            if (buildData.skill_order.win_rate == null && d.skills.win != null && d.skills.play) {
              buildData.skill_order.win_rate = round3(d.skills.win / d.skills.play);
            }
          }
        }

        if (buildData) {
          // Ensure depth items (4th, 5th, 6th) and boots have pick_rate populated from game counts when omitted by OP.GG web tables
          if (rs.games > 0) {
            for (const slot of ["fourth_items", "fifth_items", "sixth_items", "boots"]) {
              for (const item of buildData[slot] || []) {
                if (item.pick_rate == null && item.play != null && item.play > 0) {
                  item.pick_rate = round4(item.play / rs.games);
                }
              }
            }
          }
          rs.build = buildData;
        }
      } catch (e) {
        console.warn(`[crawler] Failed build fetch for ${key} (${role}): ${e.message}`);
      }
    } catch (err) {
      console.warn(`[crawler] Failed ${key} (${role}): ${err.message}`);
    }

    completed++;
    onProgress({ done: completed, total, tier: tierLabel, champion: name });
  });

  // 3) Bidirectional matchup cross-linking / symmetrization across all champions in the same lane
  for (const pos of ALL_POSITIONS) {
    const roleChamps = [...champs.values()].filter((c) => c.stats[pos]);
    for (const cA of roleChamps) {
      const matchupsA = cA.stats[pos].matchups as Record<string, any>;
      for (const [bIdStr, dataA] of Object.entries(matchupsA)) {
        const bId = Number(bIdStr);
        const cB = champs.get(bId);
        if (cB && cB.stats[pos]) {
          const matchupsB = cB.stats[pos].matchups as Record<string, any>;
          if (matchupsB[cA.champion_id] == null) {
            matchupsB[cA.champion_id] = {
              winrate: round3(1 - dataA.winrate),
              games: dataA.games,
            };
          }
        }
      }
    }
  }

  // 4) Normalize and order roles by game count
  const champions = [...champs.values()].filter((c) => Object.keys(c.stats).length > 0);
  for (const c of champions) {
    c.roles.sort((a, b) => (c.stats[b]?.games || 0) - (c.stats[a]?.games || 0));
  }

  return { patch: dd.version, tier: tierLabel, champions };
}

/**
 * Crawls OP.GG champion data for a tier, synthesizing Plus tiers where appropriate.
 */
export async function crawlTier(tier = "emerald_plus", options: Record<string, any> = {}) {
  const dataDir = options.dataDir;
  const dd = options.ddragonData || (await loadDataDragon());
  const opts = { ...options, ddragonData: dd };

  if (tier === "iron_plus") {
    const res = await crawlBaseTier("all", { ...opts, tierLabel: "iron_plus" });
    return { ...res, tier: "iron_plus" };
  }

  if (
    tier === "gold_plus" ||
    tier === "platinum_plus" ||
    tier === "emerald_plus" ||
    tier === "diamond_plus"
  ) {
    const res = await crawlBaseTier(tier, { ...opts, tierLabel: tier });
    return { ...res, tier };
  }

  if (tier === "silver_plus") {
    let goldPlusData = null;
    const goldPath = dataDir ? path.join(dataDir, "stats-gold_plus.json") : null;
    if (goldPath) {
      try {
        const raw = await fs.readFile(goldPath, "utf8");
        goldPlusData = JSON.parse(raw);
      } catch {}
    }
    if (!goldPlusData) {
      console.log("[crawler] silver_plus requires gold_plus; crawling gold_plus first...");
      const gRes = await crawlBaseTier("gold_plus", { ...opts, tierLabel: "gold_plus (prerequisite)" });
      if (dataDir) await saveDataset(dataDir, gRes);
      goldPlusData = gRes.champions;
    }

    const sRes = await crawlBaseTier("silver", { ...opts, tierLabel: "silver_plus (silver)" });
    const combined = combineChampionDatasets(sRes.champions, goldPlusData);
    return { patch: sRes.patch, tier: "silver_plus", champions: combined };
  }

  if (tier === "bronze_plus") {
    let silverPlusData = null;
    const silverPath = dataDir ? path.join(dataDir, "stats-silver_plus.json") : null;
    if (silverPath) {
      try {
        const raw = await fs.readFile(silverPath, "utf8");
        silverPlusData = JSON.parse(raw);
      } catch {}
    }
    if (!silverPlusData) {
      console.log("[crawler] bronze_plus requires silver_plus; crawling silver_plus first...");
      const sRes = await crawlTier("silver_plus", opts);
      if (dataDir) await saveDataset(dataDir, sRes);
      silverPlusData = sRes.champions;
    }

    const bRes = await crawlBaseTier("bronze", { ...opts, tierLabel: "bronze_plus (bronze)" });
    const combined = combineChampionDatasets(bRes.champions, silverPlusData);
    return { patch: bRes.patch, tier: "bronze_plus", champions: combined };
  }

  // Fallback for direct or legacy tier names (e.g. 'iron', 'gold', etc.)
  return crawlBaseTier(tier, opts);
}

/**
 * Saves crawled data to disk and updates meta.json.
 */
export async function saveDataset(dataDir, result) {
  const { patch, tier, champions } = result;
  await fs.mkdir(dataDir, { recursive: true });

  const targetPath = path.join(dataDir, `stats-${tier}.json`);
  await fs.writeFile(targetPath, JSON.stringify(champions, null, 2), "utf8");

  // Also maintain default 'stats.json' pointing to emerald_plus as baseline fallback
  if (tier === "emerald_plus") {
    await fs.writeFile(path.join(dataDir, "stats.json"), JSON.stringify(champions, null, 2), "utf8");
  }

  // Update meta.json
  const metaPath = path.join(dataDir, "meta.json");
  let meta = { patch, last_updated: Math.floor(Date.now() / 1000), tiers: {} };
  try {
    const raw = await fs.readFile(metaPath, "utf8");
    meta = JSON.parse(raw);
  } catch {}

  let totalMatchups = 0;
  let totalSynergies = 0;
  let totalBuilds = 0;
  for (const c of champions) {
    for (const s of Object.values<any>(c.stats || {})) {
      totalMatchups += Object.keys(s.matchups || {}).length;
      totalSynergies += Object.keys(s.synergies || {}).length;
      if (s.build) totalBuilds++;
    }
  }

  meta.patch = patch;
  meta.last_updated = Math.floor(Date.now() / 1000);
  if (!meta.tiers) meta.tiers = {};
  meta.tiers[tier] = {
    champions: champions.length,
    matchups: totalMatchups,
    synergies: totalSynergies,
    builds: totalBuilds,
    updated_at: Math.floor(Date.now() / 1000),
  };

  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), "utf8");
  return { path: targetPath, count: champions.length };
}

/**
 * Known Set 19 champions map with their costs, clean names, and official tile URLs.
 */
export const TFT_SET19_CHAMPIONS: Record<string, { name: string; cost: number; imageUrl: string }> = {
  "DA_Elise19": { name: "Elise", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/elise.jpg" },
  "DA_Gnar19": { name: "Gnar", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/gnar.jpg" },
  "DA_Katarina19": { name: "Katarina", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/katarina.jpg" },
  "DA_Kayn19": { name: "Kayn", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/kayn.jpg" },
  "DA_Kennen19": { name: "Kennen", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/kennen.jpg" },
  "DA_Kobuko19": { name: "Kobuko", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/kobuko.jpg" },
  "DA_Lillia19": { name: "Lillia", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/lillia.jpg" },
  "DA_Neeko19": { name: "Neeko", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/neeko.jpg" },
  "DA_Olaf19": { name: "Olaf", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/olaf.jpg" },
  "DA_Sett19": { name: "Sett", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/sett.jpg" },
  "DA_Taric19": { name: "Taric", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/taric.jpg" },
  "DA_Varus19": { name: "Varus", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/varus.jpg" },
  "DA_Yunara19": { name: "Yunara", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/yunara.jpg" },
  "DA_Ziggs19": { name: "Ziggs", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ziggs.jpg" },
  "DA_Zoe19": { name: "Zoe", cost: 1, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/zoe.jpg" },
  "DA_Annie19": { name: "Annie", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/annie.jpg" },
  "DA_Ashe19": { name: "Ashe", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ashe.jpg" },
  "DA_Camille19": { name: "Camille", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/camille.jpg" },
  "DA_Ezreal19": { name: "Ezreal", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ezreal.jpg" },
  "DA_Gragas19": { name: "Gragas", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/gragas.jpg" },
  "DA_Illaoi19": { name: "Illaoi", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/illaoi.jpg" },
  "DA_Jax19": { name: "Jax", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/jax.jpg" },
  "DA_Karthus19": { name: "Karthus", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/karthus.jpg" },
  "DA_Lucian19": { name: "Lucian", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/lucian.jpg" },
  "DA_Lulu19": { name: "Lulu", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/lulu.jpg" },
  "DA_Lux19": { name: "Lux", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/lux.jpg" },
  "DA_Nasus19": { name: "Nasus", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/nasus.jpg" },
  "DA_Qiyana19": { name: "Qiyana", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/qiyana.jpg" },
  "DA_RenataGlasc19": { name: "Renata Glasc", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/renata-glasc.jpg" },
  "DA_Renekton19": { name: "Renekton", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/renekton.jpg" },
  "DA_Samira19": { name: "Samira", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/samira.jpg" },
  "DA_Seraphine19_Indie": { name: "Seraphine", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/seraphine.jpg" },
  "DA_Tristana19": { name: "Tristana", cost: 2, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/tristana.jpg" },
  "DA_Amumu19": { name: "Amumu", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/amumu.jpg" },
  "DA_Bard19": { name: "Bard", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/bard.jpg" },
  "DA_Braum19": { name: "Braum", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/braum.jpg" },
  "DA_Briar19": { name: "Briar", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/briar.jpg" },
  "DA_Draven19": { name: "Draven", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/draven.jpg" },
  "DA_Ekko19": { name: "Ekko", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ekko.jpg" },
  "DA_Evelynn19": { name: "Evelynn", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/evelynn.jpg" },
  "DA_Galio19": { name: "Galio", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/galio.jpg" },
  "DA_KSante19": { name: "K'Sante", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ksante.jpg" },
  "DA_Kaisa19": { name: "Kai'Sa", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/kaisa.jpg" },
  "DA_Malzahar19": { name: "Malzahar", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/malzahar.jpg" },
  "DA_Senna19": { name: "Senna", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/senna.jpg" },
  "DA_Swain19": { name: "Swain", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/swain.jpg" },
  "DA_Syndra19": { name: "Syndra", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/syndra.jpg" },
  "DA_Tibbers19": { name: "Tibbers", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/tibbers.jpg" },
  "DA_Viego19": { name: "Viego", cost: 3, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/viego.jpg" },
  "DA_19_Ahri": { name: "Ahri", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ahri.jpg" },
  "DA_Alistar19": { name: "Alistar", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/alistar.jpg" },
  "DA_Alune19": { name: "Alune", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/alune.jpg" },
  "DA_Aurora19": { name: "Aurora", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/aurora.jpg" },
  "DA_Garen19": { name: "Garen", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/garen.jpg" },
  "DA_Graves19": { name: "Graves", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/graves.jpg" },
  "DA_Jhin19": { name: "Jhin", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/jhin.jpg" },
  "DA_Jinx19": { name: "Jinx", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/jinx.jpg" },
  "DA_Kayle19": { name: "Kayle", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/kayle.jpg" },
  "DA_Leona19": { name: "Leona", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/leona.jpg" },
  "DA_Locke19": { name: "Locke", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/locke.jpg" },
  "DA_Mel19": { name: "Mel", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/mel.jpg" },
  "DA_Shyvana19": { name: "Shyvana", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/shyvana.jpg" },
  "DA_Thresh19": { name: "Thresh", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/thresh.jpg" },
  "DA_Vayne19": { name: "Vayne", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/vayne.jpg" },
  "DA_Wukong19": { name: "Wukong", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/wukong.jpg" },
  "DA_Xayah19": { name: "Xayah", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/xayah.jpg" },
  "DA_Yasuo19": { name: "Yasuo", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/yasuo.jpg" },
  "DA_Yone19": { name: "Yone", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/yone.jpg" },
  "DA_Yorick19": { name: "Yorick", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/yorick.jpg" },
  "DA_Yuumi19": { name: "Yuumi", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/yuumi.jpg" },
  "DA_Zac19": { name: "Zac", cost: 4, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/zac.jpg" },
  "DA_AkaliKDA19": { name: "Akali", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/akali-kda.jpg" },
  "DA_Akali_TrueDamage19": { name: "Akali", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/akali-true-damage.jpg" },
  "DA_Aphelios19": { name: "Aphelios", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/aphelios.jpg" },
  "DA_DrMundo19": { name: "Dr. Mundo", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/dr-mundo.jpg" },
  "DA_Gwen19": { name: "Gwen", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/gwen.jpg" },
  "DA_Janna19": { name: "Janna", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/janna.jpg" },
  "DA_LeeSin19": { name: "Lee Sin", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/lee-sin.jpg" },
  "DA_MissFortune19": { name: "Miss Fortune", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/miss-fortune.jpg" },
  "DA_Mordekaiser19": { name: "Mordekaiser", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/mordekaiser.jpg" },
  "DA_Nidalee19": { name: "Nidalee", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/nidalee.jpg" },
  "DA_Nunu19": { name: "Nunu & Willump", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/nunu-willump.jpg" },
  "DA_Pyke19": { name: "Pyke", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/pyke.jpg" },
  "DA_Rell19": { name: "Rell", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/rell.jpg" },
  "DA_Taliyah19": { name: "Taliyah", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/taliyah.jpg" },
  "DA_Teemo19": { name: "Teemo", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/teemo.jpg" },
  "DA_TwistedFate19": { name: "Twisted Fate", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/twisted-fate.jpg" },
  "DA_Vi19": { name: "Vi", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/vi.jpg" },
  "DA_Vladimir19": { name: "Vladimir", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/vladimir.jpg" },
  "DA_Zeri19": { name: "Zeri", cost: 5, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/zeri.jpg" },
  "DA_BaronNashor19": { name: "Baron Nashor", cost: 7, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/baron-nashor.jpg" },
  "DA_Rakan19": { name: "Rakan", cost: 7, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/rakan.jpg" },
  "DA_Smeech19": { name: "Smeech", cost: 7, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/smeech.jpg" },
  "DA_Sona19": { name: "Sona", cost: 7, imageUrl: "https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/sona.jpg" },
};

function generateStandardLevelingGuide(playStyle: string): any[] {
  if (playStyle.includes("Lvl 6")) {
    return [
      { stage: "Stage 2", level: 4, description: "Play strongest early board to preserve HP. Collect 2-cost copies without rolling." },
      { stage: "Stage 3", level: 6, description: "Level to 6 at Stage 3-2. Roll down to stabilize, then slow roll above 50 gold for 3-star core units." },
      { stage: "Stage 4", level: 7, description: "Once core 2-costs are 3-starred, push to Level 7 to add synergies and frontlines." },
      { stage: "Stage 5", level: 8, description: "Level to 8 to round out traits and cap your final late-game formation." },
    ];
  }
  if (playStyle.includes("Lvl 7")) {
    return [
      { stage: "Stage 2", level: 4, description: "Play generic strong early board. Save gold and maintain economy win or loss streak." },
      { stage: "Stage 3", level: 6, description: "Level to 6 at Stage 3-2. Do not roll; prioritize reaching 50 gold safely." },
      { stage: "Stage 4", level: 7, description: "Level to 7 at Stage 4-1. Roll down to find 2-star carry, then slow roll above 50 gold for 3-star." },
      { stage: "Stage 5", level: 8, description: "Once core 3-star is secured, level to 8 to cap board with high-cost frontlines." },
    ];
  }
  if (playStyle.includes("Lvl 5") || playStyle.includes("Hyper Roll")) {
    return [
      { stage: "Stage 2", level: 4, description: "Do not level or spend gold before Krugs. Maximize early interest income." },
      { stage: "Stage 3", level: 5, description: "Slow roll or roll down at Level 5 before naturally hitting Level 6 to 3-star 1-costs." },
      { stage: "Stage 4", level: 6, description: "Push Level 6 once key 1-costs are 3-starred and add complementary synergies." },
      { stage: "Stage 5", level: 8, description: "Level to 8 to cap out late game board with supporting synergies." },
    ];
  }
  if (playStyle.includes("Fast 9")) {
    return [
      { stage: "Stage 2", level: 4, description: "Play strongest board with win-streak tempo or economy augments to preserve HP for Stage 4." },
      { stage: "Stage 3", level: 6, description: "Level to 6 at Stage 3-2 and 7 at Stage 3-5/4-1 without over-rolling." },
      { stage: "Stage 4", level: 8, description: "Level to 8 at Stage 4-2, stabilize on 2-star 4-costs, and preserve gold to push 9." },
      { stage: "Stage 5", level: 9, description: "Level to 9 on Stage 5-1/5-2 and roll down to cap around 2-star 5-cost legendaries." },
    ];
  }
  return [
    { stage: "Stage 2", level: 4, description: "Slam flexible items on early item holders. Play for win streak or loss streak econ." },
    { stage: "Stage 3", level: 6, description: "Level to 6 at Stage 3-2. Upgrade a couple 2-costs if weak, but stay above 30-40 gold." },
    { stage: "Stage 4", level: 8, description: "Level to 8 at Stage 4-2. Roll down to find 4-cost core carries and frontline tanks." },
    { stage: "Stage 5", level: 9, description: "Stabilize on 2-star 4-costs, then econ up to Level 9 for 5-cost legendary cap." },
  ];
}

const TFT_TANK_ITEM_KEYWORDS = [
  "warmog", "bramble", "dragonclaw", "dragonsclaw", "gargoyle", "sunfire",
  "protectorsvow", "steadfast", "evenshroud", "crownguard", "adaptivehelm",
  "spiritvisage", "redemption", "titansresolve", "bloodthirster", "ionic", "frozenheart",
];

function isTftTankItemKey(itemIdOrName: string): boolean {
  const clean = (itemIdOrName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return TFT_TANK_ITEM_KEYWORDS.some((kw) => clean.includes(kw));
}

/**
 * Crawl full set of TFT meta decks (all comps across OP, S, A, B, C, D tiers)
 * directly from OP.GG's meta trends React Server Component stream (v4 + legacy fallback).
 */
async function fetchOpggTftWebDecks(): Promise<any[] | null> {
  const url = "https://op.gg/tft/meta-trends/comps";
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();

    const chunkRegex = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
    let fullStream = "";
    for (const m of html.matchAll(chunkRegex)) {
      try {
        const unescaped = JSON.parse(`"${m[1]}"`);
        fullStream += unescaped;
      } catch {}
    }

    if (!fullStream) return null;

    const lines = fullStream.split("\n");
    const chunkMap = new Map<string, string>();
    let curId: string | null = null;
    let curContent: string[] = [];
    for (const line of lines) {
      const m = line.match(/^([0-9a-f]+):(.*)$/);
      if (m) {
        if (curId !== null) chunkMap.set(curId, curContent.join("\n"));
        curId = m[1];
        curContent = [m[2]];
      } else if (curId !== null) {
        curContent.push(line);
      }
    }
    if (curId !== null) chunkMap.set(curId, curContent.join("\n"));

    const parsedChunks = new Map<string, any>();
    function getChunk(id: string): any {
      if (parsedChunks.has(id)) return parsedChunks.get(id);
      const raw = chunkMap.get(id);
      if (!raw) return null;
      try {
        const val = JSON.parse(raw);
        parsedChunks.set(id, val);
        return val;
      } catch {
        return null;
      }
    }

    // Resolve Next.js RSC references such as "$70:props:children:props:data:items:32" or "$L70"
    function resolveReactRef(val: any, depth = 0): any {
      if (depth > 25 || typeof val !== "string" || !val.startsWith("$")) return val;
      const lazy = val.match(/^\$L([0-9a-f]+)$/);
      if (lazy) return getChunk(lazy[1]);

      const pathMatch = val.match(/^\$([0-9a-f]+):(.*)$/);
      if (!pathMatch) return val;

      let cur = getChunk(pathMatch[1]);
      for (const part of pathMatch[2].split(":")) {
        if (cur == null) return null;
        if (part === "props" && Array.isArray(cur) && cur[0] === "$") {
          cur = cur[3];
        } else {
          cur = cur[part];
        }
      }
      if (typeof cur === "string" && cur.startsWith("$")) {
        return resolveReactRef(cur, depth + 1);
      }
      return cur;
    }

    // 1) Try OP.GG TFT v4 stream payload (normalized payload.tables + payload.value.comps, or inline v4.comps)
    for (const [id, raw] of chunkMap.entries()) {
      if (!raw.includes('"source":"v4"')) continue;
      const parsed = getChunk(id);
      if (!parsed) continue;

      let tablesPayload: any = null;
      let v4Data: any = null;
      function findV4Data(node: any) {
        if (v4Data || !node || typeof node !== "object") return;
        if (node.tables && node.value?.source === "v4" && Array.isArray(node.value?.comps)) {
          tablesPayload = node.tables;
          v4Data = node.value;
          return;
        }
        if (node.source === "v4" && Array.isArray(node.comps)) {
          v4Data = node;
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node) findV4Data(item);
        } else {
          for (const v of Object.values(node)) findV4Data(v);
        }
      }
      findV4Data(parsed);

      if (v4Data && v4Data.comps.length > 0) {
        const tableChamps: any[] = Array.isArray(tablesPayload?.champions) ? tablesPayload.champions : [];
        const tableTraits: any[] = Array.isArray(tablesPayload?.traits) ? tablesPayload.traits : [];
        const tableItems: any[] = Array.isArray(tablesPayload?.items) ? tablesPayload.items : [];

        const resolvedComps = v4Data.comps.map((comp: any) => ({
          ...comp,
          units: (comp.units || []).map((u: any) => {
            const champObj = typeof u.champion === "number" ? tableChamps[u.champion] : null;
            const resolvedTraits = Array.isArray(champObj?.traits)
              ? champObj.traits
                  .map((tr: any) => {
                    const trObj = typeof tr?.trait === "number" ? tableTraits[tr.trait] : null;
                    return trObj?.name || "";
                  })
                  .filter(Boolean)
              : [];
            return {
              ...u,
              key: u.key || champObj?.key || "",
              name: u.name || champObj?.name || "",
              cost: u.cost ?? champObj?.cost,
              imageUrl: u.imageUrl || champObj?.imageUrl || "",
              champTraits: resolvedTraits,
              items: (u.items || [])
                .map((it: any) => {
                  if (typeof it === "number") return tableItems[it] || null;
                  return resolveReactRef(it);
                })
                .filter(Boolean),
            };
          }),
          traits: (comp.traits || []).map((t: any) => {
            const traitObj = typeof t.trait === "number" ? tableTraits[t.trait] : null;
            return {
              ...t,
              key: t.key || traitObj?.key || "",
              name: t.name || traitObj?.name || "",
              imageUrl: t.imageUrl || traitObj?.imageUrl || "",
            };
          }),
        }));
        console.log(`[crawler] Extracted ${resolvedComps.length} TFT v4 meta decks directly from OP.GG web stream.`);
        return resolvedComps;
      }
    }

    // 2) Legacy RSC stream fallback
    const rawList: any[] = [];
    for (const line of lines) {
      if (line.includes('"name":{"') || line.includes('"opTier"')) {
        const m = line.match(/^([0-9a-f]+):(.*)$/);
        const jsonStr = m ? m[2] : line;
        try {
          const parsed = JSON.parse(jsonStr);
          function findDecks(obj: any) {
            if (!obj || typeof obj !== "object") return;
            if (obj.name && (obj.name.en_US || typeof obj.name === "string") && (obj.units || obj.stat)) {
              rawList.push(obj);
              return;
            }
            if (Array.isArray(obj)) {
              obj.forEach(findDecks);
            } else {
              Object.values(obj).forEach(findDecks);
            }
          }
          findDecks(parsed);
        } catch {}
      }
    }

    if (rawList.length > 0) {
      const seen = new Set<string>();
      const unique = rawList.filter((d: any) => {
        const key = d.id || (typeof d.name === "string" ? d.name : d.name?.en_US);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      console.log(`[crawler] Extracted ${unique.length} TFT meta decks directly from OP.GG legacy web stream.`);
      return unique;
    }
    return null;
  } catch (err: any) {
    console.warn(`[crawler] OP.GG web stream fetch failed: ${err.message}`);
    return null;
  }
}

/**
 * Crawl current Set 18 TFT meta decks from OP.GG (web stream or MCP fallback) and save to tft_meta.json.
 */
export async function crawlTftMeta(options: { dataDir: string }) {
  console.log("[crawler] Crawling TFT meta decks from OP.GG...");

  // 1. Try pulling all meta decks from the OP.GG web stream first
  let rawList = await fetchOpggTftWebDecks();

  // 2. Fall back to OP.GG MCP client if web stream returned no decks
  if (!rawList || rawList.length === 0) {
    console.log("[crawler] Falling back to OP.GG MCP client for TFT meta decks...");
    const client = new McpClient();
    await client.initialize();

    const response = await client.callTool("tft_list_meta_decks", {});
    rawList = response?.data || response?.decks || (Array.isArray(response) ? response : []);
  }

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error("OP.GG returned 0 TFT meta decks");
  }

  const decks = rawList.map((d: any, idx: number) => {
    const rawTier = String(d.stats?.tier || d.stat?.opTier || "D").toUpperCase();
    let tier = "D";
    if (rawTier === "OP" || rawTier === "S") {
      tier = "S";
    } else if (rawTier === "A") {
      tier = "A";
    } else if (rawTier === "B") {
      tier = "B";
    } else if (rawTier === "C") {
      tier = "C";
    }

    const badges = Array.isArray(d.badge) ? d.badge : [];
    const diffBadge = badges.find((b: any) => b.key === "difficulty");
    const rerollBadge = badges.find((b: any) => b.key === "reroll");
    const diffVal = d.difficulty ?? diffBadge?.value;

    let difficulty = "Medium";
    if (diffVal === 1 || diffVal === "Easy") difficulty = "Easy";
    else if (diffVal === 3 || diffVal === "Hard") difficulty = "Hard";

    let playStyle = "Standard";
    if (d.isReroll && d.strategyLevel) {
      playStyle = `Slow Roll Lvl ${d.strategyLevel}`;
    } else if (rerollBadge && rerollBadge.value) {
      playStyle = `Slow Roll Lvl ${rerollBadge.value}`;
    } else if ((d.strategyLevel ?? d.level) >= 9) {
      playStyle = "Fast 9";
    } else if ((d.strategyLevel ?? d.level) >= 8 || d.cost >= 70) {
      playStyle = "Fast 8";
    }

    const units = (d.units || []).map((u: any) => {
      const fallback = TFT_SET19_CHAMPIONS[u.key] || {
        name:
          u.name ||
          u.meta?.name ||
          (u.key || "").replace(/^DA_19_|^DA_18_|^DA_|_AD$|_AP$|19$|18$/g, "").replace(/([a-z])([A-Z])/g, "$1 $2"),
        cost: u.cost || u.meta?.cost || 3,
        imageUrl: "",
      };
      const mappedItems = (u.items || [])
        .map((it: any) => {
          if (it && typeof it === "object") {
            const key = it.key || it.id || "";
            return {
              id: key,
              name: it.name || key.replace(/^DA_/, "").replace(/([a-z])([A-Z])/g, "$1 $2"),
              image_url: it.imageUrl || it.image_url || `https://c-tft-api.op.gg/img/set/19/tft-item/${key}.png`,
            };
          }
          if (typeof it === "string" && !it.startsWith("$")) {
            return {
              id: it,
              name: it.replace(/^DA_/, "").replace(/([a-z])([A-Z])/g, "$1 $2"),
              image_url: `https://c-tft-api.op.gg/img/set/19/tft-item/${it}.png`,
            };
          }
          return null;
        })
        .filter(Boolean);

      const hasValidCell =
        u.cell &&
        typeof u.cell.x === "number" &&
        typeof u.cell.y === "number" &&
        u.cell.x >= 1 &&
        u.cell.x <= 7 &&
        u.cell.y >= 1 &&
        u.cell.y <= 4;

      return {
        id: u.key,
        name: u.name || fallback.name,
        cost: u.cost ?? fallback.cost,
        star: u.star || u.tier || u.observedStar || 2,
        items: mappedItems,
        cell: hasValidCell ? { x: u.cell.x, y: u.cell.y } : null,
        is_carry: Boolean(
          u.role === "carry" ||
            u.isCore ||
            (mappedItems.length > 0 && u.role !== "tank")
        ),
        _roleHint: u.role || null,
        _champTraits: Array.isArray(u.champTraits) ? u.champTraits : [],
        image_url:
          u.imageUrl ||
          u.meta?.imageUrl ||
          fallback.imageUrl ||
          `https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/${(u.name || fallback.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.jpg`,
      };
    });

    // Ensure all units have distinct cell coordinates on the 4x7 grid
    const occupiedCells = new Set<string>();
    const frontCols = [4, 3, 5, 2, 6, 1, 7];
    const backCols = [1, 7, 2, 6, 3, 5, 4];

    for (const u of units) {
      if (u.cell) {
        const key = `${u.cell.x},${u.cell.y}`;
        if (!occupiedCells.has(key)) {
          occupiedCells.add(key);
        } else {
          u.cell = null;
        }
      }
    }

    units.forEach((u: any, uIdx: number) => {
      if (!u.cell) {
        const hasTankItem = u.items.some((it: any) => isTftTankItemKey(it.id || it.name));
        const hasTankTrait = (u._champTraits || []).some((t: string) =>
          ["bodyguard", "frontman", "juggernaut"].includes(t.toLowerCase())
        );
        const isTank =
          u._roleHint === "tank" ||
          hasTankItem ||
          hasTankTrait ||
          (!u.is_carry && u.items.length === 0 && uIdx % 2 === 0);
        const rows = isTank ? [4, 3, 2, 1] : [1, 2, 3, 4];
        const cols = isTank ? frontCols : backCols;
        let placed = false;
        for (const y of rows) {
          for (const x of cols) {
            const cand = `${x},${y}`;
            if (!occupiedCells.has(cand)) {
              u.cell = { x, y };
              occupiedCells.add(cand);
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
      }
      delete u._roleHint;
      delete u._champTraits;
    });

    const traits = (d.traits || [])
      .filter((t: any) => t.style > 0)
      .map((t: any) => {
        let tName =
          t.name ||
          t.meta?.name ||
          (t.key || "").replace(/^DA_19_|^DA_18_|^DA_|19$|18$|UniqueTrait$/g, "").replace(/([a-z])([A-Z])/g, "$1 $2");
        let tierStr = "bronze";
        if (t.style === 3) tierStr = "silver";
        else if (t.style === 4) tierStr = "gold";
        else if (t.style >= 5) tierStr = "prismatic";
        return {
          name: tName,
          count: t.count ?? t.numUnits ?? 1,
          tier: tierStr,
          icon_url: t.imageUrl || t.meta?.imageUrl || `https://c-tft-api.op.gg/img/set/19/tft-trait/${tName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.svg`,
        };
      });

    const avgPlacement = d.stats?.avgPlacement ?? d.stat?.deck?.avgPlacement ?? d.stat?.label?.avgPlacement ?? 4.0;
    const rawTop4 = d.stats?.top4Rate ?? d.stat?.deck?.top4Rate ?? 0.5;
    const rawPick = d.stats?.pickRate ?? d.stat?.deck?.pickRate ?? 0.05;

    return {
      id: d.id || `opgg-tft-${idx}`,
      name:
        typeof d.name === "string"
          ? d.name
          : d.name?.en_US || d.name?.en_GB || Object.values(d.name || {})[0] || "Meta Comp",
      tier,
      avg_placement: Math.round(avgPlacement * 100) / 100,
      top4_rate: Math.round(rawTop4 * 100 * 10) / 10,
      pick_rate: Math.round(rawPick * 100 * 100) / 100,
      play_style: playStyle,
      difficulty,
      traits,
      units,
      leveling_guide: generateStandardLevelingGuide(playStyle),
    };
  });

  const targetPath = path.join(options.dataDir, "tft_meta.json");
  await fs.mkdir(options.dataDir, { recursive: true });
  await fs.writeFile(targetPath, JSON.stringify(decks, null, 2), "utf8");
  console.log(`[crawler] Saved ${decks.length} TFT meta decks to ${targetPath}`);

  // Update meta.json
  const metaPath = path.join(options.dataDir, "meta.json");
  try {
    let meta: any = {};
    try {
      meta = JSON.parse(await fs.readFile(metaPath, "utf8"));
    } catch {}
    meta.tft_last_updated = Math.floor(Date.now() / 1000);
    meta.tft_decks_count = decks.length;
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), "utf8");
  } catch {}

  return decks;
}
