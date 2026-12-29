pub mod audio;
pub mod lyrics;
pub mod media;

use serde::Serialize;
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Debug, Clone, Serialize)]
pub struct TrackSyncPayload {
    pub track: media::TrackInfo,
    pub lyrics: Option<lyrics::LrcResponse>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MediaPositionPayload {
    #[serde(rename = "positionMs")]
    pub position_ms: i64,
    #[serde(rename = "isPlaying")]
    pub is_playing: bool,
    #[serde(rename = "playbackRate")]
    pub playback_rate: f64,
}

#[tauri::command]
fn set_click_through(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(enabled)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn start_window_drag(window: WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn open_settings_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        Ok(())
    } else {
        Err("Settings window not found".into())
    }
}

#[tauri::command]
fn close_settings_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.hide();
        Ok(())
    } else {
        Err("Settings window not found".into())
    }
}

#[tauri::command]
fn get_hud_position(app: AppHandle) -> Result<(i32, i32), String> {
    if let Some(win) = app.get_webview_window("main") {
        let factor = win.scale_factor().unwrap_or(1.0);
        let pos = win.outer_position().map_err(|e| e.to_string())?;
        let logical = pos.to_logical::<f64>(factor);
        Ok((logical.x.round() as i32, logical.y.round() as i32))
    } else {
        Err("Main HUD window not found".into())
    }
}

#[tauri::command]
fn set_hud_position(app: AppHandle, x: i32, y: i32) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.set_position(tauri::Position::Logical(tauri::LogicalPosition {
            x: x as f64,
            y: y as f64,
        }))
        .map_err(|e| e.to_string())?;
        Ok(())
    } else {
        Err("Main HUD window not found".into())
    }
}

#[tauri::command]
fn get_current_media_track() -> Option<media::TrackInfo> {
    media::get_current_track()
}

#[tauri::command]
async fn fetch_lyrics(
    title: String,
    artist: String,
    duration_sec: Option<i64>,
) -> Result<lyrics::LrcResponse, String> {
    lyrics::query_lrclib(&title, &artist, duration_sec).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let audio_engine = Arc::new(audio::AudioEngine::new());
    let audio_engine_clone = audio_engine.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            set_click_through,
            start_window_drag,
            open_settings_window,
            close_settings_window,
            get_hud_position,
            set_hud_position,
            get_current_media_track,
            fetch_lyrics
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            // Explicitly ensure shadow is disabled on Windows for clean transparency, always on top, and hidden from taskbar
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_shadow(false);
                let _ = win.set_always_on_top(true);
                let _ = win.set_skip_taskbar(true);
            }

            // Ensure settings window hides on close rather than destroying the webview
            if let Some(settings_win) = app.get_webview_window("settings") {
                let sw = settings_win.clone();
                settings_win.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = sw.hide();
                    }
                });
            }

            // Build Organized Clean Tray Menu (Minimal root menu with organized submenus)
            let preset_1 = MenuItem::with_id(app, "preset_1", "Slot 1 (Load)", true, None::<&str>)?;
            let preset_2 = MenuItem::with_id(app, "preset_2", "Slot 2 (Load)", true, None::<&str>)?;
            let preset_3 = MenuItem::with_id(app, "preset_3", "Slot 3 (Load)", true, None::<&str>)?;
            let preset_4 = MenuItem::with_id(app, "preset_4", "Slot 4 (Load)", true, None::<&str>)?;
            let presets_submenu = Submenu::with_items(
                app,
                "⚡ Presets",
                true,
                &[&preset_1, &preset_2, &preset_3, &preset_4],
            )?;

            let adjust_position = MenuItem::with_id(app, "adjust_position", "📍 Adjust Position (Drag)", true, None::<&str>)?;
            let toggle_ghost = MenuItem::with_id(app, "toggle_ghost", "👻 Toggle Ghost (Click-Through)", true, None::<&str>)?;
            let toggle_backdrop = MenuItem::with_id(app, "toggle_backdrop", "🔲 Toggle Background Card", true, None::<&str>)?;
            let toggle_beat = MenuItem::with_id(app, "toggle_beat", "🎵 Toggle Beat Bounce", true, None::<&str>)?;
            let hud_controls_submenu = Submenu::with_items(
                app,
                "🎛️ HUD Controls",
                true,
                &[&adjust_position, &toggle_ghost, &toggle_backdrop, &toggle_beat],
            )?;

            let settings_item = MenuItem::with_id(app, "settings", "⚙️ Settings...", true, None::<&str>)?;
            let search_item = MenuItem::with_id(app, "search", "🔍 Search Song...", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Exit Ripple", true, None::<&str>)?;

            let tray_menu = Menu::with_items(app, &[
                &settings_item,
                &presets_submenu,
                &hud_controls_submenu,
                &search_item,
                &quit_item,
            ])?;

            let tray_handle = handle.clone();
            if let Some(icon) = app.default_window_icon() {
                let _ = TrayIconBuilder::new()
                    .icon(icon.clone())
                    .menu(&tray_menu)
                    .tooltip("Ripple - 3D Floating Lyrics")
                    .on_menu_event(move |_app, event| {
                        match event.id().as_ref() {
                            "settings" => {
                                if let Some(settings_win) = tray_handle.get_webview_window("settings") {
                                    let _ = settings_win.unminimize();
                                    let _ = settings_win.show();
                                    let _ = settings_win.set_focus();
                                }
                                let _ = tray_handle.emit("tray-open-settings", ());
                            }
                            "search" => {
                                if let Some(settings_win) = tray_handle.get_webview_window("settings") {
                                    let _ = settings_win.unminimize();
                                    let _ = settings_win.show();
                                    let _ = settings_win.set_focus();
                                }
                                let _ = tray_handle.emit("open-search-tab", ());
                                let _ = tray_handle.emit("tray-open-search", ());
                            }
                            "adjust_position" => {
                                let _ = tray_handle.emit("tray-adjust-position", ());
                            }
                            "toggle_ghost" => {
                                let _ = tray_handle.emit("tray-toggle-ghost", ());
                            }
                            "toggle_backdrop" => {
                                let _ = tray_handle.emit("tray-toggle-backdrop", ());
                            }
                            "toggle_beat" => {
                                let _ = tray_handle.emit("tray-toggle-beat", ());
                            }
                            "preset_1" => {
                                let _ = tray_handle.emit("tray-load-preset", 1);
                            }
                            "preset_2" => {
                                let _ = tray_handle.emit("tray-load-preset", 2);
                            }
                            "preset_3" => {
                                let _ = tray_handle.emit("tray-load-preset", 3);
                            }
                            "preset_4" => {
                                let _ = tray_handle.emit("tray-load-preset", 4);
                            }
                            "quit" => {
                                std::process::exit(0);
                            }
                            _ => {}
                        }
                    })
                    .build(app);
            }

            // Start audio beat engine
            audio_engine_clone.start(handle.clone());

            // Start background OS media monitor loop
            let monitor_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                let mut last_title = String::new();
                let mut last_artist = String::new();
                let mut last_position = -1i64;
                let mut last_playing = false;
                let active_track_key = Arc::new(std::sync::Mutex::new(String::new()));

                loop {
                    match media::get_current_track() {
                        Some(track) => {
                            let track_changed = track.title != last_title || track.artist != last_artist;
                            let state_changed = track.is_playing != last_playing;
                            let pos_changed = track.position_ms != last_position;

                            if track_changed {
                                last_title = track.title.clone();
                                last_artist = track.artist.clone();
                                last_position = track.position_ms;
                                last_playing = track.is_playing;

                                let track_key = format!("{}|{}", track.title, track.artist);
                                if let Ok(mut guard) = active_track_key.lock() {
                                    *guard = track_key.clone();
                                }

                                // Emit immediate track sync without lyrics so UI updates instantly
                                let _ = monitor_handle.emit(
                                    "track-sync",
                                    &TrackSyncPayload {
                                        track: track.clone(),
                                        lyrics: None,
                                    },
                                );

                                // Decouple lyrics::query_lrclib from the 250ms polling loop by spawning it
                                // on a separate Tokio task so network latency never freezes media tracking
                                let lyrics_handle = monitor_handle.clone();
                                let track_clone = track.clone();
                                let active_key = active_track_key.clone();
                                let current_key = track_key;
                                tauri::async_runtime::spawn(async move {
                                    let dur_sec = if track_clone.duration_ms > 0 {
                                        Some(track_clone.duration_ms / 1000)
                                    } else {
                                        None
                                    };

                                    let query_result = lyrics::query_lrclib(&track_clone.title, &track_clone.artist, dur_sec).await;
                                    // Discard stale lyrics if the user has already changed tracks or closed the session
                                    if let Ok(guard) = active_key.lock()
                                        && *guard != current_key
                                    {
                                        return;
                                    }

                                    let lyrics_res = match query_result {
                                        Ok(cached) => Some(cached),
                                        Err(_) => {
                                            // When no lyrics are found on LRCLIB (phonk / vocal-less / instrumental tracks),
                                            // emit explicit instrumental payload so the UI knows search concluded with no lyrics
                                            Some(lyrics::LrcResponse {
                                                id: None,
                                                track_name: Some(track_clone.title.clone()),
                                                artist_name: Some(track_clone.artist.clone()),
                                                album_name: Some(track_clone.album.clone()),
                                                duration: dur_sec.map(|d| d as f64),
                                                instrumental: Some(true),
                                                plain_lyrics: None,
                                                synced_lyrics: None,
                                                lyricsfile: None,
                                            })
                                        }
                                    };

                                    let payload = TrackSyncPayload {
                                        track: track_clone,
                                        lyrics: lyrics_res,
                                    };
                                    let _ = lyrics_handle.emit("track-sync", &payload);
                                });
                            } else if state_changed || pos_changed {
                                last_playing = track.is_playing;
                                last_position = track.position_ms;

                                // Use a lightweight position payload for media-position to avoid re-transmitting large base64 thumbnails over IPC
                                let pos_payload = MediaPositionPayload {
                                    position_ms: track.position_ms,
                                    is_playing: track.is_playing,
                                    playback_rate: track.playback_rate,
                                };
                                let _ = monitor_handle.emit("media-position", &pos_payload);
                            }
                        }
                        None => {
                            // When media::get_current_track() returns None (player closed/exited),
                            // emit a media-position update with is_playing: false and reset last_title
                            // and last_artist so phantom playback stops.
                            if last_playing || !last_title.is_empty() {
                                last_title.clear();
                                last_artist.clear();
                                last_position = 0;
                                last_playing = false;

                                if let Ok(mut guard) = active_track_key.lock() {
                                    guard.clear();
                                }

                                let pos_payload = MediaPositionPayload {
                                    position_ms: 0,
                                    is_playing: false,
                                    playback_rate: 1.0,
                                };
                                let _ = monitor_handle.emit("media-position", &pos_payload);
                            }
                        }
                    }

                    tokio::time::sleep(Duration::from_millis(250)).await;
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_media_position_payload_serialization() {
        let payload = MediaPositionPayload {
            position_ms: 12345,
            is_playing: true,
            playback_rate: 1.0,
        };
        let json = serde_json::to_string(&payload).unwrap();
        assert!(json.contains("\"positionMs\":12345"));
        assert!(json.contains("\"isPlaying\":true"));
        assert!(json.contains("\"playbackRate\":1.0"));
    }

    #[test]
    fn test_lrc_response_with_lyricsfile_deserialization() {
        let json = r#"{
            "id": 1,
            "trackName": "Song",
            "artistName": "Artist",
            "syncedLyrics": "[00:01.00] Line 1",
            "lyricsfile": "lines:\n  - text: 'Line 1'\n    start_ms: 1000\n    end_ms: 4000"
        }"#;
        let resp: lyrics::LrcResponse = serde_json::from_str(json).unwrap();
        assert_eq!(resp.track_name.as_deref(), Some("Song"));
        assert!(resp.lyricsfile.is_some());
        assert!(resp.lyricsfile.unwrap().contains("start_ms: 1000"));
    }

    #[test]
    fn test_stereo_to_mono_downmix() {
        let stereo_f32 = [0.5f32, -0.5f32, 1.0f32, 1.0f32];
        let channels = 2;
        let mono: Vec<f32> = stereo_f32
            .chunks_exact(channels)
            .map(|chunk| chunk.iter().copied().sum::<f32>() / channels as f32)
            .collect();
        assert_eq!(mono.len(), 2);
        assert!((mono[0] - 0.0f32).abs() < 1e-6);
        assert!((mono[1] - 1.0f32).abs() < 1e-6);
    }

    #[test]
    fn test_i16_to_f32_mono_downmix() {
        let stereo_i16 = [16384i16, 16384i16];
        let channels = 2;
        let mono: Vec<f32> = stereo_i16
            .chunks_exact(channels)
            .map(|chunk| chunk.iter().map(|&s| s as f32 / 32768.0).sum::<f32>() / channels as f32)
            .collect();
        assert_eq!(mono.len(), 1);
        assert!((mono[0] - 0.5f32).abs() < 1e-4);
    }

    #[test]
    fn test_audio_buffer_overflow_clear_without_drain() {
        let mut buf: Vec<f32> = Vec::with_capacity(2048);
        buf.resize(2000, 0.1f32);
        let new_samples = vec![0.2f32; 100];
        if buf.len() + new_samples.len() > 2048 {
            buf.clear();
        }
        buf.extend(new_samples);
        assert_eq!(buf.len(), 100);
        assert!((buf[0] - 0.2f32).abs() < 1e-6);
    }

    #[test]
    fn test_lyrics_race_condition_guard() {
        let active_key = Arc::new(std::sync::Mutex::new(String::from("Song A|Artist A")));
        let current_request_key = String::from("Song A|Artist A");

        // Song A still playing: guard allows lyrics emission
        let should_emit = active_key.lock().unwrap().as_str() == current_request_key.as_str();
        assert!(should_emit);

        // User skips to Song B while Song A's lyrics are in-flight
        *active_key.lock().unwrap() = String::from("Song B|Artist B");

        // Late-arriving Song A lyrics must be dropped
        let should_emit_late = active_key.lock().unwrap().as_str() == current_request_key.as_str();
        assert!(!should_emit_late);
    }

    #[test]
    fn test_instrumental_fallback_payload() {
        let resp = lyrics::LrcResponse {
            id: None,
            track_name: Some("Kordhell - Murder In My Mind".into()),
            artist_name: Some("Kordhell".into()),
            album_name: Some("Phonk Drift".into()),
            duration: Some(150.0),
            instrumental: Some(true),
            plain_lyrics: None,
            synced_lyrics: None,
            lyricsfile: None,
        };
        assert_eq!(resp.instrumental, Some(true));
        assert!(resp.synced_lyrics.is_none());
        assert!(resp.lyricsfile.is_none());
    }

    #[test]
    fn test_plausible_match_validation() {
        let valid_item = lyrics::LrcResponse {
            id: Some(10),
            track_name: Some("Murder In My Mind".into()),
            artist_name: Some("Kordhell".into()),
            album_name: None,
            duration: Some(150.0),
            instrumental: Some(false),
            plain_lyrics: None,
            synced_lyrics: Some("[00:01.00] test".into()),
            lyricsfile: None,
        };
        assert!(lyrics::is_plausible_match(&valid_item, "Murder In My Mind", "Kordhell"));

        // Suffix stripped match (e.g. Sped Up on SMTC vs base track on LRCLIB)
        assert!(lyrics::is_plausible_match(&valid_item, "Murder In My Mind (Sped Up)", "Kordhell"));
        assert!(lyrics::is_plausible_match(&valid_item, "Murder In My Mind [Official Audio]", "Kordhell"));
        assert!(lyrics::is_plausible_match(&valid_item, "Murder In My Mind - Sped Up", "Kordhell"));

        // YouTube SMTC single-line title match where artist is generic ("YouTube" or "Google Chrome")
        assert!(lyrics::is_plausible_match(&valid_item, "Kordhell - Murder In My Mind", "YouTube"));
        assert!(lyrics::is_plausible_match(&valid_item, "Kordhell - Murder In My Mind", "Google Chrome"));

        // Same artist but completely different song title must NOT match (prevents cross-song lyrics pollution)
        let other_song_item = lyrics::LrcResponse {
            id: Some(11),
            track_name: Some("Live Another Day".into()),
            artist_name: Some("Kordhell".into()),
            album_name: None,
            duration: Some(140.0),
            instrumental: Some(false),
            plain_lyrics: None,
            synced_lyrics: Some("[00:01.00] live another day lyrics".into()),
            lyricsfile: None,
        };
        assert!(!lyrics::is_plausible_match(&other_song_item, "Murder In My Mind", "Kordhell"));

        let bogus_item = lyrics::LrcResponse {
            id: Some(99),
            track_name: Some("Random Pop Song".into()),
            artist_name: Some("Completely Unrelated Artist".into()),
            album_name: None,
            duration: Some(200.0),
            instrumental: Some(false),
            plain_lyrics: None,
            synced_lyrics: Some("[00:01.00] wrong song lyrics".into()),
            lyricsfile: None,
        };
        assert!(!lyrics::is_plausible_match(&bogus_item, "Murder In My Mind", "Kordhell"));
    }

    #[test]
    fn test_extrapolated_position_accuracy_and_resume_guard() {
        const FILETIME_EPOCH: i64 = 116_444_736_000_000_000;
        let update_unix_ms = 1_700_000_000_000i64;
        let update_filetime = FILETIME_EPOCH + (update_unix_ms * 10_000);

        // 1. Standard active playback with 300ms elapsed
        let pos1 = media::calculate_extrapolated_position(
            10_000,
            180_000,
            true,
            1.0,
            update_filetime,
            update_unix_ms + 300,
            media::ExtrapolationMode::Standard,
        );
        assert_eq!(pos1, 10_300);

        // 2. Playback paused: must freeze exactly at raw position without extrapolation
        let pos_paused = media::calculate_extrapolated_position(
            10_000,
            180_000,
            false,
            1.0,
            update_filetime,
            update_unix_ms + 300,
            media::ExtrapolationMode::Frozen,
        );
        assert_eq!(pos_paused, 10_000);

        // 3. Multi-tick stale resume tracking:
        let mut tracker = media::SessionSyncTracker::default();
        let track_key = "Song|Artist";

        // Tick A: Paused at position 10,000ms
        let mode_a = tracker.update(track_key, false, update_filetime, update_unix_ms);
        assert_eq!(mode_a, media::ExtrapolationMode::Frozen);

        // Song sits paused for 30 seconds (30,000ms)
        let resume_unix_ms = update_unix_ms + 30_000;

        // Tick B: User unpauses at +30s (SMTC timeline filetime has NOT updated yet)
        let mode_b = tracker.update(track_key, true, update_filetime, resume_unix_ms);
        assert_eq!(mode_b, media::ExtrapolationMode::ResumedElapsed(0));
        let pos_b = media::calculate_extrapolated_position(
            10_000,
            180_000,
            true,
            1.0,
            update_filetime,
            resume_unix_ms,
            mode_b,
        );
        assert_eq!(pos_b, 10_000, "Position right at resume must match raw position");

        // Tick C: 250ms later, SMTC filetime STILL has not updated from Windows
        let mode_c = tracker.update(track_key, true, update_filetime, resume_unix_ms + 250);
        assert_eq!(mode_c, media::ExtrapolationMode::ResumedElapsed(250));
        let pos_c = media::calculate_extrapolated_position(
            10_000,
            180_000,
            true,
            1.0,
            update_filetime,
            resume_unix_ms + 250,
            mode_c,
        );
        assert_eq!(pos_c, 10_250, "Must smoothly extrapolate resume elapsed without 30s jump!");

        // Tick D: 500ms later, SMTC updates its timeline with fresh filetime
        let fresh_filetime = FILETIME_EPOCH + ((resume_unix_ms + 500) * 10_000);
        let mode_d = tracker.update(track_key, true, fresh_filetime, resume_unix_ms + 500);
        assert_eq!(mode_d, media::ExtrapolationMode::Standard);
        let pos_d = media::calculate_extrapolated_position(
            10_500,
            180_000,
            true,
            1.0,
            fresh_filetime,
            resume_unix_ms + 500,
            mode_d,
        );
        assert_eq!(pos_d, 10_500, "Must seamlessly transition to standard extrapolation");

        // 4. Runaway extrapolation cap (e.g. 60s freeze clamped to 15s)
        let pos_runaway = media::calculate_extrapolated_position(
            10_000,
            180_000,
            true,
            1.0,
            update_filetime,
            update_unix_ms + 60_000,
            media::ExtrapolationMode::Standard,
        );
        assert_eq!(pos_runaway, 25_000, "Elapsed time must be capped at 15,000ms");

        // 5. Clamped to duration
        let pos_duration = media::calculate_extrapolated_position(
            179_900,
            180_000,
            true,
            1.0,
            update_filetime,
            update_unix_ms + 1000,
            media::ExtrapolationMode::Standard,
        );
        assert_eq!(pos_duration, 180_000, "Position must clamp to duration");
    }

    #[test]
    fn test_sliding_audio_buffer_and_beat_cooldown_decay() {
        let mut buf: Vec<f32> = (0..1800).map(|i| i as f32).collect();
        let incoming: Vec<f32> = (1800..2280).map(|i| i as f32).collect(); // 480 samples
        audio::push_sliding_samples(&mut buf, &incoming, 2048);
        assert_eq!(buf.len(), 2048);
        assert_eq!(buf[0], 232.0);
        assert_eq!(buf[2047], 2279.0);

        // Oversized incoming slice clamps cleanly to newest max_cap samples
        let huge: Vec<f32> = (0..3000).map(|i| i as f32).collect();
        audio::push_sliding_samples(&mut buf, &huge, 2048);
        assert_eq!(buf.len(), 2048);
        assert_eq!(buf[0], 952.0);
        assert_eq!(buf[2047], 2999.0);

        // Beat cooldown prevents 30Hz threshold chatter and decays intensity smoothly
        let mut avg = 0.15f32;
        let mut intensity = 0.0f32;
        let mut cooldown = 10u32;

        // First strong kick triggers beat
        assert!(audio::step_beat_detector(true, 0.70, &mut avg, &mut intensity, &mut cooldown));
        assert!((intensity - 0.70).abs() < 1e-5);
        assert_eq!(cooldown, 0);

        // Next 4 ticks (within 132ms cooldown) must NOT re-trigger even with high bass, and intensity decays smoothly
        for _ in 0..4 {
            let prev = intensity;
            assert!(!audio::step_beat_detector(true, 0.75, &mut avg, &mut intensity, &mut cooldown));
            assert!(intensity > 0.0 && intensity < prev, "Intensity must decay smoothly without dropping to 0");
        }

        // After 4 ticks cooldown completes (cooldown == 4), new kick can trigger
        assert!(audio::step_beat_detector(true, 0.90, &mut avg, &mut intensity, &mut cooldown));
    }

    #[test]
    fn test_moderate_volume_beat_detection_and_noise_rejection() {
        let mut avg = 0.06f32;
        let mut intensity = 0.0f32;
        let mut cooldown = 4u32;

        // Quiet background hum / silence must NOT trigger beat
        assert!(!audio::step_beat_detector(true, 0.03, &mut avg, &mut intensity, &mut cooldown));
        assert!(!audio::step_beat_detector(true, 0.0, &mut avg, &mut intensity, &mut cooldown));

        // Moderate-volume music kick (bass = 0.12 over avg ~0.05) MUST trigger beat
        assert!(audio::step_beat_detector(true, 0.12, &mut avg, &mut intensity, &mut cooldown));
        assert!((intensity - 0.12).abs() < 1e-5);
    }

    #[test]
    fn test_sanitize_playback_rate() {
        assert_eq!(media::sanitize_playback_rate(1.0), 1.0);
        assert_eq!(media::sanitize_playback_rate(1.25), 1.25);
        assert_eq!(media::sanitize_playback_rate(0.0), 1.0);
        assert_eq!(media::sanitize_playback_rate(-0.5), 1.0);
        assert_eq!(media::sanitize_playback_rate(f64::NAN), 1.0);
        assert_eq!(media::sanitize_playback_rate(f64::INFINITY), 1.0);
    }

    #[test]
    fn test_fft_skips_dc_bin_zero() {
        use rustfft::num_complex::Complex;
        const FFT_SIZE: usize = 512;
        let mut spectrum = vec![Complex { re: 0.0f32, im: 0.0f32 }; FFT_SIZE];

        // Inject massive DC offset in bin 0 only — must NOT leak into bass, mid, treble, or bars[0]
        spectrum[0] = Complex { re: 512.0, im: 0.0 };
        let (bass, mid, treble, bars) = audio::extract_fft_bands_and_bars(&spectrum, FFT_SIZE);
        assert_eq!(bass, 0.0, "DC bin 0 must not leak into bass");
        assert_eq!(mid, 0.0, "DC bin 0 must not leak into mid");
        assert_eq!(treble, 0.0, "DC bin 0 must not leak into treble");
        assert!(bars.iter().all(|&b| b == 0.0), "DC bin 0 must not populate spectrum bars");

        // Verify bin 1 feeds bass and bars[0], bin 8 feeds mid, bin 32 feeds treble
        spectrum[1] = Complex { re: 128.0, im: 0.0 };
        spectrum[8] = Complex { re: 64.0, im: 0.0 };
        spectrum[32] = Complex { re: 64.0, im: 0.0 };
        let (bass2, mid2, treble2, bars2) = audio::extract_fft_bands_and_bars(&spectrum, FFT_SIZE);
        assert!(bass2 > 0.0, "Bin 1 must drive bass energy");
        assert!(mid2 > 0.0, "Bin 8 must drive mid energy");
        assert!(treble2 > 0.0, "Bin 32 must drive treble energy");
        assert!(bars2[0] > 0.0, "Bin 1 must still populate bar 0");
    }

    #[test]
    fn test_non_finite_fft_and_beat_detector_recovery() {
        use rustfft::num_complex::Complex;
        const FFT_SIZE: usize = 512;
        let mut spectrum = vec![Complex { re: 0.0f32, im: 0.0f32 }; FFT_SIZE];
        spectrum[1] = Complex { re: f32::NAN, im: 0.0 };
        spectrum[8] = Complex { re: f32::INFINITY, im: 0.0 };
        spectrum[32] = Complex { re: 64.0, im: f32::NEG_INFINITY };

        let (bass, mid, treble, bars) = audio::extract_fft_bands_and_bars(&spectrum, FFT_SIZE);
        assert!(bass.is_finite() && bass == 0.0, "NaN bin must not poison bass");
        assert!(mid.is_finite() && mid == 0.0, "Inf bin must not poison mid");
        assert!(treble.is_finite() && treble == 0.0, "NegInf bin must not poison treble");
        assert!(bars.iter().all(|b| b.is_finite() && *b == 0.0), "Non-finite bins must not poison spectrum bars");

        let mut avg = 0.06f32;
        let mut intensity = 0.0f32;
        let mut cooldown = 10u32;
        assert!(!audio::step_beat_detector(true, f32::NAN, &mut avg, &mut intensity, &mut cooldown));
        assert!(avg.is_finite(), "rolling_bass_avg must remain finite after NaN bass input");
        assert!(audio::step_beat_detector(true, 0.25, &mut avg, &mut intensity, &mut cooldown), "Beat detector must still recover on valid bass");
    }
}
