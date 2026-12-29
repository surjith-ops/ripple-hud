import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { LogicalSize, LogicalPosition } from '@tauri-apps/api/dpi';
import { invoke } from '@tauri-apps/api/core';
import { HUDTheme } from '../types/hud';

export type SnapPreset = 'top-center' | 'bottom-center' | 'top-right' | 'bottom-right' | 'center';

function getWindow() {
  if (typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__) {
    return getCurrentWebviewWindow();
  }
  return null;
}

let lastKnownSize: { width: number; height: number } | null = null;

export function setLastKnownWindowSize(size: { width: number; height: number } | null) {
  lastKnownSize = size;
}

/**
 * Calculates center-compensated position when changing window sizes.
 * Prevents HUD from shifting top-left when resizing to smaller modes like Dynamic Pill.
 */
export function calculateCenterCompensatedPosition(
  oldSize: { width: number; height: number },
  newSize: { width: number; height: number },
  currentPos: { x: number; y: number }
): { x: number; y: number } {
  return {
    x: Math.round(currentPos.x + (oldSize.width - newSize.width) / 2),
    y: Math.round(currentPos.y + (oldSize.height - newSize.height) / 2),
  };
}

/**
 * Returns ideal compact dimensions based on active theme and whether modals are open.
 */
export function getIdealWindowSize(
  theme: HUDTheme,
  isModalOpen: boolean,
  isPositioningOpen: boolean = false
): { width: number; height: number } {
  if (isModalOpen) {
    return { width: 980, height: 560 };
  }
  const extraHeaderHeight = isPositioningOpen ? 44 : 0;
  switch (theme) {
    case 'dynamic-pill':
      return { width: 720, height: 68 + extraHeaderHeight };
    case 'single-word':
      return { width: 800, height: 115 + extraHeaderHeight };
    case 'kinetic-scatter':
      return { width: 960, height: 135 + extraHeaderHeight };
    case 'classic-hud':
    case 'word-pop':
    case 'wave-sweep':
    case 'ender-pixel':
    default:
      return { width: 960, height: 150 + extraHeaderHeight };
  }
}

/**
 * Adjusts window size according to active theme or modal state with center compensation.
 */
export async function applyWindowSize(
  theme: HUDTheme,
  isModalOpen: boolean,
  isPositioningOpen: boolean = false
) {
  const win = getWindow();
  if (!win) return;

  const newSize = getIdealWindowSize(theme, isModalOpen, isPositioningOpen);

  if (lastKnownSize && (lastKnownSize.width !== newSize.width || lastKnownSize.height !== newSize.height)) {
    // Only adjust position when switching HUD layout modes (not during modal popups)
    if (!isModalOpen) {
      const currentCoords = await getCurrentWindowPosition();
      if (currentCoords) {
        const adjusted = calculateCenterCompensatedPosition(lastKnownSize, newSize, currentCoords);
        if (adjusted.x !== currentCoords.x || adjusted.y !== currentCoords.y) {
          await applyWindowPosition(adjusted.x, adjusted.y);
        }
      }
    }
  }

  lastKnownSize = newSize;

  try {
    await win.setSize(new LogicalSize(newSize.width, newSize.height));
  } catch (err) {
    console.error('Failed to set window size:', err);
  }
}

/**
 * Snaps the window to predefined screen locations without covering work areas.
 */
export async function snapWindow(preset: SnapPreset, theme: HUDTheme) {
  const { width, height } = getIdealWindowSize(theme, false);
  lastKnownSize = { width, height };
  const screenW = window.screen.availWidth || 1920;
  const screenH = window.screen.availHeight || 1080;

  let x = 0;
  let y = 0;

  switch (preset) {
    case 'top-center':
      x = Math.round((screenW - width) / 2);
      y = 16;
      break;
    case 'bottom-center':
      x = Math.round((screenW - width) / 2);
      y = Math.max(16, screenH - height - 44);
      break;
    case 'top-right':
      x = Math.max(16, screenW - width - 24);
      y = 24;
      break;
    case 'bottom-right':
      x = Math.max(16, screenW - width - 24);
      y = Math.max(16, screenH - height - 44);
      break;
    case 'center':
    default:
      x = Math.round((screenW - width) / 2);
      y = Math.round((screenH - height) / 2);
      break;
  }

  await applyWindowPosition(x, y);
}

export function saveWindowPosition(x: number, y: number) {
  try {
    localStorage.setItem('snowman_hud_window_pos', JSON.stringify({ x, y }));
  } catch {}
}

export async function applyWindowPosition(x: number, y: number) {
  saveWindowPosition(x, y);
  try {
    await invoke('set_hud_position', { x, y });
  } catch {
    const win = getWindow();
    if (win) {
      try {
        await win.setPosition(new LogicalPosition(x, y));
      } catch (err) {
        console.error('Failed to set window position:', err);
      }
    }
  }
}

export async function getCurrentWindowPosition(): Promise<{ x: number; y: number } | null> {
  try {
    const [x, y] = await invoke<[number, number]>('get_hud_position');
    return { x, y };
  } catch {
    const win = getWindow();
    if (win) {
      try {
        const factor = await win.scaleFactor();
        const pos = await win.outerPosition();
        const logical = pos.toLogical(factor);
        return { x: Math.round(logical.x), y: Math.round(logical.y) };
      } catch {}
    }
    try {
      const saved = localStorage.getItem('snowman_hud_window_pos');
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  }
}

/**
 * Nudges window position by delta (supports negative coordinates beyond 0px).
 */
export async function nudgeWindowPosition(deltaX: number, deltaY: number): Promise<{ x: number; y: number } | null> {
  const current = await getCurrentWindowPosition();
  if (current) {
    const newX = current.x + deltaX;
    const newY = current.y + deltaY;
    await applyWindowPosition(newX, newY);
    return { x: newX, y: newY };
  }
  return null;
}

export async function restoreSavedPosition() {
  try {
    const raw = localStorage.getItem('snowman_hud_window_pos');
    if (raw) {
      const pos = JSON.parse(raw);
      if (typeof pos.x === 'number' && typeof pos.y === 'number') {
        await applyWindowPosition(pos.x, pos.y);
      }
    }
  } catch {}
}
