import React from 'react';
import { Move, Check, ArrowUpDown, ChevronUp, ChevronDown } from 'lucide-react';

interface PositioningHeaderProps {
  isFlippedBottom: boolean;
  onToggleFlip: () => void;
  onLock: () => void;
  onStartDrag: (e: React.MouseEvent) => void;
  onNudgeY?: (delta: number) => void;
  positionCoords?: { x: number; y: number } | null;
}

export const PositioningHeader: React.FC<PositioningHeaderProps> = ({
  isFlippedBottom,
  onToggleFlip,
  onLock,
  onStartDrag,
  onNudgeY,
  positionCoords,
}) => {
  return (
    <div
      data-tauri-drag-region
      onMouseDown={onStartDrag}
      className="w-full flex items-center justify-between px-3.5 py-2 my-1 rounded-lg select-none cursor-grab active:cursor-grabbing transition-all duration-200"
      style={{
        backgroundColor: 'rgba(22, 22, 30, 0.94)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.65), 0 2px 6px rgba(0, 0, 0, 0.4)',
        backdropFilter: 'blur(16px)',
      }}
    >
      {/* Left: Move Icon & Label & Coordinate readout */}
      <div 
        data-tauri-drag-region
        className="flex items-center gap-2.5 text-zinc-300"
      >
        <Move className="w-3.5 h-3.5 text-zinc-300 shrink-0 opacity-80" />
        <span className="text-xs font-medium text-zinc-100 tracking-wide">
          Reposition HUD
        </span>
        {positionCoords && (
          <span className="text-[11px] text-zinc-400 font-mono bg-white/5 px-2 py-0.5 rounded border border-white/5">
            X: {positionCoords.x} &nbsp;|&nbsp; Y: {positionCoords.y}
          </span>
        )}
      </div>

      {/* Right: Controls & Negative Coordinate Push */}
      <div className="flex items-center gap-2">
        {/* Nudge Buttons to push beyond 0px into negative coordinates */}
        {onNudgeY && (
          <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded border border-white/10">
            <button
              type="button"
              data-tauri-no-drag
              onClick={(e) => {
                e.stopPropagation();
                onNudgeY(-8);
              }}
              title="Push up by 8px (allows pushing beyond 0px into negative coordinates)"
              className="no-drag flex items-center justify-center w-6 h-6 rounded hover:bg-white/10 text-zinc-300 hover:text-white transition-all cursor-pointer text-xs"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-tauri-no-drag
              onClick={(e) => {
                e.stopPropagation();
                onNudgeY(8);
              }}
              title="Push down by 8px"
              className="no-drag flex items-center justify-center w-6 h-6 rounded hover:bg-white/10 text-zinc-300 hover:text-white transition-all cursor-pointer text-xs"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Flip Header Position (Top vs Bottom) */}
        <button
          type="button"
          data-tauri-no-drag
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlip();
          }}
          title={
            isFlippedBottom
              ? 'Move header to top'
              : 'Move header to bottom (allows lyrics to touch top bezel with zero gap)'
          }
          className="no-drag flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-xs text-zinc-200 border border-white/10 transition-all cursor-pointer"
        >
          <ArrowUpDown className="w-3 h-3 text-zinc-400" />
          <span>{isFlippedBottom ? 'Header: Bottom' : 'Header: Top'}</span>
        </button>

        {/* Modern Solid Lock Position Button */}
        <button
          type="button"
          data-tauri-no-drag
          onClick={(e) => {
            e.stopPropagation();
            onLock();
          }}
          className="no-drag flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold text-xs transition-all cursor-pointer shadow-sm hover:bg-zinc-200"
          style={{
            backgroundColor: '#FFFFFF',
            color: '#121216',
            border: 'none',
          }}
        >
          <Check className="w-3.5 h-3.5 text-zinc-900" />
          <span>Lock Position</span>
        </button>
      </div>
    </div>
  );
};
