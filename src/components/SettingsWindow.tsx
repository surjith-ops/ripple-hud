import React, { useState, useEffect } from 'react';
import { HUDSettings, HUDTheme, TextMovementMode, TextColorMode, HUDPresetSlot, DEFAULT_SETTINGS, TrackInfo } from '../types/hud';
import { getSavedPresets, savePresetSlot, applyPresetToHUD, renamePresetSlot } from '../utils/presets';
import { getCurrentWindowPosition, snapWindow, SnapPreset, nudgeWindowPosition } from '../utils/windowPlacement';
import { 
  Sparkles, 
  Palette, 
  Bookmark, 
  Clock, 
  Activity, 
  Move, 
  Check, 
  X, 
  Radio,
  Tv,
  Square,
  Search,
  Loader2,
  Pencil,
  Languages
} from 'lucide-react';
import { emit, listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';

type SettingsTab = 'visuals' | 'appearance' | 'presets' | 'sync' | 'search';

interface SettingsWindowProps {
  initialSettings?: HUDSettings;
  initialTab?: SettingsTab;
}

export const SettingsWindow: React.FC<SettingsWindowProps> = ({ initialSettings, initialTab }) => {
  const [settings, setSettings] = useState<HUDSettings>(() => {
    if (initialSettings) return initialSettings;
    try {
      const saved = localStorage.getItem('snowman_hud_settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (initialTab) return initialTab;
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace('#', '');
      if (hash === 'visuals' || hash === 'appearance' || hash === 'presets' || hash === 'sync' || hash === 'search') {
        return hash;
      }
    }
    return 'visuals';
  });
  const [presets, setPresets] = useState<HUDPresetSlot[]>(() => getSavedPresets());
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState<number | null>(null);
  const [currentCoords, setCurrentCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);
  const [editingSlotId, setEditingSlotId] = useState<number | null>(null);
  const [editingSlotName, setEditingSlotName] = useState<string>('');

  // Search tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);

  // Poll / fetch window position when window is active
  useEffect(() => {
    getCurrentWindowPosition().then((pos) => {
      if (pos) setCurrentCoords(pos);
    });
  }, []);

  // Listen to external settings changes & search tab triggers
  useEffect(() => {
    let unlistenSettings: (() => void) | undefined;
    let unlistenSearch: (() => void) | undefined;

    async function initListener() {
      try {
        unlistenSettings = await listen<HUDSettings>('settings-updated', (event) => {
          setSettings(event.payload);
        });
        unlistenSearch = await listen('open-search-tab', () => {
          setActiveTab('search');
        });
      } catch {}
    }
    initListener();

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'snowman_hud_settings' && e.newValue) {
        try {
          setSettings(JSON.parse(e.newValue));
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      if (unlistenSettings) unlistenSettings();
      if (unlistenSearch) unlistenSearch();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleSearchSong = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`);
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data || []);
      }
    } catch (err) {
      console.error('Search failed:', err);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectTrackForHUD = async (item: any) => {
    const track: TrackInfo = {
      title: item.trackName,
      artist: item.artistName,
      album: item.albumName || 'LRCLIB Sync',
      durationMs: Math.round((item.duration || 180) * 1000),
      positionMs: 0,
      isPlaying: true,
      playbackRate: 1.0,
      lastUpdatedTimestamp: Date.now(),
    };
    const rawLrc = item.lyricsfile || item.syncedLyrics || item.plainLyrics || '';
    await emit('manual-track-select', { track, rawLrc });
    setSaveSuccessNotice(`Synced "${item.trackName}" to HUD!`);
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  // Broadcast settings update to Main Window and localStorage
  const updateSettings = async (partial: Partial<HUDSettings>) => {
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

      // Broadcast to other Tauri windows
      emit('settings-updated', updated).catch(() => {});
      return updated;
    });
  };

  const handleClose = async () => {
    try {
      await invoke('close_settings_window');
    } catch {
      try {
        const win = getCurrentWebviewWindow();
        await win.hide();
      } catch {}
    }
  };

  const handleLoadPreset = async (slot: HUDPresetSlot) => {
    await applyPresetToHUD(slot, updateSettings);
    setSaveSuccessNotice(`Loaded ${slot.name}!`);
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  const handleTriggerSave = (slotId: number) => {
    setEditingSlotId(null);
    setConfirmOverwriteSlot(slotId);
    setTimeout(() => {
      setConfirmOverwriteSlot((cur) => (cur === slotId ? null : cur));
    }, 4500);
  };

  const handleConfirmSave = async (slotId: number) => {
    const coords = await getCurrentWindowPosition();
    const targetCoords = coords || currentCoords;
    const updated = savePresetSlot(slotId, settings, targetCoords);
    setPresets(updated);
    setConfirmOverwriteSlot(null);
    updateSettings({ activePresetSlot: slotId });
    setSaveSuccessNotice(`Saved Slot ${slotId} with position (${targetCoords.x}, ${targetCoords.y})!`);
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  const handleSnap = async (preset: SnapPreset) => {
    await snapWindow(preset, settings.theme);
    const coords = await getCurrentWindowPosition();
    if (coords) setCurrentCoords(coords);
    setSaveSuccessNotice(`Snapped HUD to ${preset}!`);
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  const handleNudge = async (deltaX: number, deltaY: number) => {
    const newPos = await nudgeWindowPosition(deltaX, deltaY);
    if (newPos) {
      setCurrentCoords(newPos);
    }
  };

  const handleEnterDragMode = async () => {
    try {
      await emit('tray-adjust-position');
      await emit('enter-positioning-mode');
      setSaveSuccessNotice('Drag & Move Mode activated on floating HUD!');
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    } catch {}
  };

  const handleStartRename = (slotId: number, currentName: string) => {
    setConfirmOverwriteSlot(null);
    setEditingSlotId(slotId);
    setEditingSlotName(currentName);
  };

  const handleSaveSlotName = (slotId: number) => {
    const trimmed = editingSlotName.trim();
    if (trimmed.length > 0) {
      const updated = renamePresetSlot(slotId, trimmed);
      setPresets(updated);
      setSaveSuccessNotice(`Renamed slot to "${trimmed}"!`);
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    }
    setEditingSlotId(null);
  };

  const handleResetDefaults = () => {
    updateSettings(DEFAULT_SETTINGS);
    setSaveSuccessNotice('Settings reset to defaults.');
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  const visualModes: { id: HUDTheme; name: string; icon: React.ReactNode }[] = [
    {
      id: 'dynamic-pill',
      name: 'Dynamic Island Notch Pill',
      icon: <Radio className="w-4 h-4 text-emerald-400" />,
    },
    {
      id: 'kinetic-scatter',
      name: 'Kinetic Scatter (TikTok Style)',
      icon: <Activity className="w-4 h-4 text-amber-400" />,
    },
    {
      id: 'ender-pixel',
      name: 'Ender Pixel (3D Voxel Relief)',
      icon: <Tv className="w-4 h-4 text-indigo-400" />,
    },
    {
      id: 'classic-hud',
      name: 'Classic Floating HUD',
      icon: <Square className="w-4 h-4 text-sky-400" />,
    },
  ];

  const textMovements: { id: TextMovementMode; name: string }[] = [
    {
      id: 'word-pop',
      name: 'Word Pop Spotlight',
    },
    {
      id: 'single-word',
      name: 'Single Word Cinema',
    },
    {
      id: 'wave-sweep',
      name: 'Progressive Word Flow',
    },
  ];

  // Resolve current active theme identifier for radio display
  const currentThemeId: HUDTheme = 
    settings.theme === 'dynamic-pill'
      ? 'dynamic-pill'
      : settings.theme === 'kinetic-scatter'
      ? 'kinetic-scatter'
      : settings.theme === 'ender-pixel'
      ? 'ender-pixel'
      : 'classic-hud';

  const currentMovementId: TextMovementMode = settings.movement || 'word-pop';

  return (
    <div className="flex flex-col w-screen h-screen bg-[#111116] text-[#e2e8f0] font-sans select-none overflow-hidden">
      {/* Navigation Tabs */}
      <nav aria-label="Settings Sections" className="flex flex-wrap sm:flex-nowrap items-center justify-center sm:justify-between px-2.5 sm:px-2 pt-1.5 sm:pt-2 pb-1.5 sm:pb-0 bg-[#15151f] border-b border-[#232332] gap-1 sm:gap-0.5 shrink-0">
        {[
          { id: 'visuals', label: 'Modes & Movement', icon: <Sparkles className="w-3 h-3 shrink-0" /> },
          { id: 'appearance', label: 'Appearance & Colors', icon: <Palette className="w-3 h-3 shrink-0" /> },
          { id: 'presets', label: 'Presets & Placement', icon: <Bookmark className="w-3 h-3 shrink-0" /> },
          { id: 'sync', label: 'Timing & Hotkeys', icon: <Clock className="w-3 h-3 shrink-0" /> },
          { id: 'search', label: 'Search & Test', icon: <Search className="w-3 h-3 shrink-0" /> },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center justify-center gap-1 px-2 sm:px-1 py-1.5 sm:py-2.5 text-[11px] font-medium rounded-lg sm:rounded-b-none sm:rounded-t-lg whitespace-nowrap transition-all cursor-pointer border sm:border-0 sm:border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                isActive
                  ? 'bg-[#1b1b26] text-white border-sky-400/75 sm:border-sky-400'
                  : 'bg-transparent text-zinc-400 hover:text-zinc-200 border-transparent hover:bg-[#1a1a24]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content Area */}
      <main
        className={`flex-1 p-4 sm:p-5 ${
          activeTab === 'search' ? 'overflow-hidden flex flex-col min-h-0' : 'overflow-y-auto space-y-5'
        }`}
      >
        {/* TAB 1: MODES & MOVEMENT */}
        {activeTab === 'visuals' && (
          <div className="space-y-6">
            {/* 1. Visual Modes */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">1. Visual Container Mode</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visualModes.map((mode) => {
                  const isSelected = currentThemeId === mode.id;
                  return (
                    <button
                      type="button"
                      key={mode.id}
                      onClick={() => updateSettings({ theme: mode.id })}
                      className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-left transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                        isSelected
                          ? 'bg-[#1b2234] border-sky-500/80 text-white shadow-sm'
                          : 'bg-[#171722] border-[#252536] hover:bg-[#1c1c29] hover:border-[#303046] text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-[#131928] border-sky-500/30'
                            : 'bg-[#13131d] border-[#242434]'
                        }`}>
                          {mode.icon}
                        </div>
                        <span className={`text-xs font-semibold truncate ${isSelected ? 'text-sky-300' : 'text-zinc-100'}`}>
                          {mode.name}
                        </span>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Text Movement Styles */}
            <section className="space-y-3 pt-4 border-t border-[#232332]">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">2. Text Movement & Animation</h2>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#1a1a26] border border-[#2a2a3c] text-emerald-400">
                  Movement: {currentMovementId}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {textMovements.map((mov) => {
                  const isSelected = currentMovementId === mov.id;
                  return (
                    <button
                      type="button"
                      key={mov.id}
                      onClick={() => updateSettings({ movement: mov.id })}
                      className={`flex items-center justify-between px-4 py-3 rounded-xl text-left transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                        isSelected
                          ? 'bg-[#162524] border-emerald-500/70 text-white shadow-sm'
                          : 'bg-[#171722] border-[#252536] hover:bg-[#1c1c29] hover:border-[#303046] text-zinc-300'
                      }`}
                    >
                      <span className={`text-xs font-semibold truncate pr-3 ${isSelected ? 'text-emerald-300' : 'text-zinc-100'}`}>
                        {mov.name}
                      </span>
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected ? 'border-emerald-400 bg-emerald-500/20' : 'border-zinc-600'
                      }`}>
                        {isSelected && <div className="w-2 h-2 rounded-full bg-emerald-400" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: APPEARANCE & COLORS */}
        {activeTab === 'appearance' && (
          <div className="space-y-6">
            {/* Color Mode Selection */}
            <section className="p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-4">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Lyrics Text Color Mode</h2>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: 'theme', label: 'Theme Default' },
                  { id: 'auto-cover', label: 'Auto Cover Pop' },
                  { id: 'custom', label: 'Manual Custom' },
                ].map((mode) => {
                  const isSelected = settings.textColorMode === mode.id;
                  return (
                    <button
                      type="button"
                      key={mode.id}
                      onClick={() => updateSettings({ textColorMode: mode.id as TextColorMode })}
                      className={`px-3 py-3 rounded-lg text-center transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                        isSelected
                          ? 'bg-[#1b2234] border-sky-400 text-white'
                          : 'bg-[#13131c] border-[#222230] hover:bg-[#181824] text-zinc-300'
                      }`}
                    >
                      <div className={`text-xs font-semibold ${isSelected ? 'text-sky-300' : 'text-zinc-200'}`}>
                        {mode.label}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Custom Color Swatches & Native Picker */}
              {settings.textColorMode === 'custom' && (
                <div className="pt-3 border-t border-[#232332] space-y-3">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 cursor-pointer bg-[#13131c] px-3 py-1.5 rounded border border-[#2e2e40]">
                      <input
                        type="color"
                        value={settings.customTextColor || '#00F0FF'}
                        onChange={(e) => updateSettings({ customTextColor: e.target.value })}
                        className="w-6 h-6 rounded border-none cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-xs font-bold" style={{ color: settings.customTextColor || '#00F0FF' }}>
                        {settings.customTextColor || '#00F0FF'}
                      </span>
                    </label>
                    <span className="text-[11px] text-zinc-400">Pick Custom Hex or Swatch:</span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {[
                      { name: 'Cyan Pop', hex: '#00F0FF' },
                      { name: 'Electric Lime', hex: '#10B981' },
                      { name: 'Emerald', hex: '#34D399' },
                      { name: 'Diamond Gold', hex: '#FFD700' },
                      { name: 'Solar Amber', hex: '#F59E0B' },
                      { name: 'Sunset Orange', hex: '#FF5E36' },
                      { name: 'Crimson Blaze', hex: '#EF4444' },
                      { name: 'Electric Pink', hex: '#FF007F' },
                      { name: 'Hot Magenta', hex: '#EC4899' },
                      { name: 'Hyper Violet', hex: '#B026FF' },
                      { name: 'Lavender Dream', hex: '#C084FC' },
                      { name: 'Nordic Sky', hex: '#38BDF8' },
                      { name: 'Ice White', hex: '#FFFFFF' },
                      { name: 'Titanium Silver', hex: '#E2E8F0' },
                      { name: 'Muted Slate', hex: '#94A3B8' },
                      { name: 'Rose Gold', hex: '#FB7185' },
                    ].map((swatch) => (
                      <button
                        type="button"
                        key={swatch.hex}
                        onClick={() => updateSettings({ customTextColor: swatch.hex })}
                        className="w-6 h-6 rounded-full border transition-transform hover:scale-110 cursor-pointer"
                        style={{
                          backgroundColor: swatch.hex,
                          borderColor: settings.customTextColor === swatch.hex ? '#ffffff' : '#333348',
                          boxShadow: settings.customTextColor === swatch.hex ? `0 0 6px ${swatch.hex}` : 'none',
                        }}
                        title={swatch.name}
                        aria-label={swatch.name}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Auto Cover Pop Boost */}
              {settings.textColorMode === 'auto-cover' && (
                <div className="pt-3 border-t border-[#232332] flex items-center justify-between">
                  <div className="text-xs font-semibold text-zinc-200">Adaptive Contrast & Vibrancy Boost</div>
                  <button
                    type="button"
                    onClick={() => updateSettings({ autoColorBoost: !settings.autoColorBoost })}
                    className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-all border ${
                      settings.autoColorBoost
                        ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                        : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                    }`}
                  >
                    {settings.autoColorBoost ? 'Boost Enabled' : 'Boost Disabled'}
                  </button>
                </div>
              )}
            </section>

            {/* Ender Pixel Dual Color Combos */}
            <section className="p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Ender Pixel Colors</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-700/60 text-indigo-300">
                  Dual-Color Motion
                </span>
              </div>

              {/* Combo Preset Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { id: 'auto-harmony', label: 'Auto Album Harmony', base: 'Auto', pop: 'Cover' },
                  { id: 'retro-arcade', label: 'Retro Arcade', base: '#55FFFF', pop: '#FFAA00' },
                  { id: 'cyber-neon', label: 'Cyber Synth', base: '#FF55A3', pop: '#55FFFF' },
                  { id: 'matrix-terminal', label: 'Matrix Terminal', base: '#55FF55', pop: '#FFAA00' },
                  { id: 'amethyst-void', label: 'Amethyst Void', base: '#B388FF', pop: '#FFD54F' },
                  { id: 'nether-flame', label: 'Nether Flame', base: '#FF7043', pop: '#FFEE58' },
                  { id: 'custom', label: 'Custom Palette', base: 'Custom', pop: 'Custom' },
                ].map((combo) => {
                  const isSelected = (settings.enderColorCombo || 'auto-harmony') === combo.id;
                  return (
                    <button
                      type="button"
                      key={combo.id}
                      onClick={() => updateSettings({ enderColorCombo: combo.id })}
                      className={`p-2.5 rounded-lg text-left transition-all cursor-pointer border ${
                        combo.id === 'custom' ? 'col-span-2 sm:col-span-3' : ''
                      } ${
                        isSelected
                          ? 'bg-[#1b2234] border-indigo-400 text-white'
                          : 'bg-[#13131c] border-[#222230] hover:bg-[#181824] text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-semibold ${isSelected ? 'text-indigo-300' : 'text-zinc-200'}`}>
                          {combo.label}
                        </span>
                        {combo.base.startsWith('#') && (
                          <div className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: combo.base }} />
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: combo.pop }} />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Custom Dual Pickers when 'custom' is active */}
              {settings.enderColorCombo === 'custom' && (
                <div className="pt-3 border-t border-[#232332] grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">Base / Inactive Word Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.enderBaseColor || '#55FFFF'}
                        onChange={(e) => updateSettings({ enderBaseColor: e.target.value })}
                        className="w-8 h-8 rounded border border-[#2e2e42] cursor-pointer bg-transparent"
                      />
                      <input
                        type="text"
                        value={settings.enderBaseColor || '#55FFFF'}
                        onChange={(e) => updateSettings({ enderBaseColor: e.target.value })}
                        className="flex-1 px-2.5 py-1 text-xs font-mono rounded bg-[#13131c] border border-[#2c2c3e] text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">Pop / Active Singing Word Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.enderPopColor || '#FFAA00'}
                        onChange={(e) => updateSettings({ enderPopColor: e.target.value })}
                        className="w-8 h-8 rounded border border-[#2e2e42] cursor-pointer bg-transparent"
                      />
                      <input
                        type="text"
                        value={settings.enderPopColor || '#FFAA00'}
                        onChange={(e) => updateSettings({ enderPopColor: e.target.value })}
                        className="flex-1 px-2.5 py-1 text-xs font-mono rounded bg-[#13131c] border border-[#2c2c3e] text-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Font Size Slider */}
            <section className="p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-zinc-300">Lyrics Font Size</span>
                <span className="text-xs font-mono font-bold text-sky-400 bg-sky-950/50 px-2 py-0.5 rounded border border-sky-800/50">
                  {settings.fontSize}px
                </span>
              </div>
              <input
                type="range"
                min={16}
                max={36}
                value={settings.fontSize}
                onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
                className="w-full cursor-pointer accent-sky-400"
              />
              <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                <span>Compact (16px)</span>
                <span>Standard (24px)</span>
                <span>Cinema (36px)</span>
              </div>
            </section>

            {/* Overall HUD Opacity Slider */}
            <section className="p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-zinc-300">HUD Opacity</span>
                <span className="text-xs font-mono font-bold text-sky-400 bg-sky-950/50 px-2 py-0.5 rounded border border-sky-800/50">
                  {Math.round((settings.opacity ?? 0.85) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1.0}
                step={0.05}
                value={settings.opacity ?? 0.85}
                onChange={(e) => updateSettings({ opacity: Number(e.target.value) })}
                className="w-full cursor-pointer accent-sky-400"
              />
              <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                <span>Subtle (20%)</span>
                <span>Balanced (85%)</span>
                <span>Opaque (100%)</span>
              </div>
            </section>

            {/* Backdrop / Card Style */}
            <section className="p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-zinc-200">Lyrics Background Card</div>
                <button
                  type="button"
                  onClick={() => updateSettings({ showBackdrop: !settings.showBackdrop, showBackgroundBox: !settings.showBackdrop })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-all border ${
                    settings.showBackdrop
                      ? 'bg-amber-950/80 border-amber-600 text-amber-300'
                      : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                  }`}
                >
                  {settings.showBackdrop ? 'Dark Card' : 'Transparent'}
                </button>
              </div>

              {settings.showBackdrop && (
                <div className="pt-3 border-t border-[#232332] space-y-2">
                  <div className="flex justify-between text-xs text-zinc-300">
                    <span>Card Opacity</span>
                    <span className="font-mono text-amber-400">{Math.round(settings.backdropOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={0.98}
                    step={0.02}
                    value={settings.backdropOpacity}
                    onChange={(e) => updateSettings({ backdropOpacity: Number(e.target.value) })}
                    className="w-full cursor-pointer accent-amber-400"
                  />
                </div>
              )}
            </section>

            {/* Beat Bounce & Song Title Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Beat Bounce</div>
                  <div className="text-[10px] text-zinc-400">Pulse to Beat</div>
                </div>
                <button
                  type="button"
                  onClick={() => updateSettings({ beatBounce: !settings.beatBounce })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-all border ${
                    settings.beatBounce
                      ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                      : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                  }`}
                >
                  {settings.beatBounce ? 'On' : 'Off'}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Song Title</div>
                  <div className="text-[10px] text-zinc-400">Show Track Badge</div>
                </div>
                <button
                  type="button"
                  onClick={() => updateSettings({ showSongTitle: !settings.showSongTitle })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-all border ${
                    settings.showSongTitle
                      ? 'bg-sky-950/80 border-sky-600 text-sky-300'
                      : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                  }`}
                >
                  {settings.showSongTitle ? 'On' : 'Off'}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Mini Equalizer</div>
                  <div className="text-[10px] text-zinc-400">Live Audio Bars</div>
                </div>
                <button
                  type="button"
                  onClick={() => updateSettings({ pixelEqualizer: !settings.pixelEqualizer })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-all border ${
                    settings.pixelEqualizer !== false
                      ? 'bg-sky-950/80 border-sky-600 text-sky-300'
                      : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                  }`}
                >
                  {settings.pixelEqualizer !== false ? 'On' : 'Off'}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Focal Blur</div>
                  <div className="text-[10px] text-zinc-400">Dim Inactive Words</div>
                </div>
                <button
                  type="button"
                  onClick={() => updateSettings({ focalBlur: !settings.focalBlur })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-all border ${
                    settings.focalBlur !== false
                      ? 'bg-indigo-950/80 border-indigo-600 text-indigo-300'
                      : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                  }`}
                >
                  {settings.focalBlur !== false ? 'On' : 'Off'}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between sm:col-span-2">
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Wave Bounce</div>
                  <div className="text-[10px] text-zinc-400">
                    {settings.waveWordBounce ? 'Per-Word Bounce' : 'Smooth Liquid Wave'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateSettings({ waveWordBounce: !settings.waveWordBounce })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-all border ${
                    settings.waveWordBounce
                      ? 'bg-amber-950/80 border-amber-600 text-amber-300'
                      : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                  }`}
                >
                  {settings.waveWordBounce ? 'On' : 'Off'}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#171722] border border-[#252536] flex flex-col gap-3 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5 text-sky-400" />
                      <span>Romaji Lyrics</span>
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Dual, Romaji, or Original
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => updateSettings({ showRomaji: true, romajiMode: 'dual' })}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-all border text-center ${
                      (settings.showRomaji !== false && (settings.romajiMode === 'dual' || !settings.romajiMode))
                        ? 'bg-sky-950/90 border-sky-500 text-sky-200 shadow-sm'
                        : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <div className="font-bold">Dual Display</div>
                    <div className="text-[9px] opacity-70">Romaji + Original</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateSettings({ showRomaji: true, romajiMode: 'romaji' })}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-all border text-center ${
                      settings.showRomaji && settings.romajiMode === 'romaji'
                        ? 'bg-sky-950/90 border-sky-500 text-sky-200 shadow-sm'
                        : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <div className="font-bold">Romaji Only</div>
                    <div className="text-[9px] opacity-70">Latin Script</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateSettings({ showRomaji: false, romajiMode: 'original' })}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-all border text-center ${
                      settings.showRomaji === false || settings.romajiMode === 'original'
                        ? 'bg-sky-950/90 border-sky-500 text-sky-200 shadow-sm'
                        : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <div className="font-bold">Original Only</div>
                    <div className="text-[9px] opacity-70">Native Script</div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PRESETS & POSITIONING */}
        {activeTab === 'presets' && (
          <div className="space-y-3 sm:space-y-4">
            {/* Window Placement Status & Enter Drag Mode */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs font-semibold text-zinc-200">Coordinates</div>
                <div className="text-[11px] font-mono text-sky-400 mt-0.5">
                  X: {currentCoords.x} &nbsp;|&nbsp; Y: {currentCoords.y}
                </div>
              </div>

              <button
                type="button"
                onClick={handleEnterDragMode}
                className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-black cursor-pointer transition-all shadow-md hover:shadow-sky-500/20"
                title="Unlock HUD Drag Bar"
              >
                <Move className="w-3.5 h-3.5" />
                <span>Move HUD</span>
              </button>
            </div>

            {/* Position Nudge & Quick Snap */}
            <section className="p-3.5 sm:p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Position Nudge</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="grid grid-cols-[24px_repeat(4,1fr)] items-center gap-1 bg-[#13131c] p-1 rounded-lg border border-[#232332]">
                  <span className="text-[11px] text-zinc-400 font-mono text-center">X</span>
                  <button
                    type="button"
                    onClick={() => handleNudge(-20, 0)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Left 20px"
                  >
                    -20
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(-5, 0)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Left 5px"
                  >
                    -5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(5, 0)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Right 5px"
                  >
                    +5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(20, 0)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Right 20px"
                  >
                    +20
                  </button>
                </div>

                <div className="grid grid-cols-[24px_repeat(4,1fr)] items-center gap-1 bg-[#13131c] p-1 rounded-lg border border-[#232332]">
                  <span className="text-[11px] text-zinc-400 font-mono text-center">Y</span>
                  <button
                    type="button"
                    onClick={() => handleNudge(0, -20)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Up 20px"
                  >
                    -20
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(0, -5)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Up 5px"
                  >
                    -5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(0, 5)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Down 5px"
                  >
                    +5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(0, 20)}
                    className="py-1 text-xs rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                    title="Nudge Down 20px"
                  >
                    +20
                  </button>
                </div>
              </div>

              {/* Quick Snap Positions */}
              <div className="pt-2.5 border-t border-[#232332] flex items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-zinc-400 shrink-0">Snap</span>
                <div className="grid grid-cols-4 gap-1.5 flex-1">
                  {[
                    { id: 'top-center', label: 'Top' },
                    { id: 'center', label: 'Center' },
                    { id: 'bottom-center', label: 'Bottom' },
                    { id: 'top-right', label: 'Top Right' },
                  ].map((snap) => (
                    <button
                      type="button"
                      key={snap.id}
                      onClick={() => handleSnap(snap.id as SnapPreset)}
                      className="py-1.5 rounded-md text-xs bg-[#13131c] border border-[#232332] hover:bg-[#1d1d2b] text-zinc-300 hover:text-white transition-colors cursor-pointer font-medium text-center"
                    >
                      {snap.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Saved Profile Presets Slots with Custom Renaming & Sleek Minimal Display */}
            <section className="space-y-2 sm:space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Profile Presets</h2>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {presets.map((slot) => {
                  const isActive = settings.activePresetSlot === slot.id;
                  const isOverwriting = confirmOverwriteSlot === slot.id;
                  const isEditing = editingSlotId === slot.id;
                  const slotMode = slot.theme || slot.movement || 'classic-hud';

                  return (
                    <div
                      key={slot.id}
                      className={`px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl flex items-center justify-between gap-2.5 border transition-all ${
                        isActive
                          ? 'bg-[#1b2234] border-sky-400/80'
                          : 'bg-[#171722] border-[#252536] hover:border-[#2e2e42]'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingSlotName}
                              onChange={(e) => setEditingSlotName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveSlotName(slot.id);
                                if (e.key === 'Escape') setEditingSlotId(null);
                              }}
                              aria-label="Preset Name"
                              className="px-2.5 py-1 text-xs font-semibold rounded-md bg-[#12121c] border border-sky-400 text-white flex-1 min-w-0 max-w-[200px] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveSlotName(slot.id)}
                              className="p-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-black cursor-pointer shrink-0"
                              title="Save Name"
                              aria-label="Save Name"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSlotId(null)}
                              className="p-1.5 rounded-md bg-[#252536] hover:bg-[#303046] text-zinc-300 cursor-pointer shrink-0"
                              title="Cancel"
                              aria-label="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-white truncate">{slot.name}</span>
                            <span className="text-xs text-zinc-500 shrink-0" aria-hidden="true">•</span>
                            <span className="text-[11px] font-mono text-zinc-400 shrink-0">{slotMode}</span>
                            <button
                              type="button"
                              onClick={() => handleStartRename(slot.id, slot.name)}
                              className="text-zinc-400 hover:text-sky-300 p-1 rounded hover:bg-white/5 cursor-pointer transition-colors shrink-0"
                              title="Rename Preset"
                              aria-label="Rename Preset"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            {isActive && (
                              <span className="text-[10px] font-medium bg-sky-500/15 text-sky-300 px-1.5 py-0.5 rounded border border-sky-500/35 shrink-0">
                                Active
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {isOverwriting ? (
                          <div className="flex items-center gap-1.5 bg-amber-950/80 p-1 rounded-md border border-amber-600/60">
                            <span className="text-[10px] text-amber-200 font-semibold px-1.5">Overwrite?</span>
                            <button
                              type="button"
                              onClick={() => handleConfirmSave(slot.id)}
                              className="px-2.5 py-1 text-xs font-bold rounded bg-amber-500 hover:bg-amber-400 text-black cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmOverwriteSlot(null)}
                              className="p-1 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                              title="Cancel Overwrite"
                              aria-label="Cancel Overwrite"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleLoadPreset(slot)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-black border border-sky-500/35 cursor-pointer transition-all"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTriggerSave(slot.id)}
                              className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#20202e] hover:bg-[#28283a] text-zinc-300 hover:text-white border border-[#2e2e42] cursor-pointer transition-all"
                            >
                              Save
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: TIMING & HOTKEYS */}
        {activeTab === 'sync' && (
          <div className="space-y-2 sm:space-y-3">
            {/* Sync Offset */}
            <section className="p-3 sm:p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-2 sm:space-y-3">
              <div className="flex justify-between items-center gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Sync Offset</h2>
                <span className="text-xs font-mono font-bold text-amber-400 bg-amber-950/50 px-2.5 py-0.5 rounded-md border border-amber-800/50 shrink-0">
                  {settings.syncOffsetMs > 0 ? `+${settings.syncOffsetMs}` : settings.syncOffsetMs} ms
                </span>
              </div>

              <input
                type="range"
                min={-1500}
                max={1500}
                step={10}
                value={settings.syncOffsetMs}
                onChange={(e) => updateSettings({ syncOffsetMs: Number(e.target.value) })}
                className="w-full cursor-pointer accent-amber-400"
              />

              {/* Quick Device Presets */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: -180 })}
                  className={`px-2 py-1.5 text-[11px] rounded-lg border transition-colors cursor-pointer text-center ${
                    settings.syncOffsetMs === -180
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-semibold'
                      : 'bg-[#13131c] border-[#232332] text-zinc-300 hover:bg-[#1c1c2a]'
                  }`}
                >
                  Bluetooth (-180ms)
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: -30 })}
                  className={`px-2 py-1.5 text-[11px] rounded-lg border transition-colors cursor-pointer text-center ${
                    settings.syncOffsetMs === -30
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-semibold'
                      : 'bg-[#13131c] border-[#232332] text-zinc-300 hover:bg-[#1c1c2a]'
                  }`}
                >
                  Speakers (-30ms)
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: 0 })}
                  className={`px-2 py-1.5 text-[11px] rounded-lg border transition-colors cursor-pointer text-center ${
                    settings.syncOffsetMs === 0
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-semibold'
                      : 'bg-[#13131c] border-[#232332] text-zinc-300 hover:bg-[#1c1c2a]'
                  }`}
                >
                  Studio (0ms)
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 bg-[#13131c] p-1 rounded-lg border border-[#232332]">
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: settings.syncOffsetMs - 50 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                  title="-50ms"
                >
                  -50
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: settings.syncOffsetMs - 25 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                  title="-25ms"
                >
                  -25
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: settings.syncOffsetMs - 10 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-amber-300 cursor-pointer font-mono transition-colors"
                  title="-10ms"
                >
                  -10
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: 0 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-medium transition-colors"
                  title="Reset Offset"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: settings.syncOffsetMs + 10 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-amber-300 cursor-pointer font-mono transition-colors"
                  title="+10ms"
                >
                  +10
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: settings.syncOffsetMs + 25 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                  title="+25ms"
                >
                  +25
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: settings.syncOffsetMs + 50 })}
                  className="py-1 text-[11px] rounded bg-[#1b1b28] hover:bg-[#262638] text-zinc-300 hover:text-white cursor-pointer font-mono transition-colors"
                  title="+50ms"
                >
                  +50
                </button>
              </div>
            </section>

            {/* Solo Countdown */}
            <section className="p-3 sm:p-4 rounded-xl bg-[#171722] border border-[#252536] flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-zinc-200">Solo Countdown</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">Instrumental Break Timer</div>
              </div>
              <button
                type="button"
                onClick={() => updateSettings({ vocalCountdown: !settings.vocalCountdown })}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-all border shrink-0 ${
                  settings.vocalCountdown
                    ? 'bg-amber-950/80 border-amber-600 text-amber-300'
                    : 'bg-[#1f1f2e] border-[#2c2c3e] text-zinc-400'
                }`}
              >
                {settings.vocalCountdown ? 'Enabled' : 'Disabled'}
              </button>
            </section>

            {/* Hotkeys */}
            <section className="p-3 sm:p-4 rounded-xl bg-[#171722] border border-[#252536] space-y-1 sm:space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Hotkeys</h2>
              <div className="divide-y divide-[#232332] text-xs">
                <div className="flex justify-between items-center py-1 sm:py-1.5">
                  <span className="text-zinc-200 font-medium">Move HUD</span>
                  <kbd className="px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] font-mono font-semibold bg-[#13131c] border border-[#232332] text-sky-300 shrink-0">
                    Ctrl + Shift + P
                  </kbd>
                </div>
                <div className="flex justify-between items-center py-1 sm:py-1.5">
                  <span className="text-zinc-200 font-medium">Open Settings</span>
                  <kbd className="px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] font-mono font-semibold bg-[#13131c] border border-[#232332] text-sky-300 shrink-0">
                    Ctrl + ,
                  </kbd>
                </div>
                <div className="flex justify-between items-center pt-1 sm:pt-1.5 pb-0 sm:pb-0.5">
                  <span className="text-zinc-200 font-medium">Search Lyrics</span>
                  <kbd className="px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] font-mono font-semibold bg-[#13131c] border border-[#232332] text-zinc-300 shrink-0">
                    Ctrl + Shift + F
                  </kbd>
                </div>
              </div>
            </section>

            {/* Reset Defaults */}
            <div className="pt-0 sm:pt-0.5 flex justify-end">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="px-3.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-white rounded-lg bg-[#171722] border border-[#252536] hover:bg-[#1f1f2e] transition-all cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>
          </div>
        )}

        {/* TAB 5: SEARCH & TEST LYRICS */}
        {activeTab === 'search' && (
          <div className="flex flex-col flex-1 min-h-0 gap-3">
            <form onSubmit={handleSearchSong} className="flex gap-2 shrink-0">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Song or Artist..."
                  className="w-full pl-9 pr-3 py-2 bg-[#171722] text-xs text-white rounded-lg border border-[#252536] focus:outline-none focus:border-sky-500 placeholder-zinc-500"
                />
              </div>
              <button
                type="submit"
                disabled={searchLoading}
                className="px-4 py-2 bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-black border border-sky-500/35 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                {searchLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Search</span>
              </button>
            </form>

            {searchLoading ? (
              <div className="py-12 text-center text-xs text-zinc-500 animate-pulse">
                Searching LRCLIB...
              </div>
            ) : searchResults.length > 0 ? (
              <div className="rounded-xl bg-[#171722] border border-[#252536] divide-y divide-[#232332] flex-initial min-h-0 overflow-y-auto">
                {searchResults.map((item) => {
                  const hasDuration = typeof item.duration === 'number' && item.duration > 0;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#1b1b28] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{item.trackName}</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate mt-0.5">
                          <span className="truncate">
                            {item.artistName}{item.albumName ? ` • ${item.albumName}` : ''}
                          </span>
                          {hasDuration && (
                            <>
                              <span className="text-zinc-600 shrink-0">•</span>
                              <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                                {Math.floor(item.duration / 60)}:{String(Math.floor(item.duration % 60)).padStart(2, '0')}
                              </span>
                            </>
                          )}
                          {item.lyricsfile ? (
                            <span className="text-[10px] text-sky-400 shrink-0">• Word Synced</span>
                          ) : item.syncedLyrics ? (
                            <span className="text-[10px] text-emerald-400 shrink-0">• Line Synced</span>
                          ) : null}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSelectTrackForHUD(item)}
                        className="px-3 py-1.5 bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-black border border-sky-500/35 rounded-md text-xs font-semibold shrink-0 cursor-pointer transition-all"
                      >
                        Sync to HUD
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : searchQuery ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                No Results for "{searchQuery}"
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-zinc-500">
                Search LRCLIB Lyrics
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer Bar */}
      <footer className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-[#15151f] border-t border-[#232332] shrink-0 text-xs text-zinc-400">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {saveSuccessNotice ? (
            <span
              title={saveSuccessNotice}
              className="text-xs text-emerald-400 font-medium px-2.5 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-800/60 truncate max-w-full"
            >
              {saveSuccessNotice}
            </span>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="truncate">Synced with Ripple HUD</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="px-4 py-2 font-semibold text-xs rounded-md bg-[#20202e] hover:bg-[#28283a] border border-[#2e2e42] text-zinc-200 transition-all cursor-pointer shadow-sm active:scale-95 shrink-0"
        >
          Close Settings
        </button>
      </footer>
    </div>
  );
};

export default SettingsWindow;
