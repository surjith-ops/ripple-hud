import type { AudioBeatData, LyricLine, LyricWord } from '../types/hud';

const CURSIVE_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * Returns true if the text contains Arabic/Syriac/N'Ko cursive scripts where splitting
 * inactive words into separate inline-block spans would break contextual cursive joining.
 */
export function hasCursiveScript(text: string): boolean {
  return CURSIVE_SCRIPT_REGEX.test(text);
}

/**
 * Returns the smooth 0..1 beat envelope when beatBounce is enabled, or 0 when disabled.
 */
export function getSmoothBeatLevel(beatBounce: boolean, audioBeat: AudioBeatData): number {
  if (!beatBounce) return 0;
  if (typeof audioBeat.smoothBeat === 'number' && Number.isFinite(audioBeat.smoothBeat)) {
    return Math.max(0, Math.min(1, audioBeat.smoothBeat));
  }
  if (audioBeat.isBeat) {
    return Math.max(0.45, Math.min(1, audioBeat.beatIntensity || 0.65));
  }
  if (typeof audioBeat.beatIntensity === 'number' && Number.isFinite(audioBeat.beatIntensity) && audioBeat.beatIntensity > 0) {
    return Math.max(0, Math.min(1, audioBeat.beatIntensity));
  }
  return 0;
}

export interface BeatEnvelopeState {
  target: number;
  current: number;
}

/**
 * Advances a smooth asymmetric attack-release beat envelope at arbitrary frame rate (60-144Hz).
 * - Fast exponential attack (~16ms time constant) eliminates 1-frame step teleports on beat hits.
 * - Smooth exponential release (~155ms time constant) produces an organic bounce decay.
 */
export function stepBeatEnvelope(state: BeatEnvelopeState, dtMs: number): BeatEnvelopeState {
  const dt = Math.min(50, Math.max(0.5, Number.isFinite(dtMs) ? dtMs : 16.67));
  let target = Number.isFinite(state.target) ? Math.max(0, state.target) : 0;
  let current = Number.isFinite(state.current) ? Math.max(0, state.current) : 0;

  if (target > current + 0.025) {
    const attackAlpha = 1 - Math.exp(-dt / 16);
    current = current + (target - current) * attackAlpha;
    if (target - current <= 0.025) {
      target = 0;
    }
  } else {
    target = 0;
    current = current * Math.exp(-dt / 155);
    if (current < 0.002) {
      current = 0;
    }
  }

  return { target, current };
}

export interface WaveWordTimingState {
  isWordActive: boolean;
  isWordPast: boolean;
  isSettling: boolean;
  progress: number;
  envelopeGain: number;
}

export const WAVE_SETTLE_MS = 140;

/**
 * Computes continuous word timing and smooth attack/release envelope for progressive wave-sweep.
 * Prevents abrupt frame-0 pop-in, frame-N snap-down, and progress teleports on overlapping words.
 */
export function computeWaveWordState(
  wordStartMs: number,
  wordEndMs: number,
  endBoundaryMs: number,
  effectivePositionMs: number
): WaveWordTimingState {
  const isWordActive = effectivePositionMs >= wordStartMs && effectivePositionMs < endBoundaryMs;
  const isWordPast = effectivePositionMs >= endBoundaryMs;
  const postElapsed = effectivePositionMs - endBoundaryMs;
  const isSettling = !isWordActive && isWordPast && postElapsed >= 0 && postElapsed < WAVE_SETTLE_MS;

  const wordDur = Math.max(60, wordEndMs - wordStartMs);
  const attackMs = Math.min(70, Math.max(24, wordDur * 0.28));

  if (isWordActive) {
    const elapsed = Math.max(0, effectivePositionMs - wordStartMs);
    const progress = Math.max(0, Math.min(1, elapsed / wordDur));
    const t = Math.min(1, elapsed / attackMs);
    // Smoothstep entry ramp so the first letter rises smoothly from baseline instead of popping at t=0
    const envelopeGain = t * t * (3 - 2 * t);
    return {
      isWordActive: true,
      isWordPast: false,
      isSettling: false,
      progress,
      envelopeGain,
    };
  }

  if (isSettling) {
    // Anchor settle progress and gain to exact boundary values so overlapping or very short words
    // never jump in position or amplitude when transitioning into the release tail.
    const activeElapsed = Math.max(0, endBoundaryMs - wordStartMs);
    const endProgress = Math.max(0, Math.min(1, activeElapsed / wordDur));
    const settleFrac = Math.max(0, Math.min(1, postElapsed / WAVE_SETTLE_MS));
    const progress = endProgress + (1.0 - endProgress) * settleFrac;

    const endT = Math.min(1, activeElapsed / attackMs);
    const endEnvelope = endT * endT * (3 - 2 * endT);
    const u = 1 - settleFrac;
    // Quadratic ease-out release so the final letter glides back to rest cleanly
    const envelopeGain = endEnvelope * u * u;
    return {
      isWordActive: false,
      isWordPast: true,
      isSettling: true,
      progress,
      envelopeGain,
    };
  }

  return {
    isWordActive: false,
    isWordPast,
    isSettling: false,
    progress: isWordPast ? 1.0 : 0.0,
    envelopeGain: 0,
  };
}

/**
 * Computes the next beat envelope target while isolating paused playback from system audio.
 */
export function nextBeatTarget(
  currentTarget: number,
  payload: AudioBeatData,
  isPlaying: boolean
): number {
  const safeTarget = Number.isFinite(currentTarget) ? Math.max(0, currentTarget) : 0;
  if (!isPlaying) return 0;
  if (!payload.isBeat) return safeTarget;
  const rawIntensity = Number.isFinite(payload.beatIntensity) && payload.beatIntensity > 0
    ? payload.beatIntensity
    : Number.isFinite(payload.bassEnergy) && payload.bassEnergy > 0
    ? payload.bassEnergy
    : 0.65;
  const peak = Math.max(0.45, Math.min(1.0, rawIntensity));
  return Math.max(safeTarget, peak);
}

export interface AudioBeatFrameResult {
  envelope: BeatEnvelopeState;
  smoothBars: number[];
  committedBeat: AudioBeatData | null;
}

/**
 * Advances one animation frame of the 60-144Hz beat envelope and spectrum bar interpolation,
 * returning a new committed AudioBeatData snapshot only when visual output materially changes
 * (including exact settlement to 0 or resting bar height).
 */
export function stepAudioBeatFrame(
  envelope: BeatEnvelopeState,
  prevSmoothBars: number[],
  raw: AudioBeatData,
  prevCommitted: AudioBeatData,
  dtMs: number
): AudioBeatFrameResult {
  const nextEnvelope = stepBeatEnvelope(envelope, dtMs);
  const nextSmoothBeat = nextEnvelope.current;

  const dt = Math.min(50, Math.max(0.5, Number.isFinite(dtMs) ? dtMs : 16.67));
  const barAlpha = 1 - Math.exp(-dt / 45);
  let barsChanged = raw.spectrumBars.length !== prevCommitted.spectrumBars.length;
  const smoothBars = raw.spectrumBars.map((rawTarget, idx) => {
    const targetBar = Number.isFinite(rawTarget) ? Math.max(0, Math.min(1, rawTarget)) : 0.15;
    const prevBar = Number.isFinite(prevSmoothBars[idx]) ? prevSmoothBars[idx] : 0;
    const nextVal = prevBar + (targetBar - prevBar) * barAlpha;
    const settled = Math.abs(targetBar - nextVal) < 0.002 ? targetBar : nextVal;
    const prevCommittedBar = prevCommitted.spectrumBars[idx] ?? 0;
    if (
      Math.abs(settled - prevCommittedBar) > 0.003 ||
      (settled === targetBar && prevCommittedBar !== targetBar)
    ) {
      barsChanged = true;
    }
    return settled;
  });

  const prevSmooth = prevCommitted.smoothBeat ?? 0;
  const envChanged =
    Math.abs(nextSmoothBeat - prevSmooth) > 0.002 ||
    (nextSmoothBeat === 0 && prevSmooth !== 0);
  const flagChanged = raw.isBeat !== prevCommitted.isBeat;

  const committedBeat = envChanged || barsChanged || flagChanged
    ? {
        ...raw,
        spectrumBars: smoothBars,
        smoothBeat: nextSmoothBeat,
      }
    : null;

  return {
    envelope: nextEnvelope,
    smoothBars,
    committedBeat,
  };
}

export interface SingleWordState {
  activeWordIndex: number;
  activeWord?: LyricWord;
  wordText: string;
  progress: number;
  isWordSung: boolean;
  sungGain: number;
}

/**
 * Resolves the active word, display text, cadence progress (0..1), sung state,
 * and smoothstep entry gain (0..1) for single-word RSVP cinema mode across all HUD themes.
 */
export function computeSingleWordState(
  activeLine: LyricLine,
  effectivePositionMs: number
): SingleWordState {
  const words = activeLine?.words;
  let activeWordIndex = -1;

  if (words && words.length > 0) {
    for (let idx = 0; idx < words.length; idx++) {
      const w = words[idx];
      const nextW = words[idx + 1];
      const endBoundary = nextW ? nextW.startTimeMs : w.endTimeMs;
      if (effectivePositionMs >= w.startTimeMs && effectivePositionMs < endBoundary) {
        activeWordIndex = idx;
        break;
      }
    }
    if (activeWordIndex === -1) {
      if (effectivePositionMs < words[0].startTimeMs) {
        activeWordIndex = 0;
      } else {
        activeWordIndex = words.length - 1;
      }
    }
  }

  const activeWord = words?.[activeWordIndex];
  const wordDur = activeWord ? Math.max(80, activeWord.endTimeMs - activeWord.startTimeMs) : 1000;
  const progress = activeWord
    ? Math.max(0, Math.min(1, (effectivePositionMs - activeWord.startTimeMs) / wordDur))
    : 0;
  const wordText = activeWord ? activeWord.text : (activeLine?.text ?? '');
  const isWordSung = Boolean(activeWord && effectivePositionMs >= activeWord.startTimeMs);

  let sungGain = 0;
  if (words && words.length > 0 && isWordSung) {
    const firstWord = words[0];
    const firstDur = Math.max(60, firstWord.endTimeMs - firstWord.startTimeMs);
    const attackMs = Math.min(70, Math.max(24, firstDur * 0.28));
    const elapsedSinceFirst = Math.max(0, effectivePositionMs - firstWord.startTimeMs);
    const t = Math.min(1, elapsedSinceFirst / attackMs);
    sungGain = t * t * (3 - 2 * t);
  }

  return {
    activeWordIndex,
    activeWord,
    wordText,
    progress,
    isWordSung,
    sungGain,
  };
}
