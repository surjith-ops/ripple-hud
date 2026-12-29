import { useState, useEffect, useRef } from 'react';
import { TrackInfo, LyricsData, AudioBeatData, HUDSettings, DEFAULT_SETTINGS, TrackSyncPayload, MediaPositionPayload, isPhonkTrack, isInstrumentalText } from './types/hud';
import { PlaybackClock } from './utils/clock';
import { stepAudioBeatFrame, nextBeatTarget, BeatEnvelopeState } from './utils/waveMotion';
import { parseLRC, getActiveLineIndex } from './utils/lrcParser';
import { extractPopColorFromImage, getGlowFromColor, getFallbackPopColorForTrack } from './utils/colorExtractor';
import { applyWindowSize, restoreSavedPosition, getCurrentWindowPosition, saveWindowPosition, nudgeWindowPosition } from './utils/windowPlacement';
import { getSavedPresets, applyPresetToHUD } from './utils/presets';
import { transliterateLyricLines } from './utils/romaji';
import { Floating3DLyrics } from './components/Floating3DLyrics';
import { DynamicPillHUD } from './components/DynamicPillHUD';
import { KineticScatterHUD } from './components/KineticScatterHUD';
import { WordPopHUD } from './components/WordPopHUD';
import { PositioningHeader } from './components/PositioningHeader';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';

const INITIAL_DEMO_LRC = `
[00:00.00] <00:00.00> Play <00:00.50> any <00:01.00> song <00:01.50> on <00:02.00> Spotify <00:02.50> or <00:03.00> YouTube
[00:03.80] <00:03.80> Ripple <00:04.40> HUD <00:05.00> floats <00:05.60> in <00:06.20> 3D <00:06.80> across <00:07.40> your <00:08.00> screen
[00:09.00] <00:09.00> Press <00:09.60> Ctrl+Shift+P <00:10.50> to <00:11.20> toggle <00:12.00> text <00:12.60> beat
[00:13.50] <00:13.50> Right-click <00:14.20> the <00:14.80> taskbar <00:15.40> tray <00:16.00> icon <00:16.60> for <00:17.20> settings
`;

export function App() {
  const [settings, setSettings] = useState<HUDSettings>(() => {
    try {
      const saved = localStorage.getItem('snowman_hud_settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [track, setTrack] = useState<TrackInfo>({
    title: 'Ripple 3D HUD',
    artist: 'Listening for Spotify / YT Music...',
    album: '3D Floating Overlay',
    durationMs: 20000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  });

  const [lyrics, setLyrics] = useState<LyricsData>(() => {
    let parsed = parseLRC(INITIAL_DEMO_LRC);
    return {
      trackTitle: 'Ripple 3D HUD',
      artistName: 'Listening for Spotify / YT Music...',
      isSynced: true,
      isWordSynced: true,
      rawLyrics: INITIAL_DEMO_LRC,
      lines: parsed,
    };
  });

  const [activeLineIndex, setActiveLineIndex] = useState<number>(0);
  const [currentPositionMs, setCurrentPositionMs] = useState<number>(0);
  const [autoCoverColor, setAutoCoverColor] = useState<string>('#00F0FF');
  const [isPositioningOpen, setIsPositioningOpen] = useState<boolean>(false);
  const [isFlippedBottom, setIsFlippedBottom] = useState<boolean>(false);
  const [currentCoords, setCurrentCoords] = useState<{ x: number; y: number } | null>(null);
  const [isClickThrough, setIsClickThrough] = useState<boolean>(true);

  // Audio beat state
  const [audioBeat, setAudioBeat] = useState<AudioBeatData>({
    isBeat: false,
    beatIntensity: 0,
    bassEnergy: 0.2,
    midEnergy: 0.3,
    trebleEnergy: 0.4,
    spectrumBars: [0.2, 0.4, 0.7, 0.9, 0.6, 0.8, 0.5, 0.3, 0.6, 0.8, 0.4, 0.2],
    smoothBeat: 0,
  });

  const clockRef = useRef<PlaybackClock>(new PlaybackClock());
  const trackRef = useRef<TrackInfo>(track);
  trackRef.current = track;
  const isPlayingRef = useRef<boolean>(track.isPlaying);

  const settingsRef = useRef<HUDSettings>(settings);
  settingsRef.current = settings;

  const lyricsLinesRef = useRef(lyrics.lines);
  lyricsLinesRef.current = lyrics.lines;

  const rawAudioBeatRef = useRef<AudioBeatData>(audioBeat);
  const beatEnvelopeRef = useRef<BeatEnvelopeState>({ target: 0, current: 0 });
  const smoothBarsRef = useRef<number[]>([...audioBeat.spectrumBars]);
  const lastCommittedBeatRef = useRef<AudioBeatData>(audioBeat);

  // Set OS click-through state
  const setClickThroughState = async (enabled: boolean) => {
    setIsClickThrough(enabled);
    try {
      await invoke('set_click_through', { enabled });
    } catch (e) {}
  };

  // Restore saved window position on startup & engage appropriate mode
  useEffect(() => {
    restoreSavedPosition().then(() => {
      const hasSavedPos = Boolean(localStorage.getItem('snowman_hud_window_pos'));
      if (hasSavedPos) {
        setTimeout(() => {
          setClickThroughState(true);
        }, 350);
      } else {
        openPositioningMode();
      }
    });
  }, []);

  // Dynamically size window: compact during lyrics playback
  useEffect(() => {
    applyWindowSize(settings.theme, false, isPositioningOpen);
  }, [settings.theme, isPositioningOpen]);

  // Open Positioning Mode
  const openPositioningMode = async () => {
    await setClickThroughState(false);
    try {
      const win = getCurrentWebviewWindow();
      await win.unminimize();
      await win.show();
      await win.setFocus();
    } catch {}
    const coords = await getCurrentWindowPosition();
    if (coords) {
      setCurrentCoords(coords);
      setIsFlippedBottom(coords.y < 120);
    }
    setIsPositioningOpen(true);
  };

  // Close & Lock Positioning Mode
  const closePositioningMode = async () => {
    const coords = await getCurrentWindowPosition();
    if (coords) {
      saveWindowPosition(coords.x, coords.y);
    }
    setIsPositioningOpen(false);
    await setClickThroughState(true);
  };

  // Toggle Ghost (Click-Through) directly
  const toggleGhostMode = async () => {
    if (isPositioningOpen) {
      await closePositioningMode();
    } else {
      const next = !isClickThrough;
      await setClickThroughState(next);
    }
  };

  // Direct native window drag handler for Positioning Mode
  const handleHeaderDrag = async (e: React.MouseEvent) => {
    if (e.button === 0 && !(e.target as HTMLElement).closest('button, input, select, textarea, [data-tauri-no-drag], .no-drag, a')) {
      try {
        await invoke('start_window_drag');
      } catch {
        try {
          const win = getCurrentWebviewWindow();
          await win.startDragging();
        } catch {}
      }
      try {
        const coords = await getCurrentWindowPosition();
        if (coords) {
          setCurrentCoords(coords);
          setIsFlippedBottom(coords.y < 120);
        }
      } catch {}
    }
  };

  const handleOpenSettings = async () => {
    try {
      await invoke('open_settings_window');
    } catch {
      window.open('?window=settings', '_blank', 'width=640,height=760');
    }
  };

  const handleOpenSearch = async () => {
    try {
      await invoke('open_settings_window');
      await emit('open-search-tab');
    } catch {
      window.open('?window=settings#search', '_blank', 'width=640,height=760');
    }
  };

  // Nudge window vertically (supports negative coordinates beyond 0px)
  const handleNudgeY = async (deltaY: number) => {
    const newPos = await nudgeWindowPosition(0, deltaY);
    if (newPos) {
      setCurrentCoords(newPos);
      setIsFlippedBottom(newPos.y < 120);
    }
  };

  // Extract dynamic adaptive pop color whenever song or album cover changes
  useEffect(() => {
    const signatureFallback = getFallbackPopColorForTrack(track.title, track.artist);
    if (track.albumArtUrl) {
      extractPopColorFromImage(track.albumArtUrl, settings.autoColorBoost, signatureFallback).then((color) => {
        setAutoCoverColor(color);
      });
    } else {
      setAutoCoverColor(signatureFallback);
    }
  }, [track.title, track.artist, track.albumArtUrl, settings.autoColorBoost]);

  // Compute resolved text color and glow
  const effectiveColor = settings.textColorMode === 'custom'
    ? (settings.customTextColor || '#00F0FF')
    : settings.textColorMode === 'auto-cover'
    ? autoCoverColor
    : undefined;

  const effectiveGlow = effectiveColor ? getGlowFromColor(effectiveColor, 0.75) : undefined;

  // Save settings with atomic sync between showBackdrop and showBackgroundBox
  const updateSettings = (partial: Partial<HUDSettings>) => {
    setSettings((prev) => {
      if (partial.showBackdrop !== undefined && partial.showBackgroundBox === undefined) {
        partial.showBackgroundBox = partial.showBackdrop;
      }
      if (partial.showBackgroundBox !== undefined && partial.showBackdrop === undefined) {
        partial.showBackdrop = partial.showBackgroundBox;
      }
      const updated = { ...prev, ...partial };
      try {
        localStorage.setItem('snowman_hud_settings', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Toggle Background style
  const toggleBackdrop = () => {
    setSettings((prev) => {
      const next = !prev.showBackdrop;
      const updated = { ...prev, showBackdrop: next, showBackgroundBox: next };
      try {
        localStorage.setItem('snowman_hud_settings', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Toggle Text Beat Bounce
  const toggleBeatBounce = () => {
    setSettings((prev) => {
      const next = !prev.beatBounce;
      const updated = { ...prev, beatBounce: next };
      try {
        localStorage.setItem('snowman_hud_settings', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (isPositioningOpen) {
          closePositioningMode();
        } else {
          openPositioningMode();
        }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === ',' || (e.shiftKey && e.key.toLowerCase() === 'o'))) {
        e.preventDefault();
        handleOpenSettings();
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleOpenSearch();
      }
      // Real-time acoustic latency micro-calibration shortcuts
      if ((e.ctrlKey || e.metaKey) && e.key === '[') {
        e.preventDefault();
        updateSettings({ syncOffsetMs: Math.max(-1500, settingsRef.current.syncOffsetMs - 20) });
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ']') {
        e.preventDefault();
        updateSettings({ syncOffsetMs: Math.min(1500, settingsRef.current.syncOffsetMs + 20) });
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        updateSettings({ syncOffsetMs: 0 });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPositioningOpen]);

  // IPC Event Listeners from Rust backend
  useEffect(() => {
    let isCancelled = false;
    const unlisteners: (() => void)[] = [];

    const registerListener = async <T,>(
      eventName: string,
      handler: Parameters<typeof listen<T>>[1]
    ) => {
      const unlisten = await listen<T>(eventName, handler);
      if (isCancelled) {
        unlisten();
      } else {
        unlisteners.push(unlisten);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'snowman_hud_settings' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setSettings((prev) => ({ ...prev, ...parsed }));
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorageChange);

    async function setupListeners() {
      try {
        // Real-time synchronization from dedicated Settings Window
        await registerListener<HUDSettings>('settings-updated', (event) => {
          setSettings((prev) => ({ ...prev, ...event.payload }));
        });

        // New track & lyrics sync
        await registerListener<TrackSyncPayload>('track-sync', (event) => {
          const newTrack = event.payload.track;
          const newLyrics = event.payload.lyrics;

          const isSameTrack = trackRef.current.title === newTrack.title && trackRef.current.artist === newTrack.artist;
          if (!isSameTrack) {
            isPlayingRef.current = newTrack.isPlaying;
            trackRef.current = newTrack;
            setTrack(newTrack);
            clockRef.current.reset(newTrack.positionMs, newTrack.isPlaying, newTrack.playbackRate);
            setCurrentPositionMs(newTrack.positionMs);
            setActiveLineIndex(-1);
            if (!newTrack.isPlaying) {
              beatEnvelopeRef.current.target = 0;
              rawAudioBeatRef.current = {
                ...rawAudioBeatRef.current,
                isBeat: false,
                beatIntensity: 0,
                spectrumBars: rawAudioBeatRef.current.spectrumBars.map(() => 0.15),
              };
            }
            // Instantly clear lyrics of previous track to prevent stale playback or loops on phonk/instrumentals
            setLyrics({
              trackTitle: newTrack.title,
              artistName: newTrack.artist,
              isSynced: false,
              isWordSynced: false,
              rawLyrics: '',
              lines: [],
            });
          } else if (newTrack.albumArtUrl && !trackRef.current.albumArtUrl) {
            const mergedTrack = { ...trackRef.current, albumArtUrl: newTrack.albumArtUrl };
            trackRef.current = mergedTrack;
            setTrack(mergedTrack);
          }

          if (newLyrics) {
            const hasSynced = Boolean(newLyrics.syncedLyrics || newLyrics.lyricsfile);
            const isPhonk = isPhonkTrack(newTrack);
            const isInstrumental = Boolean(
              newLyrics.instrumental ||
              (!hasSynced && isPhonk) ||
              (!newLyrics.syncedLyrics && !newLyrics.lyricsfile && !newLyrics.plainLyrics)
            );

            if (isInstrumental) {
              setLyrics({
                trackTitle: newTrack.title,
                artistName: newTrack.artist,
                isSynced: false,
                isWordSynced: false,
                rawLyrics: '',
                lines: [],
              });
              setActiveLineIndex(-1);
            } else {
              const raw = newLyrics.lyricsfile || newLyrics.syncedLyrics || newLyrics.plainLyrics || '';
              let parsed = parseLRC(raw);
              const isRomajiActive = settingsRef.current.showRomaji !== false && settingsRef.current.romajiMode !== 'original';
              if (isRomajiActive) {
                parsed = transliterateLyricLines(parsed);
              }
              if (parsed.length === 0 || parsed.every((l) => isInstrumentalText(l.text))) {
                setLyrics({
                  trackTitle: newTrack.title,
                  artistName: newTrack.artist,
                  isSynced: false,
                  isWordSynced: false,
                  rawLyrics: '',
                  lines: [],
                });
                setActiveLineIndex(-1);
              } else {
                setLyrics({
                  trackTitle: newTrack.title,
                  artistName: newTrack.artist,
                  isSynced: Boolean(newLyrics.syncedLyrics || newLyrics.lyricsfile),
                  isWordSynced: Boolean(newLyrics.lyricsfile) || raw.includes('<00:') || parsed.some((l) => l.words && l.words.length > 0),
                  rawLyrics: raw,
                  lines: parsed,
                });
              }
            }
          }
        });

        // Continuous position sync using lightweight payload
        await registerListener<MediaPositionPayload>('media-position', (event) => {
          const updatedTrack = event.payload;
          clockRef.current.sync(updatedTrack.positionMs, updatedTrack.isPlaying, updatedTrack.playbackRate);
          isPlayingRef.current = updatedTrack.isPlaying;
          if (trackRef.current.isPlaying !== updatedTrack.isPlaying) {
            trackRef.current = { ...trackRef.current, isPlaying: updatedTrack.isPlaying };
          }
          if (!updatedTrack.isPlaying) {
            beatEnvelopeRef.current.target = 0;
            rawAudioBeatRef.current = {
              ...rawAudioBeatRef.current,
              isBeat: false,
              beatIntensity: 0,
              spectrumBars: rawAudioBeatRef.current.spectrumBars.map(() => 0.15),
            };
          }
          setTrack((prev) => (prev.isPlaying !== updatedTrack.isPlaying ? { ...prev, isPlaying: updatedTrack.isPlaying } : prev));
        });

        // Live beat spectrum from Rust WASAPI loopback (smoothed at 60 FPS inside animation loop)
        await registerListener<AudioBeatData>('audio-beat', (event) => {
          if (!isPlayingRef.current) {
            beatEnvelopeRef.current.target = 0;
            if (rawAudioBeatRef.current.isBeat || rawAudioBeatRef.current.beatIntensity !== 0) {
              rawAudioBeatRef.current = {
                ...rawAudioBeatRef.current,
                isBeat: false,
                beatIntensity: 0,
                spectrumBars: rawAudioBeatRef.current.spectrumBars.map(() => 0.15),
              };
            }
            return;
          }
          const payload = event.payload;
          rawAudioBeatRef.current = payload;
          beatEnvelopeRef.current.target = nextBeatTarget(
            beatEnvelopeRef.current.target,
            payload,
            isPlayingRef.current
          );
        });

        // Preset quick-load from tray
        await registerListener<number>('tray-load-preset', async (event) => {
          const slotId = event.payload;
          const presets = getSavedPresets();
          const slot = presets.find((p) => p.id === slotId);
          if (slot) {
            await applyPresetToHUD(slot, updateSettings);
          }
        });

        // Listen for manual track selection from Settings Window
        await registerListener<{ track: TrackInfo; rawLrc: string }>('manual-track-select', (event) => {
          handleSelectTrack(event.payload.track, event.payload.rawLrc);
        });

        // System Tray & Settings Window Events
        await registerListener('tray-adjust-position', () => {
          openPositioningMode();
        });
        await registerListener('enter-positioning-mode', () => {
          openPositioningMode();
        });

        await registerListener('tray-toggle-ghost', () => {
          toggleGhostMode();
        });

        await registerListener('tray-toggle-backdrop', () => {
          toggleBackdrop();
        });

        await registerListener('tray-toggle-beat', () => {
          toggleBeatBounce();
        });

        await registerListener('tray-open-settings', () => {
          handleOpenSettings();
        });

        await registerListener('tray-open-search', () => {
          handleOpenSearch();
        });
      } catch (err) {
        console.log('Running in browser or standalone preview mode');
      }
    }

    setupListeners();

    return () => {
      isCancelled = true;
      for (const unlisten of unlisteners) {
        unlisten();
      }
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Unified 60 FPS clock, beat envelope & spectrum animation loop
  useEffect(() => {
    if (trackRef.current.title.toLowerCase().includes('ripple 3d hud')) {
      clockRef.current.reset(0, true, 1.0);
    }

    let animId: number;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(50, Math.max(1, now - lastTime));
      lastTime = now;

      let pos = clockRef.current.getCurrentPosition();

      // In demo mode loop
      if (trackRef.current.title.toLowerCase().includes('ripple 3d hud') && pos > 18000) {
        clockRef.current.reset(0, true, 1.0);
        pos = 0;
      }

      setCurrentPositionMs((prev) => (prev === pos ? prev : pos));

      setActiveLineIndex((prevIdx) => {
        return getActiveLineIndex(lyricsLinesRef.current, pos, settingsRef.current.syncOffsetMs, prevIdx);
      });

      // Smooth 60fps asymmetric attack-release beat envelope & spectrum bar interpolation
      const frame = stepAudioBeatFrame(
        beatEnvelopeRef.current,
        smoothBarsRef.current,
        rawAudioBeatRef.current,
        lastCommittedBeatRef.current,
        dt
      );
      beatEnvelopeRef.current = frame.envelope;
      smoothBarsRef.current = frame.smoothBars;

      if (frame.committedBeat) {
        lastCommittedBeatRef.current = frame.committedBeat;
        setAudioBeat(frame.committedBeat);
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(animId);
  }, []);

  // Dynamically re-transliterate active lyrics in real-time when Romaji toggle changes
  useEffect(() => {
    if (lyrics.rawLyrics) {
      let parsed = parseLRC(lyrics.rawLyrics);
      const isRomajiActive = settings.showRomaji !== false && settings.romajiMode !== 'original';
      if (isRomajiActive) {
        parsed = transliterateLyricLines(parsed);
      }
      setLyrics((prev) => ({
        ...prev,
        lines: parsed,
      }));
    }
  }, [settings.showRomaji, settings.romajiMode]);

  const handleSelectTrack = (selectedTrack: TrackInfo, rawLrc: string) => {
    isPlayingRef.current = selectedTrack.isPlaying;
    trackRef.current = selectedTrack;
    if (!selectedTrack.isPlaying) {
      beatEnvelopeRef.current.target = 0;
      rawAudioBeatRef.current = {
        ...rawAudioBeatRef.current,
        isBeat: false,
        beatIntensity: 0,
        spectrumBars: rawAudioBeatRef.current.spectrumBars.map(() => 0.15),
      };
    }
    setTrack(selectedTrack);
    setActiveLineIndex(-1);
    let parsed = parseLRC(rawLrc);
    const isRomajiActive = settingsRef.current.showRomaji !== false && settingsRef.current.romajiMode !== 'original';
    if (isRomajiActive) {
      parsed = transliterateLyricLines(parsed);
    }
    setLyrics({
      trackTitle: selectedTrack.title,
      artistName: selectedTrack.artist,
      isSynced: Boolean(rawLrc.includes('[00:')),
      isWordSynced: rawLrc.includes('<00:') || parsed.some((l) => l.words && l.words.length > 0),
      rawLyrics: rawLrc,
      lines: parsed,
    });
    clockRef.current.reset(0, selectedTrack.isPlaying, selectedTrack.playbackRate || 1.0);
  };

  // Instrumental break detection with point-fraction sync offset
  const currentLine = lyrics.lines[activeLineIndex];
  const nextLine = lyrics.lines[activeLineIndex + 1];
  const effectivePos = currentPositionMs + (settings.syncOffsetMs || 0);

  const lastVocalEnd = currentLine?.words && currentLine.words.length > 0
    ? currentLine.words[currentLine.words.length - 1].endTimeMs
    : (currentLine?.endTimeMs || 0);

  const isPostLine = Boolean(currentLine && (
    effectivePos > currentLine.endTimeMs ||
    effectivePos > lastVocalEnd + 800 ||
    (nextLine && nextLine.startTimeMs - effectivePos > 2500 && effectivePos - currentLine.startTimeMs > 4000 && (!currentLine.words || effectivePos > lastVocalEnd))
  ));
  const gapToNext = currentLine && nextLine ? nextLine.startTimeMs - Math.max(currentLine.endTimeMs, lastVocalEnd) : 0;
  const timeUntilNext = nextLine ? nextLine.startTimeMs - effectivePos : 0;

  const isInstrumentalBreak = Boolean(
    // Gap between lines: past current line end, and gap >= 3000ms or time until next line >= 2500ms, persisting until 200ms before next line
    (currentLine && nextLine && isPostLine && (gapToNext >= 3000 || timeUntilNext >= 2500) && timeUntilNext >= 200) ||
    // If current line itself is an explicit instrumental marker (e.g. "Instrumental - Song Name", "Solo", "♪", etc.)
    (currentLine && isInstrumentalText(currentLine.text)) ||
    // Outro solo after last lyric ends
    (currentLine && !nextLine && effectivePos > Math.max(currentLine.endTimeMs, lastVocalEnd) + 1000) ||
    // Intro solo before first line starts
    (!currentLine && activeLineIndex === -1 && lyrics.lines.length > 0 && lyrics.lines[0].startTimeMs - effectivePos >= 2500)
  );

  const breakRemainingSec = isInstrumentalBreak && nextLine && timeUntilNext > 0
    ? Math.max(0, Math.round(timeUntilNext / 1000))
    : 0;

  // Render Theme Routed HUD
  const renderTheme = () => {
    // When in an instrumental break, or when currentLine has finished singing and we are waiting for nextLine:
    // clear active line index to -1 so finished lyrics NEVER flash back!
    const effectiveActiveLineIndex = isInstrumentalBreak
      ? -1
      : (isPostLine && nextLine && gapToNext >= 2500 && effectivePos < nextLine.startTimeMs)
      ? -1
      : activeLineIndex;

    switch (settings.theme) {
      case 'dynamic-pill':
        return (
          <DynamicPillHUD
            track={track}
            lines={lyrics.lines}
            activeLineIndex={effectiveActiveLineIndex}
            currentPositionMs={currentPositionMs}
            audioBeat={audioBeat}
            settings={settings}
            isInstrumentalBreak={isInstrumentalBreak}
            breakRemainingSec={breakRemainingSec}
            effectiveColor={effectiveColor}
            effectiveGlow={effectiveGlow}
          />
        );
      case 'kinetic-scatter':
        return (
          <KineticScatterHUD
            track={track}
            lines={lyrics.lines}
            activeLineIndex={effectiveActiveLineIndex}
            currentPositionMs={currentPositionMs}
            audioBeat={audioBeat}
            settings={settings}
            isInstrumentalBreak={isInstrumentalBreak}
            breakRemainingSec={breakRemainingSec}
            effectiveColor={effectiveColor}
            effectiveGlow={effectiveGlow}
          />
        );
      case 'ender-pixel':
        return (
          <Floating3DLyrics
            track={track}
            lines={lyrics.lines}
            activeLineIndex={effectiveActiveLineIndex}
            currentPositionMs={currentPositionMs}
            audioBeat={audioBeat}
            settings={settings}
            isInstrumentalBreak={isInstrumentalBreak}
            breakRemainingSec={breakRemainingSec}
            effectiveColor={effectiveColor}
            effectiveGlow={effectiveGlow}
          />
        );
      case 'classic-hud':
      case 'word-pop':
      case 'single-word':
      case 'wave-sweep':
      default:
        return (
          <WordPopHUD
            track={track}
            lines={lyrics.lines}
            activeLineIndex={effectiveActiveLineIndex}
            currentPositionMs={currentPositionMs}
            audioBeat={audioBeat}
            settings={settings}
            isInstrumentalBreak={isInstrumentalBreak}
            breakRemainingSec={breakRemainingSec}
            effectiveColor={effectiveColor}
            effectiveGlow={effectiveGlow}
          />
        );
    }
  };

  return (
    <div 
      onMouseDown={isPositioningOpen ? handleHeaderDrag : undefined}
      onDoubleClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`relative flex flex-col w-full h-full bg-transparent overflow-hidden select-none transition-all duration-200 ${
        isPositioningOpen ? 'p-1.5 border border-white/15 rounded-xl bg-black/40 shadow-2xl backdrop-blur-md cursor-grab active:cursor-grabbing' : ''
      }`}
      style={{ backgroundColor: 'transparent' }}
    >
      {/* Adaptive Header: Top placement when NOT flipped */}
      {isPositioningOpen && !isFlippedBottom && (
        <PositioningHeader
          isFlippedBottom={isFlippedBottom}
          onToggleFlip={() => setIsFlippedBottom((prev) => !prev)}
          onLock={closePositioningMode}
          onStartDrag={handleHeaderDrag}
          onNudgeY={handleNudgeY}
          positionCoords={currentCoords}
        />
      )}

      {/* Pure Floating Lyrics Layer */}
      <main 
        data-tauri-drag-region={isPositioningOpen ? true : undefined}
        className="flex-1 w-full h-full bg-transparent flex flex-col justify-center items-center transition-opacity duration-150"
        style={{ backgroundColor: 'transparent', opacity: settings.opacity ?? 0.85 }}
      >
        {renderTheme()}
      </main>

      {/* Adaptive Header: Bottom placement when flipped so lyrics can sit flush at the top bezel */}
      {isPositioningOpen && isFlippedBottom && (
        <PositioningHeader
          isFlippedBottom={isFlippedBottom}
          onToggleFlip={() => setIsFlippedBottom((prev) => !prev)}
          onLock={closePositioningMode}
          onStartDrag={handleHeaderDrag}
          onNudgeY={handleNudgeY}
          positionCoords={currentCoords}
        />
      )}
    </div>
  );
}

export default App;
