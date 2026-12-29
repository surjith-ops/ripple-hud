use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    #[serde(rename = "albumArtUrl")]
    pub album_art_url: Option<String>,
    #[serde(rename = "durationMs")]
    pub duration_ms: i64,
    #[serde(rename = "positionMs")]
    pub position_ms: i64,
    #[serde(rename = "isPlaying")]
    pub is_playing: bool,
    #[serde(rename = "playbackRate")]
    pub playback_rate: f64,
    #[serde(rename = "appId")]
    pub app_id: String,
    #[serde(rename = "lastUpdatedTimestamp")]
    pub last_updated_timestamp: u64,
}

#[derive(Debug, Clone, Default)]
pub struct SessionSyncTracker {
    pub track_key: String,
    pub is_playing: bool,
    pub paused_filetime: i64,
    pub resume_start_ms: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExtrapolationMode {
    Standard,
    Frozen,
    ResumedElapsed(i64),
}

impl SessionSyncTracker {
    pub fn update(
        &mut self,
        track_key: &str,
        is_playing: bool,
        last_updated_filetime: i64,
        now_unix_ms: i64,
    ) -> ExtrapolationMode {
        if self.track_key != track_key {
            self.track_key = track_key.to_string();
            self.is_playing = is_playing;
            self.paused_filetime = if !is_playing { last_updated_filetime } else { 0 };
            self.resume_start_ms = None;
            return if is_playing {
                ExtrapolationMode::Standard
            } else {
                ExtrapolationMode::Frozen
            };
        }

        if !is_playing {
            self.is_playing = false;
            self.paused_filetime = last_updated_filetime;
            self.resume_start_ms = None;
            return ExtrapolationMode::Frozen;
        }

        // is_playing is true
        if !self.is_playing {
            // Transition from paused -> playing
            self.is_playing = true;
            self.resume_start_ms = Some(now_unix_ms);
        }

        // If we have a recorded pause filetime, check if SMTC has published an updated timeline
        if self.paused_filetime > 0 && last_updated_filetime > 0 && last_updated_filetime <= self.paused_filetime {
            // Timeline is still stale from before the pause!
            // Extrapolate smoothly from when playback resumed to eliminate multi-second forward jumps.
            let resume_ms = self.resume_start_ms.unwrap_or(now_unix_ms);
            let elapsed = (now_unix_ms - resume_ms).max(0);
            ExtrapolationMode::ResumedElapsed(elapsed)
        } else {
            // Timeline has refreshed or was never stale
            self.paused_filetime = 0;
            self.resume_start_ms = None;
            ExtrapolationMode::Standard
        }
    }
}

pub fn sanitize_playback_rate(raw_rate: f64) -> f64 {
    if raw_rate.is_finite() && raw_rate > 0.0 {
        raw_rate
    } else {
        1.0
    }
}

pub fn calculate_extrapolated_position(
    raw_position_ms: i64,
    duration_ms: i64,
    is_playing: bool,
    playback_rate: f64,
    last_updated_filetime: i64,
    now_unix_ms: i64,
    mode: ExtrapolationMode,
) -> i64 {
    if !is_playing || playback_rate <= 0.0 || mode == ExtrapolationMode::Frozen {
        return raw_position_ms;
    }

    let elapsed_ms = match mode {
        ExtrapolationMode::ResumedElapsed(elapsed) => elapsed.clamp(0, 15_000),
        ExtrapolationMode::Standard => {
            const FILETIME_TO_UNIX_OFFSET_100NS: i64 = 116_444_736_000_000_000;
            if last_updated_filetime <= FILETIME_TO_UNIX_OFFSET_100NS {
                0
            } else {
                let last_updated_ms = (last_updated_filetime - FILETIME_TO_UNIX_OFFSET_100NS) / 10_000;
                (now_unix_ms - last_updated_ms).clamp(0, 15_000)
            }
        }
        ExtrapolationMode::Frozen => 0,
    };

    let extrapolated = raw_position_ms + (elapsed_ms as f64 * playback_rate) as i64;
    if duration_ms > 0 {
        extrapolated.min(duration_ms)
    } else {
        extrapolated
    }
}

#[cfg(target_os = "windows")]
pub fn get_current_track() -> Option<TrackInfo> {
    windows_smtc::get_current_track()
}

#[cfg(not(target_os = "windows"))]
pub fn get_current_track() -> Option<TrackInfo> {
    None
}

#[cfg(target_os = "windows")]
mod windows_smtc {
    use super::TrackInfo;
    use base64::Engine;
    use std::sync::Mutex;
    use std::time::{SystemTime, UNIX_EPOCH};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

    struct ComGuard(bool);
    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe {
                    CoUninitialize();
                }
            }
        }
    }

    struct ThumbnailCache {
        track_key: String,
        album_art_url: Option<String>,
    }

    static THUMBNAIL_CACHE: Mutex<Option<ThumbnailCache>> = Mutex::new(None);
    static SYNC_TRACKER: Mutex<Option<super::SessionSyncTracker>> = Mutex::new(None);

    fn get_best_session(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
    ) -> Option<GlobalSystemMediaTransportControlsSession> {
        let mut fallback_session: Option<GlobalSystemMediaTransportControlsSession> = None;

        // First check the current/primary session
        if let Ok(session) = manager.GetCurrentSession()
            && let Ok(props_op) = session.TryGetMediaPropertiesAsync()
            && let Ok(props) = props_op.get()
        {
            let title = props.Title().unwrap_or_default().to_string();
            if !title.is_empty() {
                let is_playing = session
                    .GetPlaybackInfo()
                    .ok()
                    .and_then(|info| info.PlaybackStatus().ok())
                    .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                    .unwrap_or(false);

                if is_playing {
                    return Some(session);
                }
                fallback_session = Some(session);
            }
        }

        // Fall back to manager.GetSessions() for multi-app playback support
        if let Ok(sessions) = manager.GetSessions() {
            let count = sessions.Size().unwrap_or(0);

            for i in 0..count {
                if let Ok(session) = sessions.GetAt(i)
                    && let Ok(props_op) = session.TryGetMediaPropertiesAsync()
                    && let Ok(props) = props_op.get()
                {
                    let title = props.Title().unwrap_or_default().to_string();
                    if !title.is_empty() {
                        // Prioritize an actively playing session
                        if let Ok(info) = session.GetPlaybackInfo()
                            && let Ok(status) = info.PlaybackStatus()
                            && status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing
                        {
                            return Some(session);
                        }
                        if fallback_session.is_none() {
                            fallback_session = Some(session);
                        }
                    }
                }
            }
        }

        fallback_session
    }

    fn read_thumbnail(media_props: &GlobalSystemMediaTransportControlsSessionMediaProperties) -> Option<String> {
        if let Ok(thumbnail_ref) = media_props.Thumbnail()
            && let Ok(stream_async) = thumbnail_ref.OpenReadAsync()
            && let Ok(stream) = stream_async.get()
            && let Ok(size) = stream.Size()
            && size > 0
            && size < 5_000_000
            && let Ok(reader) = DataReader::CreateDataReader(&stream)
            && let Ok(load_op) = reader.LoadAsync(size as u32)
            && load_op.get().is_ok()
        {
            let mut buffer = vec![0u8; size as usize];
            if reader.ReadBytes(&mut buffer).is_ok() {
                let b64 = base64::engine::general_purpose::STANDARD.encode(&buffer);
                return Some(format!("data:image/jpeg;base64,{}", b64));
            }
        }
        None
    }

    pub fn get_current_track() -> Option<TrackInfo> {
        // Ensure COM is initialized on this thread with automatic RAII uninitialization
        let _com_guard = {
            let res = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            ComGuard(res.is_ok())
        };

        let manager_async = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().ok()?;
        let manager = manager_async.get().ok()?;
        let session = get_best_session(&manager)?;

        let media_props_async = session.TryGetMediaPropertiesAsync().ok()?;
        let media_props = media_props_async.get().ok()?;

        let title = media_props.Title().unwrap_or_default().to_string();
        if title.is_empty() {
            return None;
        }

        let artist = media_props.Artist().unwrap_or_default().to_string();
        let album = media_props.AlbumTitle().unwrap_or_default().to_string();
        let app_id = session.SourceAppUserModelId().unwrap_or_default().to_string();

        let track_key = format!("{}|{}|{}", title, artist, album);

        // Only read/encode the thumbnail to Base64 when the track actually changes
        let album_art_url = {
            let mut cache_guard = THUMBNAIL_CACHE.lock().unwrap();
            if let Some(ref cache) = *cache_guard {
                if cache.track_key == track_key && cache.album_art_url.is_some() {
                    cache.album_art_url.clone()
                } else if cache.track_key == track_key && cache.album_art_url.is_none() {
                    // Retry once in case thumbnail stream was buffering
                    let new_art = read_thumbnail(&media_props);
                    if new_art.is_some() {
                        *cache_guard = Some(ThumbnailCache {
                            track_key: track_key.clone(),
                            album_art_url: new_art.clone(),
                        });
                    }
                    new_art
                } else {
                    let new_art = read_thumbnail(&media_props);
                    *cache_guard = Some(ThumbnailCache {
                        track_key: track_key.clone(),
                        album_art_url: new_art.clone(),
                    });
                    new_art
                }
            } else {
                let new_art = read_thumbnail(&media_props);
                *cache_guard = Some(ThumbnailCache {
                    track_key: track_key.clone(),
                    album_art_url: new_art.clone(),
                });
                new_art
            }
        };

        let playback_info = session.GetPlaybackInfo().ok();
        let is_playing = playback_info
            .as_ref()
            .and_then(|p| p.PlaybackStatus().ok())
            .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);
        let raw_playback_rate = playback_info
            .as_ref()
            .and_then(|p| p.PlaybackRate().ok())
            .and_then(|r| r.Value().ok())
            .unwrap_or(1.0);
        let playback_rate = super::sanitize_playback_rate(raw_playback_rate);

        let timeline = session.GetTimelineProperties().ok();
        let duration_ms = timeline.as_ref().and_then(|t| t.EndTime().ok()).map(|d| d.Duration / 10_000).unwrap_or(0);
        let raw_position_ms = timeline.as_ref().and_then(|t| t.Position().ok()).map(|d| d.Duration / 10_000).unwrap_or(0);

        let last_updated_filetime = timeline
            .as_ref()
            .and_then(|t| t.LastUpdatedTime().ok())
            .map(|d| d.UniversalTime)
            .unwrap_or(0);

        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;

        let extrapolation_mode = {
            let mut tracker_guard = SYNC_TRACKER.lock().unwrap();
            let tracker = tracker_guard.get_or_insert_with(Default::default);
            tracker.update(&track_key, is_playing, last_updated_filetime, now_ms)
        };

        let position_ms = super::calculate_extrapolated_position(
            raw_position_ms,
            duration_ms,
            is_playing,
            playback_rate,
            last_updated_filetime,
            now_ms,
            extrapolation_mode,
        );

        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        Some(TrackInfo {
            title,
            artist,
            album,
            album_art_url,
            duration_ms,
            position_ms,
            is_playing,
            playback_rate,
            app_id,
            last_updated_timestamp: now_ms,
        })
    }
}
