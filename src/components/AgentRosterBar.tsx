import React from 'react';
import { Coffee, Heart, Star, Zap } from 'lucide-react';
import type { AgentState } from '../../shared/types';

interface Props {
  agents: AgentState[];
  selectedAgentId: string | null;
  onSelectAgent: (id: string) => void;
  onCoffeeBreak: (id: string) => void;
}

const STATUS_LABELS: Record<AgentState['status'], string> = {
  idle: 'Standby',
  walking: 'Berjalan',
  working: 'Bekerja',
  resting: 'Coffee Break',
  chatting: 'Diskusi',
};

export const AgentRosterBar: React.FC<Props> = ({
  agents,
  selectedAgentId,
  onSelectAgent,
  onCoffeeBreak,
}) => {
  const selected = agents.find((a) => a.id === selectedAgentId) ?? agents[0];

  return (
    <div className="pixel-panel p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {agents.map((agent) => {
          const active = selected?.id === agent.id;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.id)}
              className={`rounded border-2 p-2 text-left transition-all ${
                active
                  ? 'border-[#2B2118] bg-[#FDEBD3] shadow-[2px_2px_0px_#2B2118]'
                  : 'border-[#D9CBB5] bg-[#FFFDF7] hover:border-[#2B2118]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1.5 font-bold text-xs text-[#2B2118]">
                  <span
                    className="inline-block h-3 w-3 rounded-xs border border-[#2B2118]"
                    style={{ backgroundColor: agent.palette.shirt }}
                  />
                  {agent.name}
                </span>
                <span className="font-pixel text-[10px] text-[#685544]">Lv.{agent.level}</span>
              </div>
              <p className="mt-0.5 truncate text-[11px] font-medium text-[#685544]">
                {agent.title}
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E5D7C0]">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${agent.energy}%`,
                      backgroundColor: agent.energy < 35 ? '#B83B3B' : '#3B7A57',
                    }}
                  />
                </div>
                <span className="text-[10px] font-bold text-[#685544]">{agent.energy}%</span>
              </div>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sm text-[#2B2118]">
                {selected.name} — {selected.title}
              </span>
              <span className="rounded border border-[#2B2118] bg-[#FFFDF7] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#2B2118]">
                {STATUS_LABELS[selected.status]}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3B7A57]">
                <Zap className="h-3.5 w-3.5" /> {selected.energy}%
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C84B31]">
                <Heart className="h-3.5 w-3.5" /> {selected.mood}%
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B68A4A]">
                <Star className="h-3.5 w-3.5" /> {selected.xp}/{selected.level * 100} XP ({selected.tasksCompleted} tugas)
              </span>
            </div>
            <p className="mt-1 text-xs text-[#685544]">
              <strong className="text-[#2B2118]">Pikiran aktif:</strong> &ldquo;{selected.currentThought}&rdquo;
            </p>
          </div>

          <button
            type="button"
            onClick={() => onCoffeeBreak(selected.id)}
            className="pixel-btn pixel-btn-neutral shrink-0"
          >
            <Coffee className="h-3.5 w-3.5 text-[#8B5A2B]" />
            <span>Coffee Break</span>
          </button>
        </div>
      )}
    </div>
  );
};
