/**
 * Unicode-aware grapheme cluster segmentation utility.
 * Guarantees that complex scripts (Indic: Tamil, Hindi, Telugu, Malayalam, Bengali, etc.;
 * Thai, Arabic, and emojis with ZWJ sequences) remain unified as single perceived syllables/characters
 * rather than splitting combining marks (viramas/pullis, matras, diacritics) onto broken dotted circles.
 */

interface GraphemeSegmenter {
  segment(input: string): Iterable<{ segment: string }>;
}

let segmenter: GraphemeSegmenter | null = null;
try {
  const intlAny = typeof Intl !== 'undefined' ? (Intl as any) : null;
  if (intlAny && typeof intlAny.Segmenter === 'function') {
    segmenter = new intlAny.Segmenter(undefined, { granularity: 'grapheme' });
  }
} catch {
  segmenter = null;
}

// Bounded memoization cache to avoid GC churn in 60-120fps HUD animation loops
const MAX_CACHE_SIZE = 1000;
const graphemeCache = new Map<string, string[]>();

/**
 * Splits text into Unicode grapheme clusters (perceived characters / syllables).
 */
export function splitGraphemes(text: string | null | undefined): string[] {
  if (!text) return [];

  const cached = graphemeCache.get(text);
  if (cached) return cached;

  let result: string[];

  if (segmenter) {
    const segments = segmenter.segment(text);
    result = [];
    for (const s of segments) {
      result.push(s.segment);
    }
  } else {
    // Enhanced Unicode fallback:
    // 1. Regional indicator pairs (flags)
    // 2. Extended pictographic with modifiers, variation selectors, and ZWJ sequences (emojis)
    // 3. Indic / combining mark sequences with ZWJ virama conjuncts
    // 4. Any single character / surrogate pair (dotAll / 's')
    const matched = text.match(/\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic})*|[\P{M}\p{M}]+(?:\u200D[\P{M}\p{M}]+)*|./gsu);
    if (matched && matched.length > 0) {
      result = matched;
    } else {
      // Ultimate fallback: surrogate-aware spread
      result = [...text];
    }
  }

  if (graphemeCache.size >= MAX_CACHE_SIZE) {
    // Evict oldest entries by clearing when limit reached
    graphemeCache.clear();
  }
  graphemeCache.set(text, result);

  return result;
}

/**
 * Returns the count of perceived grapheme clusters (syllables) in a text.
 */
export function countGraphemes(text: string | null | undefined): number {
  if (!text) return 0;
  return splitGraphemes(text).length;
}
