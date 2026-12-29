import { LyricLine, LyricWord } from '../types/hud';
import { countGraphemes } from './graphemes';

/**
 * Parses LRCLIB's YAML or JSON lyricsfile format if present.
 */
function tryParseLyricsFile(text: string): LyricLine[] | null {
  const trimmed = text.trim();
  // 1. Try JSON
  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(trimmed);
        if (Array.isArray(data.lines) && data.lines.length > 0) {
        return data.lines
          .map((l: any) => {
            const start = Number(l.start_ms ?? l.startTimeMs ?? l.time ?? 0);
            const end = Number(l.end_ms ?? l.endTimeMs ?? (start + 4000));
            const words = Array.isArray(l.words) && l.words.length > 0
              ? l.words
                  .map((w: any) => ({
                    text: String(w.text || '').trim(),
                    startTimeMs: Number(w.start_ms ?? w.startTimeMs ?? w.time ?? 0),
                    endTimeMs: Number(w.end_ms ?? w.endTimeMs ?? 0),
                  }))
                  .filter((w: LyricWord) => w.text.length > 0)
              : undefined;
            const lineText = String(l.text || (words ? words.map((w: LyricWord) => w.text).join(' ') : '')).trim();
            return {
              text: lineText,
              startTimeMs: start,
              endTimeMs: end,
              words,
            };
          })
          .filter((l: LyricLine) => l.text.length > 0);
      }
    } catch {}
  }

  // 2. Try YAML format (LRCLIB standard .lyricsfile.yaml)
  if (trimmed.includes('lines:')) {
    const rawLines = trimmed.split('\n');
    const result: LyricLine[] = [];
    let curLine: Partial<LyricLine> | null = null;
    let curWords: LyricWord[] = [];
    let curWord: Partial<LyricWord> | null = null;
    let inLinesBlock = false;
    let inWordsBlock = false;
    let lineIndent = -1;
    let wordsIndent = -1;

    const commitWord = () => {
      if (curWord && curWord.text) {
        curWords.push({
          text: curWord.text,
          startTimeMs: curWord.startTimeMs ?? 0,
          endTimeMs: curWord.endTimeMs ?? 0,
        });
      }
      curWord = null;
    };

    const commitLine = () => {
      commitWord();
      if (curLine && (curLine.text || curWords.length > 0)) {
        const lineText = curLine.text || curWords.map((w) => w.text).join(' ');
        const lineStart = curLine.startTimeMs ?? (curWords[0]?.startTimeMs ?? 0);
        const lineEnd = curLine.endTimeMs && curLine.endTimeMs > lineStart
          ? curLine.endTimeMs
          : (curWords.length > 0 && curWords[curWords.length - 1].endTimeMs > lineStart
              ? curWords[curWords.length - 1].endTimeMs
              : lineStart + 4000);
        result.push({
          text: lineText,
          startTimeMs: lineStart,
          endTimeMs: lineEnd,
          words: curWords.length > 0 ? curWords : undefined,
        });
      }
      curLine = null;
      curWords = [];
      inWordsBlock = false;
      wordsIndent = -1;
    };

    for (const raw of rawLines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;

      if (line === 'lines:' || line.startsWith('lines:')) {
        inLinesBlock = true;
        lineIndent = -1;
        continue;
      }

      if (!inLinesBlock) continue;

      const indent = raw.search(/\S/);

      // Check if this line introduces a new list item
      const isListItem = line.startsWith('-');
      const content = isListItem ? line.substring(1).trim() : line;

      // Determine if we are entering words: section
      if (content.startsWith('words:')) {
        commitWord();
        inWordsBlock = true;
        wordsIndent = indent;
        continue;
      }

      // Leaving words: block if indentation drops back to line-level or below wordsIndent
      if (inWordsBlock) {
        if (lineIndent !== -1 && indent <= lineIndent) {
          commitWord();
          inWordsBlock = false;
          wordsIndent = -1;
        } else if (wordsIndent !== -1 && indent <= wordsIndent && !isListItem) {
          commitWord();
          inWordsBlock = false;
          wordsIndent = -1;
        }
      }

      if (isListItem) {
        if (lineIndent === -1) {
          lineIndent = indent;
          commitLine();
          curLine = {};
        } else if (inWordsBlock || (wordsIndent !== -1 && indent > lineIndent)) {
          // Word item inside words: block
          commitWord();
          curWord = {};
        } else if (indent <= lineIndent) {
          // New line item
          commitLine();
          lineIndent = indent;
          curLine = {};
        } else {
          // Deeply indented list item fallback
          commitWord();
          curWord = {};
        }
      }

      // Parse key-value in content
      const colonIdx = content.indexOf(':');
      if (colonIdx !== -1) {
        const key = content.substring(0, colonIdx).trim().toLowerCase();
        let strVal = content.substring(colonIdx + 1).trim();
        if ((strVal.startsWith("'") && strVal.endsWith("'")) || (strVal.startsWith('"') && strVal.endsWith('"'))) {
          strVal = strVal.slice(1, -1);
        }
        strVal = strVal
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\')
          .replace(/''/g, "'")
          .trim();

        let numVal = Number(strVal);
        if (!isNaN(numVal) && numVal > 0 && numVal < 300 && strVal.includes('.') && !key.includes('ms')) {
          numVal = Math.round(numVal * 1000);
        }
        const parsedMs = isNaN(numVal) ? 0 : Math.round(numVal);

        const isStartKey = key === 'start_ms' || key === 'start' || key === 'start_time' || key === 'starttimems' || key === 'time' || key === 'timestamp';
        const isEndKey = key === 'end_ms' || key === 'end' || key === 'end_time' || key === 'endtimems';
        const isDurationKey = key === 'duration_ms' || key === 'duration';

        if (curWord && inWordsBlock) {
          if (key === 'text') {
            curWord.text = strVal;
          } else if (isStartKey) {
            curWord.startTimeMs = parsedMs;
          } else if (isEndKey) {
            curWord.endTimeMs = parsedMs;
          } else if (isDurationKey) {
            curWord.endTimeMs = (curWord.startTimeMs ?? 0) + parsedMs;
          }
        } else if (curLine) {
          if (key === 'text') {
            curLine.text = strVal;
          } else if (isStartKey) {
            curLine.startTimeMs = parsedMs;
          } else if (isEndKey) {
            curLine.endTimeMs = parsedMs;
          } else if (isDurationKey) {
            curLine.endTimeMs = (curLine.startTimeMs ?? 0) + parsedMs;
          }
        }
      }
    }

    commitLine();

    if (result.length > 0) {
      return result;
    }
  }

  return null;
}

/**
 * Parses LRC format strings: "[mm:ss.xx] Line content"
 * Also parses enhanced LRC with word timestamps: "[mm:ss.xx] <mm:ss.xx> word <mm:ss.xx> word"
 * Also parses 1-word-per-line synced lyrics: "[mm:ss.xx] word\n[mm:ss.xx] word"
 * Also parses LRCLIB YAML/JSON lyricsfile format.
 */
export function parseLRC(lrcText: string): LyricLine[] {
  if (!lrcText || typeof lrcText !== 'string') return [];

  const parsedFromLyricsFile = tryParseLyricsFile(lrcText);
  let result: LyricLine[] = parsedFromLyricsFile || [];

  if (!parsedFromLyricsFile) {
    const lines = lrcText.split('\n');
    const lineTimeRegex = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/;
    const wordTimeRegex = /<(\d{2}):(\d{2})\.(\d{2,3})>([^<]*)/g;

    const rawParsed: { text: string; startTimeMs: number; rawWords?: LyricWord[] }[] = [];

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine) continue;

      const match = rawLine.match(lineTimeRegex);
      if (!match) continue;

      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const millisRaw = match[3];
      const millis = millisRaw.length === 2 ? parseInt(millisRaw, 10) * 10 : parseInt(millisRaw, 10);
      const startTimeMs = minutes * 60000 + seconds * 1000 + millis;

      const textContent = rawLine.replace(/\[\d{2}:\d{2}\.\d{2,3}\]/g, '').trim();

      // Check for enhanced word-by-word timestamps
      const words: LyricWord[] = [];
      let wordMatch: RegExpExecArray | null;
      let hasWordTiming = false;

      while ((wordMatch = wordTimeRegex.exec(textContent)) !== null) {
        hasWordTiming = true;
        const wMin = parseInt(wordMatch[1], 10);
        const wSec = parseInt(wordMatch[2], 10);
        const wMil = wordMatch[3].length === 2 ? parseInt(wordMatch[3], 10) * 10 : parseInt(wordMatch[3], 10);
        const wStart = wMin * 60000 + wSec * 1000 + wMil;
        const wText = wordMatch[4].trim();

        // If the preceding word did not have an explicit end time, use this start time as its end time
        if (words.length > 0 && words[words.length - 1].endTimeMs <= words[words.length - 1].startTimeMs) {
          words[words.length - 1].endTimeMs = wStart;
        }

        if (wText.length > 0) {
          words.push({
            text: wText,
            startTimeMs: wStart,
            endTimeMs: 0,
          });
        }
      }

      const cleanText = hasWordTiming
        ? words.map((w) => w.text).join(' ')
        : textContent;

      if (cleanText) {
        rawParsed.push({
          text: cleanText,
          startTimeMs,
          rawWords: words.length > 0 ? words : undefined,
        });
      }
    }

    rawParsed.sort((a, b) => a.startTimeMs - b.startTimeMs);

    // Detect if this lyrics source is formatted with 1 word (or syllable) per line.
    // In scripts without whitespace word delimiters (CJK/Thai), lines without spaces but with > 4 characters
    // are full multi-word lines, NOT single-word lines.
    const isCjkOrThai = /[\u4E00-\u9FFF\u3040-\u30FF\u0E00-\u0E7F]/;
    const singleWordCount = rawParsed.filter((l) => {
      const parts = l.text.split(/\s+/).filter(Boolean);
      if (parts.length !== 1) return false;
      if (isCjkOrThai.test(l.text)) {
        return countGraphemes(l.text) <= 4;
      }
      return true;
    }).length;
    const isOneWordPerLineFormat = rawParsed.length >= 2 && (singleWordCount / rawParsed.length) >= 0.65;

    if (isOneWordPerLineFormat) {
      // Reconstruct single-word entries into natural phrases while preserving exact millisecond word timestamps
      const phrases: LyricLine[] = [];
      let currentWords: LyricWord[] = [];

      const flushPhrase = (nextPhraseStartMs?: number) => {
        if (currentWords.length === 0) return;
        const phraseStart = currentWords[0].startTimeMs;
        const lastWord = currentWords[currentWords.length - 1];
        // If the phrase's last word was sustained up to the next phrase start, extend it
        if (nextPhraseStartMs && nextPhraseStartMs > lastWord.startTimeMs && nextPhraseStartMs - lastWord.startTimeMs <= 3500) {
          lastWord.endTimeMs = nextPhraseStartMs;
        }
        const phraseEnd = nextPhraseStartMs
          ? Math.min(lastWord.endTimeMs + 1000, nextPhraseStartMs)
          : lastWord.endTimeMs + 1200;

        phrases.push({
          text: currentWords.map((w) => w.text).join(' '),
          startTimeMs: phraseStart,
          endTimeMs: phraseEnd,
          words: [...currentWords],
        });
        currentWords = [];
      };

      const isUpper = (str?: string) => Boolean(str && /\p{Lu}/u.test(str.charAt(0)));

      for (let i = 0; i < rawParsed.length; i++) {
        const item = rawParsed[i];
        const nextItem = rawParsed[i + 1];

        // Determine exact word bounds
        const wStart = item.startTimeMs;
        let wEnd = wStart + 400;
        if (nextItem && nextItem.startTimeMs > wStart) {
          const delta = nextItem.startTimeMs - wStart;
          const nextIsCapital = isUpper(nextItem.text);
          if (delta <= 1200) {
            wEnd = nextItem.startTimeMs;
          } else if (!nextIsCapital && delta <= 3500) {
            // Dragged/sustained word flowing into a lowercase word in the same phrase
            wEnd = nextItem.startTimeMs;
          } else {
            wEnd = wStart + Math.min(800, delta);
          }
        } else {
          wEnd = wStart + 1000;
        }

        const currentWord: LyricWord = {
          text: item.text,
          startTimeMs: wStart,
          endTimeMs: wEnd,
        };

        if (currentWords.length > 0) {
          const prevWord = currentWords[currentWords.length - 1];
          const gap = wStart - prevWord.endTimeMs;
          const isPunctuationBreak = /[.!?—;:]$/.test(prevWord.text);
          // Only treat capitalization as a phrase boundary if there is also an audible breath/pause (>= 900ms)
          // or if the previous word ended with a punctuation mark.
          // This avoids breaking on standard Title Case songs or caseless scripts (Indic/Asian)!
          const isCapitalPauseBreak = isUpper(item.text) &&
            (gap >= 900 || wStart - prevWord.startTimeMs >= 1600);
          const isLengthBreak = currentWords.length >= 10 || (wStart - currentWords[0].startTimeMs >= 6500);

          if (gap >= 1100 || isPunctuationBreak || isCapitalPauseBreak || isLengthBreak) {
            flushPhrase(wStart);
          } else {
            // Seamlessly abut word boundaries to eliminate micro gaps during vocal delivery
            if (wStart > prevWord.endTimeMs && wStart - prevWord.endTimeMs <= 350) {
              prevWord.endTimeMs = wStart;
            }
          }
        }

        currentWords.push(currentWord);
      }

      flushPhrase();
      result = phrases;
    } else {
      // Standard multi-word line LRC
      for (const item of rawParsed) {
        result.push({
          text: item.text,
          startTimeMs: item.startTimeMs,
          endTimeMs: item.startTimeMs + 4000,
          words: item.rawWords,
        });
      }
    }
  }

  result.sort((a, b) => a.startTimeMs - b.startTimeMs);

  for (let i = 0; i < result.length; i++) {
    const current = result[i];
    const next = result[i + 1];

    if (current.words && current.words.length > 0) {
      // If words are present, ensure each word has a valid, non-zero duration
      for (let j = 0; j < current.words.length; j++) {
        const wCurr = current.words[j];
        const wNext = current.words[j + 1];
        if (wCurr.endTimeMs <= wCurr.startTimeMs) {
          if (wNext && wNext.startTimeMs > wCurr.startTimeMs) {
            wCurr.endTimeMs = wNext.startTimeMs;
          } else {
            const estimatedDur = Math.max(350, Math.min(1500, 250 + countGraphemes(wCurr.text) * 45));
            const endFromLine = current.endTimeMs > wCurr.startTimeMs ? current.endTimeMs : 0;
            wCurr.endTimeMs = endFromLine > 0 ? endFromLine : wCurr.startTimeMs + estimatedDur;
          }
        }
      }

      // The line cannot end before its last word finishes singing!
      const lastWordEnd = current.words[current.words.length - 1].endTimeMs;

      // If an explicit line end time was provided (e.g. from YAML/JSON end_ms) and is valid, preserve it
      if (current.endTimeMs && current.endTimeMs >= lastWordEnd) {
        if (next) {
          // If the gap between last word and next line is large (>= 3000ms),
          // cap the line so instrumental break detection triggers rather than lingering frozen
          const maxHold = Math.max(lastWordEnd + 1000, current.startTimeMs + 3500);
          if (next.startTimeMs - lastWordEnd >= 3000) {
            current.endTimeMs = Math.min(current.endTimeMs, maxHold);
          } else {
            current.endTimeMs = Math.min(current.endTimeMs, next.startTimeMs);
          }
        }
      } else {
        // Allow a decay buffer after the last word, but cap before the next line begins
        if (next) {
          // If there is an instrumental gap (> 4000ms after last word), cap the line so instrumental break countdown triggers
          const maxHold = Math.max(lastWordEnd + 1000, current.startTimeMs + 3500);
          current.endTimeMs = Math.min(maxHold, next.startTimeMs);
        } else {
          current.endTimeMs = Math.max(lastWordEnd + 1000, current.startTimeMs + 4000);
        }
      }
    } else {
      // Standard line without explicit word timings:
      if (current.endTimeMs && current.endTimeMs > current.startTimeMs) {
        // If line end was explicitly provided by lyrics source, cap to 4000ms if gap to next line is large
        if (next) {
          const gap = next.startTimeMs - current.startTimeMs;
          if (gap >= 4000) {
            current.endTimeMs = Math.min(current.endTimeMs, current.startTimeMs + 4000);
          } else {
            current.endTimeMs = Math.min(current.endTimeMs, next.startTimeMs);
          }
        }
      } else {
        // Cap at 4000ms or next line start
        if (next) {
          current.endTimeMs = Math.min(current.startTimeMs + 4000, next.startTimeMs);
        } else {
          current.endTimeMs = current.startTimeMs + 4000;
        }
      }

      // Synthesize line-level word timings so real tracks from LRCLIB have word/syllable sync enabled
      let splitWords = current.text.split(/\s+/).filter(Boolean);
      // If the line has no whitespace (e.g. CJK / Thai), segment into words or graphemes
      if (splitWords.length === 1 && countGraphemes(current.text) > 1) {
        if (typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
          try {
            const wordSeg = new (Intl as any).Segmenter(undefined, { granularity: 'word' });
            const segments = [...wordSeg.segment(current.text)]
              .filter((s: any) => s.isWordLike || s.segment.trim().length > 0)
              .map((s: any) => s.segment.trim())
              .filter(Boolean);
            if (segments.length > 1) {
              splitWords = segments;
            }
          } catch {}
        }
      }
      if (splitWords.length > 0) {
        const duration = Math.max(splitWords.length * 50, current.endTimeMs - current.startTimeMs);
        if (current.endTimeMs < current.startTimeMs + duration) {
          current.endTimeMs = current.startTimeMs + duration;
        }
        const weights = splitWords.map((w) => Math.max(1, countGraphemes(w)));
        const totalWeight = weights.reduce((sum, w) => sum + w, 0);

        let weightAccum = 0;
        current.words = splitWords.map((word, idx) => {
          const wStart = current.startTimeMs + Math.round((duration * weightAccum) / totalWeight);
          weightAccum += weights[idx];
          const wEnd = idx === splitWords.length - 1
            ? current.endTimeMs
            : current.startTimeMs + Math.round((duration * weightAccum) / totalWeight);
          return {
            text: word,
            startTimeMs: wStart,
            endTimeMs: Math.max(wStart + 20, wEnd),
          };
        });
      }
    }

    if (!current.originalText) {
      current.originalText = current.text;
    }
    if (current.words) {
      for (const w of current.words) {
        if (!w.originalText) {
          w.originalText = w.text;
        }
      }
    }
  }

  return result;
}

/**
 * Finds the currently active line index given a millisecond timestamp
 * Includes a 300ms backward hysteresis buffer to eliminate boundary flicker/glitching.
 */
export function getActiveLineIndex(
  lines: LyricLine[],
  currentTimeMs: number,
  offsetMs: number = 0,
  currentIndex: number = -1
): number {
  if (!lines || lines.length === 0) return -1;
  const time = currentTimeMs + offsetMs;

  // Anti-glitch boundary hysteresis:
  // If we already transitioned to a line, do not slip back to the previous line
  // unless the playhead has rewound by more than 350ms.
  if (currentIndex >= 0 && currentIndex < lines.length) {
    const curLine = lines[currentIndex];
    const nextLine = lines[currentIndex + 1];

    const hasNotRewound = time >= (curLine.startTimeMs - 350);
    const hasNotReachedNext = !nextLine || time < nextLine.startTimeMs;

    if (hasNotRewound && hasNotReachedNext) {
      return currentIndex;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextLine = lines[i + 1];
    
    if (i === 0 && time < line.startTimeMs) {
      return -1;
    }

    if (time >= line.startTimeMs && (!nextLine || time < nextLine.startTimeMs)) {
      return i;
    }
  }

  return lines.length - 1;
}
