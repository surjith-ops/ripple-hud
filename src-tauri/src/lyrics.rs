use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

static HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .user_agent("RippleHUD/0.1.0 (https://github.com/surjith-ops/ripple-hud)")
        .build()
        .unwrap_or_default()
});

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LrcResponse {
    pub id: Option<i64>,
    #[serde(rename = "trackName")]
    pub track_name: Option<String>,
    #[serde(rename = "artistName")]
    pub artist_name: Option<String>,
    #[serde(rename = "albumName")]
    pub album_name: Option<String>,
    pub duration: Option<f64>,
    pub instrumental: Option<bool>,
    #[serde(rename = "plainLyrics")]
    pub plain_lyrics: Option<String>,
    #[serde(rename = "syncedLyrics")]
    pub synced_lyrics: Option<String>,
    #[serde(rename = "lyricsfile")]
    pub lyricsfile: Option<String>,
}

pub fn clean_str(s: &str) -> String {
    let lower = s.trim().to_lowercase();
    // Strip all bracketed/parenthetical phrases e.g. (Sped Up), [Official Audio]
    let mut cleaned = String::with_capacity(lower.len());
    let mut depth_round: usize = 0;
    let mut depth_square: usize = 0;
    for ch in lower.chars() {
        match ch {
            '(' => depth_round += 1,
            ')' => depth_round = depth_round.saturating_sub(1),
            '[' => depth_square += 1,
            ']' => depth_square = depth_square.saturating_sub(1),
            _ => {
                if depth_round == 0 && depth_square == 0 {
                    cleaned.push(ch);
                }
            }
        }
    }

    let trimmed = cleaned.trim();
    // Also strip common trailing suffixes after " - " (e.g. "Song - Sped Up", "Song - Remix")
    if let Some((base, suffix)) = trimmed.rsplit_once(" - ") {
        let s_lower = suffix.trim();
        if s_lower.contains("sped up")
            || s_lower.contains("slowed")
            || s_lower.contains("remix")
            || s_lower.contains("official")
            || s_lower.contains("audio")
            || s_lower.contains("video")
            || s_lower.contains("version")
            || s_lower.contains("edit")
        {
            return base.trim().to_string();
        }
    }
    trimmed.to_string()
}

const GENERIC_PLAYERS: &[&str] = &[
    "youtube",
    "google chrome",
    "chrome",
    "spotify",
    "brave",
    "edge",
    "msedge",
    "firefox",
    "opera",
];

pub fn is_generic_artist(artist: &str) -> bool {
    let a = artist.trim().to_lowercase();
    a.is_empty() || GENERIC_PLAYERS.iter().any(|&p| a == p || a.starts_with(p))
}

pub fn is_plausible_match(candidate: &LrcResponse, req_title: &str, req_artist: &str) -> bool {
    let req_t = req_title.trim().to_lowercase();
    let req_a = req_artist.trim().to_lowercase();

    let cand_t = candidate.track_name.as_deref().unwrap_or("").trim().to_lowercase();
    let cand_a = candidate.artist_name.as_deref().unwrap_or("").trim().to_lowercase();

    if req_t.is_empty() && req_a.is_empty() {
        return false;
    }

    let req_t_clean = clean_str(&req_t);
    let cand_t_clean = clean_str(&cand_t);

    // If req_artist is generic (e.g. "YouTube", "Chrome") and title has " - " (e.g. "Kordhell - Murder In My Mind")
    if is_generic_artist(&req_a) {
        if let Some((p1, p2)) = req_t.split_once(" - ") {
            let p1_c = clean_str(p1);
            let p2_c = clean_str(p2);
            let match_order1 = (cand_a.contains(&p1_c) || p1_c.contains(&cand_a))
                && (cand_t.contains(&p2_c) || p2_c.contains(&cand_t) || cand_t_clean.contains(&p2_c) || p2_c.contains(&cand_t_clean));
            let match_order2 = (cand_a.contains(&p2_c) || p2_c.contains(&cand_a))
                && (cand_t.contains(&p1_c) || p1_c.contains(&cand_t) || cand_t_clean.contains(&p1_c) || p1_c.contains(&cand_t_clean));
            if match_order1 || match_order2 {
                return true;
            }
        }
        // Direct title match
        return (!req_t.is_empty() && (cand_t.contains(&req_t) || req_t.contains(&cand_t)))
            || (!req_t_clean.is_empty() && (cand_t_clean.contains(&req_t_clean) || req_t_clean.contains(&cand_t_clean)));
    }

    let artist_match = !cand_a.is_empty() && (cand_a.contains(&req_a) || req_a.contains(&cand_a));
    let mut title_match = (!req_t.is_empty() && !cand_t.is_empty() && (cand_t.contains(&req_t) || req_t.contains(&cand_t)))
        || (!req_t_clean.is_empty() && !cand_t_clean.is_empty() && (cand_t_clean.contains(&req_t_clean) || req_t_clean.contains(&cand_t_clean)));

    // Handle titles formatted like "Artist - Title" where artist is already matched
    if !title_match && req_t.contains(" - ")
        && let Some((p1, p2)) = req_t.split_once(" - ")
    {
        let p1_c = clean_str(p1);
        let p2_c = clean_str(p2);
        if (cand_t.contains(&p1_c) || p1_c.contains(&cand_t) || cand_t_clean.contains(&p1_c) || p1_c.contains(&cand_t_clean))
            || (cand_t.contains(&p2_c) || p2_c.contains(&cand_t) || cand_t_clean.contains(&p2_c) || p2_c.contains(&cand_t_clean))
        {
            title_match = true;
        }
    }

    title_match && artist_match
}

pub async fn query_lrclib(title: &str, artist: &str, duration_sec: Option<i64>) -> Result<LrcResponse, String> {
    let client = &*HTTP_CLIENT;

    // Check if artist is generic (e.g. YouTube, Chrome) and title contains " - "
    if is_generic_artist(artist)
        && let Some((p1, p2)) = title.split_once(" - ")
    {
        let p1_c = clean_str(p1);
        let p2_c = clean_str(p2);

        // Attempt 1: p1 is Artist, p2 is Title
        let url1 = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(&p2_c),
            urlencoding::encode(&p1_c)
        );
        if let Ok(r) = client.get(&url1).send().await
            && r.status().is_success()
            && let Ok(data) = r.json::<LrcResponse>().await
        {
            return Ok(data);
        }

        // Attempt 2: p2 is Artist, p1 is Title
        let url2 = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(&p1_c),
            urlencoding::encode(&p2_c)
        );
        if let Ok(r) = client.get(&url2).send().await
            && r.status().is_success()
            && let Ok(data) = r.json::<LrcResponse>().await
        {
            return Ok(data);
        }
    }

    let mut url = format!(
        "https://lrclib.net/api/get?track_name={}&artist_name={}",
        urlencoding::encode(title),
        urlencoding::encode(artist)
    );

    if let Some(dur) = duration_sec {
        url.push_str(&format!("&duration={}", dur));
    }

    let resp = client.get(&url).send().await;

    match resp {
        Ok(r) if r.status().is_success() => {
            let data = r.json::<LrcResponse>().await.map_err(|e| e.to_string())?;
            Ok(data)
        }
        _ => {
            // Fallback to search endpoint with validation to prevent false lyric matches on instrumental/phonk tracks
            let search_query = if is_generic_artist(artist) {
                title.to_string()
            } else {
                format!("{} {}", title, artist)
            };
            let search_url = format!(
                "https://lrclib.net/api/search?q={}",
                urlencoding::encode(&search_query)
            );
            let s_resp = client.get(&search_url).send().await.map_err(|e| e.to_string())?;
            if s_resp.status().is_success() {
                let items = s_resp.json::<Vec<LrcResponse>>().await.map_err(|e| e.to_string())?;
                if let Some(matched) = items.into_iter().find(|item| is_plausible_match(item, title, artist)) {
                    return Ok(matched);
                }
            }
            Err("No lyrics found on LRCLIB".to_string())
        }
    }
}

// Simple internal urlencode helper without extra crate dependency
mod urlencoding {
    pub fn encode(data: &str) -> String {
        let mut encoded = String::new();
        for b in data.bytes() {
            match b {
                b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    encoded.push(b as char);
                }
                b' ' => encoded.push('+'),
                _ => encoded.push_str(&format!("%{:02X}", b)),
            }
        }
        encoded
    }
}
