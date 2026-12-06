export interface PatchChangeItem {
  id: string;
  type: "buff" | "nerf" | "adjustment" | "app";
  category: "champion" | "item" | "system" | "app";
  title: string;
  target?: string;
  championId?: number;
  championKey?: string;
  role?: "top" | "jungle" | "mid" | "adc" | "support";
  summary: string;
  details: string[];
}

export interface PatchNotesData {
  patchVersion: string;
  releaseDate: string;
  highlightSummary: string;
  changes: PatchChangeItem[];
}

export const LATEST_PATCH_DATA: PatchNotesData = {
  patchVersion: "26.18",
  releaseDate: "September 9, 2026",
  highlightSummary:
    "Caps inducted into the Hall of Legends! Official Patch 26.18 brings targeted buffs for Viego, Master Yi, Ekko, and Kassadin, balance nerfs to meta supports Nautilus and Bard, Seraphine bot-carry nerf, pro-skew adjustments for Cassiopeia, and Rageblade uptime improvements.",
  changes: [
    // Champion Buffs
    {
      id: "buff-viego",
      type: "buff",
      category: "champion",
      title: "Viego",
      target: "Base Stats & Passive - Sovereign's Domination",
      championId: 234,
      championKey: "Viego",
      role: "jungle",
      summary: "Boosting falling win rate and improving scaling viability for both standard and bruiser builds.",
      details: [
        "Base Attack Damage Growth: 3.5 ⇒ 4.0 per level",
        "Passive - Sovereign's Domination: Heal increased to 2% (+ 2.5% per 100 bonus AD) (+ 2% per 100 AP) (+ 5% per 100% bonus AS) (+ 2% per 500 bonus HP) of target's max HP",
      ],
    },
    {
      id: "buff-master-yi",
      type: "buff",
      category: "champion",
      title: "Master Yi",
      target: "Base Stats (Armor Growth) & R - Highlander",
      championId: 11,
      championKey: "MasterYi",
      role: "jungle",
      summary: "Compensating for Rageblade bugfix interaction and improving scaling as a melee carry.",
      details: [
        "Base Armor Growth: 33 + 4.5/Level ⇒ 33 + 5/Level",
        "R - Highlander: Bonus Move Speed: 35 / 45 / 55% ⇒ 40 / 50 / 60%",
      ],
    },
    {
      id: "buff-ekko",
      type: "buff",
      category: "champion",
      title: "Ekko",
      target: "Q - Timewinder",
      championId: 245,
      championKey: "Ekko",
      role: "mid",
      summary: "Strengthening mid-lane lane control and burst return damage without over-buffing Hail of Blades.",
      details: [
        "Q - Timewinder: Mana Cost: 50 / 60 / 70 / 80 / 90 ⇒ 40 / 50 / 60 / 70 / 80",
        "Q - Timewinder: Return Damage Ability Power Ratio: 60% ⇒ 70%",
      ],
    },
    {
      id: "buff-kassadin",
      type: "buff",
      category: "champion",
      title: "Kassadin",
      target: "Q - Null Sphere & R - Riftwalk",
      championId: 38,
      championKey: "Kassadin",
      role: "mid",
      summary: "Making Q punchier with scaling and providing earlier agency through Riftwalk base damage.",
      details: [
        "Q - Null Sphere: Ability Power Ratio: 70% AP ⇒ 80% AP",
        "R - Riftwalk: Base Damage: 70 / 90 / 110 ⇒ 80 / 95 / 110",
      ],
    },
    {
      id: "buff-zaahen",
      type: "buff",
      category: "champion",
      title: "Zaahen",
      target: "Q - The Darkin Glaive",
      championId: 904,
      championKey: "Zaahen",
      role: "top",
      summary: "QoL fix preventing Q from being wasted on resurrection, plus doubling Q2 base damage.",
      details: [
        "Q - Cooldown Behavior: If Q is active, it is now placed on Cooldown immediately upon being put in Resurrection (Passive, GA, Zilean R)",
        "Q2 Damage: 25 / 50 / 75 / 100 / 125 (+20/25/30/35/40% bonus AD) ⇒ 30 / 60 / 90 / 120 / 150 (+20/25/30/35/40% bonus AD)",
      ],
    },

    // Champion Nerfs
    {
      id: "nerf-bard",
      type: "nerf",
      category: "champion",
      title: "Bard",
      target: "Base Stats (Armor)",
      championId: 432,
      championKey: "Bard",
      role: "support",
      summary: "Targeting excessive durability given his high map mobility and long-range ultimate utility.",
      details: [
        "Base Armor: 34 + 5/Level ⇒ 32 + 4.7/Level",
      ],
    },
    {
      id: "nerf-nautilus",
      type: "nerf",
      category: "champion",
      title: "Nautilus",
      target: "Base Stats (AD) & Q - Dredge Line",
      championId: 111,
      championKey: "Nautilus",
      role: "support",
      summary: "Toning down early hook pressure and base damage to open room for support variety.",
      details: [
        "Base Attack Damage: 61 + 3.3/Level ⇒ 58 + 3.3/Level",
        "Q - Dredge Line: Magic Damage: 85 / 130 / 175 / 220 / 265 (+90% AP) ⇒ 85 / 125 / 165 / 205 / 245 (+90% AP)",
      ],
    },
    {
      id: "nerf-seraphine",
      type: "nerf",
      category: "champion",
      title: "Seraphine",
      target: "E - Beat Drop",
      championId: 147,
      championKey: "Seraphine",
      role: "adc",
      summary: "Targeting bot carry power where E is maxed second, leaving support Seraphine (which maxes E last) untouched.",
      details: [
        "E - Beat Drop: Cooldown: 11 / 10.5 / 10 / 9.5 / 9s ⇒ 11s flat at all ranks",
      ],
    },
    {
      id: "nerf-syndra",
      type: "nerf",
      category: "champion",
      title: "Syndra",
      target: "Passive - Transcendent & W - Force of Will",
      championId: 134,
      championKey: "Syndra",
      role: "mid",
      summary: "Tapping down solo-queue burst share and increasing reliance on Lost Chapter mana investment.",
      details: [
        "Passive - Transcendent Splinter: Bonus Mana: 20 - 255 ⇒ 20 - 199",
        "W - Force of Will: Cooldown: 12 / 11 / 10 / 9 / 8s ⇒ 13 / 12 / 11 / 10 / 9s",
      ],
    },
    {
      id: "nerf-zeri",
      type: "nerf",
      category: "champion",
      title: "Zeri",
      target: "W - Ultrashock Laser",
      championId: 221,
      championKey: "Zeri",
      role: "adc",
      summary: "Pulling power out of burst and waveclear following high win rates with Runaan's and Yun Tal buffs.",
      details: [
        "W - Ultrashock Laser: Damage: 30 / 70 / 110 / 150 / 190 (+120% tAD) ⇒ 30 / 70 / 110 / 150 / 190 (+100% tAD)",
        "W - Ultrashock Laser: Wall Damage: 45 / 105 / 165 / 225 / 285 (+180% tAD) ⇒ 45 / 105 / 165 / 225 / 285 (+150% tAD)",
      ],
    },

    // Champion Adjustments
    {
      id: "adj-cassiopeia",
      type: "adjustment",
      category: "champion",
      title: "Cassiopeia",
      target: "Passive, Q, E & R",
      championId: 69,
      championKey: "Cassiopeia",
      role: "mid",
      summary: "Tapping down oppressive early laning in pro play while raising her skill floor and late-game AP scaling.",
      details: [
        "Passive - Serpentine Grace: Move Speed Bonus: 6% - 40% ⇒ 5% - 36% (based on level)",
        "Q - Noxious Blast: Base Damage: 75/110/145/180/215 ⇒ 65/100/135/170/205",
        "Q - Noxious Blast: Ability Power Ratio: 65% ⇒ 75%",
        "E - Twin Fang: Mana Cost: 40 ⇒ 45",
        "E - Twin Fang: Base AP Ratio: 10% ⇒ 20% | Enhanced AP Ratio: 55% ⇒ 45% (Total 65% unchanged)",
        "E - Twin Fang: Damage: 52 - 120 ⇒ 50 - 120",
        "R - Petrifying Gaze: Base Damage: 150 / 250 / 350 ⇒ 125 / 225 / 325",
        "R - Petrifying Gaze: Ability Power Ratio: 50% ⇒ 75%",
      ],
    },

    // Items & System Changes
    {
      id: "buff-rageblade",
      type: "buff",
      category: "item",
      title: "Guinsoo's Rageblade",
      summary: "QoL stack duration buff to help players get it stacked up and keep it stacked during fights.",
      details: [
        "Passive - Seething Strike: Stack Duration: 3s ⇒ 4s",
      ],
    },
    {
      id: "sys-classic",
      type: "adjustment",
      category: "system",
      title: "Classic Mode: Demacian Reunion",
      summary: "Fiora, Galio, Poppy, Shyvana, and Xin Zhao reintroduced to the Classic roster with tailored balance tuning.",
      details: [
        "Classic mode roster expanded with 5 core Demacian champions",
        "First Council vote results implemented with updated map pacing",
      ],
    },
    {
      id: "sys-aram",
      type: "adjustment",
      category: "system",
      title: "ARAM Mayhem: Augment Pool Refinements",
      summary: "Improved augment selection weighting to ensure options fit your champion's archetype.",
      details: [
        "Removed mismatched augments (e.g. AP-only augments on pure AD champions)",
        "Increased appearance rate of role-defining prismatic augments",
      ],
    },
    {
      id: "sys-caps-hol",
      type: "app",
      category: "system",
      title: "Hall of Legends: Caps Induction",
      summary: "Official celebration of Rasmus 'Caps' Winther's historic European legacy in League of Legends.",
      details: [
        "Special Hall of Legends event pass with Caps-curated cosmetics and champion skins",
        "Event runs live globally throughout Patch 26.18",
      ],
    },

    // Rift Companion Updates
    {
      id: "app-update-033",
      type: "app",
      category: "app",
      title: "Rift Companion v0.3.3 - TFT Set 19 Overhaul, Item Workbench & Ban History Swap Fix",
      summary: "Complete update for TFT Set 19 (Patch 19.1b) with all new champions, traits, items, emblems, and 345 augments, a redesigned two-column Item Workbench with consistent Silver/Gold/Prismatic tier styling, anchored Meta Comps tier cards, pick-order-swap-proof ban history tracking, and a compact top-bar update download icon.",
      details: [
        "TFT Set 19 Support & Assets: Updated the OP.GG TFT crawler for Set 19's normalized tables schema, refreshed all 94 champion tiles (incl. 7-cost & dual Akali variants), 50 trait icons, 139 items, 22 new emblems, Emblem Guide optimizer, and 345 Set 19 augments.",
        "Redesigned Item Workbench & Consistent Colors: Rebuilt Item Builder into a clear two-column Workbench (Add Components & Live Bench on the left; Built Items & Craftable Now on the right) with icon-only catalog recipes, unified 'Uncraftable' labels, removed card corner badges, and consistent Silver (Base), Gold (Artifact), and Prismatic (Radiant) styling across Items and Augments.",
        "TFT Meta Comps Tier Alignment: Removed sticky scrolling on S/A/B/C/D Tier badges so they stay anchored at the top of each section when a comp is expanded.",
        "Pick-Order-Swap Ban History Fix: Added SessionBanTracker in the LCU handler so swapping pick order in Champ Select never re-attributes a teammate's completed ban to your recent ban suggestions.",
        "Top Bar Download Button: Replaced the pulsing green update pill in the top-right bar with a clean, compact Download icon button.",
      ],
    },
    {
      id: "app-update-032",
      type: "app",
      category: "app",
      title: "Rift Companion v0.3.2 - Build Stats, Ban History, TFT Meta & LCU Reconnect Fixes",
      summary: "Restored item & summoner spell game counts and 4th/5th/6th item pick rates, hardened per-account ban history tracking, restored full TFT Set 18 tier lists, fixed TFT wallpaper & popover clipping, and improved LCU re-detection after League restarts.",
      details: [
        "Build Stats & Situational Pick Rates: Fixed OP.GG lowercase 'games' parsing to restore absolute game counts across Summoner Spells, Starter Items, Boots, Core Items, and 4th/5th/6th Item slots, along with 4th/5th/6th item pick rates.",
        "Ban History Accuracy: Prevented LCU champ-select sub-events and missing cell IDs from recording duplicate or wrong champion bans, and isolated ban history per Riot account (PUUID).",
        "Full TFT Set 18 Meta Comps: Updated the OP.GG TFT crawler to the new v4 schema, restoring all S, A, B, C, and D tier compositions with automatic UI updates after server sync.",
        "TFT Wallpaper & Hover Popover Polish: Fixed the missing wallpaper background when entering TFT from the Home page, and made TFT comp hover popovers dynamically position above or below without clipping under top bars.",
        "LCU Reconnect Reliability: Added periodic process/lockfile liveness checks and connection timeouts so restarting League of Legends while Rift Companion stays open is reliably re-detected.",
      ],
    },
    {
      id: "app-update-031",
      type: "app",
      category: "app",
      title: "Rift Companion v0.3.1 - Automatic Mode Detection, ARAM Mayhem & Item Set Cleanup",
      summary: "Fully automated Summoner's Rift & ARAM / ARAM Mayhem detection, runes auto-hidden in Mayhem mode, automatic replacement of old item sets to prevent client spam, dedicated item sets cleanup tool, and refined English UI.",
      details: [
        "Automatic Game Mode Detection: Replaced manual mode switching in Live Match with 100% automated detection for Summoner's Rift, standard ARAM (Queue 450), and ARAM Mayhem (Queue 2400 / KIWI / MAYHEM) via LCU gameflow and live client streaming.",
        "ARAM Mayhem Rune Suppression: In ARAM Mayhem matches, the runes column is automatically hidden since Mayhem replaces runes with augments, expanding Summoner Spells and Item Sets across the full view.",
        "Item Set Spam Prevention & Replacement: Fixed an issue where companion item sets accumulated indefinitely across matches. Importing an item set now automatically cleans up previous Rift Companion sets, keeping only the active champion's build.",
        "Manual Item Sets Cleanup Tool: Added a new 'Clean Up Item Sets' action in Settings under Item Sets Cleanup to immediately purge any accumulated Rift Companion item sets from the League of Legends client.",
        "Settings UI Redesign: Streamlined auto-import settings with overarching tabs for Summoner's Rift and ARAM, each featuring compact, unified buttons for Runes, Summoners, and Item Sets.",
        "Visual Polish & Localization: Removed all tree and snowflake emojis across tabs and badges for a cleaner look, and finalized full English localization across all remaining settings and modals.",
      ],
    },
    {
      id: "app-update-030",
      type: "app",
      category: "app",
      title: "Rift Companion v0.3.0 - TFT Set 18 & ARAM Overhaul",
      summary: "Full Teamfight Tactics (TFT Set 18) integration with Meta Comps and Team Builder, ARAM & ARAM Mayhem live match mode detection with dedicated auto-import settings, and landing page visual polish.",
      details: [
        "Teamfight Tactics (TFT Set 18) Integration: Dedicated TFT hub featuring real-time Set 18 tier lists, meta compositions, augments, and item pairings.",
        "Interactive TFT Team Builder & Emblem Optimizer: Experiment with board compositions, preview live active trait tiers, and calculate optimal emblem combinations with real-time synergy evaluations.",
        "ARAM Game Mode Differentiation: The Live Match view now automatically detects whether you are playing Summoner's Rift, Howling Abyss (ARAM), or ARAM Mayhem via client gameflow analysis.",
        "Dedicated ARAM Auto-Import Settings: Separate configuration toggles under Settings -> ARAM & Auto-Import allow independent control over automatically applying Runes, Summoner Spells, and Item Sets in ARAM games.",
        "ARAM Mayhem Rune Adaptation: Automatically identifies ARAM Mayhem and disables rune importing to match the game mode mechanics (where runes are replaced by augments).",
        "Curated ARAM Summoner Spells: Automatically provides the highest pick-rate non-Smite spell combo as Primary, plus an instant 1-click Flash + Mark (Snowball) combo as Secondary.",
        "Landing Page Polish: Removed the redundant Patch Notes changes button and centered the official patch notes link for a cleaner, streamlined start experience.",
      ],
    },
    {
      id: "app-update-022",
      type: "app",
      category: "app",
      title: "Rift Companion v0.2.2 Updates",
      summary: "Custom wallpaper framing & persistence, adjustable glass panel blur slider with presets, and intelligent recent bans memory for draft suggestions.",
      details: [
        "Custom Wallpaper Framing & Persistence: Interactive 16:9 area framing tool for custom portrait and ultrawide wallpapers, with automatic persistence and restoration of framing state across sessions and re-edits.",
        "Adjustable Backdrop Blur: Configurable frosted glass blur slider (0 to 30 px) with instant presets (0, 6, 12, 20 px) allowing customized wallpaper transparency through UI panels.",
        "Recent Bans Memory: Automatically tracks and remembers the most recent champion bans across champ select sessions to advise intelligent ban and pick suggestions during draft.",
        "Settings & Preview Polish: Complete English localization, streamlined preview matching the client landing page, and clean theme styling.",
      ],
    },
    {
      id: "app-update-021",
      type: "app",
      category: "app",
      title: "Rift Companion v0.2.1 Updates",
      summary: "Match history role sorting (Top, Jungle, Mid, ADC, Support), scoreboard layout polish with more room for summoner names, League Launch background startup fix, and settings UI alignment.",
      details: [
        "Match History Role Sorting: Participants in expanded match scoreboards are now automatically sorted in standard role order: Top, Jungle, Mid, ADC, and Support, with smart detection for Smite and support quest items.",
        "Scoreboard Layout Polish: KDA is now stacked vertically above the damage number and role icons were removed, freeing up ~80px of horizontal space so summoner names are clearly readable without truncation.",
        "Reliable League Launch Detection: Stale League client lockfiles are now verified against active OS processes, and foreground transitions are tracked per session so the app stays safely in the system tray when closed without repeated popups.",
        "Settings Modal Consistency: Close Button behavior and Startup Behavior button groups now share matching three-column grid dimensions for a unified, clean layout.",
      ],
    },
    {
      id: "app-update-020",
      type: "app",
      category: "app",
      title: "Rift Companion v0.2.0 Updates",
      summary: "Windows Defender anti-virus fix for autostart, reliable League Launch background mode, and improved item set import structure.",
      details: [
        "Windows Defender & Autostart Fix: Replaced intrusive registry modifications with standard Windows Startup folder shortcuts (`.lnk`), eliminating Windows Defender false positives and quarantine blocks.",
        "Reliable League Launch Mode: App now cleanly starts minimized in the system tray on Windows boot and automatically pops up in the foreground as soon as League of Legends is launched.",
        "Optimized Item Set Import: Restructured shop item set blocks into clean Start Items (including health potion), top boots choices, dual core paths (Core 1 & Core 2), and dedicated optional items.",
        "Fast Lockfile Discovery: Added instant direct lookup of default League install directories, significantly speeding up client detection while reducing background CPU usage.",
      ],
    },
    {
      id: "app-update-019",
      type: "app",
      category: "app",
      title: "Rift Companion v0.1.9 Updates",
      summary: "Clickable players in match history, improved small window layout and scoreboard scaling, and startup build fixes.",
      details: [
        "Clickable Players in Match History: Summoners in expanded match scoreboards can now be clicked directly to immediately navigate to their profile and inspect their stats and recent games.",
        "Improved Small Window Handling: Optimized layout and scoreboard scaling on smaller window sizes; eliminated player name, level, and KDA clipping, and constrained profile sidecards to give maximum horizontal room to match details.",
        "Profile & Match Navigation Polish: Clean row hover highlight for participants, and ensured that matches always start collapsed when loading profiles to guarantee proper scoreboard loading.",
        "App Startup & Build Fix: Resolved application startup and compilation issues on systems with space-separated workspace directories.",
      ],
    },
    {
      id: "app-update-018",
      type: "app",
      category: "app",
      title: "Rift Companion v0.1.8 Updates",
      summary: "Extended Item Import with 6 shop columns, More Items for Champions (4th, 5th, and 6th slots), and Alignment of Matchups for the Ingame Tab.",
      details: [
        "Extended Item Import: Item sets imported into the League of Legends shop now generate 6 dedicated columns (Starting/Support Items, Boots, Core Items with the top 3 options, 4th Item Options, 5th Item Options, and 6th Item Options)",
        "More Items for Champions: Added full tracking and recommendation for 4th, 5th, and 6th item slots with live pick and win rates, plus a cleaner item presentation without redundant subtext",
        "Alignment of Matchups for Ingame Tab: Streamlined matchups and synergies layout with a unified Worst/Best switcher, independent column heights, and perfectly flush bottom alignment for situational item columns",
      ],
    },
    {
      id: "app-update-017",
      type: "app",
      category: "app",
      title: "Rift Companion v0.1.7 Updates",
      summary: "Rune, Item & Summoner Spell Importer, Single-Instance Protection, Support Item Tracking, Match Simulator Scoring Modes, Autostart Settings, and Windows 10 Border Polish.",
      details: [
        "Rune, Spell & Item Importer: One-click or automated import of rune pages, summoner spells (with D/F Flash key preference), and custom item sets directly into the League of Legends client during champ select",
        "Single-Instance Lock: Prevents multiple app instances from running simultaneously; opening the app again smoothly brings the existing window to focus",
        "Support Item Tracking: Displays the 2 most popular upgraded support items (Celestial Opposition, Bloodsong, Dream Maker, Zaz'Zak's Realmspike, Solstice Sleigh) with pick and win rates",
        "Match Simulator Fixes: Added scoring focus modes (Balanced, Counterpick, Team Player) with real-time recalculation, dropdown click-outside fix, and intelligent match history caching",
        "Autostart Options: Configurable startup behavior under Settings -> Behavior (None, System Boot, or League Launch mode)",
        "Windows 10 Window Border Fix: Adaptive window outline when restored/unmaximized to prevent visual edge bleeding on Windows 10 borderless windows",
      ],
    },
    {
      id: "app-update-016",
      type: "app",
      category: "app",
      title: "Rift Companion v0.1.6 Updates",
      summary: "Close button behavior settings (Close App, Minimize, System Tray) and background system tray integration.",
      details: [
        "Added configurable Close Button (X) behavior under Settings -> Behavior",
        "Choose between 'Close App' (quit), 'Minimize' (to taskbar), and 'System Tray' (minimize to background)",
        "System tray icon with right-click menu ('Show Window', 'Quit') and instant restore on left/double-click",
        "Window close requested event handling for Alt+F4 and Windows taskbar close commands",
        "Fixed persistent red hover highlight on the X button after restoring the window from system tray",
      ],
    },
    {
      id: "app-update-015",
      type: "app",
      category: "app",
      title: "Rift Companion v0.1.5 Updates",
      summary: "Ranked queue champion filters (All, Solo/Duo, Flex), full season stats, and profile optimizations.",
      details: [
        "Added Queue Filter tabs (All, Solo/Duo, Flex) under Most Played Champions on summoner profiles",
        "Overall season champion performance now displays accurately for both Ranked Solo/Duo and Ranked Flex",
        "Added 'Show all' toggle to expand beyond the top 7 champions and view the entire season champion roster",
        "Improved Riot ID and tagline resolution for locally connected accounts",
        "Streamlined champion card header by removing redundant status badge",
      ],
    },
    {
      id: "app-update-014",
      type: "app",
      category: "app",
      title: "Rift Companion v0.1.4 Updates",
      summary: "Exact official Riot Patch 26.18 notes verification, Markdown release notes, and auto-update detection.",
      details: [
        "Updated all champion balance highlights with 100% official Riot Games Patch 26.18 patch note numbers",
        "Release notes in the update modal now render formatted Markdown (headings, bold text, bullet points, and links)",
        "Automatic background update checker with subtle, non-intrusive status pill in the top navigation bar",
        "Bundled official role icons locally in the app package for instantaneous, offline-ready rendering",
      ],
    },
  ],
};
