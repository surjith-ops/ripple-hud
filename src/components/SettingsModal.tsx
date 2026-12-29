import React, { useState, useEffect } from 'react';
import { HUDSettings, HUDTheme, TextColorMode, HUDPresetSlot } from '../types/hud';
import { getSavedPresets, savePresetSlot, applyPresetToHUD } from '../utils/presets';
import { getCurrentWindowPosition } from '../utils/windowPlacement';
import { X, Sliders, Lock, Type, Layers, Activity, Palette, Bookmark, Check } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: HUDSettings;
  onUpdateSettings: (newSettings: Partial<HUDSettings>) => void;
  autoCoverColor?: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  autoCoverColor,
}) => {
  const [presets, setPresets] = useState<HUDPresetSlot[]>(() => getSavedPresets());
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState<number | null>(null);
  const [currentCoords, setCurrentCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (isOpen) {
      setPresets(getSavedPresets());
      getCurrentWindowPosition().then((pos) => {
        if (pos) setCurrentCoords(pos);
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const themes: { id: HUDTheme; name: string; desc: string }[] = [
    { id: 'word-pop', name: 'Word Pop Spotlight', desc: 'Full line displayed with vibrant 3D spotlight pop on active singing words' },
    { id: 'single-word', name: 'Single-Word Cinema', desc: 'Distraction-free RSVP cinema focus showing one active word at a time' },
    { id: 'wave-sweep', name: 'Progressive Wave Flow', desc: 'Smooth letter-by-letter liquid sine sweep as words are vocalized' },
    { id: 'dynamic-pill', name: 'Dynamic Island Notch Pill', desc: 'Compact docked top notch with pulsing beat indicator & mini-equalizer' },
    { id: 'kinetic-scatter', name: 'Kinetic Scatter (TikTok)', desc: 'Playful bouncy text with slight random tilts' },
    { id: 'ender-pixel', name: 'Ender Pixel (Minecraft 3D)', desc: '3D voxel relief, diamond highlights & physical 3D bobbing' },
  ];

  const handleSelectTheme = (themeId: HUDTheme) => {
    if (themeId === 'single-word') {
      onUpdateSettings({ theme: 'single-word', movement: 'single-word' });
    } else if (themeId === 'wave-sweep') {
      onUpdateSettings({ theme: 'wave-sweep', movement: 'wave-sweep' });
    } else if (themeId === 'word-pop') {
      onUpdateSettings({ theme: 'word-pop', movement: 'word-pop' });
    } else {
      onUpdateSettings({ theme: themeId });
    }
  };

  const handleLoadPreset = async (slot: HUDPresetSlot) => {
    await applyPresetToHUD(slot, onUpdateSettings);
  };

  const handleTriggerSave = (slotId: number) => {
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
    onUpdateSettings({ activePresetSlot: slotId });
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.88)' }}
    >
      {/* 100% SOLID OPAQUE DIALOG CONTAINER WITH EXPLICIT HIGH CONTRAST STYLING */}
      <div 
        className="w-full max-w-lg p-6 shadow-2xl max-h-[92vh] overflow-y-auto"
        style={{ 
          backgroundColor: '#181826', 
          border: '2px solid #55FFFF',
          color: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.95)'
        }}
      >
        {/* Header */}
        <div 
          className="flex items-center justify-between pb-3"
          style={{ borderBottom: '2px solid #2b2b42' }}
        >
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5" style={{ color: '#55FFFF' }} />
            <h2 className="text-base font-bold tracking-wide" style={{ color: '#55FFFF' }}>
              3D HUD Settings & Presets
            </h2>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 transition-colors cursor-pointer rounded"
            style={{ color: '#ffffff', backgroundColor: '#2b2b42' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Body */}
        <div className="flex flex-col gap-4 mt-4 text-xs" style={{ color: '#ffffff' }}>
          
          {/* 1. VISUAL THEMES & MOVEMENTS (ALL MODES PRESERVED) */}
          <div>
            <label className="block mb-2 font-bold text-xs text-white">Visual Mode & Movement</label>
            <div className="grid grid-cols-1 gap-1.5">
              {themes.map((t) => {
                const isSelected = (settings.theme || settings.movement) === t.id;

                return (
                  <button
                    key={t.id}
                    onClick={() => handleSelectTheme(t.id)}
                    className="text-left p-3 transition-all cursor-pointer rounded-lg flex items-center justify-between"
                    style={{
                      backgroundColor: isSelected ? '#2a2254' : '#202034',
                      border: isSelected ? '2px solid #55FFFF' : '1px solid #363654',
                      color: '#ffffff',
                    }}
                  >
                    <div>
                      <div className="font-bold text-xs" style={{ color: isSelected ? '#55FFFF' : '#ffffff' }}>
                        {t.name}
                      </div>
                      <div className="text-[10px] mt-0.5" style={{ color: '#aaaaaa' }}>{t.desc}</div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-cyan-400 shrink-0 ml-2" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. PROFILE PRESETS SAVER */}
          <div 
            className="p-3.5 rounded-lg flex flex-col gap-2.5"
            style={{ backgroundColor: '#202034', border: '1px solid #363654' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-xs text-white">Profile Presets (Positions & Styles)</span>
              </div>
              <span className="text-[10px] text-cyan-400 font-mono">
                Current: X: {currentCoords.x}, Y: {currentCoords.y}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {presets.map((slot) => {
                const isActive = settings.activePresetSlot === slot.id;
                const isOverwriting = confirmOverwriteSlot === slot.id;

                return (
                  <div
                    key={slot.id}
                    className="p-2.5 rounded-lg flex items-center justify-between transition-all"
                    style={{
                      backgroundColor: isActive ? '#28283f' : '#181826',
                      border: isActive ? '1.5px solid #55FFFF' : '1px solid #33334c',
                    }}
                  >
                    <div>
                      <div className="font-bold text-[11px] text-white flex items-center gap-1.5">
                        <span>{slot.name}</span>
                        {isActive && (
                          <span className="text-[9px] bg-cyan-500/20 text-cyan-300 font-semibold px-1.5 py-0.2 rounded border border-cyan-500/40">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-white/50 font-mono mt-0.5">
                        📍 X: {slot.x}, Y: {slot.y} • {slot.theme || slot.movement} • {slot.fontSize}px
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isOverwriting ? (
                        <div className="flex items-center gap-1 bg-amber-950/80 p-1 rounded border border-amber-600/60">
                          <span className="text-[9px] text-amber-200 font-bold px-1">Overwrite?</span>
                          <button
                            onClick={() => handleConfirmSave(slot.id)}
                            className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500 hover:bg-amber-400 text-black cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmOverwriteSlot(null)}
                            className="px-1.5 py-0.5 text-[10px] rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            onClick={() => handleLoadPreset(slot)}
                            className="px-2.5 py-1 text-[11px] font-bold rounded bg-cyan-500/20 hover:bg-cyan-500 text-cyan-300 hover:text-black border border-cyan-500/40 cursor-pointer transition-all"
                          >
                            ▶ Load
                          </button>
                          <button
                            onClick={() => handleTriggerSave(slot.id)}
                            className="px-2.5 py-1 text-[11px] font-medium rounded bg-[#252538] hover:bg-[#32324c] text-white/70 hover:text-white border border-[#383852] cursor-pointer transition-all"
                          >
                            💾 Save
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. TEXT BEAT BOUNCE TOGGLE */}
          <div 
            className="p-3.5 flex items-center justify-between rounded-lg"
            style={{ backgroundColor: '#202034', border: '1px solid #363654' }}
          >
            <div className="flex items-center gap-2.5">
              <Activity className="w-5 h-5" style={{ color: settings.beatBounce ? '#55FF55' : '#888888' }} />
              <div>
                <div className="font-bold text-xs" style={{ color: '#ffffff' }}>
                  Text Beat Bounce & Pulse
                </div>
                <div className="text-[10px]" style={{ color: '#aaaaaa' }}>
                  {settings.beatBounce ? 'Text punches forward to the music beat' : 'Text stays still with zero bouncing'}
                </div>
              </div>
            </div>
            <button
              onClick={() => onUpdateSettings({ beatBounce: !settings.beatBounce })}
              className="px-3 py-1.5 text-xs font-bold transition-all cursor-pointer rounded"
              style={{
                backgroundColor: settings.beatBounce ? '#55FF55' : '#333348',
                color: settings.beatBounce ? '#000000' : '#ffffff',
                border: settings.beatBounce ? '1px solid #55FF55' : '1px solid #555577',
              }}
            >
              {settings.beatBounce ? 'BEAT ON' : 'BEAT OFF'}
            </button>
          </div>

          {/* 4. LYRICS BACKGROUND TOGGLE */}
          <div 
            className="p-3.5 flex items-center justify-between rounded-lg"
            style={{ backgroundColor: '#202034', border: '1px solid #363654' }}
          >
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5" style={{ color: '#FFAA00' }} />
              <div>
                <div className="font-bold text-xs" style={{ color: '#ffffff' }}>
                  Lyrics Background Style
                </div>
                <div className="text-[10px]" style={{ color: '#aaaaaa' }}>
                  {settings.showBackdrop ? 'Dark floating card active' : '100% pure transparent floating text'}
                </div>
              </div>
            </div>
            <button
              onClick={() => onUpdateSettings({ showBackdrop: !settings.showBackdrop, showBackgroundBox: !settings.showBackdrop })}
              className="px-3 py-1.5 text-xs font-bold transition-all cursor-pointer rounded"
              style={{
                backgroundColor: settings.showBackdrop ? '#FFAA00' : '#333348',
                color: settings.showBackdrop ? '#000000' : '#ffffff',
                border: settings.showBackdrop ? '1px solid #FFAA00' : '1px solid #555577',
              }}
            >
              {settings.showBackdrop ? 'DARK CARD' : 'TRANSPARENT'}
            </button>
          </div>

          {/* 5. TEXT COLOR & DYNAMIC CONTRAST */}
          <div 
            className="p-3.5 rounded-lg flex flex-col gap-3"
            style={{ backgroundColor: '#202034', border: '1px solid #363654' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="w-5 h-5" style={{ color: '#00F0FF' }} />
                <div>
                  <div className="font-bold text-xs" style={{ color: '#ffffff' }}>
                    Lyrics Text Color & Visibility
                  </div>
                  <div className="text-[10px]" style={{ color: '#aaaaaa' }}>
                    Theme default, manual custom picker, or auto cover pop-out
                  </div>
                </div>
              </div>
            </div>

            {/* 3 Color Modes */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'theme', label: 'Theme Default', desc: 'Original theme colors' },
                { id: 'auto-cover', label: 'Auto Cover Pop', desc: 'Adaptive contrast' },
                { id: 'custom', label: 'Manual Custom', desc: 'Pick any color' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => onUpdateSettings({ textColorMode: m.id as TextColorMode })}
                  className="p-2 text-left rounded transition-all cursor-pointer"
                  style={{
                    backgroundColor: settings.textColorMode === m.id ? '#2e2e48' : '#181826',
                    border: settings.textColorMode === m.id ? '2px solid #00F0FF' : '1px solid #363654',
                    color: '#ffffff',
                  }}
                >
                  <div className="font-bold text-[11px]" style={{ color: settings.textColorMode === m.id ? '#00F0FF' : '#ffffff' }}>
                    {m.label}
                  </div>
                  <div className="text-[9px] mt-0.5" style={{ color: '#aaaaaa' }}>{m.desc}</div>
                </button>
              ))}
            </div>

            {/* If Manual Custom: Color picker + Presets */}
            {settings.textColorMode === 'custom' && (
              <div className="flex flex-col gap-2.5 pt-2 border-t border-[#363654]">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer bg-[#181826] px-2.5 py-1 rounded border border-[#444466]">
                    <input
                      type="color"
                      value={settings.customTextColor || '#00F0FF'}
                      onChange={(e) => onUpdateSettings({ customTextColor: e.target.value })}
                      className="w-7 h-7 rounded border-none cursor-pointer bg-transparent"
                    />
                    <span className="font-mono text-xs font-bold" style={{ color: settings.customTextColor || '#00F0FF' }}>
                      {settings.customTextColor || '#00F0FF'}
                    </span>
                  </label>
                  <span className="text-[10px] text-white/50">Pick custom hex or preset swatch:</span>
                </div>

                {/* Vibrant High-Contrast Swatches */}
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { name: 'Cyan Pop', hex: '#00F0FF' },
                    { name: 'Electric Lime', hex: '#10B981' },
                    { name: 'Acid Green', hex: '#39FF14' },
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
                    { name: 'Muted Platinum', hex: '#94A3B8' },
                    { name: 'Rose Gold', hex: '#FB7185' },
                  ].map((swatch) => (
                    <button
                      key={swatch.hex}
                      onClick={() => onUpdateSettings({ customTextColor: swatch.hex })}
                      className="w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer"
                      style={{
                        backgroundColor: swatch.hex,
                        borderColor: settings.customTextColor === swatch.hex ? '#ffffff' : 'transparent',
                        boxShadow: settings.customTextColor === swatch.hex ? `0 0 8px ${swatch.hex}` : 'none',
                      }}
                      title={swatch.name}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* If Auto Cover Pop: Show detected cover color and Contrast Boost toggle */}
            {settings.textColorMode === 'auto-cover' && (
              <div className="flex flex-col gap-2 pt-2 border-t border-[#363654]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded-full border border-white/40 shadow-sm"
                      style={{ backgroundColor: autoCoverColor || '#00F0FF' }}
                    />
                    <span className="text-xs font-bold" style={{ color: autoCoverColor || '#00F0FF' }}>
                      Active Extracted Pop Color: {autoCoverColor || '#00F0FF'}
                    </span>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ autoColorBoost: !settings.autoColorBoost })}
                    className="px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-all"
                    style={{
                      backgroundColor: settings.autoColorBoost ? '#22c55e' : '#333348',
                      color: settings.autoColorBoost ? '#000000' : '#ffffff',
                    }}
                  >
                    {settings.autoColorBoost ? 'POP BOOST ON' : 'BOOST OFF'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 6. FONT SIZE SLIDER */}
          <div 
            className="p-3.5 rounded-lg"
            style={{ backgroundColor: '#202034', border: '1px solid #363654' }}
          >
            <div className="flex justify-between mb-2 font-semibold">
              <span className="flex items-center gap-1.5" style={{ color: '#ffffff' }}>
                <Type className="w-4 h-4" style={{ color: '#55FFFF' }} /> Font Size
              </span>
              <span className="font-bold text-sm" style={{ color: '#55FFFF' }}>{settings.fontSize}px</span>
            </div>
            <input
              type="range"
              min={16}
              max={34}
              value={settings.fontSize}
              onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
              className="w-full cursor-pointer accent-cyan-400"
            />
          </div>

          {/* 7. SYNC OFFSET & ACOUSTIC CALIBRATION */}
          <div 
            className="p-3.5 rounded-lg space-y-3"
            style={{ backgroundColor: '#202034', border: '1px solid #363654' }}
          >
            <div className="flex justify-between items-center font-semibold">
              <span style={{ color: '#ffffff' }}>Lyrics Timing & Acoustic Offset</span>
              <span className="font-bold text-xs font-mono px-2 py-0.5 rounded" style={{ color: '#FFAA00', backgroundColor: '#322514' }}>
                {settings.syncOffsetMs > 0 ? `+${settings.syncOffsetMs}` : settings.syncOffsetMs}ms
              </span>
            </div>
            <input
              type="range"
              min={-1500}
              max={1500}
              step={10}
              value={settings.syncOffsetMs}
              onChange={(e) => onUpdateSettings({ syncOffsetMs: Number(e.target.value) })}
              className="w-full cursor-pointer accent-amber-400"
            />
            {/* Quick Calibration Presets */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: -180 })}
                className="px-2 py-1 text-[10px] rounded cursor-pointer transition-colors border"
                style={{
                  backgroundColor: settings.syncOffsetMs === -180 ? 'rgba(255, 170, 0, 0.25)' : '#161624',
                  borderColor: settings.syncOffsetMs === -180 ? '#FFAA00' : '#2b2b40',
                  color: settings.syncOffsetMs === -180 ? '#FFAA00' : '#cccccc',
                }}
              >
                🎧 BT (-180ms)
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: -30 })}
                className="px-2 py-1 text-[10px] rounded cursor-pointer transition-colors border"
                style={{
                  backgroundColor: settings.syncOffsetMs === -30 ? 'rgba(255, 170, 0, 0.25)' : '#161624',
                  borderColor: settings.syncOffsetMs === -30 ? '#FFAA00' : '#2b2b40',
                  color: settings.syncOffsetMs === -30 ? '#FFAA00' : '#cccccc',
                }}
              >
                🔊 Speakers (-30ms)
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: 0 })}
                className="px-2 py-1 text-[10px] rounded cursor-pointer transition-colors border"
                style={{
                  backgroundColor: settings.syncOffsetMs === 0 ? 'rgba(255, 170, 0, 0.25)' : '#161624',
                  borderColor: settings.syncOffsetMs === 0 ? '#FFAA00' : '#2b2b40',
                  color: settings.syncOffsetMs === 0 ? '#FFAA00' : '#cccccc',
                }}
              >
                ⚡ Low Lat (0ms)
              </button>
            </div>
            {/* Micro-nudging buttons */}
            <div className="flex items-center justify-center gap-1 pt-1 flex-wrap font-mono text-[10px]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: settings.syncOffsetMs - 25 })}
                className="px-2 py-0.5 rounded bg-[#161624] hover:bg-[#252538] text-zinc-300 border border-[#2b2b40] cursor-pointer"
              >
                -25ms
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: settings.syncOffsetMs - 10 })}
                className="px-2 py-0.5 rounded bg-[#161624] hover:bg-[#252538] text-amber-300 border border-[#2b2b40] cursor-pointer"
              >
                -10ms
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: 0 })}
                className="px-2 py-0.5 rounded bg-[#161624] hover:bg-[#252538] text-zinc-300 border border-[#2b2b40] cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: settings.syncOffsetMs + 10 })}
                className="px-2 py-0.5 rounded bg-[#161624] hover:bg-[#252538] text-amber-300 border border-[#2b2b40] cursor-pointer"
              >
                +10ms
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ syncOffsetMs: settings.syncOffsetMs + 25 })}
                className="px-2 py-0.5 rounded bg-[#161624] hover:bg-[#252538] text-zinc-300 border border-[#2b2b40] cursor-pointer"
              >
                +25ms
              </button>
            </div>
          </div>

          {/* 8. HOTKEY SHORTCUTS GUIDE */}
          <div 
            className="p-3.5 rounded-lg text-[11px]"
            style={{ backgroundColor: '#13131c', border: '1px solid #2b2b3d' }}
          >
            <div className="font-semibold mb-2 flex items-center gap-1.5" style={{ color: '#ffffff' }}>
              <Lock className="w-3.5 h-3.5" style={{ color: '#FFAA00' }} /> Keyboard Shortcuts:
            </div>
            <div className="flex justify-between py-1" style={{ color: '#cccccc' }}>
              <span>Adjust HUD Position:</span>
              <kbd className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ backgroundColor: '#2a2a3e', color: '#55FFFF' }}>
                Ctrl + Shift + P
              </kbd>
            </div>
            <div className="flex justify-between py-1" style={{ color: '#cccccc' }}>
              <span>Open 3D HUD Settings:</span>
              <kbd className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ backgroundColor: '#2a2a3e', color: '#55FFFF' }}>
                Ctrl + ,
              </kbd>
            </div>
            <div className="flex justify-between py-1" style={{ color: '#cccccc' }}>
              <span>Search Song & Lyrics:</span>
              <kbd className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ backgroundColor: '#2a2a3e', color: '#ffffff' }}>
                Ctrl + Shift + F
              </kbd>
            </div>
            <div className="flex justify-between py-1" style={{ color: '#cccccc' }}>
              <span>Live Timing Offset Nudge:</span>
              <kbd className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ backgroundColor: '#2a2a3e', color: '#FFAA00' }}>
                Ctrl + [ / ]
              </kbd>
            </div>
          </div>
        </div>

        {/* Footer Done Button */}
        <div className="mt-5">
          <button
            onClick={onClose}
            className="w-full py-3 font-bold text-xs transition-all cursor-pointer rounded-lg shadow-lg"
            style={{
              backgroundColor: '#55FFFF',
              color: '#000000',
              border: 'none',
            }}
          >
            APPLY & CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};
