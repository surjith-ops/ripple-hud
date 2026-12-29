import React from 'react';
import { LyricLine, AudioBeatData, HUDSettings, TrackInfo, isPhonkTrack } from '../types/hud';
import { isJapanese } from '../utils/romaji';
import { splitGraphemes, countGraphemes } from '../utils/graphemes';
import { computeSingleWordState, computeWaveWordState, getSmoothBeatLevel, hasCursiveScript } from '../utils/waveMotion';
import { Sparkles, Music2 } from 'lucide-react';

interface WordPopHUDProps {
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

export const WordPopHUD: React.FC<WordPopHUDProps> = ({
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
  const effectivePositionMs = currentPositionMs + (settings.syncOffsetMs || 0);

  // Prioritize decoupled text movement mode while maintaining backwards compatibility
  const movementMode =
    settings.movement ||
    (settings.theme === 'single-word'
      ? 'single-word'
      : settings.theme === 'wave-sweep'
      ? 'wave-sweep'
      : 'word-pop');

  // Responsive font scaling for word-pop & wave-sweep so long lines wrap gracefully without clipping
  const charCount = activeLine ? countGraphemes(activeLine.text) : 0;
  let dynamicScale = 1.0;
  if (movementMode !== 'single-word') {
    if (charCount > 60) dynamicScale = 0.72;
    else if (charCount > 40) dynamicScale = 0.82;
    else if (charCount > 25) dynamicScale = 0.92;
  }

  const baseFontSize = Math.max(16, Math.min(36, Math.round(settings.fontSize * dynamicScale)));

  // Smooth 60fps beat bounce intensity
  const beatLevel = getSmoothBeatLevel(settings.beatBounce, audioBeat);
  const beatScale = 1.0 + beatLevel * 0.05;

  const activeTextCol = effectiveColor || '#ffffff';
  const activeAura = effectiveGlow || 'rgba(85, 255, 255, 0.45)';

  const isJp = Boolean(activeLine && activeLine.originalText && isJapanese(activeLine.originalText));
  const showDual = Boolean(
    activeLine &&
    settings.showRomaji !== false &&
    (settings.romajiMode === 'dual' || !settings.romajiMode) &&
    isJp
  );

  return (
    <div
      onMouseDown={onStartDrag}
      data-tauri-drag-region
      className="relative flex flex-col items-center justify-center w-full h-full select-none cursor-grab active:cursor-grabbing px-6 py-2"
      style={{
        perspective: '1000px',
      }}
    >
      {/* Container - Completely transparent when showBackdrop is false */}
      <div
        data-tauri-drag-region
        className={`w-full max-w-[94vw] flex flex-col items-center justify-center transition-[background-color,border-color,box-shadow] duration-200 ${
          settings.showBackdrop
            ? 'rounded-2xl p-4 shadow-2xl border border-white/10'
            : 'bg-transparent p-1'
        }`}
        style={{
          backgroundColor: settings.showBackdrop
            ? `rgba(12, 12, 18, ${settings.backdropOpacity})`
            : 'transparent',
          boxShadow: settings.showBackdrop ? '0 16px 40px rgba(0,0,0,0.7)' : 'none',
          border: settings.showBackdrop ? '1px solid rgba(255, 255, 255, 0.12)' : 'none',
        }}
      >
        {/* Optional Header badge when enabled */}
        {settings.showSongTitle && (
          <div data-tauri-drag-region className="flex items-center gap-2 mb-2 px-3 py-1 bg-white/10 rounded-full text-xs font-modern text-white/70">
            <Music2 className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-semibold text-white truncate max-w-[240px]">{track.title}</span>
            <span className="text-white/40">•</span>
            <span className="truncate max-w-[160px]">{track.artist}</span>
          </div>
        )}

        {/* Instrumental Break Countdown & Minimal Symbols */}
        {isInstrumentalBreak ? (
          <div
            data-tauri-drag-region
            className="flex flex-col items-center justify-center gap-2 py-1 select-none"
          >
            <div
              data-tauri-drag-region
              className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full border transition-[background-color,border-color] duration-150"
              style={{
                backgroundColor: settings.showBackdrop ? 'rgba(255, 255, 255, 0.08)' : 'rgba(10, 10, 16, 0.6)',
                borderColor: isPhonkTrack(track) ? 'rgba(239, 68, 68, 0.4)' : (effectiveColor || 'rgba(85, 255, 255, 0.3)'),
                boxShadow: track.isPlaying && beatLevel > 0.05
                  ? `0 0 ${Math.round(16 * beatLevel)}px ${isPhonkTrack(track) ? 'rgba(239, 68, 68, 0.45)' : activeAura}`
                  : 'none',
                transform: `scale(${(track.isPlaying ? beatScale : 1.0).toFixed(4)})`,
              }}
            >
              <span
                className="font-black tracking-wider text-xs uppercase"
                style={{
                  color: isPhonkTrack(track) ? '#f87171' : activeTextCol,
                  textShadow: `0 0 10px ${isPhonkTrack(track) ? 'rgba(239, 68, 68, 0.6)' : activeAura}`,
                }}
              >
                {isPhonkTrack(track) ? '⚡ ♪ ♫ ♪ ⚡' : '♫ ♪ ♫'}
              </span>
              {breakRemainingSec > 0 && settings.vocalCountdown ? (
                <span className="text-xs opacity-80 font-mono tracking-normal text-white/80">• {breakRemainingSec}s</span>
              ) : null}
            </div>

            {/* Live Responsive Beat Spectrum Equalizer */}
            {settings.pixelEqualizer !== false && (
              <div data-tauri-drag-region className="flex items-center gap-1 mt-1 h-5">
                {audioBeat.spectrumBars.map((bar, bIdx) => {
                  const displayBar = track.isPlaying ? bar : 0.15;
                  const isPhonk = isPhonkTrack(track);
                  return (
                    <div
                      key={bIdx}
                      className="w-1.5 h-5 rounded-full origin-center"
                      style={{
                        transform: `scaleY(${Math.max(0.2, Math.min(1, displayBar)).toFixed(4)})`,
                        backgroundColor: isPhonk
                          ? (displayBar > 0.5 ? '#ef4444' : '#f87171')
                          : (displayBar > 0.5 ? activeTextCol : 'rgba(255, 255, 255, 0.4)'),
                        boxShadow: track.isPlaying && displayBar > 0.6
                          ? `0 0 6px ${isPhonk ? '#ef4444' : activeAura}`
                          : 'none',
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Active Lyric Content Area - ONLY single active line displayed to prevent duplication */
          <div
            data-tauri-drag-region
            className="my-1 w-full max-w-[90vw] flex justify-center items-center text-center font-modern"
            style={{
              transform: `scale(${beatScale.toFixed(4)})`,
            }}
          >
            {activeLine ? (
              <div className="flex flex-col items-center justify-center w-full">
                {/* MOVEMENT 2: RSVP SINGLE-WORD CINEMA FOCUS */}
                {movementMode === 'single-word' ? (() => {
                const { wordText, progress, isWordSung, sungGain } = computeSingleWordState(activeLine, effectivePositionMs);

                return (
                  <div data-tauri-drag-region className="flex flex-col items-center justify-center py-1">
                    <span
                      data-tauri-drag-region
                      className="font-black tracking-wider text-center transition-[color,opacity] duration-100 ease-out inline-block px-6 py-1 select-none"
                      style={{
                        fontSize: `${Math.round(baseFontSize * 1.45)}px`,
                        color: activeTextCol,
                        opacity: isWordSung ? 1.0 : 0.72,
                        textShadow: isWordSung
                          ? `0 0 24px ${activeAura}, 0 2px 10px rgba(0, 0, 0, 0.9)`
                          : '0 2px 8px rgba(0, 0, 0, 0.8)',
                        transform: `scale(${(1.0 + beatLevel * 0.05 * sungGain).toFixed(4)})`,
                      }}
                    >
                      {wordText}
                    </span>
                    {/* Vocal Cadence Indicator Bar */}
                    <div className="w-24 h-1 bg-white/15 rounded-full mt-2 overflow-hidden pointer-events-none">
                      <div
                        className="h-full w-full rounded-full origin-left"
                        style={{
                          transform: `scaleX(${progress.toFixed(4)})`,
                          backgroundColor: activeTextCol,
                          boxShadow: isWordSung ? `0 0 8px ${activeAura}` : 'none',
                        }}
                      />
                    </div>
                  </div>
                );
              })() :

              /* MOVEMENT 3: SMOOTH LETTER-BY-LETTER PROGRESSIVE WAVE SWEEP */
              movementMode === 'wave-sweep' ? (
                activeLine.words && activeLine.words.length > 0 ? (
                  <div
                    data-tauri-drag-region
                    className="flex flex-wrap justify-center items-center gap-x-2.5 gap-y-1.5 leading-relaxed"
                    style={{ fontSize: `${baseFontSize}px` }}
                  >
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
                      const beatBoost = 1.0 + wordBounceLevel * 0.75;
                      const beatScaleBoost = 1.0 + wordBounceLevel * 0.35;
                      const glowRadius = 16 + beatLevel * 10;

                      if (cursive) {
                        const isAnimating = isWordActive || isSettling;
                        const liftPx = isAnimating ? -6.0 * envelopeGain * beatBoost : 0;
                        const wordScale = isAnimating ? 1.0 + envelopeGain * 0.16 * beatScaleBoost : 1.0;
                        const isLit = isWordActive || (isSettling && envelopeGain > 0.35);
                        return (
                          <span
                            key={wIdx}
                            data-tauri-drag-region
                            className="inline-block whitespace-nowrap mx-0.5 font-bold transition-colors duration-150 ease-out"
                            style={{
                              transform: `translateY(${liftPx.toFixed(2)}px) scale(${wordScale.toFixed(4)})`,
                              color: isLit ? activeTextCol : (isWordPast ? '#fcd34d' : 'rgba(255, 255, 255, 0.45)'),
                              textShadow: isLit
                                ? `0 0 ${glowRadius.toFixed(1)}px ${activeAura}, 0 2px 8px rgba(0, 0, 0, 0.85)`
                                : (isWordPast ? '0 1px 4px rgba(0, 0, 0, 0.6)' : '0 1px 3px rgba(0, 0, 0, 0.5)'),
                            }}
                          >
                            {word.text}
                          </span>
                        );
                      }

                      const chars = splitGraphemes(word.text);

                      return (
                        <span
                          key={wIdx}
                          data-tauri-drag-region
                          className="inline-block whitespace-nowrap mx-0.5"
                        >
                          {chars.map((ch, cIdx) => {
                            if (!isWordActive && !isSettling) {
                              return (
                                <span
                                  key={cIdx}
                                  data-tauri-drag-region
                                  className="inline-block font-bold transition-colors duration-150 ease-out"
                                  style={{
                                    transform: 'translateY(0px) scale(1)',
                                    color: isWordPast ? '#fcd34d' : 'rgba(255, 255, 255, 0.45)',
                                    textShadow: isWordPast ? '0 1px 4px rgba(0, 0, 0, 0.6)' : '0 1px 3px rgba(0, 0, 0, 0.5)',
                                  }}
                                >
                                  {ch}
                                </span>
                              );
                            }

                            const charPos = chars.length > 1 ? cIdx / (chars.length - 1) : 0.5;
                            const dist = progress - charPos;
                            // Gaussian bell wave with smooth entry/settle envelope and beat modulation
                            const waveStrength = Math.exp(-(dist * dist) / (2 * 0.22 * 0.22));
                            const amplitude = waveStrength * envelopeGain;
                            const liftPx = -7.0 * amplitude * beatBoost;
                            const charScale = 1.0 + amplitude * 0.22 * beatScaleBoost;
                            const isLit = (isWordActive || (isSettling && envelopeGain > 0.35)) && waveStrength > 0.32;
                            const isCharPast = !isWordActive || dist > 0.08;

                            return (
                              <span
                                key={cIdx}
                                data-tauri-drag-region
                                className="inline-block font-bold transition-colors duration-150 ease-out"
                                style={{
                                  transform: `translateY(${liftPx.toFixed(2)}px) scale(${charScale.toFixed(4)})`,
                                  color: isLit ? activeTextCol : (isCharPast ? '#fcd34d' : 'rgba(255, 255, 255, 0.45)'),
                                  textShadow: isLit
                                    ? `0 0 ${glowRadius.toFixed(1)}px ${activeAura}, 0 2px 8px rgba(0, 0, 0, 0.85)`
                                    : (isCharPast ? '0 1px 4px rgba(0, 0, 0, 0.6)' : '0 1px 3px rgba(0, 0, 0, 0.5)'),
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
                ) : (
                  <p
                    data-tauri-drag-region
                    className="font-bold text-white text-center break-words leading-relaxed drop-shadow-md"
                    style={{ fontSize: `${baseFontSize}px` }}
                  >
                    {activeLine.text}
                  </p>
                )
              ) :

              /* MOVEMENT 1: FULL-LINE KARAOKE POP SPOTLIGHT */
              (
                activeLine.words && activeLine.words.length > 0 ? (
                  <div
                    data-tauri-drag-region
                    className="flex flex-wrap justify-center items-center gap-x-1.5 gap-y-1.5 leading-relaxed"
                    style={{ fontSize: `${baseFontSize}px` }}
                  >
                    {activeLine.words.map((word, wIdx) => {
                      const nextWord = activeLine.words![wIdx + 1];
                      const endBoundary = nextWord ? nextWord.startTimeMs : word.endTimeMs;
                      const isWordActive = effectivePositionMs >= word.startTimeMs && effectivePositionMs < endBoundary;
                      const isWordPast = effectivePositionMs >= endBoundary;

                      return (
                        <span
                          key={wIdx}
                          data-tauri-drag-region
                          className={`inline-flex items-center justify-center font-bold transition-[transform,color,background-color,border-color,box-shadow] duration-150 ease-out ${
                            isWordActive
                              ? 'z-20'
                              : isWordPast
                              ? 'text-amber-300/85 z-10'
                              : 'text-white/45 z-0'
                          }`}
                          style={{
                            color: isWordActive ? activeTextCol : undefined,
                            transform: isWordActive
                              ? 'translateY(-6px) scale(1.26)'
                              : isWordPast
                              ? 'translateY(0px) scale(1.0)'
                              : 'translateY(0px) scale(0.96)',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            backgroundColor: isWordActive
                              ? (effectiveColor ? `${effectiveColor}33` : 'rgba(85, 255, 255, 0.22)')
                              : 'transparent',
                            border: isWordActive
                              ? (effectiveColor ? `1.5px solid ${effectiveColor}` : '1.5px solid rgba(85, 255, 255, 0.75)')
                              : '1.5px solid transparent',
                            boxShadow: isWordActive
                              ? `0 6px 20px ${activeAura}, 0 0 12px ${activeAura}`
                              : 'none',
                            textShadow: isWordActive
                              ? `0 0 14px ${activeAura}, 0 2px 8px rgba(0, 0, 0, 0.8)`
                              : isWordPast
                              ? '0 1px 4px rgba(0, 0, 0, 0.6)'
                              : '0 1px 2px rgba(0, 0, 0, 0.4)',
                          }}
                        >
                          {word.text}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p
                    data-tauri-drag-region
                    className="font-bold text-white text-center break-words leading-relaxed drop-shadow-md"
                    style={{ fontSize: `${baseFontSize}px` }}
                  >
                    {activeLine.text}
                  </p>
                ))
              }
              {showDual && activeLine.originalText && (
                  <div
                    data-tauri-drag-region
                    className="w-full flex justify-center items-center text-center mt-1.5 select-none pointer-events-none"
                  >
                    <span
                      data-tauri-drag-region
                      className="font-medium tracking-wide text-center inline-block max-w-[85vw] truncate px-3 py-0.5 rounded-full bg-black/40 backdrop-blur-xs border border-white/10"
                      style={{
                        fontSize: `${Math.max(12, Math.round(baseFontSize * 0.65))}px`,
                        color: 'rgba(255, 255, 255, 0.7)',
                        textShadow: '0 1px 4px rgba(0, 0, 0, 0.8)',
                      }}
                    >
                      {activeLine.originalText}
                    </span>
                  </div>
                )}
              </div>
            ) : track && !track.title.toLowerCase().includes('ripple 3d hud') ? (
              /* PHONK / INSTRUMENTAL LIVE BEAT MODE */
              (() => {
                const isPhonk = isPhonkTrack(track);
                return (
                  <div
                    data-tauri-drag-region
                    className="flex flex-col items-center justify-center gap-2 py-1 select-none"
                  >
                    <div
                      data-tauri-drag-region
                      className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border transition-[background-color,border-color] duration-150"
                      style={{
                        backgroundColor: settings.showBackdrop ? 'rgba(255, 255, 255, 0.06)' : 'rgba(10, 10, 16, 0.55)',
                        borderColor: isPhonk ? 'rgba(239, 68, 68, 0.4)' : (effectiveColor || 'rgba(85, 255, 255, 0.3)'),
                        boxShadow: (track.isPlaying && beatLevel > 0.05)
                          ? `0 0 ${Math.round(16 * beatLevel)}px ${isPhonk ? 'rgba(239, 68, 68, 0.45)' : activeAura}`
                          : 'none',
                        transform: `scale(${(track.isPlaying ? beatScale : 1.0).toFixed(4)})`,
                      }}
                    >
                      <Sparkles
                        className={`w-4 h-4 ${
                          isPhonk
                            ? (track.isPlaying ? 'text-red-400 animate-spin' : 'text-red-400/70')
                            : (track.isPlaying ? 'text-cyan-400 animate-pulse' : 'text-cyan-400/70')
                        }`}
                      />
                      <span
                        className="font-black tracking-wider text-xs uppercase"
                        style={{
                          color: isPhonk ? '#f87171' : activeTextCol,
                          textShadow: `0 0 10px ${isPhonk ? 'rgba(239, 68, 68, 0.6)' : activeAura}`,
                        }}
                      >
                        {isPhonk ? '⚡ ♪ ♫ ♪ ⚡' : '♫ ♪ ♫'}
                      </span>
                    </div>

                    {/* Live Responsive Beat Spectrum Equalizer */}
                    {settings.pixelEqualizer !== false && (
                      <div data-tauri-drag-region className="flex items-center gap-1 mt-1 h-5">
                        {audioBeat.spectrumBars.map((bar, bIdx) => {
                          const displayBar = track.isPlaying ? bar : 0.15;
                          return (
                            <div
                              key={bIdx}
                              className="w-1.5 h-5 rounded-full origin-center"
                              style={{
                                transform: `scaleY(${Math.max(0.2, Math.min(1, displayBar)).toFixed(4)})`,
                                backgroundColor: isPhonk
                                  ? (displayBar > 0.5 ? '#ef4444' : '#f87171')
                                  : (displayBar > 0.5 ? activeTextCol : 'rgba(255, 255, 255, 0.4)'),
                                boxShadow: track.isPlaying && displayBar > 0.6
                                  ? `0 0 6px ${isPhonk ? '#ef4444' : activeAura}`
                                  : 'none',
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <p
                data-tauri-drag-region
                className="text-white/40 font-medium text-center text-sm"
              >
                Waiting for music playback...
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
