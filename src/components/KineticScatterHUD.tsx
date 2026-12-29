import React from 'react';
import { LyricLine, AudioBeatData, HUDSettings, TrackInfo, isPhonkTrack } from '../types/hud';
import { isJapanese } from '../utils/romaji';
import { splitGraphemes } from '../utils/graphemes';
import { computeSingleWordState, computeWaveWordState, getSmoothBeatLevel, hasCursiveScript } from '../utils/waveMotion';

interface KineticScatterHUDProps {
  track?: TrackInfo;
  lines: LyricLine[];
  activeLineIndex: number;
  currentPositionMs: number;
  audioBeat: AudioBeatData;
  settings: HUDSettings;
  isInstrumentalBreak?: boolean;
  breakRemainingSec?: number;
  onStartDrag?: (e: React.MouseEvent) => void;
  effectiveColor?: string;
  effectiveGlow?: string;
}

export const KineticScatterHUD: React.FC<KineticScatterHUDProps> = ({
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

  // Generate dynamic kinetic tilt per word
  const getTilt = (index: number) => {
    const tilts = [-2.5, 1.8, -1.2, 2.2, -3.0, 1.5, 3.2, -1.9];
    return tilts[index % tilts.length];
  };

  const showBox = settings.showBackdrop || settings.showBackgroundBox;
  const activeTextCol = effectiveColor || '#fde047';
  const activeAura = effectiveGlow || 'rgba(253,224,71,0.6)';
  const beatLevel = getSmoothBeatLevel(settings.beatBounce, audioBeat);

  const isJp = Boolean(activeLine && activeLine.originalText && isJapanese(activeLine.originalText));
  const showDual = Boolean(
    activeLine &&
    settings.showRomaji !== false &&
    (settings.romajiMode === 'dual' || !settings.romajiMode) &&
    isJp
  );

  const renderMovementContent = () => {
    if (!activeLine || isInstrumentalBreak) {
      if (track && !track.title.toLowerCase().includes('ripple 3d hud')) {
        const isPhonk = isPhonkTrack(track);
        const beatScale = track.isPlaying ? 1.0 + beatLevel * 0.08 : 1.0;
        return (
          <div
            data-tauri-drag-region
            className="flex flex-col items-center justify-center gap-2 py-1"
            style={{ transform: `scale(${beatScale.toFixed(4)}) rotate(-1deg)` }}
          >
            <span
              className="font-black text-sm tracking-wider uppercase px-4 py-1 rounded-full border flex items-center gap-2"
              style={{
                color: isPhonk ? '#f87171' : activeTextCol,
                borderColor: isPhonk ? 'rgba(239, 68, 68, 0.4)' : 'rgba(255, 255, 255, 0.2)',
                backgroundColor: 'rgba(10, 10, 16, 0.6)',
                filter: `drop-shadow(0 2px 10px ${isPhonk ? 'rgba(239, 68, 68, 0.5)' : activeAura})`,
              }}
            >
              <span>{isPhonk ? '⚡ ♪ ♫ ♪ ⚡' : '♫ ♪ ♫'}</span>
              {isInstrumentalBreak && breakRemainingSec && breakRemainingSec > 0 && settings.vocalCountdown ? (
                <span className="text-xs opacity-80 font-mono tracking-normal">• {breakRemainingSec}s</span>
              ) : null}
            </span>
            {settings.pixelEqualizer !== false && (
              <div data-tauri-drag-region className="flex items-center gap-1 h-4">
                {audioBeat.spectrumBars.slice(0, 10).map((bar, idx) => {
                  const displayBar = track.isPlaying ? bar : 0.15;
                  return (
                    <div
                      key={idx}
                      className="w-1 h-4 rounded-full origin-center"
                      style={{
                        transform: `scaleY(${Math.max(0.2, Math.min(1, displayBar)).toFixed(4)})`,
                        backgroundColor: isPhonk ? (displayBar > 0.5 ? '#ef4444' : '#f87171') : activeTextCol,
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        );
      }
      return (
        <p data-tauri-drag-region className="text-white/40 text-sm font-semibold">
          Waiting for lyrics...
        </p>
      );
    }

    // MOVEMENT 2: Single-Word Cinema Focus with Kinetic Bounce
    if (movement === 'single-word') {
      const { wordText, progress, isWordSung, sungGain } = computeSingleWordState(activeLine, effectivePositionMs);

      return (
        <div data-tauri-drag-region className="flex flex-col items-center justify-center py-1">
          <span
            data-tauri-drag-region
            className="font-black tracking-tight text-center transition-[color,opacity] duration-100 ease-out inline-block px-6 py-1 select-none"
            style={{
              fontSize: `${Math.round(settings.fontSize * 1.4)}px`,
              color: activeTextCol,
              opacity: isWordSung ? 1.0 : 0.72,
              textShadow: isWordSung ? `0 4px 16px ${activeAura}` : '0 2px 6px rgba(0,0,0,0.8)',
              transform: `rotate(-1.5deg) scale(${(1.01 + beatLevel * 0.07 * sungGain).toFixed(4)})`,
            }}
          >
            {wordText}
          </span>
          <div className="w-24 h-1.5 bg-white/20 rounded-full mt-2 overflow-hidden pointer-events-none">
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
    }

    // MOVEMENT 3: Progressive Wave Flow with Kinetic Tilts and Smooth Beat Bounce
    if (movement === 'wave-sweep' && activeLine.words && activeLine.words.length > 0) {
      const containerScale = 1.0 + beatLevel * 0.05;
      const wordBounceLevel = settings.waveWordBounce ? beatLevel : 0;
      return (
        <div 
          data-tauri-drag-region 
          className="flex flex-wrap justify-center items-center gap-2.5"
          style={{
            transform: `scale(${containerScale.toFixed(4)})`,
          }}
        >
          {activeLine.words.map((word, idx) => {
            const nextWord = activeLine.words![idx + 1];
            const endBoundary = nextWord ? nextWord.startTimeMs : word.endTimeMs;
            const { isWordActive, isWordPast, isSettling, progress, envelopeGain } = computeWaveWordState(
              word.startTimeMs,
              word.endTimeMs,
              endBoundary,
              effectivePositionMs
            );
            const tilt = getTilt(idx);
            const cursive = hasCursiveScript(word.text);
            const isAnimating = isWordActive || isSettling;
            const bounceGain = settings.waveWordBounce && isAnimating ? envelopeGain * wordBounceLevel : 0;

            const dynamicTilt = tilt * (1.0 + bounceGain);
            const beatBoost = 1.0 + wordBounceLevel * 0.75;
            const beatScaleBoost = 1.0 + wordBounceLevel * 0.35;
            const glowRadius = 12 + beatLevel * 12;
            const activeWordBeatScale = 1.0 + bounceGain * 0.18;

            if (cursive) {
              const liftPx = isAnimating ? -6.5 * envelopeGain * beatBoost : 0;
              const isLit = isWordActive || (isSettling && envelopeGain > 0.35);
              return (
                <span
                  key={idx}
                  className="inline-block whitespace-nowrap mx-0.5 transition-colors duration-150 ease-out font-extrabold"
                  style={{
                    transform: `translateY(${liftPx.toFixed(2)}px) rotate(${dynamicTilt.toFixed(2)}deg) scale(${activeWordBeatScale.toFixed(4)})`,
                    transformOrigin: 'center center',
                    fontSize: `${settings.fontSize}px`,
                    color: isLit ? activeTextCol : (isWordPast ? (effectiveColor || '#fde047') : 'rgba(255, 255, 255, 0.45)'),
                    textShadow: isLit
                      ? `0 0 ${glowRadius.toFixed(1)}px ${activeAura}, 0 2px 8px rgba(0,0,0,0.85)`
                      : (isWordPast ? '0 1px 4px rgba(0, 0, 0, 0.6)' : 'none'),
                  }}
                >
                  {word.text}
                </span>
              );
            }

            const chars = splitGraphemes(word.text);

            return (
              <span
                key={idx}
                className="inline-block whitespace-nowrap mx-0.5"
                style={{
                  transform: `rotate(${dynamicTilt.toFixed(2)}deg) scale(${activeWordBeatScale.toFixed(4)})`,
                  transformOrigin: 'center center',
                }}
              >
                {chars.map((ch, cIdx) => {
                  if (!isWordActive && !isSettling) {
                    return (
                      <span
                        key={cIdx}
                        className="inline-block font-extrabold transition-colors duration-100 ease-out"
                        style={{
                          transform: 'translateY(0px) scale(1)',
                          fontSize: `${settings.fontSize}px`,
                          color: isWordPast ? (effectiveColor || '#fde047') : 'rgba(255, 255, 255, 0.45)',
                          textShadow: isWordPast ? '0 1px 4px rgba(0, 0, 0, 0.6)' : 'none',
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
                  const liftPx = -8.0 * amplitude * beatBoost;
                  const charScale = 1.0 + amplitude * 0.24 * beatScaleBoost;
                  const isLit = (isWordActive || (isSettling && envelopeGain > 0.35)) && waveStrength > 0.32;
                  const isCharPast = !isWordActive || dist > 0.08;

                  return (
                    <span
                      key={cIdx}
                      className="inline-block font-extrabold transition-colors duration-100 ease-out"
                      style={{
                        fontSize: `${settings.fontSize}px`,
                        transform: `translateY(${liftPx.toFixed(2)}px) scale(${charScale.toFixed(4)})`,
                        color: isLit ? activeTextCol : (isCharPast ? (effectiveColor || '#fde047') : 'rgba(255, 255, 255, 0.45)'),
                        textShadow: isLit
                          ? `0 0 ${glowRadius.toFixed(1)}px ${activeAura}, 0 2px 8px rgba(0,0,0,0.85)`
                          : (isCharPast ? '0 1px 4px rgba(0,0,0,0.6)' : 'none'),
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

    // MOVEMENT 1 (Default): Kinetic Scatter with Word Pop Spotlight
    if (activeLine.words && activeLine.words.length > 0) {
      const containerScale = 1.0 + beatLevel * 0.055;
      return (
        <div 
          data-tauri-drag-region 
          className="flex flex-wrap justify-center items-center gap-3"
          style={{
            transform: `scale(${containerScale.toFixed(4)})`,
          }}
        >
          {activeLine.words.map((word, idx) => {
            const nextWord = activeLine.words![idx + 1];
            const endBoundary = nextWord ? nextWord.startTimeMs : word.endTimeMs;
            const isWordActive = effectivePositionMs >= word.startTimeMs && effectivePositionMs < endBoundary;
            const isWordPast = effectivePositionMs >= endBoundary;
            const tilt = getTilt(idx);
            const wordScale = isWordActive ? 1.26 : isWordPast ? 1.0 : 0.95;

            return (
              <span
                key={idx}
                className={`inline-block font-extrabold tracking-tight transition-[transform,color] duration-120 ease-out ${
                  isWordActive
                    ? 'z-20'
                    : isWordPast
                    ? 'text-white/80 z-10'
                    : 'text-white/30 z-0'
                }`}
                style={{
                  fontSize: `${settings.fontSize}px`,
                  color: isWordActive ? activeTextCol : undefined,
                  textShadow: isWordActive
                    ? `0 4px 16px ${activeAura}`
                    : 'none',
                  transform: `rotate(${isWordActive ? tilt * 2 : tilt}deg) scale(${wordScale})`,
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
      <p
        data-tauri-drag-region
        className="font-black text-center tracking-tight"
        style={{
          fontSize: `${settings.fontSize}px`,
          color: activeTextCol,
          textShadow: `0 4px 16px ${activeAura}`,
          transform: `scale(${(1.0 + beatLevel * 0.04).toFixed(4)})`,
        }}
      >
        {activeLine.text}
      </p>
    );
  };

  return (
    <div 
      onMouseDown={onStartDrag}
      data-tauri-drag-region
      className={`relative flex flex-col items-center justify-center w-full h-full p-6 font-modern select-none cursor-grab active:cursor-grabbing transition-[background-color,border-color,box-shadow] duration-150 ${
        showBox
          ? 'rounded-2xl border border-white/10 shadow-2xl'
          : 'bg-transparent'
      }`}
      style={{
        backgroundColor: showBox ? `rgba(15, 15, 20, ${settings.backdropOpacity})` : 'transparent',
        boxShadow: showBox ? '0 16px 40px rgba(0,0,0,0.7)' : 'none',
        border: showBox ? '1px solid rgba(255, 255, 255, 0.12)' : 'none',
      }}
    >
      {renderMovementContent()}
      {showDual && activeLine?.originalText && !isInstrumentalBreak && (
        <div data-tauri-drag-region className="w-full flex justify-center items-center text-center mt-2 select-none pointer-events-none">
          <span
            data-tauri-drag-region
            className="font-medium tracking-wide text-center inline-block max-w-full truncate px-3 py-0.5 rounded-full bg-black/40 backdrop-blur-xs border border-white/10"
            style={{
              fontSize: `${Math.max(12, Math.round(settings.fontSize * 0.65))}px`,
              color: 'rgba(255, 255, 255, 0.7)',
              textShadow: '0 1px 4px rgba(0, 0, 0, 0.8)',
            }}
          >
            {activeLine.originalText}
          </span>
        </div>
      )}
    </div>
  );
};
