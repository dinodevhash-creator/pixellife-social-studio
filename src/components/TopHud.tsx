import React from 'react';
import { Bot, Clock, Play, Sparkles, Zap } from 'lucide-react';
import type { AISettingsStatus, BrandProfile } from '../../shared/types';

interface Props {
  brand: BrandProfile;
  ai: AISettingsStatus;
  pipelineRunning: boolean;
  onRunCycle: () => void;
  onToggleAutopilot: () => void;
}

function formatClock(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const TopHud: React.FC<Props> = ({
  brand,
  ai,
  pipelineRunning,
  onRunCycle,
  onToggleAutopilot,
}) => {
  return (
    <header className="pixel-panel px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Row 1: Studio Brand + Compact Mobile Status Badges */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border-2 border-[#2B2118] bg-[#D96B27] text-[#FFFDF7] shadow-[2px_2px_0px_#2B2118] sm:h-11 sm:w-11">
              <Bot className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-pixel truncate text-sm font-bold leading-tight text-[#2B2118] sm:text-lg">
                PixelLife Studio
              </h1>
              <p className="truncate text-[11px] font-medium text-[#685544] sm:text-xs">
                {brand.name} ({brand.handle})
              </p>
            </div>
          </div>

          {/* Mobile compact clock pill */}
          <div className="flex shrink-0 items-center gap-1 rounded border-2 border-[#2B2118] bg-[#F7F0E3] px-2 py-1 text-[11px] font-bold text-[#2B2118] sm:hidden">
            <Clock className="h-3 w-3 text-[#D96B27]" />
            <span>H{ai.dayNumber}</span>
            <span className="font-pixel text-[10px]">{formatClock(ai.studioClockMinutes)}</span>
          </div>
        </div>

        {/* Row 2: Status Chips (sm+) + Thumb-Friendly Action Buttons */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="hidden items-center gap-1.5 rounded border-2 border-[#2B2118] bg-[#F7F0E3] px-2.5 py-1.5 text-xs font-bold text-[#2B2118] sm:flex">
            <Clock className="h-3.5 w-3.5 text-[#D96B27]" />
            <span>Hari {ai.dayNumber}</span>
            <span className="text-[#8C7865]">•</span>
            <span className="font-pixel text-[11px]">{formatClock(ai.studioClockMinutes)}</span>
          </div>

          <div
            className={`hidden items-center gap-1.5 rounded border-2 border-[#2B2118] px-2.5 py-1.5 text-xs font-bold sm:flex ${
              ai.provider === 'gemini'
                ? 'bg-[#3B7A57] text-[#FFFDF7]'
                : 'bg-[#FFFDF7] text-[#2B2118]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{ai.provider === 'gemini' ? `Gemini (${ai.model})` : 'Demo AI Mode'}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              id="btn-toggle-autopilot"
              type="button"
              onClick={onToggleAutopilot}
              className={`pixel-btn w-full sm:w-auto ${
                brand.autopilotEnabled ? 'pixel-btn-sage' : 'pixel-btn-neutral'
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Autopilot: {brand.autopilotEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              id="btn-run-cycle"
              type="button"
              disabled={pipelineRunning}
              onClick={onRunCycle}
              className="pixel-btn pixel-btn-primary w-full sm:w-auto"
            >
              <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
              <span className="truncate">
                {pipelineRunning ? 'Bekerja...' : 'Run AI Cycle'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
