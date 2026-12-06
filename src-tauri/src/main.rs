// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `rift-companion ingest <normalized.json> [db_path]` rebuilds the stats DB
    // from a normalized Champion[] JSON, then exits. No args → launch the app.
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("ingest") {
        if let Err(e) = rift_companion_lib::run_ingest(
            args.get(2).map(String::as_str),
            args.get(3).map(String::as_str),
        ) {
            eprintln!("ingest failed: {e:#}");
            std::process::exit(1);
        }
        return;
    }

    if args.get(1).map(String::as_str) == Some("test") {
        run_internal_tests();
        return;
    }

    rift_companion_lib::run();
}

fn run_internal_tests() {
    println!("Running internal test suite...");
    use rift_companion_lib::data::models::Role;
    use rift_companion_lib::data::repository::Repository;
    use rift_companion_lib::draft::{self, DraftPick, DraftState};
    use rift_companion_lib::engine::{recommend, weights::Weights, BadgeKind};
    use rift_companion_lib::lcu::models::{Action, Bans, ChampSelectSession, PlayerSlot};

    let repo = Repository::load_embedded().expect("embedded dataset loads");

    // Test 1: Zero-Pick baseline state
    {
        let empty_session = ChampSelectSession {
            local_player_cell_id: 0,
            my_team: vec![
                PlayerSlot {
                    cell_id: 0,
                    champion_id: 0,
                    assigned_position: "middle".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                PlayerSlot {
                    cell_id: 1,
                    champion_id: 0,
                    assigned_position: "top".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                PlayerSlot {
                    cell_id: 2,
                    champion_id: 0,
                    assigned_position: "jungle".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                PlayerSlot {
                    cell_id: 3,
                    champion_id: 0,
                    assigned_position: "bottom".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                PlayerSlot {
                    cell_id: 4,
                    champion_id: 0,
                    assigned_position: "utility".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
            ],
            their_team: vec![],
            actions: vec![],
            bans: Bans::default(),
            ..Default::default()
        };

        let state = draft::from_session(&repo, &empty_session);
        assert_eq!(state.local_role, Some(Role::Mid), "local role detected immediately");
        assert_eq!(state.is_locked, false, "not locked");
        assert_eq!(state.local_champion_id, None, "no locked champ");
        assert_eq!(state.hovered_champion_id, None, "no hover");
        assert!(state.allies.is_empty(), "no picks yet in allies");
        assert!(state.enemies.is_empty(), "no enemy picks");

        let recs = recommend(&repo, &state, &Weights::default());
        let mid_count = repo.playable_in(Role::Mid).count();
        assert_eq!(recs.len(), mid_count, "all playable mid champions recommended");
        assert!(!recs.is_empty());
        assert_eq!(recs[0].badges[0].kind, BadgeKind::Neutral);
        assert_eq!(recs[0].badges[0].text, "Solid blind pick for your role");

        for w in recs.windows(2) {
            assert!(w[0].score >= w[1].score, "scores must be sorted descending");
        }
        println!("✓ Test 1 Passed: Zero-Pick baseline state renders role recommendations correctly");
    }

    // Test 2: Teammate hover detection from actions and championPickIntent
    {
        let session = ChampSelectSession {
            local_player_cell_id: 0,
            my_team: vec![
                PlayerSlot {
                    cell_id: 0,
                    champion_id: 0,
                    assigned_position: "middle".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                // Teammate Top locked Malphite (54)
                PlayerSlot {
                    cell_id: 1,
                    champion_id: 54,
                    assigned_position: "top".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 4,
                    spell2_id: 12,
                    ..Default::default()
                },
                // Teammate Jungle hovering Lee Sin (64) via active action
                PlayerSlot {
                    cell_id: 2,
                    champion_id: 0,
                    assigned_position: "jungle".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                // Teammate Bot hovering Jinx (222) via championPickIntent
                PlayerSlot {
                    cell_id: 3,
                    champion_id: 0,
                    assigned_position: "bottom".to_string(),
                    champion_pick_intent: 222,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                // Teammate Sup not picked or hovered yet
                PlayerSlot {
                    cell_id: 4,
                    champion_id: 0,
                    assigned_position: "utility".to_string(),
                    champion_pick_intent: 0,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
            ],
            their_team: vec![],
            actions: vec![vec![
                Action {
                    id: 1,
                    actor_cell_id: 2,
                    champion_id: 64,
                    completed: false,
                    is_in_progress: true,
                    action_type: "pick".to_string(),
                },
            ]],
            bans: Bans::default(),
            ..Default::default()
        };

        let state = draft::from_session(&repo, &session);
        assert_eq!(state.allies.len(), 3, "should detect 3 allies with picks/hovers");

        let malphite_pick = state.allies.iter().find(|p| p.champion_id == 54).expect("Malphite in allies");
        assert_eq!(malphite_pick.is_hover, false, "Malphite is locked");
        assert_eq!(malphite_pick.is_local, false);
        assert_eq!(malphite_pick.role, Some(Role::Top));

        let lee_pick = state.allies.iter().find(|p| p.champion_id == 64).expect("Lee Sin in allies");
        assert_eq!(lee_pick.is_hover, true, "Lee Sin is hovering via action");
        assert_eq!(lee_pick.is_local, false);
        assert_eq!(lee_pick.role, Some(Role::Jungle));

        let jinx_pick = state.allies.iter().find(|p| p.champion_id == 222).expect("Jinx in allies");
        assert_eq!(jinx_pick.is_hover, true, "Jinx is hovering via pick intent");
        assert_eq!(jinx_pick.is_local, false);
        assert_eq!(jinx_pick.role, Some(Role::Adc));

        let recs = recommend(&repo, &state, &Weights::default());
        assert!(recs.iter().all(|r| r.champion_id != 54), "locked teammate champ excluded from recs");
        assert!(recs.iter().all(|r| r.champion_id != 64), "hovered teammate champ excluded from recs");
        assert!(recs.iter().all(|r| r.champion_id != 222), "hovered teammate champ excluded from recs");

        println!("✓ Test 2 Passed: Teammate hovers and locks are properly parsed and excluded from recommendations");
    }

    // Test 3: Local player hover is kept in recommendations and synergy calculates
    {
        let mut session = ChampSelectSession {
            local_player_cell_id: 0,
            my_team: vec![
                // Local player hovering Ahri (103)
                PlayerSlot {
                    cell_id: 0,
                    champion_id: 0,
                    assigned_position: "middle".to_string(),
                    champion_pick_intent: 103,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
                // Teammate Jungle hovering Lee Sin (64)
                PlayerSlot {
                    cell_id: 1,
                    champion_id: 0,
                    assigned_position: "jungle".to_string(),
                    champion_pick_intent: 64,
                    spell1_id: 0,
                    spell2_id: 0,
                    ..Default::default()
                },
            ],
            their_team: vec![],
            actions: vec![],
            bans: Bans::default(),
            ..Default::default()
        };

        let state = draft::from_session(&repo, &session);
        assert_eq!(state.hovered_champion_id, Some(103), "local hover detected");
        assert_eq!(state.is_locked, false, "local is not locked");

        let local_pick = state.allies.iter().find(|p| p.is_local).expect("local pick present");
        assert_eq!(local_pick.champion_id, 103);
        assert_eq!(local_pick.is_hover, true);

        let recs = recommend(&repo, &state, &Weights::default());
        assert!(recs.iter().any(|r| r.champion_id == 103), "local player's hovered champion MUST be in recommendations");

        // Now local player locks in
        session.my_team[0].champion_id = 103;
        let locked_state = draft::from_session(&repo, &session);
        assert_eq!(locked_state.is_locked, true, "local player is now locked");
        assert_eq!(locked_state.local_champion_id, Some(103));
        assert_eq!(locked_state.hovered_champion_id, None);

        let locked_recs = recommend(&repo, &locked_state, &Weights::default());
        assert!(locked_recs.iter().all(|r| r.champion_id != 103), "once locked, local champ is excluded from new picks");

        println!("✓ Test 3 Passed: Local player hover is kept in recommendations until locked in");
    }

    // Test 4: Dynamic comp needs and synergy calculation with hovered allies
    {
        use rift_companion_lib::draft::{DraftPick, DraftState};
        use rift_companion_lib::engine::comp;

        // Zero allies present
        let zero_draft = DraftState {
            local_role: Some(Role::Mid),
            local_champion_id: None,
            hovered_champion_id: None,
            is_locked: false,
            bans: vec![],
            allies: vec![],
            enemies: vec![],
            ..Default::default()
        };
        let zero_needs = comp::needs(&repo, &zero_draft);
        assert!(!zero_needs.needs_ap && !zero_needs.needs_ad && !zero_needs.needs_frontline, "zero picks should not flag gaps");

        // Ally Jungle hovers Lee Sin (64: Physical damage, non-frontline)
        let ad_hover_draft = DraftState {
            local_role: Some(Role::Mid),
            local_champion_id: None,
            hovered_champion_id: None,
            is_locked: false,
            bans: vec![],
            allies: vec![DraftPick {
                champion_id: 64,
                role: Some(Role::Jungle),
                is_local: false,
                is_hover: true,
                spell1_id: None,
                spell2_id: None,
                player_name: None,
            }],
            enemies: vec![],
            ..Default::default()
        };
        let ad_needs = comp::needs(&repo, &ad_hover_draft);
        assert!(ad_needs.needs_ap, "ally hovered AD, so team needs AP");
        assert!(!ad_needs.needs_ad, "ally hovered AD, so team does not need AD");
        assert!(ad_needs.needs_frontline, "ally hovered non-frontline, so team needs frontline");

        // Ally switches hover to an AP frontline tank (Malphite = 54)
        let ap_tank_draft = DraftState {
            local_role: Some(Role::Mid),
            local_champion_id: None,
            hovered_champion_id: None,
            is_locked: false,
            bans: vec![],
            allies: vec![DraftPick {
                champion_id: 54,
                role: Some(Role::Top),
                is_local: false,
                is_hover: true,
                spell1_id: None,
                spell2_id: None,
                player_name: None,
            }],
            enemies: vec![],
            ..Default::default()
        };
        let ap_tank_needs = comp::needs(&repo, &ap_tank_draft);
        assert!(!ap_tank_needs.needs_ap, "ally hovered AP, so team does not need AP");
        assert!(ap_tank_needs.needs_ad, "ally hovered AP, so team needs AD");
        assert!(!ap_tank_needs.needs_frontline, "ally hovered frontline, so team does not need frontline");

        println!("✓ Test 4 Passed: Team comp balance dynamically responds to ally champion hovers");
    }

    // Test 5: Gameflow lifecycle detection & live match transition parsing
    {
        use rift_companion_lib::lcu::models::{GameflowGameData, GameflowPlayer, GameflowSession};
        use rift_companion_lib::lcu::is_in_match;

        assert!(is_in_match("ChampSelect"));
        assert!(is_in_match("GameStart"));
        assert!(is_in_match("InProgress"));
        assert!(is_in_match("Reconnect"));
        assert!(!is_in_match("None"));
        assert!(!is_in_match("Lobby"));
        assert!(!is_in_match("EndOfGame"));

        let gf_session = GameflowSession {
            phase: "InProgress".to_string(),
            game_data: Some(GameflowGameData {
                game_id: 123456789,
                team_one: vec![
                    GameflowPlayer {
                        cell_id: 0,
                        champion_id: 266, // Aatrox
                        selected_position: "TOP".to_string(),
                        game_name: "LocalSummoner".to_string(),
                        tag_line: "EUW".to_string(),
                        puuid: "puuid-local-123".to_string(),
                        spell1_id: 4,
                        spell2_id: 12,
                        ..Default::default()
                    },
                    GameflowPlayer {
                        cell_id: 1,
                        champion_id: 64, // Lee Sin
                        selected_position: "JUNGLE".to_string(),
                        game_name: "AllyJungler".to_string(),
                        tag_line: "EUW".to_string(),
                        puuid: "puuid-ally-jng".to_string(),
                        spell1_id: 4,
                        spell2_id: 11,
                        ..Default::default()
                    },
                ],
                team_two: vec![
                    GameflowPlayer {
                        cell_id: 5,
                        champion_id: 122, // Darius
                        selected_position: "TOP".to_string(),
                        game_name: "EnemyDarius".to_string(),
                        tag_line: "EUW".to_string(),
                        puuid: "puuid-enemy-top".to_string(),
                        spell1_id: 4,
                        spell2_id: 6,
                        ..Default::default()
                    },
                ],
                player_champion_selections: vec![],
                ..Default::default()
            }),
            ..Default::default()
        };

        let state = rift_companion_lib::draft::from_gameflow(
            &repo,
            &gf_session,
            Some("puuid-local-123"),
            Some("LocalSummoner"),
            None,
        ).expect("gameflow session parses into DraftState");

        assert_eq!(state.local_champion_id, Some(266));
        assert_eq!(state.local_role, Some(Role::Top));
        assert!(state.is_locked);
        assert_eq!(state.allies.len(), 2);
        assert_eq!(state.enemies.len(), 1);
        assert_eq!(state.allies[0].player_name.as_deref(), Some("LocalSummoner#EUW"));
        assert!(state.allies[0].is_local);
        assert_eq!(state.allies[1].player_name.as_deref(), Some("AllyJungler#EUW"));
        assert_eq!(state.enemies[0].player_name.as_deref(), Some("EnemyDarius#EUW"));

        println!("✓ Test 5 Passed: Gameflow lifecycle detection & live match state parsing");
    }

    // Test 6: In-game Live Client Data parsing and player_champion_selections recovery (Issue #10 bugfix)
    {
        use rift_companion_lib::lcu::models::{LiveClientActivePlayer, LiveClientPlayer, LiveClientSpell, LiveClientSpells};
        use rift_companion_lib::lcu::models::{GameflowChampionSelection, GameflowGameData, GameflowPlayer, GameflowSession};

        // 1. Verify from_gameflow recovers missing solo enemy players (Zed 238, Milio 902) from player_champion_selections
        let session_with_selections = GameflowSession {
            phase: "InProgress".to_string(),
            game_data: Some(GameflowGameData {
                game_id: 7986797534,
                team_one: vec![
                    GameflowPlayer {
                        cell_id: 0,
                        champion_id: 161, // Vel'Koz
                        selected_position: "MIDDLE".to_string(),
                        game_name: "LocalVelkoz".to_string(),
                        tag_line: "EUW".to_string(),
                        puuid: "puuid-local".to_string(),
                        spell1_id: 4,
                        spell2_id: 12,
                        ..Default::default()
                    },
                    GameflowPlayer {
                        cell_id: 1,
                        champion_id: 267, // Nami
                        selected_position: "UTILITY".to_string(),
                        game_name: "AllyNami".to_string(),
                        tag_line: "EUW".to_string(),
                        puuid: "puuid-nami".to_string(),
                        spell1_id: 4,
                        spell2_id: 3,
                        ..Default::default()
                    },
                ],
                team_two: vec![
                    GameflowPlayer {
                        cell_id: 5,
                        champion_id: 75, // Nasus
                        selected_position: "TOP".to_string(),
                        game_name: "EnemyNasus".to_string(),
                        tag_line: "EUW".to_string(),
                        puuid: "puuid-nasus".to_string(),
                        spell1_id: 4,
                        spell2_id: 6,
                        ..Default::default()
                    },
                ],
                // Zed (238) and Milio (902) are present in player_champion_selections
                player_champion_selections: vec![
                    GameflowChampionSelection { champion_id: 161, puuid: "puuid-local".to_string(), spell1_id: 4, spell2_id: 12 },
                    GameflowChampionSelection { champion_id: 267, puuid: "puuid-nami".to_string(), spell1_id: 4, spell2_id: 3 },
                    GameflowChampionSelection { champion_id: 75, puuid: "puuid-nasus".to_string(), spell1_id: 4, spell2_id: 6 },
                    GameflowChampionSelection { champion_id: 238, puuid: "puuid-zed".to_string(), spell1_id: 4, spell2_id: 14 },
                    GameflowChampionSelection { champion_id: 902, puuid: "puuid-milio".to_string(), spell1_id: 4, spell2_id: 7 },
                ],
                ..Default::default()
            }),
            ..Default::default()
        };

        let gf_state = rift_companion_lib::draft::from_gameflow(
            &repo,
            &session_with_selections,
            Some("puuid-local"),
            Some("LocalVelkoz"),
            None,
        ).expect("parsed from gameflow");

        assert_eq!(gf_state.enemies.len(), 3, "enemy team filled from player_champion_selections");
        assert!(gf_state.enemies.iter().any(|e| e.champion_id == 238), "Zed must be recovered");
        assert!(gf_state.enemies.iter().any(|e| e.champion_id == 902), "Milio must be recovered");

        // 2. Verify from_live_client accurately maps positions and teams
        let live_players = vec![
            LiveClientPlayer {
                champion_name: "Vel'Koz".to_string(),
                position: "MIDDLE".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "LocalVelkoz#EUW".to_string(),
                riot_id: "LocalVelkoz#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Nami".to_string(),
                position: "UTILITY".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "AllyNami#EUW".to_string(),
                riot_id: "AllyNami#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Zed".to_string(),
                position: "MIDDLE".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "Zed".to_string(),
                riot_id: "#".to_string(),
                summoner_spells: Some(LiveClientSpells {
                    summoner_spell_one: Some(LiveClientSpell { display_name: "Flash".to_string(), ..Default::default() }),
                    summoner_spell_two: Some(LiveClientSpell { display_name: "Ignite".to_string(), ..Default::default() }),
                }),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Milio".to_string(),
                position: "UTILITY".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "Milio".to_string(),
                riot_id: "#".to_string(),
                ..Default::default()
            },
        ];

        let active_player = LiveClientActivePlayer {
            summoner_name: "LocalVelkoz#EUW".to_string(),
            riot_id: "LocalVelkoz#EUW".to_string(),
            ..Default::default()
        };

        let live_state = rift_companion_lib::draft::from_live_client(
            &repo,
            &live_players,
            Some(&active_player),
            None,
        ).expect("parsed from live client");

        assert_eq!(live_state.local_champion_id, Some(161));
        assert_eq!(live_state.local_role, Some(Role::Mid));
        assert_eq!(live_state.allies.len(), 2);
        assert_eq!(live_state.enemies.len(), 2);

        let zed_pick = live_state.enemies.iter().find(|e| e.champion_id == 238).expect("Zed in enemies");
        assert_eq!(zed_pick.role, Some(Role::Mid));
        assert_eq!(zed_pick.spell1_id, Some(4));
        assert_eq!(zed_pick.spell2_id, Some(14));

        let milio_pick = live_state.enemies.iter().find(|e| e.champion_id == 902).expect("Milio in enemies");
        assert_eq!(milio_pick.role, Some(Role::Support));

        println!("✓ Test 6 Passed: In-game Live Client Data parsing and player_champion_selections recovery");
    }

    // Test 7: Shapeshifter & Possessor Identity Preservation (Neeko & Viego)
    {
        use rift_companion_lib::lcu::models::{LiveClientActivePlayer, LiveClientPlayer, LiveClientAbility, LiveClientActivePlayerAbilities};

        // Case 7a: Local player is Neeko (ID 518).
        // Existing draft state has local_champion_id = 518 (Neeko) and allies with Neeko.
        let neeko_draft = DraftState {
            local_champion_id: Some(518),
            local_role: Some(Role::Mid),
            is_locked: true,
            allies: vec![
                DraftPick {
                    champion_id: 518,
                    role: Some(Role::Mid),
                    is_local: true,
                    player_name: Some("NeekoPlayer#EUW".to_string()),
                    ..Default::default()
                },
                DraftPick {
                    champion_id: 222, // Jinx
                    role: Some(Role::Adc),
                    is_local: false,
                    player_name: Some("AllyJinx#EUW".to_string()),
                    ..Default::default()
                },
            ],
            enemies: vec![
                DraftPick {
                    champion_id: 238, // Zed
                    role: Some(Role::Mid),
                    is_local: false,
                    player_name: Some("EnemyZed#EUW".to_string()),
                    ..Default::default()
                },
            ],
            ..Default::default()
        };

        let active_neeko = LiveClientActivePlayer {
            summoner_name: "NeekoPlayer#EUW".to_string(),
            riot_id: "NeekoPlayer#EUW".to_string(),
            ..Default::default()
        };

        // Neeko transforms into Jinx! Live Client API reports champion_name: "Jinx" for NeekoPlayer#EUW
        let players_disguised_as_jinx = vec![
            LiveClientPlayer {
                champion_name: "Jinx".to_string(), // Disguised!
                position: "MIDDLE".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "NeekoPlayer#EUW".to_string(),
                riot_id: "NeekoPlayer#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Jinx".to_string(), // Real Jinx
                position: "BOTTOM".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "AllyJinx#EUW".to_string(),
                riot_id: "AllyJinx#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Zed".to_string(),
                position: "MIDDLE".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "EnemyZed#EUW".to_string(),
                riot_id: "EnemyZed#EUW".to_string(),
                ..Default::default()
            },
        ];

        let state_disguised = rift_companion_lib::draft::from_live_client(
            &repo,
            &players_disguised_as_jinx,
            Some(&active_neeko),
            Some(&neeko_draft),
        ).expect("parsed disguised state");

        assert_eq!(state_disguised.local_champion_id, Some(518), "Local champion must remain Neeko (518) when disguised as Jinx");
        let local_ally = state_disguised.allies.iter().find(|a| a.is_local).expect("local ally");
        assert_eq!(local_ally.champion_id, 518, "Local ally pick must remain Neeko (518)");
        assert_eq!(local_ally.role, Some(Role::Mid), "Local ally pick role must remain Mid");

        let teammate_jinx = state_disguised.allies.iter().find(|a| !a.is_local).expect("teammate");
        assert_eq!(teammate_jinx.champion_id, 222, "Teammate pick must remain Jinx (222)");
        assert_eq!(teammate_jinx.role, Some(Role::Adc), "Teammate pick role must remain Adc");

        // Case 7b: Neeko transforms into a minion! Live Client API reports "SRU_ChaosMinionMelee"
        let players_disguised_as_minion = vec![
            LiveClientPlayer {
                champion_name: "SRU_ChaosMinionMelee".to_string(), // Disguised as minion!
                position: "MIDDLE".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "NeekoPlayer#EUW".to_string(),
                riot_id: "NeekoPlayer#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Jinx".to_string(),
                position: "BOTTOM".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "AllyJinx#EUW".to_string(),
                riot_id: "AllyJinx#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Zed".to_string(),
                position: "MIDDLE".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "EnemyZed#EUW".to_string(),
                riot_id: "EnemyZed#EUW".to_string(),
                ..Default::default()
            },
        ];

        let state_minion = rift_companion_lib::draft::from_live_client(
            &repo,
            &players_disguised_as_minion,
            Some(&active_neeko),
            Some(&neeko_draft),
        ).expect("parsed minion disguised state");

        assert_eq!(state_minion.local_champion_id, Some(518), "Local champion must remain Neeko (518) when disguised as minion");
        let local_ally_minion = state_minion.allies.iter().find(|a| a.is_local).expect("local ally");
        assert_eq!(local_ally_minion.champion_id, 518, "Local ally pick must remain Neeko (518)");

        // Case 7c: Viego possessing an enemy champion
        let viego_draft = DraftState {
            local_champion_id: Some(234), // Viego
            local_role: Some(Role::Jungle),
            is_locked: true,
            allies: vec![
                DraftPick {
                    champion_id: 234,
                    role: Some(Role::Jungle),
                    is_local: true,
                    player_name: Some("ViegoPlayer#EUW".to_string()),
                    ..Default::default()
                },
            ],
            enemies: vec![
                DraftPick {
                    champion_id: 238, // Zed
                    role: Some(Role::Mid),
                    is_local: false,
                    player_name: Some("EnemyZed#EUW".to_string()),
                    ..Default::default()
                },
            ],
            ..Default::default()
        };

        let active_viego = LiveClientActivePlayer {
            summoner_name: "ViegoPlayer#EUW".to_string(),
            riot_id: "ViegoPlayer#EUW".to_string(),
            ..Default::default()
        };

        // Viego possesses Zed! Live Client reports champion_name: "Zed" for ViegoPlayer#EUW
        let players_viego_possessed = vec![
            LiveClientPlayer {
                champion_name: "Zed".to_string(), // Possessed enemy Zed!
                position: "JUNGLE".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "ViegoPlayer#EUW".to_string(),
                riot_id: "ViegoPlayer#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Zed".to_string(),
                position: "MIDDLE".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "EnemyZed#EUW".to_string(),
                riot_id: "EnemyZed#EUW".to_string(),
                ..Default::default()
            },
        ];

        let state_viego = rift_companion_lib::draft::from_live_client(
            &repo,
            &players_viego_possessed,
            Some(&active_viego),
            Some(&viego_draft),
        ).expect("parsed viego possessed state");

        assert_eq!(state_viego.local_champion_id, Some(234), "Local champion must remain Viego (234) when possessing enemy");
        let local_viego = state_viego.allies.iter().find(|a| a.is_local).expect("local viego");
        assert_eq!(local_viego.champion_id, 234, "Local pick must remain Viego (234)");

        // Case 7d: Mid-match start without existing draft state, active player has Neeko abilities
        let active_neeko_abilities = LiveClientActivePlayer {
            summoner_name: "FreshNeeko#EUW".to_string(),
            riot_id: "FreshNeeko#EUW".to_string(),
            abilities: Some(LiveClientActivePlayerAbilities {
                passive: Some(LiveClientAbility {
                    id: "NeekoPassive".to_string(),
                    display_name: "Inherent Glamour".to_string(),
                    ..Default::default()
                }),
                q: Some(LiveClientAbility {
                    id: "NeekoQ".to_string(),
                    display_name: "Blooming Burst".to_string(),
                    ..Default::default()
                }),
                ..Default::default()
            }),
            ..Default::default()
        };

        let players_mid_match_neeko = vec![
            LiveClientPlayer {
                champion_name: "SRU_ChaosMinionMelee".to_string(), // Disguised as minion without existing state
                position: "MIDDLE".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "FreshNeeko#EUW".to_string(),
                riot_id: "FreshNeeko#EUW".to_string(),
                ..Default::default()
            },
        ];

        let state_fresh = rift_companion_lib::draft::from_live_client(
            &repo,
            &players_mid_match_neeko,
            Some(&active_neeko_abilities),
            None, // No existing state!
        ).expect("parsed fresh neeko from abilities");

        assert_eq!(state_fresh.local_champion_id, Some(518), "Fresh mid-game start must detect Neeko (518) from abilities/disguise");
        let fresh_ally = state_fresh.allies.iter().find(|a| a.is_local).expect("fresh ally");
        assert_eq!(fresh_ally.champion_id, 518, "Fresh ally pick must be Neeko (518)");

        println!("✓ Test 7 Passed: Shapeshifter & possessor identity preservation (Neeko disguise, minion disguise, Viego possession)");
    }

    // Test 8: Live In-Game Role Assignment Accuracy (Overriding Draft Primary Role Collisions)
    {
        use rift_companion_lib::lcu::models::{LiveClientActivePlayer, LiveClientPlayer, LiveClientSpell, LiveClientSpells};

        // Draft state had Brand and Nautilus both with role: Some(Role::Support) due to primary role inference
        let draft_with_collision = DraftState {
            local_champion_id: Some(161),
            local_role: Some(Role::Mid),
            is_locked: true,
            allies: vec![
                DraftPick {
                    champion_id: 161, // Vel'Koz
                    role: Some(Role::Mid),
                    is_local: true,
                    ..Default::default()
                },
            ],
            enemies: vec![
                DraftPick {
                    champion_id: 63, // Brand (primary role often Support or Mid)
                    role: Some(Role::Support),
                    is_local: false,
                    ..Default::default()
                },
                DraftPick {
                    champion_id: 111, // Nautilus (primary Support)
                    role: Some(Role::Support),
                    is_local: false,
                    ..Default::default()
                },
            ],
            ..Default::default()
        };

        // Live client reports Brand is actually playing Mid and Nautilus is playing Support!
        let live_players = vec![
            LiveClientPlayer {
                champion_name: "Vel'Koz".to_string(),
                position: "MIDDLE".to_string(),
                team: "ORDER".to_string(),
                summoner_name: "LocalVelkoz#EUW".to_string(),
                riot_id: "LocalVelkoz#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Brand".to_string(),
                position: "MIDDLE".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "EnemyBrand#EUW".to_string(),
                riot_id: "EnemyBrand#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Nautilus".to_string(),
                position: "UTILITY".to_string(),
                team: "CHAOS".to_string(),
                summoner_name: "EnemyNautilus#EUW".to_string(),
                riot_id: "EnemyNautilus#EUW".to_string(),
                ..Default::default()
            },
            LiveClientPlayer {
                champion_name: "Lee Sin".to_string(),
                position: "".to_string(), // Missing position, but has Smite!
                team: "CHAOS".to_string(),
                summoner_name: "EnemyLee#EUW".to_string(),
                riot_id: "EnemyLee#EUW".to_string(),
                summoner_spells: Some(LiveClientSpells {
                    summoner_spell_one: Some(LiveClientSpell { display_name: "Smite".to_string(), ..Default::default() }),
                    summoner_spell_two: Some(LiveClientSpell { display_name: "Flash".to_string(), ..Default::default() }),
                }),
                ..Default::default()
            },
        ];

        let active_player = LiveClientActivePlayer {
            summoner_name: "LocalVelkoz#EUW".to_string(),
            riot_id: "LocalVelkoz#EUW".to_string(),
            ..Default::default()
        };

        let live_state = rift_companion_lib::draft::from_live_client(
            &repo,
            &live_players,
            Some(&active_player),
            Some(&draft_with_collision),
        ).expect("parsed live state with resolved roles");

        let brand = live_state.enemies.iter().find(|e| e.champion_id == 63).expect("Brand");
        let nautilus = live_state.enemies.iter().find(|e| e.champion_id == 111).expect("Nautilus");
        let lee = live_state.enemies.iter().find(|e| e.champion_id == 64).expect("Lee Sin");

        assert_eq!(brand.role, Some(Role::Mid), "Brand's in-game position (MIDDLE) must override champ-select inferred role");
        assert_eq!(nautilus.role, Some(Role::Support), "Nautilus's in-game position (UTILITY) must be Support");
        assert_eq!(lee.role, Some(Role::Jungle), "Lee Sin with Smite must be resolved to Jungle");

        println!("✓ Test 8 Passed: Live in-game role positions accurately read from live client data & override draft collisions");
    }

    // Test 9: Pick-order swaps must never attribute a teammate's completed ban to the local player
    {
        use rift_companion_lib::lcu::SessionBanTracker;

        let build_session = |local_cell: i64, ally_kat_done: bool, my_ban_champ: i64, my_ban_done: bool, reveal_done: bool| {
            ChampSelectSession {
                local_player_cell_id: local_cell,
                my_team: vec![
                    PlayerSlot { cell_id: 0, ..Default::default() },
                    PlayerSlot { cell_id: 1, ..Default::default() },
                    PlayerSlot { cell_id: 3, ..Default::default() },
                ],
                actions: vec![
                    vec![
                        Action {
                            id: 1,
                            actor_cell_id: 1,
                            champion_id: if ally_kat_done { 55 } else { 0 },
                            completed: ally_kat_done,
                            is_in_progress: !ally_kat_done,
                            action_type: "ban".to_string(),
                        },
                        Action {
                            id: 3,
                            actor_cell_id: 3,
                            champion_id: my_ban_champ,
                            completed: my_ban_done,
                            is_in_progress: !my_ban_done,
                            action_type: "ban".to_string(),
                        },
                    ],
                    vec![Action {
                        id: 100,
                        actor_cell_id: -1,
                        champion_id: 0,
                        completed: reveal_done,
                        is_in_progress: false,
                        action_type: "ten_bans_reveal".to_string(),
                    }],
                ],
                ..Default::default()
            }
        };

        // 9a: Local bans Thresh (412) in cell 3, then accepts pick-order swap onto cell 1 (who banned Katarina 55)
        let mut tracker = SessionBanTracker::default();
        assert_eq!(tracker.observe_session(&build_session(3, false, 0, false, false)), None);
        assert_eq!(tracker.observe_session(&build_session(3, true, 0, false, false)), None);
        assert_eq!(tracker.observe_session(&build_session(3, true, 412, true, false)), Some(412));
        assert_eq!(tracker.observe_session(&build_session(1, true, 412, true, true)), None);

        // 9b: Local skips ban ("None" -> championId 0, completed true), then swaps onto cell 1 (55)
        let mut none_tracker = SessionBanTracker::default();
        assert_eq!(none_tracker.observe_session(&build_session(3, true, 0, true, false)), None);
        assert_eq!(none_tracker.observe_session(&build_session(1, true, 0, true, true)), None);

        // 9c: Swapping onto cell 1 before local completes any ban still ignores cell 1's foreign completed ban
        let mut early_swap_tracker = SessionBanTracker::default();
        assert_eq!(early_swap_tracker.observe_session(&build_session(3, true, 0, false, false)), None);
        assert_eq!(early_swap_tracker.observe_session(&build_session(1, true, 0, false, false)), None);

        // 9d: Mid-draft attach after all bans & reveal finished avoids attributing swapped slot's ban
        let mut mid_attach_tracker = SessionBanTracker::default();
        assert_eq!(mid_attach_tracker.observe_session(&build_session(1, true, 412, true, true)), None);

        // 9e: Reset starts a fresh session and records next game's ban cleanly
        tracker.reset();
        assert_eq!(tracker.observe_session(&build_session(3, false, 412, true, false)), Some(412));

        println!("✓ Test 9 Passed: SessionBanTracker prevents pick-order swaps from recording teammates' bans");
    }

    println!("\nALL 9 INTERNAL TESTS PASSED SUCCESSFULLY!");
}
