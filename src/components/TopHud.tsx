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
    <header className="pixel-panel px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded border-2 border-[#2B2118] bg-[#D96B27] text-[#FFFDF7] shadow-[2px_2px_0px_#2B2118]">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-pixel text-base font-bold leading-tight text-[#2B2118] sm:text-lg">
              PixelLife Social Studio
            </h1>
            <p className="text-xs font-medium text-[#685544]">
              {brand.name} ({brand.handle}) • 5 Autonomous AI Agents
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Pixel Life Day & Clock */}
          <div className="flex items-center gap-1.5 rounded border-2 border-[#2B2118] bg-[#F7F0E3] px-2.5 py-1.5 text-xs font-bold text-[#2B2118]">
            <Clock className="h-3.5 w-3.5 text-[#D96B27]" />
            <span>Hari {ai.dayNumber}</span>
            <span className="text-[#8C7865]">•</span>
            <span className="font-pixel text-[11px]">{formatClock(ai.studioClockMinutes)}</span>
          </div>

          {/* AI Engine Badge */}
          <div
            className={`flex items-center gap-1.5 rounded border-2 border-[#2B2118] px-2.5 py-1.5 text-xs font-bold ${
              ai.provider === 'gemini'
                ? 'bg-[#3B7A57] text-[#FFFDF7]'
                : 'bg-[#FFFDF7] text-[#2B2118]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{ai.provider === 'gemini' ? `Gemini (${ai.model})` : 'Demo AI Mode'}</span>
          </div>

          {/* Autopilot Toggle */}
          <button
            id="btn-toggle-autopilot"
            type="button"
            onClick={onToggleAutopilot}
            className={`pixel-btn ${
              brand.autopilotEnabled ? 'pixel-btn-sage' : 'pixel-btn-neutral'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Autopilot: {brand.autopilotEnabled ? 'ON' : 'OFF'}</span>
          </button>

          {/* Primary Run Cycle CTA */}
          <button
            id="btn-run-cycle"
            type="button"
            disabled={pipelineRunning}
            onClick={onRunCycle}
            className="pixel-btn pixel-btn-primary"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{pipelineRunning ? 'Agents Working...' : 'Run AI Cycle'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
