import React, { useEffect, useRef } from 'react';
import type { AgentState } from '../../shared/types';
import { drawPixelAgent, drawStudioEnvironment, getTimePhase } from './sprites';
import {
  findPath,
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  ZONE_SPOTS,
  type GridPoint,
} from './studioMap';

interface AgentAnimState {
  x: number; // grid float coords
  y: number;
  path: GridPoint[];
  lastZone: string;
}

interface Props {
  agents: AgentState[];
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string) => void;
  clockMinutes: number;
  pipelineRunning: boolean;
}

export const PixelStudioCanvas: React.FC<Props> = ({
  agents,
  selectedAgentId,
  onSelectAgent,
  clockMinutes,
  pipelineRunning,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animMapRef = useRef<Map<string, AgentAnimState>>(new Map());
  const agentsRef = useRef<AgentState[]>(agents);
  const selectedRef = useRef<string | null>(selectedAgentId);
  const clockRef = useRef<number>(clockMinutes);

  agentsRef.current = agents;
  selectedRef.current = selectedAgentId;
  clockRef.current = clockMinutes;

  // Sync new agent target zones into smooth pathfinding queues
  useEffect(() => {
    const map = animMapRef.current;
    agents.forEach((agent, idx) => {
      const spot = ZONE_SPOTS[agent.zone] ?? ZONE_SPOTS.meeting_table;
      // Offset slightly if multiple agents share a zone
      const targetTile: GridPoint = {
        x: Math.min(GRID_COLS - 2, spot.targetTile.x + (idx % 2 === 0 ? 0 : 1)),
        y: spot.targetTile.y,
      };
      const existing = map.get(agent.id);
      if (!existing) {
        map.set(agent.id, {
          x: targetTile.x,
          y: targetTile.y,
          path: [],
          lastZone: agent.zone,
        });
      } else if (existing.lastZone !== agent.zone) {
        existing.path = findPath({ x: existing.x, y: existing.y }, targetTile);
        existing.lastZone = agent.zone;
      }
    });
  }, [agents]);

  useEffect(() => {
    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick += 1;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          const W = GRID_COLS * TILE_SIZE;
          const H = GRID_ROWS * TILE_SIZE;

          ctx.clearRect(0, 0, W, H);
          drawStudioEnvironment(ctx, clockRef.current, tick);

          const map = animMapRef.current;
          const list = [...agentsRef.current].sort((a, b) => {
            const ay = map.get(a.id)?.y ?? 0;
            const by = map.get(b.id)?.y ?? 0;
            return ay - by;
          });

          for (const agent of list) {
            const anim = map.get(agent.id);
            if (!anim) continue;

            let isMoving = false;
            if (anim.path.length > 0) {
              isMoving = true;
              const next = anim.path[0];
              const dx = next.x - anim.x;
              const dy = next.y - anim.y;
              const dist = Math.hypot(dx, dy);
              const speed = 0.095;
              if (dist <= speed) {
                anim.x = next.x;
                anim.y = next.y;
                anim.path.shift();
              } else {
                anim.x += (dx / dist) * speed;
                anim.y += (dy / dist) * speed;
              }
            }

            drawPixelAgent(
              ctx,
              agent,
              anim.x * TILE_SIZE,
              anim.y * TILE_SIZE - 8,
              selectedRef.current === agent.id,
              isMoving,
              tick,
            );
          }

          // Ambient day/sunset/night cozy lighting pass
          const time = getTimePhase(clockRef.current);
          if (time.ambientOverlay !== 'rgba(255, 255, 255, 0)') {
            ctx.fillStyle = time.ambientOverlay;
            ctx.fillRect(0, 0, W, H);
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clickX = (e.clientX - rect.left) * scaleX;
    const clickY = (e.clientY - rect.top) * scaleY;

    let closestId: string | null = null;
    let bestDist = 42;
    for (const agent of agents) {
      const anim = animMapRef.current.get(agent.id);
      if (!anim) continue;
      const ax = anim.x * TILE_SIZE + 16;
      const ay = anim.y * TILE_SIZE + 8;
      const d = Math.hypot(clickX - ax, clickY - ay);
      if (d < bestDist) {
        bestDist = d;
        closestId = agent.id;
      }
    }
    if (closestId) {
      onSelectAgent(closestId);
    }
  };

  const time = getTimePhase(clockMinutes);

  return (
    <div className="pixel-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2B2118] bg-[#F4EAD8] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="font-pixel text-xs font-bold uppercase text-[#2B2118]">
            PixelLife Studio Floor
          </span>
          <span className="rounded border border-[#2B2118] bg-[#FFFDF7] px-2 py-0.5 text-[11px] font-bold text-[#685544]">
            {time.label}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-[#685544]">
          {pipelineRunning ? (
            <span className="rounded border border-[#2B2118] bg-[#D96B27] px-2 py-0.5 text-[11px] font-bold text-[#FFFDF7]">
              TIM AGEN SEDANG BEKERJA...
            </span>
          ) : (
            <span>Klik karakter di studio untuk inspeksi & coffee break</span>
          )}
        </div>
      </div>

      <div className="relative bg-[#3B281B] p-1.5">
        <canvas
          ref={canvasRef}
          width={GRID_COLS * TILE_SIZE}
          height={GRID_ROWS * TILE_SIZE}
          onClick={handleClick}
          className="pixel-canvas block h-auto w-full cursor-pointer rounded-sm"
          aria-label="PixelLife Social Studio 2D Canvas"
        />
      </div>
    </div>
  );
};
