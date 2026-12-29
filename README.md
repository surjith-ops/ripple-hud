# Ripple HUD

An always-on-top, transparent, click-through Windows desktop overlay for real-time synced lyrics and audio-reactive visuals, built with **Tauri v2**, **Rust**, **React 19**, and **TypeScript**.

## Demo

> **[Watch Demo Video (`docs/media/Ripple.mp4`)](docs/media/Ripple.mp4)** *(2.66 MB — opens in GitHub's video viewer)*

---

## Features

- **Windows Media Tracking (SMTC):** Polls Windows System Media Transport Controls (`Windows.Media.Control`) across Spotify, YouTube Music, Chrome, Edge, and other desktop media players with album-art thumbnail extraction and monotonic pause/resume timeline smoothing.
- **Synced Lyrics via LRCLIB:** Fetches line-synced and word-synced `.lrc` lyrics from [LRCLIB](https://lrclib.net/), cleans noisy browser/player track titles, provides an in-app **Search & Test** browser, and supports real-time sync offset calibration (`Bluetooth -180ms`, `Speakers -30ms`, `Studio 0ms`, and `±10/25/50ms` nudges).
- **Live Audio Beat Reactivity:** Captures system playback audio via WASAPI loopback (`cpal`) and runs a 512-point FFT (`rustfft`) to compute bass/mid/treble energy, a 12-band spectrum, and cooldown-gated beat triggers.
- **4 Visual HUD Modes & 3 Text Movement Styles:**
  - **Container Modes:** Classic Floating HUD, Dynamic Island Notch Pill, Kinetic Scatter (TikTok Style), and Ender Pixel (3D Voxel Relief).
  - **Movement Modes:** Word Pop Spotlight, Single Word Cinema, and Progressive Word Flow.
- **Japanese-to-Romaji Transliteration:** Built-in Hiragana, Katakana, and common Kanji transliteration engine with `Dual`, `Romaji`, and `Original` display modes while preserving word-level timing.
- **Adaptive Colors & Presets:** Extracts vibrant colors from track cover art (`Auto Cover Pop`), supports custom color modes and Ender Pixel palettes (`Auto Album Harmony`, `Retro Arcade`, `Cyber Synth`, `Matrix Terminal`, `Amethyst Void`, `Nether Flame`), and includes 4 saved layout/style preset slots.
- **Ghost Click-Through & System Tray:** Dual-window design featuring a transparent always-on-top overlay (skipped from the taskbar) and a dark Settings window accessible from the Windows notification tray.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + Shift + P` | Toggle HUD Positioning / Move mode |
| `Ctrl + ,` or `Ctrl + Shift + O` | Open Settings window |
| `Ctrl + Shift + F` | Open Lyrics Search tab |
| `Ctrl + [` / `Ctrl + ]` | Shift lyrics sync offset `-20ms` / `+20ms` |
| `Ctrl + \` | Reset lyrics sync offset to `0ms` |

---

## Tech Stack

- **Desktop & Backend (Rust / Tauri v2):** `tauri` (`tray-icon`), `tauri-plugin-opener`, `windows` (`Media_Control`, Win32 UI), `cpal`, `rustfft`, `reqwest`, `tokio`, `serde`, `serde_json`, `base64`
- **Frontend (React / Vite):** React 19, TypeScript, Vite 8, Tailwind CSS v4, Framer Motion, Lucide React, Canvas Confetti, `@tauri-apps/api`

---

## Getting Started (Windows)

### Prerequisites

- **OS:** Windows 10 or Windows 11 (uses Windows SMTC & WebView2)
- **Node.js:** v20+ recommended
- **Rust:** Stable toolchain via [rustup](https://rustup.rs/) + Visual Studio C++ Build Tools

### Clone & Run in Development

```bash
git clone https://github.com/surjith-ops/ripple-hud.git
cd ripple-hud
npm install
npm run tauri dev
```

### Build Production Bundle

```bash
npm run tauri build
```

---

## Verification & Diagnostics

- **Frontend Typecheck & Vite Build:**
  ```bash
  npm run build
  ```
- **Rust Unit Tests (SMTC timeline extrapolation, FFT bands, beat cooldown, LRCLIB matching):**
  ```bash
  cargo test --manifest-path src-tauri/Cargo.toml
  ```
- **Inspect Active Windows Media Sessions:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/test_smtc.ps1
  ```

---

## Project Structure

```text
.
├── index.html                  # Root HTML entry (supports transparent HUD & dark Settings window)
├── package.json                # Frontend scripts & dependencies
├── vite.config.ts              # Vite + Tailwind v4 configuration
├── LICENSE                     # MIT License
├── docs/
│   └── media/
│       └── Ripple.mp4          # Demo clip showing Ripple HUD in action
├── scripts/
│   └── test_smtc.ps1           # PowerShell diagnostic script for inspecting Windows SMTC sessions
├── tests/
│   └── verify_fixes.ts         # TypeScript logic & SettingsWindow SSR verification tests
├── src/
│   ├── App.tsx                 # Main transparent lyrics overlay & IPC/clock coordinator
│   ├── main.tsx                # Window router (main HUD vs. settings window)
│   ├── components/
│   │   ├── Floating3DLyrics.tsx
│   │   ├── DynamicPillHUD.tsx
│   │   ├── KineticScatterHUD.tsx
│   │   ├── WordPopHUD.tsx
│   │   ├── PositioningHeader.tsx
│   │   ├── SearchModal.tsx
│   │   ├── SettingsModal.tsx
│   │   └── SettingsWindow.tsx  # Multi-tab settings, presets, timing & LRCLIB search UI
│   ├── types/
│   │   └── hud.ts              # HUD state types, defaults & phonk/instrumental helpers
│   └── utils/
│       ├── clock.ts            # Monotonic playback clock with drift compensation
│       ├── colorExtractor.ts   # Cover-art dominant/pop color extraction
│       ├── graphemes.ts        # Unicode grapheme segmentation
│       ├── lrcParser.ts        # Line & enhanced word-level LRC parser
│       ├── presets.ts          # 4 preset slots & defaults
│       ├── romaji.ts           # Japanese-to-Romaji transliteration
│       ├── waveMotion.ts       # Audio beat envelope smoothing
│       └── windowPlacement.ts  # Window sizing, snapping & position persistence
└── src-tauri/
    ├── Cargo.toml              # Rust dependencies & release profile
    ├── tauri.conf.json         # Tauri window, bundle & icon config
    ├── capabilities/           # Tauri v2 window/event permissions
    ├── icons/                  # App & tray icons
    └── src/
        ├── main.rs             # Windows binary entrypoint
        ├── lib.rs              # Tauri setup, tray menu, SMTC loop & Rust unit tests
        ├── audio.rs            # WASAPI loopback capture (cpal) & FFT beat detection
        ├── lyrics.rs           # LRCLIB API client & track/artist matching
        └── media.rs            # Windows SMTC polling & timeline extrapolation
```

---

## License

Released under the [MIT License](LICENSE) by **surjith k**.
