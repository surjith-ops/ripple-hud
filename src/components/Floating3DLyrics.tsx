import React, { useEffect, useRef } from 'react';
import { LyricLine, AudioBeatData, HUDSettings, TrackInfo, isPhonkTrack } from '../types/hud';
import { isJapanese } from '../utils/romaji';
import { splitGraphemes, countGraphemes } from '../utils/graphemes';
import { computeSingleWordState, computeWaveWordState, getSmoothBeatLevel, hasCursiveScript } from '../utils/waveMotion';

interface Floating3DLyricsProps {
  track?: TrackInfo;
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

export const ENDER_COMBOS: Record<string, { name: string; base: string; pop: string; past: string }> = {
  'retro-arcade': { name: 'Retro Arcade (Cyan & Gold)', base: '#55FFFF', pop: '#FFAA00', past: '#FFD700' },
  'cyber-neon': { name: 'Cyber Synth (Magenta & Cyan)', base: '#FF55A3', pop: '#55FFFF', past: '#00E5FF' },
  'matrix-terminal': { name: 'Matrix Terminal (Emerald & Amber)', base: '#55FF55', pop: '#FFAA00', past: '#FFD700' },
  'amethyst-void': { name: 'Amethyst Void (Lavender & Gold)', base: '#B388FF', pop: '#FFD54F', past: '#FFCA28' },
  'nether-flame': { name: 'Nether Flame (Crimson & Amber)', base: '#FF7043', pop: '#FFEE58', past: '#FFA726' },
};

function parseColorToRgb(color: string): [number, number, number] {
  if (!color || typeof color !== 'string') return [85, 255, 255];
  const trimmed = color.trim();
  if (trimmed.startsWith('rgb')) {
    const match = trimmed.match(/\d+/g);
    if (match && match.length >= 3) {
      return [
        Math.max(0, Math.min(255, parseInt(match[0], 10))),
        Math.max(0, Math.min(255, parseInt(match[1], 10))),
        Math.max(0, Math.min(255, parseInt(match[2], 10))),
      ];
    }
  }
  let hex = trimmed.replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map((c) => c + c).join('');
  }
  if (hex.length === 6) {
    const num = parseInt(hex, 16);
    if (!isNaN(num)) {
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }
  }
  return [85, 255, 255];
}

export function shadeColor(color: string, percent: number): string {
  const [r, g, b] = parseColorToRgb(color);
  const amt = Math.round(2.55 * percent);
  const R = Math.max(0, Math.min(255, r + amt));
  const G = Math.max(0, Math.min(255, g + amt));
  const B = Math.max(0, Math.min(255, b + amt));
  return `#${R.toString(16).padStart(2, '0')}${G.toString(16).padStart(2, '0')}${B.toString(16).padStart(2, '0')}`.toUpperCase();
}

export const Floating3DLyrics: React.FC<Floating3DLyricsProps> = ({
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

  // Derive harmonious color palette based on combo selection or custom base & pop
  const comboKey = settings.enderColorCombo || 'auto-harmony';
  let baseColor = '#55FFFF';
  let popColor = '#FFAA00';
  let pastColor = '#FFD700';

  if (comboKey === 'custom') {
    baseColor = settings.enderBaseColor || '#55FFFF';
    popColor = settings.enderPopColor || '#FFAA00';
    pastColor = shadeColor(popColor, -15);
  } else if (ENDER_COMBOS[comboKey]) {
    baseColor = ENDER_COMBOS[comboKey].base;
    popColor = ENDER_COMBOS[comboKey].pop;
    pastColor = ENDER_COMBOS[comboKey].past;
  } else if (effectiveColor) {
    popColor = effectiveColor;
    pastColor = shadeColor(effectiveColor, -20);
    baseColor = shadeColor(effectiveColor, 40);
  }

  const [pr, pg, pb] = parseColorToRgb(popColor);
  const popGlow = effectiveGlow || `rgba(${pr}, ${pg}, ${pb}, 0.85)`;

  const isJp = Boolean(activeLine && activeLine.originalText && isJapanese(activeLine.originalText));
  const showDual = Boolean(
    activeLine &&
    settings.showRomaji !== false &&
    (settings.romajiMode === 'dual' || !settings.romajiMode) &&
    isJp
  );

  // 3D subtle bobbing physics driven directly on DOM ref (zero React re-renders, zero CSS transition jitter)
  const sceneBobRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = sceneBobRef.current;
    if (!el) return;

    if (!settings.beatBounce) {
      el.style.transform = 'translateY(0px) rotateX(6deg) rotateY(0deg)';
      return;
    }

    let animId: number;
    const start = performance.now();

    const loop = () => {
      const node = sceneBobRef.current;
      if (node) {
        const t = (performance.now() - start) / 1000;
        const y = Math.sin(t * 1.4) * 3;
        const rotX = 8 + Math.cos(t * 1.1) * 1.2;
        const rotY = -1.5 + Math.sin(t * 0.8) * 1.2;
        node.style.transform = `translateY(${y.toFixed(2)}px) rotateX(${rotX.toFixed(3)}deg) rotateY(${rotY.toFixed(3)}deg)`;
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [settings.beatBounce]);

  // Dynamic responsive font scaling to strictly prevent horizontal overflow
  const charCount = activeLine ? countGraphemes(activeLine.text) : 0;
  let dynamicScale = 1.0;
  if (charCount > 65) dynamicScale = 0.58;
  else if (charCount > 45) dynamicScale = 0.70;
  else if (charCount > 30) dynamicScale = 0.82;
  else if (charCount > 20) dynamicScale = 0.92;

  const activeFontSize = Math.max(14, Math.min(32, Math.round(settings.fontSize * dynamicScale)));

  // Smooth 60fps 3D Beat Pulse (Completely disabled when settings.beatBounce is false!)
  const beatLevel = getSmoothBeatLevel(settings.beatBounce, audioBeat);
  const beatZ = beatLevel * 24;
  const beatScale = 1.0 + beatLevel * 0.045;

  const showBox = settings.showBackdrop || settings.showBackgroundBox;

  return (
    <div 
      onMouseDown={onStartDrag}
      data-tauri-drag-region 
      className="relative flex flex-col items-center justify-center w-full h-full select-none cursor-grab active:cursor-grabbing px-4 py-2"
    >
      {/* Optional Toggleable Backdrop - 100% transparent and seamless when off. Perspective sits directly on sceneBobRef's parent! */}
      <div
        data-tauri-drag-region
        className={`w-full max-w-[94vw] flex flex-col items-center justify-center transition-[background-color,border-color,box-shadow] duration-200 ${
          showBox
            ? 'rounded-2xl p-4 shadow-2xl border border-white/10'
            : 'bg-transparent p-1'
        }`}
        style={{
          perspective: '1200px',
          perspectiveOrigin: '50% 50%',
          backgroundColor: showBox
            ? `rgba(14, 14, 22, ${settings.backdropOpacity})`
            : 'transparent',
          boxShadow: showBox ? '0 16px 40px rgba(0,0,0,0.7)' : 'none',
          border: showBox ? '1px solid rgba(255, 255, 255, 0.12)' : 'none',
        }}
      >
        {/* 3D Scene Root: Bobbing Layer */}
        <div
          ref={sceneBobRef}
          data-tauri-drag-region
          className="w-full max-w-full flex flex-col items-center justify-center text-center font-pixel"
          style={{
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Smooth 60fps Beat Pulse Layer */}
          <div
            data-tauri-drag-region
            className="w-full max-w-full flex flex-col items-center justify-center text-center"
            style={{
              transformStyle: 'preserve-3d',
              transform: `scale3d(${beatScale.toFixed(4)}, ${beatScale.toFixed(4)}, ${beatScale.toFixed(4)})`,
            }}
          >
          {/* Instrumental Break Actionbar */}
          {isInstrumentalBreak ? (
            <div
              data-tauri-drag-region
              className="my-2 animate-pulse"
              style={{
                transform: `translateZ(${(20 + beatZ).toFixed(2)}px)`,
                textShadow: `0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 8px rgba(0,0,0,0.9)`,
              }}
            >
              <span 
                className="font-extrabold tracking-widest"
                style={{ 
                  fontSize: `${activeFontSize}px`,
                  color: popColor,
                  filter: `drop-shadow(0 0 12px ${popColor})`,
                }}
              >
                [ ♫ ♪ ♫{settings.vocalCountdown && breakRemainingSec > 0 ? ` • ${breakRemainingSec}s` : ''} ]
              </span>
            </div>
          ) : (
            /* ACTIVE LINE: Auto-wrapped, non-clipping, responsive karaoke */
            <div
              data-tauri-drag-region
              className="my-1.5 w-full max-w-[90vw] px-2 flex justify-center"
              style={{
                transformStyle: 'preserve-3d',
                transform: `translateZ(${(15 + beatZ).toFixed(2)}px)`,
              }}
            >
              {activeLine ? (
                <div className="flex flex-col items-center justify-center w-full" style={{ transformStyle: 'preserve-3d' }}>
                  {/* MOVEMENT 2: Single Word Cinema with 3D Voxel Relief */}
                  {(settings.movement || 'word-pop') === 'single-word' ? (() => {
                  const { wordText, progress, isWordSung } = computeSingleWordState(activeLine, effectivePositionMs);

                  return (
                    <div data-tauri-drag-region className="flex flex-col items-center justify-center py-1" style={{ transformStyle: 'preserve-3d' }}>
                      <span
                        data-tauri-drag-region
                        className="font-extrabold tracking-wider text-center transition-[color,opacity] duration-100 inline-block px-6 py-1 select-none"
                        style={{
                          fontSize: `${Math.round(activeFontSize * 1.45)}px`,
                          color: popColor,
                          opacity: isWordSung ? 1.0 : 0.72,
                          transform: settings.beatBounce
                            ? `translateZ(${(14 + beatLevel * 14).toFixed(2)}px) scale(${(1.04 + beatLevel * 0.06).toFixed(4)})`
                            : 'translateZ(14px) scale(1.04)',
                          textShadow: isWordSung
                            ? `0 0 20px ${popGlow}, 0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 8px rgba(0,0,0,0.9)`
                            : `0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 8px rgba(0,0,0,0.8)`,
                        }}
                      >
                        {wordText}
                      </span>
                      <div className="w-24 h-1.5 bg-black/40 border border-white/20 rounded-full mt-2 overflow-hidden pointer-events-none">
                        <div
                          className="h-full w-full rounded-full origin-left"
                          style={{
                            transform: `scaleX(${progress.toFixed(4)})`,
                            backgroundColor: popColor,
                            boxShadow: isWordSung ? `0 0 8px ${popGlow}` : 'none',
                          }}
                        />
                      </div>
                    </div>
                  );
                })() :

                /* MOVEMENT 3: Progressive Wave Flow with 3D Voxel Lift */
                (settings.movement || 'word-pop') === 'wave-sweep' ? (
                  activeLine.words && activeLine.words.length > 0 ? (
                    <p 
                      data-tauri-drag-region
                      className="leading-snug tracking-wide flex flex-wrap justify-center items-center gap-x-2.5 gap-y-1 w-full text-center max-w-full"
                      style={{ fontSize: `${activeFontSize}px`, transformStyle: 'preserve-3d' }}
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
                        const beatBoost = 1.0 + wordBounceLevel * 0.85;
                        const glowRadius = 16 + beatLevel * 10;

                        if (cursive) {
                          const isAnimating = isWordActive || isSettling;
                          const liftZ = isAnimating ? 16 * envelopeGain * beatBoost : 0;
                          const liftY = isAnimating ? -7 * envelopeGain * beatBoost : 0;
                          const isLit = isWordActive || (isSettling && envelopeGain > 0.35);
                          return (
                            <span
                              key={wIdx}
                              className="inline-block whitespace-nowrap mx-0.5 font-extrabold transition-colors duration-100"
                              style={{
                                transform: `translate3d(0px, ${liftY.toFixed(2)}px, ${liftZ.toFixed(2)}px)`,
                                color: isLit ? popColor : (isWordPast ? pastColor : baseColor),
                                textShadow: isLit
                                  ? `0 0 ${glowRadius.toFixed(1)}px ${popGlow}, 0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 8px rgba(0,0,0,0.9)`
                                  : isWordPast
                                  ? `0 1px 0 ${shadeColor(pastColor, -35)}, 0 2px 0 ${shadeColor(pastColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`
                                  : `0 1px 0 ${shadeColor(baseColor, -35)}, 0 2px 0 ${shadeColor(baseColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`,
                              }}
                            >
                              {word.text}
                            </span>
                          );
                        }

                        const chars = splitGraphemes(word.text);

                        return (
                          <span key={wIdx} className="inline-block whitespace-nowrap mx-0.5" style={{ transformStyle: 'preserve-3d' }}>
                            {chars.map((ch, cIdx) => {
                              if (!isWordActive && !isSettling) {
                                return (
                                  <span
                                    key={cIdx}
                                    className="inline-block font-extrabold transition-colors duration-100"
                                    style={{
                                      transform: 'translate3d(0px, 0px, 0px)',
                                      color: isWordPast ? pastColor : baseColor,
                                      textShadow: isWordPast
                                        ? `0 1px 0 ${shadeColor(pastColor, -35)}, 0 2px 0 ${shadeColor(pastColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`
                                        : `0 1px 0 ${shadeColor(baseColor, -35)}, 0 2px 0 ${shadeColor(baseColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`,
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
                              const liftZ = 18 * amplitude * beatBoost;
                              const liftY = -8 * amplitude * beatBoost;
                              const isLit = (isWordActive || (isSettling && envelopeGain > 0.35)) && waveStrength > 0.32;
                              const isCharPast = !isWordActive || dist > 0.08;

                              return (
                                <span
                                  key={cIdx}
                                  className="inline-block font-extrabold transition-colors duration-100"
                                  style={{
                                    transform: `translate3d(0px, ${liftY.toFixed(2)}px, ${liftZ.toFixed(2)}px)`,
                                    color: isLit ? popColor : (isCharPast ? pastColor : baseColor),
                                    textShadow: isLit
                                      ? `0 0 ${glowRadius.toFixed(1)}px ${popGlow}, 0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 8px rgba(0,0,0,0.9)`
                                      : isCharPast
                                      ? `0 1px 0 ${shadeColor(pastColor, -35)}, 0 2px 0 ${shadeColor(pastColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`
                                      : `0 1px 0 ${shadeColor(baseColor, -35)}, 0 2px 0 ${shadeColor(baseColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`,
                                  }}
                                >
                                  {ch}
                                </span>
                              );
                            })}
                          </span>
                        );
                      })}
                    </p>
                  ) : (
                    <p 
                      data-tauri-drag-region
                      className="font-extrabold leading-snug tracking-wide break-words w-full text-center max-w-full"
                      style={{ 
                        fontSize: `${activeFontSize}px`,
                        color: popColor,
                        textShadow: `0 0 16px ${popGlow}, 0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 10px rgba(0,0,0,0.9)`,
                      }}
                    >
                      {activeLine.text}
                    </p>
                  )
                ) :

                /* MOVEMENT 1 (Default): 3D Voxel Word Pop Spotlight */
                (activeLine.words && activeLine.words.length > 0 ? (
                  <p 
                    data-tauri-drag-region
                    className="leading-snug tracking-wide flex flex-wrap justify-center items-center gap-x-2.5 gap-y-1 w-full text-center max-w-full"
                    style={{ fontSize: `${activeFontSize}px`, transformStyle: 'preserve-3d' }}
                  >
                    {activeLine.words.map((word, wIdx) => {
                      const nextWord = activeLine.words![wIdx + 1];
                      const endBoundary = nextWord ? nextWord.startTimeMs : word.endTimeMs;
                      const isWordActive = effectivePositionMs >= word.startTimeMs && effectivePositionMs < endBoundary;
                      const isWordPast = effectivePositionMs >= endBoundary;

                      return (
                        <span
                          key={wIdx}
                          className="inline-block font-extrabold transition-[transform,color] duration-100 ease-out break-words"
                          style={{
                            color: isWordActive ? popColor : isWordPast ? pastColor : baseColor,
                            transform: isWordActive ? 'translateZ(18px) scale(1.15)' : 'translateZ(0px) scale(1)',
                            textShadow: isWordActive
                              ? `0 0 16px ${popGlow}, 0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 8px rgba(0,0,0,0.9)`
                              : isWordPast
                              ? `0 1px 0 ${shadeColor(pastColor, -35)}, 0 2px 0 ${shadeColor(pastColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`
                              : `0 1px 0 ${shadeColor(baseColor, -35)}, 0 2px 0 ${shadeColor(baseColor, -65)}, 0 3px 6px rgba(0,0,0,0.8)`,
                          }}
                        >
                          {word.text}
                        </span>
                      );
                    })}
                  </p>
                ) : (
                  <p 
                    data-tauri-drag-region
                    className="font-extrabold leading-snug tracking-wide break-words w-full text-center max-w-full"
                    style={{ 
                      fontSize: `${activeFontSize}px`,
                      color: popColor,
                      textShadow: `0 0 16px ${popGlow}, 0 2px 0 ${shadeColor(popColor, -55)}, 0 4px 10px rgba(0,0,0,0.9)`,
                    }}
                  >
                    {activeLine.text}
                  </p>
                ))
              }
              {showDual && activeLine.originalText && (
                  <div
                    data-tauri-drag-region
                    className="w-full flex justify-center items-center text-center mt-2 select-none pointer-events-none"
                    style={{ transform: `translateZ(${(10 + beatZ).toFixed(2)}px)` }}
                  >
                    <span
                      data-tauri-drag-region
                      className="font-semibold tracking-wider text-center inline-block max-w-[85vw] truncate px-3 py-0.5 rounded-md bg-black/40 border border-white/10"
                      style={{
                        fontSize: `${Math.max(12, Math.round(activeFontSize * 0.65))}px`,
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
              (() => {
                const isPhonk = isPhonkTrack(track);
                const displayLabel = isPhonk ? '[ ⚡ ♪ ♫ ♪ ⚡ ]' : '[ ♫ ♪ ♫ ]';
                const voxelColor = isPhonk ? '#FF5555' : popColor;
                const voxelGlow = isPhonk ? 'rgba(255, 85, 85, 0.7)' : popGlow;
                  return (
                    <div data-tauri-drag-region className="flex flex-col items-center justify-center gap-2 py-1">
                      <p
                        data-tauri-drag-region
                        className="font-extrabold leading-snug tracking-wider break-words w-full text-center max-w-full select-none"
                        style={{
                          fontSize: `${activeFontSize}px`,
                          color: voxelColor,
                          textShadow: `0 0 16px ${voxelGlow}, 0 2px 0 ${shadeColor(voxelColor, -55)}, 0 4px 10px rgba(0,0,0,0.9)`,
                          transform: `scale(${(track.isPlaying ? 1.0 + beatLevel * 0.06 : 1.0).toFixed(4)})`,
                        }}
                      >
                        {displayLabel}
                      </p>
                      {settings.pixelEqualizer !== false && (
                        <div data-tauri-drag-region className="flex items-center gap-1 h-4">
                          {audioBeat.spectrumBars.slice(0, 10).map((bar, idx) => {
                            const displayBar = track.isPlaying ? bar : 0.15;
                            return (
                              <div
                                key={idx}
                                className="w-1.5 h-4 rounded-full origin-center"
                                style={{
                                  transform: `scaleY(${Math.max(0.2, Math.min(1, displayBar)).toFixed(4)})`,
                                  backgroundColor: isPhonk ? (displayBar > 0.5 ? '#FF5555' : '#FFAA00') : popColor,
                                  boxShadow: track.isPlaying && displayBar > 0.6 ? `0 0 4px ${voxelGlow}` : 'none',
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
                  className="text-stone-400 font-bold tracking-wider animate-pulse text-center"
                  style={{ 
                    fontSize: `${activeFontSize}px`,
                    textShadow: '0 2px 4px rgba(0,0,0,0.8)',
                  }}
                >
                  [ Play music on Spotify or YouTube Music ]
                </p>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
