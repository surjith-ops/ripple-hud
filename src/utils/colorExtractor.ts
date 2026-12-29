/**
 * Extracts a vibrant, high-contrast pop-out color from an album cover or image.
 * Guarantees the color pops and never gets blinded against any desktop/game backdrop.
 */

interface HSL {
  h: number; // 0 - 360
  s: number; // 0 - 1
  l: number; // 0 - 1
}

function rgbToHsl(r: number, g: number, b: number): HSL {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: Math.round(h * 360), s, l };
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;

  if (0 <= h && h < 60) {
    r = c; g = x; b = 0;
  } else if (60 <= h && h < 120) {
    r = x; g = c; b = 0;
  } else if (120 <= h && h < 180) {
    r = 0; g = c; b = x;
  } else if (180 <= h && h < 240) {
    r = 0; g = x; b = c;
  } else if (240 <= h && h < 300) {
    r = x; g = 0; b = c;
  } else if (300 <= h && h <= 360) {
    r = c; g = 0; b = x;
  }

  const toHex = (n: number) => {
    const val = Math.round((n + m) * 255);
    return Math.max(0, Math.min(255, val)).toString(16).padStart(2, '0');
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

// In-memory color cache bounded to at most 10 items to prevent memory bloat
const MAX_COLOR_CACHE_SIZE = 10;
const COLOR_CACHE = new Map<string, string>();

function setCachedColor(key: string, val: string) {
  if (COLOR_CACHE.size >= MAX_COLOR_CACHE_SIZE) {
    const oldestKey = COLOR_CACHE.keys().next().value;
    if (oldestKey !== undefined) COLOR_CACHE.delete(oldestKey);
  }
  COLOR_CACHE.set(key, val);
}

/**
 * Computes a vibrant signature pop color deterministically from track metadata.
 * Guarantees every single song without artwork still gets a vibrant, unique pop color
 * and never stays stuck on the previous song's color.
 */
export function getFallbackPopColorForTrack(title?: string, artist?: string): string {
  const str = `${title || 'Snowman'}|${artist || 'HUD'}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
    hash &= hash;
  }
  const hue = Math.abs(hash) % 360;
  // High saturation and bright pop luminance for maximum visibility
  return hslToHex(hue, 0.95, 0.72);
}

/**
 * Extracts a luminous, non-blinding pop-out color from an album artwork URL.
 */
export async function extractPopColorFromImage(
  imageUrl?: string | null,
  boostContrast: boolean = true,
  fallbackColor: string = '#00F0FF'
): Promise<string> {
  if (!imageUrl || typeof imageUrl !== 'string') {
    return fallbackColor;
  }

  const cacheKey = `${imageUrl}|${boostContrast}`;
  if (COLOR_CACHE.has(cacheKey)) {
    return COLOR_CACHE.get(cacheKey)!;
  }

  return new Promise((resolve) => {
    const img = new Image();
    // Only set crossOrigin for remote http/https images (setting crossOrigin on data: URIs can fail in Webview2)
    if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      let canvas: HTMLCanvasElement | null = null;
      try {
        canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallbackColor);
          return;
        }

        const size = 32;
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);

        const imgData = ctx.getImageData(0, 0, size, size).data;
        let bestHsl: HSL | null = null;
        let maxVibrancyScore = -1;

        for (let i = 0; i < imgData.length; i += 4) {
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];
          const a = imgData[i + 3];

          if (a < 128) continue; // skip transparent pixels

          const hsl = rgbToHsl(r, g, b);

          // Skip near-black, near-white, or washed-out grays
          if (hsl.l < 0.15 || hsl.l > 0.90 || hsl.s < 0.20) {
            continue;
          }

          // Score by saturation and proximity to high-contrast pop luminance (0.5 - 0.75)
          const luminanceScore = 1 - Math.abs(hsl.l - 0.65) * 1.5;
          const score = hsl.s * 2.0 + luminanceScore;

          if (score > maxVibrancyScore) {
            maxVibrancyScore = score;
            bestHsl = hsl;
          }
        }

        if (!bestHsl) {
          // If the artwork is mostly monochrome or dark, pick the fallback pop color
          resolve(fallbackColor);
          return;
        }

        let { h, s, l } = bestHsl;

        if (boostContrast) {
          // Boost saturation and luminance so the color radiates vibrantly against dark/busy screens
          s = Math.max(0.85, s);
          l = Math.max(0.65, Math.min(0.82, l));
        }

        const resultHex = hslToHex(h, s, l);
        setCachedColor(cacheKey, resultHex);
        resolve(resultHex);
      } catch {
        resolve(fallbackColor);
      } finally {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    };

    img.onerror = () => {
      resolve(fallbackColor);
    };

    img.src = imageUrl;
  });
}

/**
 * Returns an RGBA glow string for drop shadows from a hex code.
 */
export function getGlowFromColor(hex: string, alpha: number = 0.65): string {
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length !== 6) {
    return `rgba(85, 255, 255, ${alpha})`;
  }
  const r = parseInt(cleanHex.substring(0, 2), 16);
  const g = parseInt(cleanHex.substring(2, 4), 16);
  const b = parseInt(cleanHex.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
