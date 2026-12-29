import React from 'react';
import { LyricLine, AudioBeatData, HUDSettings, TrackInfo, isPhonkTrack } from '../types/hud';
import { isJapanese } from '../utils/romaji';
import { splitGraphemes } from '../utils/graphemes';
import { computeSingleWordState, computeWaveWordState, getSmoothBeatLevel, hasCursiveScript } from '../utils/waveMotion';

interface DynamicPillHUDProps {
  track: TrackInfo;
  lines: LyricLine[];
  activeLineIndex: number;
  currentPositionMs: number;
  audioBeat: AudioBeatData;
  settings: HUDSettings;
  isInstrumentalBreak: boolean;
  breakRemainingSec: number;
  onStartDrag?: (e: React.MouseEvent) => void;
  effectiveColor?: string;
  effectiveGlow?: string;
}

export const DynamicPillHUD: React.FC<DynamicPillHUDProps> = ({
  track,
  lines,
  activeLineIndex,
  currentPositionMs,
  audioBeat,
  settings,
  isInstrumentalBreak,
  breakRemainingSec,
  onStartDrag,
  effectiveColor,
  effectiveGlow,
}) => {
  const activeLine = lines[activeLineIndex] || null;
  const movement = settings.movement || 'word-pop';
  const effectivePositionMs = currentPositionMs + (settings.syncOffsetMs || 0);

  const activeTextCol = effectiveColor || '#ffffff';
  const activeAura = effectiveGlow || 'rgba(85, 255, 255, 0.45)';
  const pillFontSize = Math.max(12, Math.min(18, settings.fontSize - 6));
  const beatLevel = getSmoothBeatLevel(settings.beatBounce, audioBeat);
  const dotBeatLevel = getSmoothBeatLevel(true, audioBeat);

  const isJp = Boolean(activeLine && activeLine.originalText && isJapanese(activeLine.originalText));
  const showDual = Boolean(
    activeLine &&
    settings.showRomaji !== false &&
    (settings.romajiMode === 'dual' || !settings.romajiMode) &&
    isJp
  );

  // Render text inside pill according to selected movement style
  const renderPillContent = () => {
    if (isInstrumentalBreak) {
      return (
        <span className="text-amber-400 font-bold text-xs tracking-wider animate-pulse flex items-center gap-1.5 justify-center">
          <span>♫ ♪ ♫</span>
          {settings.vocalCountdown && breakRemainingSec > 0 ? (
            <span className="font-mono">• {breakRemainingSec}s</span>
          ) : null}
        </span>
      );
    }

    if (!activeLine) {
      if (track && !track.title.toLowerCase().includes('ripple 3d hud')) {
        const isPhonk = isPhonkTrack(track);
        return (
          <div data-tauri-drag-region className="flex items-center justify-center gap-1.5 animate-pulse">
            <span
              className="font-bold text-xs tracking-wider uppercase truncate"
              style={{
                color: isPhonk ? '#f87171' : activeTextCol,
                textShadow: `0 0 8px ${isPhonk ? 'rgba(239, 68, 68, 0.5)' : activeAura}`,
              }}
            >
              {isPhonk ? '⚡ ♪ ♫ ♪ ⚡' : '♫ ♪ ♫'}
            </span>
          </div>
        );
      }
      return (
        <span className="text-white/40 text-xs font-medium">
          Waiting for music...
        </span>
      );
    }

    // MOVEMENT 2: Single-Word Cinema Focus inside Pill
    if (movement === 'single-word') {
      const { wordText, progress, isWordSung, sungGain } = computeSingleWordState(activeLine, effectivePositionMs);

      return (
        <div data-tauri-drag-region className="flex items-center justify-center gap-2">
          <span
            className="font-bold tracking-tight inline-block transition-[color,opacity] duration-100"
            style={{
              color: activeTextCol,
              fontSize: `${pillFontSize + 2}px`,
              opacity: isWordSung ? 1.0 : 0.72,
              textShadow: isWordSung ? `0 0 10px ${activeAura}` : 'none',
              transform: `scale(${(1.0 + beatLevel * 0.04 * sungGain).toFixed(4)})`,
            }}
          >
            {wordText}
          </span>
          <div className="w-10 h-1 bg-white/20 rounded-full overflow-hidden shrink-0">
            <div
              className="h-full w-full rounded-full origin-left"
              style={{
                transform: `scaleX(${progress.toFixed(4)})`,
                backgroundColor: activeTextCol,
                boxShadow: isWordSung ? `0 0 6px ${activeAura}` : 'none',
              }}
            />
          </div>
        </div>
      );
    }

    // MOVEMENT 3: Progressive Wave Flow inside Pill
    if (movement === 'wave-sweep' && activeLine.words && activeLine.words.length > 0) {
      return (
        <div data-tauri-drag-region className="flex items-center justify-center gap-1.5 whitespace-nowrap">
          {activeLine.words.map((word, wIdx) => {
            const nextWord = activeLine.words![wIdx + 1];
            const endBoundary = nextWord ? nextWord.startTimeMs : word.endTimeMs;
            const { isWordActive, isWordPast, isSettling, progress, envelopeGain } = computeWaveWordState(
              word.startTimeMs,
              word.endTimeMs,
              endBoundary,
              effectivePositionMs
            );
            const cursive = hasCursiveScript(word.text);
            const wordBounceLevel = settings.waveWordBounce ? beatLevel : 0;
            const beatBoost = 1.0 + wordBounceLevel * 0.7;
            const beatScaleBoost = 1.0 + wordBounceLevel * 0.25;
            const glowRadius = 8 + beatLevel * 6;

            if (cursive) {
              const isAnimating = isWordActive || isSettling;
              const liftPx = isAnimating ? -3.5 * envelopeGain * beatBoost : 0;
              const wordScale = isAnimating ? 1.0 + envelopeGain * 0.12 * beatScaleBoost : 1.0;
              const isLit = isWordActive || (isSettling && envelopeGain > 0.35);
              return (
                <span
                  key={wIdx}
                  className="inline-block whitespace-nowrap mx-0.5 font-semibold transition-colors duration-100 ease-out"
                  style={{
                    transform: `translateY(${liftPx.toFixed(2)}px) scale(${wordScale.toFixed(4)})`,
                    fontSize: `${pillFontSize}px`,
                    color: isLit ? activeTextCol : (isWordPast ? '#fcd34d' : 'rgba(255, 255, 255, 0.4)'),
                    textShadow: isLit
                      ? `0 0 ${glowRadius.toFixed(1)}px ${activeAura}`
                      : (isWordPast ? '0 1px 3px rgba(0,0,0,0.5)' : 'none'),
                  }}
                >
                  {word.text}
                </span>
              );
            }

            const chars = splitGraphemes(word.text);

            return (
              <span key={wIdx} className="inline-block whitespace-nowrap mx-0.5">
                {chars.map((ch, cIdx) => {
                  if (!isWordActive && !isSettling) {
                    return (
                      <span
                        key={cIdx}
                        className="inline-block font-semibold transition-colors duration-100 ease-out"
                        style={{
                          transform: 'translateY(0px) scale(1)',
                          color: isWordPast ? '#fcd34d' : 'rgba(255, 255, 255, 0.4)',
                          fontSize: `${pillFontSize}px`,
                          textShadow: isWordPast ? '0 1px 3px rgba(0,0,0,0.5)' : 'none',
                        }}
                      >
                        {ch}
                      </span>
                    );
                  }

                  const charPos = chars.length > 1 ? cIdx / (chars.length - 1) : 0.5;
                  const dist = progress - charPos;
                  const waveStrength = Math.exp(-(dist * dist) / (2 * 0.22 * 0.22));
                  const amplitude = waveStrength * envelopeGain;
                  const liftPx = -4.0 * amplitude * beatBoost;
                  const charScale = 1.0 + amplitude * 0.16 * beatScaleBoost;
                  const isLit = (isWordActive || (isSettling && envelopeGain > 0.35)) && waveStrength > 0.32;
                  const isCharPast = !isWordActive || dist > 0.08;

                  return (
                    <span
                      key={cIdx}
                      className="inline-block font-semibold transition-colors duration-100 ease-out"
                      style={{
                        transform: `translateY(${liftPx.toFixed(2)}px) scale(${charScale.toFixed(4)})`,
                        color: isLit ? activeTextCol : (isCharPast ? '#fcd34d' : 'rgba(255, 255, 255, 0.4)'),
                        fontSize: `${pillFontSize}px`,
                        textShadow: isLit
                          ? `0 0 ${glowRadius.toFixed(1)}px ${activeAura}`
                          : (isCharPast ? '0 1px 3px rgba(0,0,0,0.5)' : 'none'),
                      }}
                    >
                      {ch}
                    </span>
                  );
                })}
              </span>
            );
          })}
        </div>
      );
    }

    // MOVEMENT 1 (Default): Word Pop Spotlight inside Pill
    if (activeLine.words && activeLine.words.length > 0) {
      return (
        <div data-tauri-drag-region className="flex items-center justify-center gap-1 whitespace-nowrap">
          {activeLine.words.map((word, wIdx) => {
            const nextWord = activeLine.words![wIdx + 1];
            const endBoundary = nextWord ? nextWord.startTimeMs : word.endTimeMs;
            const isWordActive = effectivePositionMs >= word.startTimeMs && effectivePositionMs < endBoundary;
            const isWordPast = effectivePositionMs >= endBoundary;

            return (
              <span
                key={wIdx}
                className={`inline-block font-bold px-1.5 py-0.5 rounded transition-[transform,color,background-color] duration-150 ${
                  isWordActive
                    ? 'z-10 bg-white/10'
                    : isWordPast
                    ? 'text-amber-300/85'
                    : 'text-white/40'
                }`}
                style={{
                  color: isWordActive ? activeTextCol : undefined,
                  fontSize: `${pillFontSize}px`,
                  transform: isWordActive ? 'scale(1.12)' : 'scale(1)',
                  textShadow: isWordActive ? `0 0 10px ${activeAura}` : 'none',
                }}
              >
                {word.text}
              </span>
            );
          })}
        </div>
      );
    }

    // Fallback line rendering
    return (
      <span
        className="font-bold tracking-tight truncate drop-shadow-sm inline-block max-w-full"
        style={{
          color: activeTextCol,
          fontSize: `${pillFontSize}px`,
          textShadow: effectiveColor ? `0 0 10px ${activeAura}` : 'none',
        }}
      >
        {activeLine.text}
      </span>
    );
  };

  return (
    <div
      onMouseDown={onStartDrag}
      data-tauri-drag-region
      className="w-full h-full flex flex-col justify-center items-center select-none cursor-grab active:cursor-grabbing px-4"
    >
      {/* Top Docked Dynamic Island / Notch Pill */}
      <div
        data-tauri-drag-region
        className="flex items-center justify-between max-w-[680px] w-full min-w-[320px] min-h-[48px] py-1.5 px-5 font-modern rounded-full transition-[background-color,border-color] duration-150"
        style={{
          backgroundColor: settings.showBackdrop
            ? `rgba(10, 10, 14, ${settings.backdropOpacity})`
            : 'rgba(15, 15, 22, 0.45)',
          border: '1.5px solid rgba(255, 255, 255, 0.18)',
          boxShadow: beatLevel > 0.05
            ? `0 0 ${Math.round(20 * beatLevel)}px rgba(85, 255, 255, ${(0.3 * beatLevel).toFixed(2)}), 0 4px 16px rgba(0, 0, 0, 0.5)`
            : '0 4px 16px rgba(0, 0, 0, 0.4)',
          transform: `scale(${(1.0 + beatLevel * 0.022).toFixed(4)})`,
        }}
      >
        {/* Left Track Info / Beat Indicator */}
        <div data-tauri-drag-region className="flex items-center gap-2 mr-3 shrink-0">
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{
              backgroundColor: dotBeatLevel > 0.35 ? '#22c55e' : 'rgba(255, 255, 255, 0.35)',
              transform: `scale(${(1.0 + dotBeatLevel * 0.35).toFixed(3)})`,
              boxShadow: dotBeatLevel > 0.25 ? `0 0 ${Math.round(8 * dotBeatLevel)}px #22c55e` : 'none',
            }}
          />
          <span className="text-[11px] text-white/70 font-semibold max-w-[130px] truncate">
            {track.title}
          </span>
        </div>

        {/* Center Lyrics Line */}
        <div data-tauri-drag-region className="flex-1 min-w-0 text-center overflow-x-clip px-3 py-1 flex flex-col items-center justify-center">
          {renderPillContent()}
          {showDual && activeLine?.originalText && !isInstrumentalBreak && (
            <span className="text-[10px] text-white/50 tracking-wider font-medium truncate max-w-[280px] leading-tight select-none">
              {activeLine.originalText}
            </span>
          )}
        </div>

        {/* Right Mini Equalizer Visualizer */}
        {settings.pixelEqualizer !== false && (
          <div data-tauri-drag-region className="flex items-center gap-0.5 ml-3 shrink-0 h-4">
            {audioBeat.spectrumBars.slice(0, 6).map((val, idx) => {
              const displayBar = track.isPlaying ? val : 0.15;
              const isPhonk = isPhonkTrack(track);
              return (
                <div
                  key={idx}
                  className="w-1 h-4 rounded-full origin-center"
                  style={{
                    transform: `scaleY(${Math.max(0.2, Math.min(1, displayBar)).toFixed(4)})`,
                    backgroundColor: isPhonk
                      ? (displayBar > 0.5 ? '#ef4444' : '#f87171')
                      : (displayBar > 0.5 ? '#38bdf8' : 'rgba(255, 255, 255, 0.45)'),
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
