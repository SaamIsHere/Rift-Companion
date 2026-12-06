//! LCU orchestration: discover the client, attach to the websocket, normalise
//! each champ-select update, score it, and emit results to the webview.

pub mod client;
pub mod lockfile;
pub mod models;
pub mod websocket;

use std::sync::atomic::Ordering;
use std::time::Duration;

use futures_util::StreamExt;
use tauri::{AppHandle, Emitter, Manager};
use tokio_tungstenite::tungstenite::Message;

use crate::data::models::RankTier;
use crate::{draft, engine, opgg, ConnectionStatus, DraftState, Shared};

/// Reliably activates and focuses the main window, bypassing Windows Foreground Lock.
fn bring_window_to_foreground(app: &AppHandle, shared: &Shared) {
    let behavior = shared.settings.lock().unwrap().startup_behavior.clone();
    if behavior == "league_launch" {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            // Bypass Windows LockSetForegroundWindow restriction using temporary topmost flag
            let _ = window.set_always_on_top(true);
            let _ = window.set_focus();

            let user_always_on_top = shared.settings.lock().unwrap().always_on_top;
            if !user_always_on_top {
                let win = window.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_millis(600)).await;
                    let _ = win.set_always_on_top(false);
                });
            }
        }
    }
}

async fn fetch_and_update_profile(app: &AppHandle, shared: &Shared, lock: &lockfile::Lockfile) -> bool {
    let mut confirmed = false;
    match client::get_current_summoner(lock).await {
        Ok(Some(profile)) => {
            let _ = crate::data::store::write_cached_profile(&profile);
            let puuid = if profile.puuid.trim().is_empty() {
                None
            } else {
                Some(profile.puuid.clone())
            };
            *shared.profile.lock().unwrap() = Some(profile.clone());
            let _ = app.emit("lcu://profile", &profile);
            let suggestions = crate::data::store::get_recent_ban_suggestions_for(puuid.as_deref());
            let _ = app.emit("bans://updated", &suggestions);
            tracing::info!(name = %profile.display_name, "summoner profile updated");
            confirmed = true;
        }
        Ok(None) => tracing::debug!("current summoner not available yet"),
        Err(e) => tracing::warn!("failed to fetch current summoner: {e}"),
    }

    if !*shared.rank_manual.lock().unwrap() {
        if let Ok(Some(tier_str)) = client::get_ranked_solo_tier(lock).await {
            let detected = RankTier::from_lcu_tier(&tier_str);
            let current = *shared.rank_tier.lock().unwrap();
            if detected != current {
                tracing::info!(tier = detected.as_opgg_tier(), "auto-detected rank tier from LCU profile");
                *shared.rank_tier.lock().unwrap() = detected;
                let _ = app.emit("rank://update", detected);

                // Persist detected rank tier
                {
                    let mut settings = shared.settings.lock().unwrap();
                    settings.rank_tier = Some(detected);
                    let _ = crate::data::store::write_settings(&settings);
                }
                let patch = crate::data::store::read_meta().map(|m| m.patch).unwrap_or_default();
                let _ = crate::data::store::write_meta(&patch, crate::data::store::now_unix(), detected, false);

                let (server_url, api_key) = {
                    let s = shared.settings.lock().unwrap();
                    (s.server_url.clone(), s.api_key.clone())
                };
                if !server_url.trim().is_empty() {
                    let shared_clone = shared.clone();
                    let app_clone = app.clone();
                    tauri::async_runtime::spawn(async move {
                        let _ = app_clone.emit("rank-refresh://status", "refreshing");
                        match opgg::remote::fetch_stats(&server_url, detected, Some(&api_key)).await {
                            Ok(champions) => {
                                let count = champions.len();
                                let repo = crate::data::repository::Repository::from_champions(champions);
                                *shared_clone.repo.lock().unwrap() = std::sync::Arc::new(repo);
                                tracing::info!(tier = detected.as_opgg_tier(), champions = count, "loaded champion stats from Rift Server");
                                let draft = shared_clone.latest_draft.lock().unwrap().clone();
                                if let Some(d) = draft {
                                    let weights = shared_clone.weights.lock().unwrap();
                                    let recs = engine::recommend(shared_clone.repo.lock().unwrap().as_ref(), &d, &weights);
                                    let _ = app_clone.emit("recommendations://update", &recs);
                                }
                                let _ = app_clone.emit("rank-refresh://status", "idle");
                            }
                            Err(e) => {
                                tracing::warn!("failed to fetch stats from server ({server_url}): {e:#}");
                                let _ = app_clone.emit("rank-refresh://status", "error");
                            }
                        }
                    });
                } else {
                    opgg::refresh::trigger_refresh(app.clone(), shared.clone(), detected);
                }
            }
        }
    }
    confirmed
}

/// Runs forever: (re)discovers the client and processes events, reconnecting on drop.
pub async fn run_watcher(app: AppHandle, shared: Shared) {
    let mut last_foreground_pid: Option<u32> = None;

    loop {
        let lock = match lockfile::find() {
            Some(l) => l,
            None => {
                last_foreground_pid = None;
                set_status(&app, &shared, ConnectionStatus::Searching);
                tokio::time::sleep(Duration::from_secs(3)).await;
                continue;
            }
        };

        tracing::info!(port = lock.port, pid = lock.pid, "LCU lockfile found; connecting");

        match websocket::connect(&lock).await {
            Ok(mut ws) => {
                // Only report Connected — and fire the REST-dependent setup — once the
                // websocket handshake has actually succeeded.
                set_status(&app, &shared, ConnectionStatus::Connected);

                // Only bring window to foreground when League of Legends launches.
                // If the user placed it in the tray with the close button during this session,
                // keep it in the tray until League client restarts.
                if last_foreground_pid != Some(lock.pid) {
                    bring_window_to_foreground(&app, &shared);
                    last_foreground_pid = Some(lock.pid);
                }

                // Initial attempt to fetch the active account's profile and rank
                let mut profile_confirmed = fetch_and_update_profile(&app, &shared, &lock).await;

                // Check current gameflow phase first!
                let initial_phase = match client::get_gameflow_phase(&lock).await {
                    Ok(Some(p)) => p,
                    _ => "None".to_string(),
                };

                let mut is_tft_init = false;
                if is_in_match(&initial_phase) {
                    if let Ok(Some(gf_val)) = client::get_gameflow_session(&lock).await {
                        if let Ok(s) = serde_json::from_value::<models::GameflowSession>(gf_val.clone()) {
                            is_tft_init = is_tft_session(&s);
                            let q_id = s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map(|q| q.id);
                            let m_id = s.map.as_ref().map(|m| m.id);
                            let raw_mode = s.game_data.as_ref().map(|g| g.game_mode.clone())
                                .or_else(|| s.map.as_ref().map(|m| m.game_mode.clone()))
                                .or_else(|| s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map(|q| q.game_mode.clone()));

                            let is_mayhem = q_id == Some(2400)
                                || raw_mode.as_ref().map_or(false, |m| {
                                    let u = m.to_uppercase();
                                    u.contains("MAYHEM") || u.contains("KIWI")
                                })
                                || s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map_or(false, |q| {
                                    let u = q.game_mode.to_uppercase();
                                    u.contains("MAYHEM") || u.contains("KIWI") || q.id == 2400
                                });

                            let is_aram = q_id == Some(450)
                                || q_id == Some(2400)
                                || m_id == Some(12)
                                || is_mayhem
                                || raw_mode.as_ref().map_or(false, |m| {
                                    let u = m.to_uppercase();
                                    u.contains("ARAM") || u.contains("KIWI") || u.contains("MAYHEM")
                                })
                                || s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map_or(false, |q| {
                                    let u = q.game_mode.to_uppercase();
                                    u.contains("ARAM") || u.contains("KIWI") || u.contains("MAYHEM") || q.id == 450 || q.id == 2400
                                });

                            *shared.current_game_mode.lock().unwrap() = raw_mode.clone();
                            *shared.current_queue_id.lock().unwrap() = q_id;

                            let mode_info = serde_json::json!({
                                "game_mode": raw_mode,
                                "queue_id": q_id,
                                "is_aram": is_aram,
                                "is_mayhem": is_mayhem,
                            });
                            let _ = app.emit("gameflow://game-mode", &mode_info);
                        }
                    }
                }

                if is_tft_init {
                    tracing::info!(initial_phase, "initial active match is TFT; filtering out from Live Match");
                    *shared.gameflow_phase.lock().unwrap() = "None".to_string();
                    let _ = app.emit("gameflow://phase", "None");
                } else {
                    *shared.gameflow_phase.lock().unwrap() = initial_phase.clone();
                    let _ = app.emit("gameflow://phase", &initial_phase);

                    if initial_phase == "ChampSelect" {
                        if let Ok(Some(value)) = client::get_session(&lock).await {
                            handle_session(&app, &shared, value);
                        }
                    } else if is_in_match(&initial_phase) {
                        let got_live = check_liveclient_data(&app, &shared).await;
                        if !got_live {
                            if let Ok(Some(gf_val)) = client::get_gameflow_session(&lock).await {
                                handle_gameflow_session(&app, &shared, Some(&lock), gf_val).await;
                            }
                        }
                        spawn_live_client_poller(&app, &shared);
                    }
                }

                let mut liveness_tick = tokio::time::interval(Duration::from_secs(3));
                liveness_tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                // Consume the immediate first tick so we start checking 3s after connect
                liveness_tick.tick().await;

                loop {
                    tokio::select! {
                        _ = liveness_tick.tick() => {
                            // Guard against half-open sockets or a restarted League client on a new PID/port.
                            let still_alive = lockfile::is_league_process_alive(lock.pid);
                            let lock_changed = match lockfile::find() {
                                Some(current) => current.pid != lock.pid || current.port != lock.port,
                                None => !still_alive,
                            };
                            if !still_alive || lock_changed {
                                tracing::info!(pid = lock.pid, port = lock.port, "LCU process exited or lockfile changed; reconnecting");
                                break;
                            }
                            if !profile_confirmed {
                                profile_confirmed = fetch_and_update_profile(&app, &shared, &lock).await;
                            }
                        }
                        maybe_msg = ws.next() => {
                            let Some(msg) = maybe_msg else {
                                break;
                            };
                            match msg {
                                Ok(Message::Text(txt)) => {
                                    if let Some(ev) = parse_event(&txt) {
                                        if ev.uri.contains("current-summoner") || ev.uri.contains("login") {
                                            tracing::info!("received summoner/login event; updating profile");
                                            profile_confirmed = fetch_and_update_profile(&app, &shared, &lock).await;
                                        } else if ev.uri.contains("gameflow-phase") {
                                            if let Some(phase) = ev.data.as_str() {
                                                tracing::info!(phase, "gameflow phase update");

                                                // If profile wasn't confirmed during initial handshake, update it now
                                                if !profile_confirmed || shared.profile.lock().unwrap().is_none() {
                                                    profile_confirmed = fetch_and_update_profile(&app, &shared, &lock).await;
                                                }

                                                if phase == "ChampSelect" {
                                                    *shared.gameflow_phase.lock().unwrap() = phase.to_string();
                                                    let _ = app.emit("gameflow://phase", phase);
                                                    tracing::info!(phase, "entered champ select");
                                                    // Reset post-game screen and active game ID when a new champ select starts
                                                    *shared.latest_post_game.lock().unwrap() = None;
                                                    *shared.active_game_id.lock().unwrap() = None;
                                                    let _ = app.emit("post-game://update", serde_json::Value::Null);

                                                    // Proactively pull active champ-select session from REST so we don't miss or delay display
                                                    if let Ok(Some(value)) = client::get_session(&lock).await {
                                                        handle_session(&app, &shared, value);
                                                    }
                                                } else if phase == "GameStart" || phase == "InProgress" || phase == "Reconnect" {
                                                    let is_tft = if let Ok(Some(gf_val)) = client::get_gameflow_session(&lock).await {
                                                        if let Ok(s) = serde_json::from_value::<models::GameflowSession>(gf_val) {
                                                            is_tft_session(&s)
                                                        } else {
                                                            false
                                                        }
                                                    } else {
                                                        false
                                                    };

                                                    if is_tft {
                                                        tracing::info!(phase, "active match is TFT; filtering out from Live Match");
                                                        clear_session(&app, &shared);
                                                        *shared.gameflow_phase.lock().unwrap() = "None".to_string();
                                                        let _ = app.emit("gameflow://phase", "None");
                                                    } else {
                                                        *shared.gameflow_phase.lock().unwrap() = phase.to_string();
                                                        let _ = app.emit("gameflow://phase", phase);
                                                        tracing::info!(phase, "match active / in-progress; preserving match state");
                                                        let got_live = check_liveclient_data(&app, &shared).await;
                                                        if !got_live {
                                                            if let Ok(Some(gf_val)) = client::get_gameflow_session(&lock).await {
                                                                handle_gameflow_session(&app, &shared, Some(&lock), gf_val).await;
                                                            }
                                                        }
                                                        spawn_live_client_poller(&app, &shared);
                                                    }
                                                } else if phase == "WaitingForStats" || phase == "PreEndOfGame" || phase == "EndOfGame" {
                                                    *shared.gameflow_phase.lock().unwrap() = phase.to_string();
                                                    let _ = app.emit("gameflow://phase", phase);
                                                    tracing::info!(phase, "entered post-game phase; fetching match results");
                                                    clear_session(&app, &shared);

                                                    let app_clone = app.clone();
                                                    let shared_clone = shared.clone();
                                                    let lock_clone = lock.clone();
                                                    tauri::async_runtime::spawn(async move {
                                                        fetch_and_emit_post_game(app_clone, shared_clone, lock_clone, None).await;
                                                    });
                                                } else if !is_in_match(phase) {
                                                    *shared.gameflow_phase.lock().unwrap() = phase.to_string();
                                                    let _ = app.emit("gameflow://phase", phase);
                                                    tracing::info!(phase, "gameflow phase is not an active match; clearing session");
                                                    clear_session(&app, &shared);
                                                }
                                            }
                                        } else if ev.uri.contains("eog-stats-block") {
                                            tracing::info!("received eog-stats-block event; fetching latest finished match");
                                            let hint_id = ev.data.get("gameId").and_then(|id| id.as_u64());
                                            if let Some(id) = hint_id {
                                                if id > 0 {
                                                    *shared.active_game_id.lock().unwrap() = Some(id);
                                                }
                                            }
                                            let app_clone = app.clone();
                                            let shared_clone = shared.clone();
                                            let lock_clone = lock.clone();
                                            tauri::async_runtime::spawn(async move {
                                                fetch_and_emit_post_game(app_clone, shared_clone, lock_clone, hint_id).await;
                                            });
                                        } else if ev.uri.contains("gameflow") && ev.uri.contains("session") {
                                            if let Ok(s) = serde_json::from_value::<models::GameflowSession>(ev.data.clone()) {
                                                if is_tft_session(&s) {
                                                    tracing::debug!("ignoring TFT gameflow session update");
                                                    clear_session(&app, &shared);
                                                    *shared.gameflow_phase.lock().unwrap() = "None".to_string();
                                                    let _ = app.emit("gameflow://phase", "None");
                                                    continue;
                                                }

                                                let q_id = s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map(|q| q.id);
                                                let m_id = s.map.as_ref().map(|m| m.id);
                                                let raw_mode = s.game_data.as_ref().map(|g| g.game_mode.clone())
                                                    .or_else(|| s.map.as_ref().map(|m| m.game_mode.clone()))
                                                    .or_else(|| s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map(|q| q.game_mode.clone()));

                                                let is_mayhem = q_id == Some(2400)
                                                    || raw_mode.as_ref().map_or(false, |m| {
                                                        let u = m.to_uppercase();
                                                        u.contains("MAYHEM") || u.contains("KIWI")
                                                    })
                                                    || s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map_or(false, |q| {
                                                        let u = q.game_mode.to_uppercase();
                                                        u.contains("MAYHEM") || u.contains("KIWI") || q.id == 2400
                                                    });

                                                let is_aram = q_id == Some(450)
                                                    || q_id == Some(2400)
                                                    || m_id == Some(12)
                                                    || is_mayhem
                                                    || raw_mode.as_ref().map_or(false, |m| {
                                                        let u = m.to_uppercase();
                                                        u.contains("ARAM") || u.contains("KIWI") || u.contains("MAYHEM")
                                                    })
                                                    || s.game_data.as_ref().and_then(|g| g.queue.as_ref()).map_or(false, |q| {
                                                        let u = q.game_mode.to_uppercase();
                                                        u.contains("ARAM") || u.contains("KIWI") || u.contains("MAYHEM") || q.id == 450 || q.id == 2400
                                                    });

                                                *shared.current_game_mode.lock().unwrap() = raw_mode.clone();
                                                *shared.current_queue_id.lock().unwrap() = q_id;

                                                let mode_info = serde_json::json!({
                                                    "game_mode": raw_mode,
                                                    "queue_id": q_id,
                                                    "is_aram": is_aram,
                                                    "is_mayhem": is_mayhem,
                                                });
                                                let _ = app.emit("gameflow://game-mode", &mode_info);
                                            }
                                            if let Some(game_id) = ev.data.get("gameData").and_then(|g| g.get("gameId")).and_then(|id| id.as_u64()) {
                                                if game_id > 0 {
                                                    *shared.active_game_id.lock().unwrap() = Some(game_id);
                                                }
                                            }
                                            let current_phase = shared.gameflow_phase.lock().unwrap().clone();
                                            if is_in_match(&current_phase) {
                                                let got_live = check_liveclient_data(&app, &shared).await;
                                                if !got_live {
                                                    handle_gameflow_session(&app, &shared, Some(&lock), ev.data).await;
                                                }
                                            }
                                        } else if is_champ_select_session_uri(&ev.uri) {
                                            let is_404 = ev.data.get("httpStatus").and_then(|s| s.as_i64()) == Some(404);
                                            if ev.event_type == "Delete" || ev.data.is_null() || is_404 {
                                                let current_phase = shared.gameflow_phase.lock().unwrap().clone();
                                                if !is_in_match(&current_phase) {
                                                    tracing::info!(current_phase, "champ-select session closed and not in match; clearing session");
                                                    clear_session(&app, &shared);
                                                } else {
                                                    tracing::info!(current_phase, "champ-select session closed but match is starting/in-progress; preserving state");
                                                }
                                            } else {
                                                handle_session(&app, &shared, ev.data);
                                            }
                                        }
                                    }
                                }
                                Ok(Message::Close(_)) | Err(_) => break,
                                _ => {}
                            }
                        }
                    }
                }

                // Clear active match state on client disconnect so UI/pollers reset cleanly
                clear_session(&app, &shared);
                *shared.gameflow_phase.lock().unwrap() = "None".to_string();
                let _ = app.emit("gameflow://phase", "None");
            }
            Err(e) => tracing::warn!("LCU websocket connect failed: {e}"),
        }

        set_status(&app, &shared, ConnectionStatus::Searching);
        tracing::info!("LCU disconnected; retrying");
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

/// Tracks completed ban actions within a single champ-select session so a
/// pick-order swap (`localPlayerCellId` changing without rewriting historical
/// `actorCellId`s) cannot re-attribute a teammate's completed ban to the player.
#[derive(Debug, Default)]
pub struct SessionBanTracker {
    seen_session: bool,
    local_ban_settled: bool,
    foreign_completed_action_ids: std::collections::HashSet<i64>,
}

impl SessionBanTracker {
    pub fn reset(&mut self) {
        self.seen_session = false;
        self.local_ban_settled = false;
        self.foreign_completed_action_ids.clear();
    }

    /// Inspect a champ-select session snapshot and return `Some(champion_id)` at
    /// most once per session when the local player's own ban completes.
    pub fn observe_session(&mut self, session: &models::ChampSelectSession) -> Option<u32> {
        let local_cell = session.local_player_cell_id;
        if local_cell < 0 || !session.my_team.iter().any(|p| p.cell_id == local_cell) {
            return None;
        }

        let mut has_any_ban = false;
        let mut any_completed_ban = false;
        let mut all_bans_completed = true;
        let mut pick_or_reveal_active = false;

        for a in session.actions.iter().flatten() {
            if a.action_type == "ban" {
                has_any_ban = true;
                if a.completed {
                    any_completed_ban = true;
                    if a.actor_cell_id != local_cell {
                        self.foreign_completed_action_ids.insert(a.id);
                    }
                } else {
                    all_bans_completed = false;
                }
            } else if (a.action_type == "ten_bans_reveal" && a.completed)
                || (a.action_type == "pick" && (a.completed || a.is_in_progress))
            {
                pick_or_reveal_active = true;
            }
        }

        if !any_completed_ban {
            self.local_ban_settled = false;
            self.foreign_completed_action_ids.clear();
            self.seen_session = true;
            return None;
        }

        let first_observation = !self.seen_session;
        self.seen_session = true;

        // Attaching mid-draft after all bans are already completed and picks have
        // started cannot safely distinguish pre-swap vs post-swap `actorCellId`s.
        if first_observation && has_any_ban && all_bans_completed && pick_or_reveal_active {
            self.local_ban_settled = true;
            return None;
        }

        if self.local_ban_settled {
            return None;
        }

        for a in session.actions.iter().flatten() {
            if a.actor_cell_id == local_cell
                && a.action_type == "ban"
                && a.completed
                && !self.foreign_completed_action_ids.contains(&a.id)
            {
                self.local_ban_settled = true;
                if a.champion_id > 0 {
                    return Some(a.champion_id as u32);
                }
                return None;
            }
        }

        None
    }
}

pub fn is_champ_select_session_uri(uri: &str) -> bool {
    uri.trim_end_matches('/') == "/lol-champ-select/v1/session"
}

pub fn is_in_match(phase: &str) -> bool {
    matches!(phase, "ChampSelect" | "GameStart" | "InProgress" | "Reconnect")
}

pub fn is_tft_session(session: &models::GameflowSession) -> bool {
    if let Some(gd) = &session.game_data {
        if gd.game_mode.eq_ignore_ascii_case("TFT") || gd.game_mode.to_uppercase().contains("TFT") {
            return true;
        }
        if let Some(q) = &gd.queue {
            if q.game_mode.eq_ignore_ascii_case("TFT") || (q.id >= 1090 && q.id <= 1199) {
                return true;
            }
        }
    }
    if let Some(m) = &session.map {
        if m.game_mode.eq_ignore_ascii_case("TFT") || m.id == 22 {
            return true;
        }
    }
    false
}

struct LcuEvent {
    event_type: String,
    uri: String,
    data: serde_json::Value,
}

/// Extract `(eventType, uri, data)` from an `[8, "<event>", { data, eventType, uri, ... }]` frame.
fn parse_event(txt: &str) -> Option<LcuEvent> {
    let parsed: serde_json::Value = serde_json::from_str(txt).ok()?;
    let payload = parsed.as_array()?.get(2)?;
    let event_type = payload.get("eventType").and_then(|v| v.as_str()).unwrap_or("Update").to_string();
    let uri = payload.get("uri").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let data = payload.get("data").cloned().unwrap_or(serde_json::Value::Null);
    Some(LcuEvent { event_type, uri, data })
}

pub async fn check_liveclient_data(app: &AppHandle, shared: &Shared) -> bool {
    // 1. Check liveclient gamestats first to filter out TFT
    let live_stats = client::get_liveclient_gamestats().await.ok().flatten();
    if let Some(ref stats) = live_stats {
        if stats.game_mode.eq_ignore_ascii_case("TFT") || stats.game_mode.to_uppercase().contains("TFT") {
            tracing::info!(game_mode = %stats.game_mode, "ignoring active TFT match in Live Client API");
            return false;
        }
    }

    let players = match client::get_liveclient_playerlist().await {
        Ok(Some(p)) if !p.is_empty() => p,
        _ => return false,
    };

    // Extra guard: in TFT, 8 players typically have championName "Kai'Sa" or Little Legend mappings
    let kaisa_count = players.iter().filter(|p| p.champion_name.eq_ignore_ascii_case("Kai'Sa")).count();
    if players.len() == 8 && kaisa_count >= 4 {
        tracing::info!("ignoring 8-player TFT match detected from Live Client API (Kai'Sa / Little Legends)");
        return false;
    }

    // Active in-game ARAM & ARAM Mayhem detection from Live Client API
    let is_live_mayhem = live_stats.as_ref().map_or(false, |s| {
        let u = s.game_mode.to_uppercase();
        u.contains("MAYHEM") || u.contains("KIWI")
    });

    let is_live_aram = is_live_mayhem
        || live_stats.as_ref().map_or(false, |s| {
            s.map_number == 12 || s.map_name.contains("12") || s.game_mode.to_uppercase().contains("ARAM")
        })
        || players.iter().any(|p| {
            p.summoner_spells.as_ref().map_or(false, |spells| {
                let s1 = spells.summoner_spell_one.as_ref().map_or(false, |s| {
                    s.display_name.eq_ignore_ascii_case("Mark") || s.raw_display_name.contains("Mark") || s.raw_description.to_lowercase().contains("snowball")
                });
                let s2 = spells.summoner_spell_two.as_ref().map_or(false, |s| {
                    s.display_name.eq_ignore_ascii_case("Mark") || s.raw_display_name.contains("Mark") || s.raw_description.to_lowercase().contains("snowball")
                });
                s1 || s2
            })
        });

    if is_live_aram {
        let mode_str = if is_live_mayhem { "KIWI" } else { "ARAM" };
        let q_id = if is_live_mayhem { 2400 } else { 450 };
        *shared.current_game_mode.lock().unwrap() = Some(mode_str.to_string());
        *shared.current_queue_id.lock().unwrap() = Some(q_id);
        let _ = app.emit("gameflow://game-mode", serde_json::json!({
            "game_mode": mode_str,
            "queue_id": q_id,
            "is_aram": true,
            "is_mayhem": is_live_mayhem,
        }));
    }

    let active = client::get_liveclient_activeplayer().await.ok().flatten();

    let repo = shared.repo.lock().unwrap().clone();
    let existing_draft = shared.latest_draft.lock().unwrap().clone();

    if let Some(mut state) = draft::from_live_client(
        repo.as_ref(),
        &players,
        active.as_ref(),
        existing_draft.as_ref(),
    ) {
        if is_live_aram {
            state.is_aram = true;
            state.is_mayhem = is_live_mayhem;
            state.game_mode = Some((if is_live_mayhem { "KIWI" } else { "ARAM" }).to_string());
            state.queue_id = Some(if is_live_mayhem { 2400 } else { 450 });
        }
        if !state.allies.is_empty() || !state.enemies.is_empty() {
            // Re-apply any enemy role overrides
            {
                let mut overrides = shared.enemy_role_overrides.lock().unwrap();
                if !overrides.is_empty() {
                    let live_ids: std::collections::HashSet<u32> =
                        state.enemies.iter().map(|p| p.champion_id).collect();
                    overrides.retain(|id, _| live_ids.contains(id));
                    for pick in state.enemies.iter_mut() {
                        if let Some(role) = overrides.get(&pick.champion_id) {
                            pick.role = Some(*role);
                        }
                    }
                }
            }
            // Re-apply any ally role overrides
            {
                let mut overrides = shared.ally_role_overrides.lock().unwrap();
                if !overrides.is_empty() {
                    let live_ids: std::collections::HashSet<u32> =
                        state.allies.iter().map(|p| p.champion_id).collect();
                    overrides.retain(|id, _| live_ids.contains(id));
                    for pick in state.allies.iter_mut() {
                        if let Some(role) = overrides.get(&pick.champion_id) {
                            pick.role = Some(*role);
                            if pick.is_local {
                                state.local_role = Some(*role);
                            }
                        }
                    }
                }
            }

            tracing::info!(
                allies = state.allies.len(),
                enemies = state.enemies.len(),
                "in-game match state updated from Live Client API (port 2999)"
            );
            *shared.latest_draft.lock().unwrap() = Some(state.clone());
            let _ = app.emit("champ-select://update", &state);
            return true;
        }
    }
    false
}

fn clear_session(app: &AppHandle, shared: &Shared) {
    *shared.latest_draft.lock().unwrap() = None;
    shared.ban_tracker.lock().unwrap().reset();
    shared.weights.lock().unwrap().mode = crate::engine::weights::ScoringMode::Default;
    shared.enemy_role_overrides.lock().unwrap().clear();
    shared.ally_role_overrides.lock().unwrap().clear();
    let _ = app.emit("champ-select://update", None::<DraftState>);
    let _ = app.emit("recommendations://update", Vec::<crate::engine::Recommendation>::new());
    let _ = app.emit("scoring-mode://update", crate::engine::weights::ScoringMode::Default);
}

async fn handle_gameflow_session(
    app: &AppHandle,
    shared: &Shared,
    lock: Option<&lockfile::Lockfile>,
    data: serde_json::Value,
) {
    let session: models::GameflowSession = match serde_json::from_value(data) {
        Ok(s) => s,
        Err(e) => {
            tracing::debug!("ignoring non-gameflow-session payload: {e}");
            return;
        }
    };

    if is_tft_session(&session) {
        tracing::info!("ignoring TFT gameflow session");
        clear_session(app, shared);
        *shared.gameflow_phase.lock().unwrap() = "None".to_string();
        let _ = app.emit("gameflow://phase", "None");
        return;
    }

    let repo = shared.repo.lock().unwrap().clone();
    let local_profile = shared.profile.lock().unwrap().clone();
    let local_puuid = local_profile.as_ref().map(|p| p.puuid.as_str());
    let local_name = local_profile.as_ref().map(|p| p.display_name.as_str());
    let existing_draft = shared.latest_draft.lock().unwrap().clone();

    if let Some(mut state) = draft::from_gameflow(
        repo.as_ref(),
        &session,
        local_puuid,
        local_name,
        existing_draft.as_ref(),
    ) {
        // Resolve summoner names for picks missing player_name
        if let Some(gd) = &session.game_data {
            if gd.game_id > 0 {
                *shared.active_game_id.lock().unwrap() = Some(gd.game_id);
            }
            let mut champ_puuids: std::collections::HashMap<u32, String> = std::collections::HashMap::new();
            for p in gd.team_one.iter().chain(gd.team_two.iter()) {
                if p.champion_id > 0 && !p.puuid.is_empty() {
                    champ_puuids.insert(p.champion_id as u32, p.puuid.clone());
                }
            }
            for sel in &gd.player_champion_selections {
                if sel.champion_id > 0 && !sel.puuid.is_empty() {
                    champ_puuids.entry(sel.champion_id).or_insert_with(|| sel.puuid.clone());
                }
            }

            for pick in state.allies.iter_mut().chain(state.enemies.iter_mut()) {
                if pick.is_local && pick.player_name.is_none() {
                    if let Some(lp) = &local_profile {
                        pick.player_name = Some(lp.display_name.clone());
                        continue;
                    }
                }
                if pick.player_name.is_none() {
                    if let (Some(lock), Some(puuid)) = (lock, champ_puuids.get(&pick.champion_id)) {
                        if let Ok(Some(name)) = client::get_summoner_by_puuid(lock, puuid).await {
                            pick.player_name = Some(name);
                        }
                    }
                }
            }
        }
        // Re-apply any enemy role overrides
        {
            let mut overrides = shared.enemy_role_overrides.lock().unwrap();
            if !overrides.is_empty() {
                let live_ids: std::collections::HashSet<u32> =
                    state.enemies.iter().map(|p| p.champion_id).collect();
                overrides.retain(|id, _| live_ids.contains(id));
                for pick in state.enemies.iter_mut() {
                    if let Some(role) = overrides.get(&pick.champion_id) {
                        pick.role = Some(*role);
                    }
                }
            }
        }
        // Re-apply any ally role overrides
        {
            let mut overrides = shared.ally_role_overrides.lock().unwrap();
            if !overrides.is_empty() {
                let live_ids: std::collections::HashSet<u32> =
                    state.allies.iter().map(|p| p.champion_id).collect();
                overrides.retain(|id, _| live_ids.contains(id));
                for pick in state.allies.iter_mut() {
                    if let Some(role) = overrides.get(&pick.champion_id) {
                        pick.role = Some(*role);
                        if pick.is_local {
                            state.local_role = Some(*role);
                        }
                    }
                }
            }
        }

        tracing::info!(
            allies = state.allies.len(),
            enemies = state.enemies.len(),
            "in-game match state updated from gameflow"
        );

        *shared.latest_draft.lock().unwrap() = Some(state.clone());
        let _ = app.emit("champ-select://update", &state);
    }
}

/// Normalise → score → emit. This is the heart of Phase 1/2 wiring.
fn handle_session(app: &AppHandle, shared: &Shared, data: serde_json::Value) {
    let session: models::ChampSelectSession = match serde_json::from_value(data) {
        Ok(s) => s,
        Err(e) => {
            tracing::debug!("ignoring non-session payload: {e}");
            return;
        }
    };

    if session.my_team.is_empty() && session.their_team.is_empty() {
        clear_session(app, shared);
        return;
    }

    // If starting a brand new champ select session, reset scoring mode to Default
    let is_new_session = shared.latest_draft.lock().unwrap().is_none();
    if is_new_session {
        shared.weights.lock().unwrap().mode = crate::engine::weights::ScoringMode::Default;
        let _ = app.emit("scoring-mode://update", crate::engine::weights::ScoringMode::Default);
    }

    let active_puuid = shared
        .profile
        .lock()
        .unwrap()
        .as_ref()
        .map(|p| p.puuid.clone())
        .filter(|p| !p.trim().is_empty());

    // Track local player's ban if completed in this session.
    // Guards against missing/spectator cell IDs (-1), verifies local_cell belongs
    // to my_team, and prevents pick-order swaps from attributing teammates' bans.
    let local_cell = session.local_player_cell_id;
    let recorded_champ = {
        let mut tracker = shared.ban_tracker.lock().unwrap();
        tracker.observe_session(&session)
    };
    if let Some(champion_id) = recorded_champ {
        tracing::info!(champion_id, local_cell, "recording completed player ban");
        let suggestions = crate::data::store::record_ban_for(active_puuid.as_deref(), champion_id);
        let _ = app.emit("bans://updated", &suggestions);
    }

    let repo = shared.repo.lock().unwrap().clone();
    let mut state = draft::from_session_for(repo.as_ref(), &session, active_puuid.as_deref());
    state.game_mode = shared.current_game_mode.lock().unwrap().clone();
    state.queue_id = *shared.current_queue_id.lock().unwrap();

    let is_aram_from_session = session.bench_enabled
        || session.rerolls_remaining > 0
        || !session.bench_champions.is_empty()
        || session.my_team.iter().chain(session.their_team.iter()).any(|p| p.spell1_id == 32 || p.spell2_id == 32);

    let is_mayhem_from_mode = state.queue_id == Some(2400)
        || state.game_mode.as_ref().map_or(false, |m| {
            let u = m.to_uppercase();
            u.contains("MAYHEM") || u.contains("KIWI")
        });

    state.is_mayhem = is_mayhem_from_mode;
    state.is_aram = state.queue_id == Some(450)
        || state.queue_id == Some(2400)
        || is_mayhem_from_mode
        || state.game_mode.as_ref().map_or(false, |m| {
            let u = m.to_uppercase();
            u.contains("ARAM") || u.contains("KIWI") || u.contains("MAYHEM")
        })
        || is_aram_from_session;

    if state.is_aram {
        if state.game_mode.is_none() {
            let default_mode = if state.is_mayhem { "KIWI" } else { "ARAM" };
            state.game_mode = Some(default_mode.to_string());
            *shared.current_game_mode.lock().unwrap() = Some(default_mode.to_string());
        }
        if state.queue_id.is_none() {
            let default_qid = if state.is_mayhem { 2400 } else { 450 };
            state.queue_id = Some(default_qid);
            *shared.current_queue_id.lock().unwrap() = Some(default_qid);
        }
        let _ = app.emit("gameflow://game-mode", serde_json::json!({
            "game_mode": state.game_mode,
            "queue_id": state.queue_id,
            "is_aram": true,
            "is_mayhem": state.is_mayhem,
        }));
    }

    // Re-apply any manual enemy-role reassignments from the draft board, since
    // `state` above is rebuilt from scratch on every session push. Overrides
    // for champions no longer present (game ended / new draft) are dropped.
    {
        let mut overrides = shared.enemy_role_overrides.lock().unwrap();
        if !overrides.is_empty() {
            let live_ids: std::collections::HashSet<u32> =
                state.enemies.iter().map(|p| p.champion_id).collect();
            overrides.retain(|id, _| live_ids.contains(id));
            for pick in state.enemies.iter_mut() {
                if let Some(role) = overrides.get(&pick.champion_id) {
                    pick.role = Some(*role);
                }
            }
        }
    }
    // Re-apply any manual ally-role reassignments
    {
        let mut overrides = shared.ally_role_overrides.lock().unwrap();
        if !overrides.is_empty() {
            let live_ids: std::collections::HashSet<u32> =
                state.allies.iter().map(|p| p.champion_id).collect();
            overrides.retain(|id, _| live_ids.contains(id));
            for pick in state.allies.iter_mut() {
                if let Some(role) = overrides.get(&pick.champion_id) {
                    pick.role = Some(*role);
                    if pick.is_local {
                        state.local_role = Some(*role);
                    }
                }
            }
        }
    }

    // Phase 1 deliverable: log champ-select state changes to the console.
    tracing::info!(
        role = ?state.local_role,
        allies = state.allies.len(),
        enemies = state.enemies.len(),
        bans = state.bans.len(),
        "champ-select update"
    );

    let recs = {
        let weights = shared.weights.lock().unwrap();
        engine::recommend(repo.as_ref(), &state, &weights)
    };

    *shared.latest_draft.lock().unwrap() = Some(state.clone());
    let _ = app.emit("champ-select://update", &state);
    let _ = app.emit("recommendations://update", &recs);
}

fn set_status(app: &AppHandle, shared: &Shared, status: ConnectionStatus) {
    // Note (Issue #40): Do not drop `shared.profile` on disconnect.
    // The last connected account is preserved across sessions until a new account logs in.
    *shared.connection.lock().unwrap() = status.clone();
    let _ = app.emit("lcu://connection", &status);
}

fn spawn_live_client_poller(app: &AppHandle, shared: &Shared) {
    if shared.live_poller_running.swap(true, Ordering::SeqCst) {
        tracing::debug!("live client poller already active; skipping duplicate spawn");
        return;
    }

    let app_poller = app.clone();
    let shared_poller = shared.clone();
    tauri::async_runtime::spawn(async move {
        struct PollerGuard(std::sync::Arc<std::sync::atomic::AtomicBool>);
        impl Drop for PollerGuard {
            fn drop(&mut self) {
                self.0.store(false, Ordering::SeqCst);
            }
        }
        let _guard = PollerGuard(shared_poller.live_poller_running.clone());

        for _ in 0..1800 {
            tokio::time::sleep(Duration::from_secs(2)).await;
            let p = shared_poller.gameflow_phase.lock().unwrap().clone();
            if !is_in_match(&p) {
                break;
            }
            if p == "GameStart" || p == "InProgress" || p == "Reconnect" {
                check_liveclient_data(&app_poller, &shared_poller).await;
            }
        }
    });
}

async fn fetch_and_emit_post_game(
    app: AppHandle,
    shared: Shared,
    lock: lockfile::Lockfile,
    hint_game_id: Option<u64>,
) {
    if shared.post_game_fetching.swap(true, Ordering::SeqCst) {
        tracing::debug!("post-game fetch task already in progress; skipping duplicate trigger");
        return;
    }

    struct FetchGuard(std::sync::Arc<std::sync::atomic::AtomicBool>);
    impl Drop for FetchGuard {
        fn drop(&mut self) {
            self.0.store(false, Ordering::SeqCst);
        }
    }
    let _guard = FetchGuard(shared.post_game_fetching.clone());

    let mut target_game_id = hint_game_id.or_else(|| *shared.active_game_id.lock().unwrap());
    tracing::info!(?target_game_id, "starting post-game match fetch loop");

    // Retry up to 15 times with 2-second intervals (total ~30s) to wait for Riot LCU match ingestion
    for retry in 0..15 {
        if retry > 0 {
            tokio::time::sleep(Duration::from_millis(2000)).await;
        } else {
            tokio::time::sleep(Duration::from_millis(500)).await;
        }

        // If target_game_id is not yet known, attempt to discover it via eog-stats-block
        if target_game_id.is_none() {
            if let Ok(Some(eog)) = client::get_eog_stats(&lock).await {
                if let Some(id) = eog.get("gameId").and_then(|id| id.as_u64()) {
                    if id > 0 {
                        target_game_id = Some(id);
                        *shared.active_game_id.lock().unwrap() = Some(id);
                        tracing::info!(id, "resolved target game ID from eog-stats-block");
                    }
                }
            }
        }

        // 1. If we know the exact game ID, fetch game detail directly WITHOUT touching match history list
        if let Some(target_id) = target_game_id {
            if let Ok(Some(game_detail)) = client::get_local_game_detail(&lock, target_id).await {
                let already_emitted = {
                    let current = shared.latest_post_game.lock().unwrap();
                    if let Some(ref cur) = *current {
                        cur.get("game").and_then(|g| g.get("gameId")).and_then(|id| id.as_u64()) == Some(target_id)
                    } else {
                        false
                    }
                };

                if !already_emitted {
                    let timeline = client::get_local_game_timeline(&lock, target_id).await.ok().flatten();
                    let res = serde_json::json!({
                        "source": "lcu",
                        "game": game_detail,
                        "timeline": timeline,
                    });
                    *shared.latest_post_game.lock().unwrap() = Some(res.clone());
                    let _ = app.emit("post-game://update", &res);
                    tracing::info!(?target_id, "emitted post-game update directly from game detail");
                }
                return;
            }
            // CRITICAL: While target_id is known, DO NOT call get_local_matches!
            // Doing so before Riot's match-history database replicates poisons the LCU cache,
            // hiding the match in the official League Client's match history tab until restart.
            continue;
        }

        // 2. Fallback only if NO game ID was found even after several retries (> 10s wait)
        if retry >= 5 {
            if let Ok(Some(matches_val)) = client::get_local_matches(&lock, 0, 1).await {
                let games = matches_val
                    .get("games")
                    .and_then(|g| g.get("games"))
                    .and_then(|g| g.as_array());

                if let Some(games_list) = games {
                    if let Some(game) = games_list.first() {
                        let game_id = game.get("gameId").and_then(|id| id.as_u64());

                        let already_emitted = {
                            let current = shared.latest_post_game.lock().unwrap();
                            if let Some(ref cur) = *current {
                                cur.get("game").and_then(|g| g.get("gameId")).and_then(|id| id.as_u64()) == game_id
                            } else {
                                false
                            }
                        };

                        if !already_emitted {
                            let timeline = if let Some(gid) = game_id {
                                client::get_local_game_timeline(&lock, gid).await.ok().flatten()
                            } else {
                                None
                            };
                            let res = serde_json::json!({
                                "source": "lcu",
                                "game": game,
                                "timeline": timeline,
                            });
                            *shared.latest_post_game.lock().unwrap() = Some(res.clone());
                            let _ = app.emit("post-game://update", &res);
                            tracing::info!(?game_id, "emitted post-game update from local match history fallback");
                        }
                        return;
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn champ_select_session_uri_ignores_sub_endpoints() {
        assert!(is_champ_select_session_uri("/lol-champ-select/v1/session"));
        assert!(is_champ_select_session_uri("/lol-champ-select/v1/session/"));
        assert!(!is_champ_select_session_uri("/lol-champ-select/v1/session/timer"));
        assert!(!is_champ_select_session_uri("/lol-champ-select/v1/sfx-notifications"));
        assert!(!is_champ_select_session_uri("/lol-champ-select/v1/session/my-selection"));
        assert!(!is_champ_select_session_uri("/lol-champ-select/v1/bannable-champion-ids"));
    }

    #[test]
    fn missing_local_player_cell_id_defaults_to_minus_one() {
        let session: models::ChampSelectSession = serde_json::from_str(
            r#"{
                "myTeam": [{"cellId": 0, "championId": 0}],
                "actions": [[{"id": 1, "actorCellId": 0, "championId": 127, "completed": true, "type": "ban"}]]
            }"#,
        )
        .unwrap();
        assert_eq!(session.local_player_cell_id, -1);
    }

    #[test]
    fn pick_order_swap_does_not_record_teammate_ban() {
        let mut tracker = SessionBanTracker::default();

        let make_session = |local_cell: i64, local_ban_done: bool, kat_done: bool, pick_started: bool| {
            models::ChampSelectSession {
                local_player_cell_id: local_cell,
                my_team: vec![
                    models::PlayerSlot { cell_id: 1, ..Default::default() },
                    models::PlayerSlot { cell_id: 3, ..Default::default() },
                ],
                actions: vec![
                    vec![
                        models::Action {
                            id: 1,
                            actor_cell_id: 1,
                            champion_id: if kat_done { 55 } else { 0 },
                            completed: kat_done,
                            is_in_progress: !kat_done,
                            action_type: "ban".to_string(),
                        },
                        models::Action {
                            id: 3,
                            actor_cell_id: 3,
                            champion_id: if local_ban_done { 412 } else { 0 },
                            completed: local_ban_done,
                            is_in_progress: !local_ban_done,
                            action_type: "ban".to_string(),
                        },
                    ],
                    vec![models::Action {
                        id: 100,
                        actor_cell_id: -1,
                        champion_id: 0,
                        completed: pick_started,
                        is_in_progress: false,
                        action_type: "ten_bans_reveal".to_string(),
                    }],
                ],
                ..Default::default()
            }
        };

        assert_eq!(tracker.observe_session(&make_session(3, false, true, false)), None);
        assert_eq!(tracker.observe_session(&make_session(3, true, true, false)), Some(412));
        // Accept pick-order swap: localPlayerCellId moves from 3 -> 1, historical action id 1 still has actorCellId 1 -> 55
        assert_eq!(tracker.observe_session(&make_session(1, true, true, true)), None);
        // New champ-select session with zero completed bans resets cleanly
        assert_eq!(tracker.observe_session(&make_session(5, false, false, false)), None);
    }
}

