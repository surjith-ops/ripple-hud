import { HUDPresetSlot, HUDSettings } from '../types/hud';
import { saveWindowPosition, applyWindowPosition, setLastKnownWindowSize, getIdealWindowSize } from './windowPlacement';

export const DEFAULT_PRESET_SLOTS: HUDPresetSlot[] = [
  {
    id: 1,
    name: 'Desktop Top Bar',
    theme: 'wave-sweep',
    x: 0,
    y: -10,
    fontSize: 24,
    movement: 'wave-sweep',
    textColorMode: 'auto-cover',
    customTextColor: '#00F0FF',
    showBackdrop: false,
    backdropOpacity: 0.85,
    beatBounce: true,
  },
  {
    id: 2,
    name: 'Screen Center Stage',
    theme: 'word-pop',
    x: 480,
    y: 750,
    fontSize: 26,
    movement: 'word-pop',
    textColorMode: 'custom',
    customTextColor: '#55FFFF',
    showBackdrop: true,
    backdropOpacity: 0.88,
    beatBounce: true,
  },
  {
    id: 3,
    name: 'Corner Cinema Focus',
    theme: 'single-word',
    x: 1600,
    y: 35,
    fontSize: 32,
    movement: 'single-word',
    textColorMode: 'custom',
    customTextColor: '#FFB800',
    showBackdrop: false,
    backdropOpacity: 0.85,
    beatBounce: false,
  },
  {
    id: 4,
    name: 'Minimal Floating Pill',
    theme: 'dynamic-pill',
    x: 120,
    y: -20,
    fontSize: 22,
    movement: 'wave-sweep',
    textColorMode: 'theme',
    customTextColor: '#55FF55',
    showBackdrop: false,
    backdropOpacity: 0.85,
    beatBounce: true,
  },
];

const PRESETS_STORAGE_KEY = 'snowman_hud_presets';

export function getSavedPresets(): HUDPresetSlot[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRESET_SLOTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return DEFAULT_PRESET_SLOTS.map((defSlot) => {
        const found = parsed.find((p: any) => p && p.id === defSlot.id);
        return found ? { ...defSlot, ...found } : defSlot;
      });
    }
    return DEFAULT_PRESET_SLOTS;
  } catch {
    return DEFAULT_PRESET_SLOTS;
  }
}

export function renamePresetSlot(slotId: number, newName: string): HUDPresetSlot[] {
  const current = getSavedPresets();
  const trimmed = newName.trim();
  const updated = current.map((slot) => {
    if (slot.id === slotId) {
      return {
        ...slot,
        name: trimmed.length > 0 ? trimmed : slot.name,
        updatedAt: Date.now(),
      };
    }
    return slot;
  });

  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(updated));
  } catch {}

  return updated;
}

export function savePresetSlot(
  slotId: number,
  settings: HUDSettings,
  coords: { x: number; y: number },
  customName?: string
): HUDPresetSlot[] {
  const current = getSavedPresets();
  const updated = current.map((slot) => {
    if (slot.id === slotId) {
      return {
        ...slot,
        name: customName || slot.name,
        theme: settings.theme,
        x: coords.x,
        y: coords.y,
        fontSize: settings.fontSize,
        movement: settings.movement,
        textColorMode: settings.textColorMode,
        customTextColor: settings.customTextColor,
        showBackdrop: settings.showBackdrop,
        backdropOpacity: settings.backdropOpacity,
        beatBounce: settings.beatBounce,
        enderColorCombo: settings.enderColorCombo,
        enderBaseColor: settings.enderBaseColor,
        enderPopColor: settings.enderPopColor,
        showRomaji: settings.showRomaji,
        romajiMode: settings.romajiMode,
        waveWordBounce: settings.waveWordBounce,
        updatedAt: Date.now(),
      };
    }
    return slot;
  });

  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(updated));
  } catch {}

  return updated;
}

export async function applyPresetToHUD(
  slot: HUDPresetSlot,
  onApplySettings: (partial: Partial<HUDSettings>) => void
): Promise<void> {
  const targetTheme = slot.theme || (slot.movement === 'single-word' ? 'single-word' : slot.movement === 'wave-sweep' ? 'wave-sweep' : 'word-pop');
  
  // Align last known window size to prevent unwanted center compensation when switching themes via preset
  setLastKnownWindowSize(getIdealWindowSize(targetTheme, false));

  // Apply position to OS window (including negative coordinates)
  saveWindowPosition(slot.x, slot.y);
  await applyWindowPosition(slot.x, slot.y);

  // Apply visual & movement settings
  onApplySettings({
    fontSize: slot.fontSize,
    movement: slot.movement,
    theme: targetTheme,
    textColorMode: slot.textColorMode,
    customTextColor: slot.customTextColor,
    showBackdrop: slot.showBackdrop,
    backdropOpacity: slot.backdropOpacity,
    beatBounce: slot.beatBounce,
    enderColorCombo: slot.enderColorCombo,
    enderBaseColor: slot.enderBaseColor,
    enderPopColor: slot.enderPopColor,
    ...(slot.showRomaji !== undefined ? { showRomaji: slot.showRomaji } : {}),
    ...(slot.romajiMode !== undefined ? { romajiMode: slot.romajiMode } : {}),
    ...(slot.waveWordBounce !== undefined ? { waveWordBounce: slot.waveWordBounce } : {}),
    activePresetSlot: slot.id,
  });
}
