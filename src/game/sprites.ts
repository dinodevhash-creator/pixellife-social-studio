import type { AgentState } from '../../shared/types';
import { GRID_COLS, GRID_ROWS, TILE_SIZE, ZONE_SPOTS } from './studioMap';

export function getTimePhase(clockMinutes: number): {
  phase: 'morning' | 'day' | 'sunset' | 'night';
  label: string;
  skyTop: string;
  skyBottom: string;
  ambientOverlay: string;
  lampsOn: boolean;
} {
  const hour = clockMinutes / 60;
  if (hour >= 6 && hour < 10) {
    return {
      phase: 'morning',
      label: 'Pagi Cerah',
      skyTop: '#7EC8E3',
      skyBottom: '#FDE8B5',
      ambientOverlay: 'rgba(255, 232, 180, 0.08)',
      lampsOn: false,
    };
  }
  if (hour >= 10 && hour < 16.5) {
    return {
      phase: 'day',
      label: 'Siang Produktif',
      skyTop: '#68BBE3',
      skyBottom: '#CBEBF7',
      ambientOverlay: 'rgba(255, 255, 255, 0)',
      lampsOn: false,
    };
  }
  if (hour >= 16.5 && hour < 19.5) {
    return {
      phase: 'sunset',
      label: 'Senja Hangat',
      skyTop: '#D96B27',
      skyBottom: '#F5C484',
      ambientOverlay: 'rgba(217, 107, 39, 0.14)',
      lampsOn: true,
    };
  }
  return {
    phase: 'night',
    label: 'Malam Cozy',
    skyTop: '#162436',
    skyBottom: '#2B4865',
    ambientOverlay: 'rgba(20, 32, 54, 0.28)',
    lampsOn: true,
  };
}

export function drawStudioEnvironment(
  ctx: CanvasRenderingContext2D,
  clockMinutes: number,
  tick: number,
): void {
  const W = GRID_COLS * TILE_SIZE;
  const H = GRID_ROWS * TILE_SIZE;
  const time = getTimePhase(clockMinutes);

  // 1. Warm Wooden Plank Floor
  for (let y = 2; y < GRID_ROWS; y++) {
    for (let x = 0; x < GRID_COLS; x++) {
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      const alt = (x + y) % 2 === 0;
      ctx.fillStyle = alt ? '#DFC7A2' : '#D9BF96';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      // Plank grain line
      ctx.fillStyle = 'rgba(110, 79, 49, 0.14)';
      ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
      ctx.fillRect(px + (y % 2 === 0 ? 14 : 6), py, 2, TILE_SIZE);
    }
  }

  // 2. Top Studio Wall & Panoramic Pixel Windows
  ctx.fillStyle = '#EFE4CF';
  ctx.fillRect(0, 0, W, TILE_SIZE * 2);
  ctx.fillStyle = '#8B6242';
  ctx.fillRect(0, TILE_SIZE * 2 - 6, W, 6); // Wooden baseboard
  ctx.fillStyle = '#5E3E26';
  ctx.fillRect(0, 0, W, 6); // Top ceiling trim

  // Draw 3 scenic windows showing day/night sky
  const windowXs = [3, 9, 16];
  for (const wx of windowXs) {
    const x = wx * TILE_SIZE;
    const y = 10;
    const ww = TILE_SIZE * 3;
    const wh = 42;

    const grad = ctx.createLinearGradient(0, y, 0, y + wh);
    grad.addColorStop(0, time.skyTop);
    grad.addColorStop(1, time.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, ww, wh);

    // Sun / Moon / Clouds
    if (time.phase === 'night') {
      ctx.fillStyle = '#F7E7A1';
      ctx.fillRect(x + ww - 22, y + 6, 10, 10);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x + 14, y + 10, 3, 3);
      ctx.fillRect(x + 42, y + 16, 3, 3);
      ctx.fillRect(x + 64, y + 8, 2, 2);
    } else {
      const cloudShift = Math.floor((tick * 0.15) % 24);
      ctx.fillStyle = time.phase === 'sunset' ? '#FFE49E' : '#F7C948';
      ctx.fillRect(x + ww - 22, y + 6, 12, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x + 8 + cloudShift, y + 16, 20, 6);
      ctx.fillRect(x + 12 + cloudShift, y + 12, 12, 4);
    }

    // Distant pixel trees/horizon
    ctx.fillStyle = time.phase === 'night' ? '#1E3A2F' : '#4E8C5B';
    ctx.fillRect(x, y + wh - 10, ww, 10);
    ctx.fillRect(x + 10, y + wh - 16, 12, 6);
    ctx.fillRect(x + ww - 26, y + wh - 14, 14, 4);

    // Window wooden frame
    ctx.strokeStyle = '#6B4423';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, ww, wh);
    ctx.fillStyle = '#6B4423';
    ctx.fillRect(x + ww / 2 - 1, y, 3, wh);
  }

  // 3. Cozy Zone Rugs & Zone Labels
  for (const spot of Object.values(ZONE_SPOTS)) {
    const rx = spot.area.x * TILE_SIZE + 4;
    const ry = spot.area.y * TILE_SIZE + 4;
    const rw = spot.area.w * TILE_SIZE - 8;
    const rh = spot.area.h * TILE_SIZE - 8;

    ctx.fillStyle = spot.rugColor;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = spot.rugTrim;
    ctx.lineWidth = 2;
    ctx.strokeRect(rx + 3, ry + 3, rw - 6, rh - 6);

    // Small crisp zone tag
    ctx.fillStyle = 'rgba(43, 33, 24, 0.72)';
    ctx.font = 'bold 9px "Silkscreen", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(spot.label, rx + 8, ry + 14);
  }

  // 4. Functional Pixel Furniture
  // Research Desk (Nara)
  drawDeskWithComputer(ctx, 2, 3, 3, '#D96B27', time.lampsOn, tick);
  // Copywriter Desk (Bima)
  drawDeskWithComputer(ctx, 9, 3, 3, '#3B7A57', time.lampsOn, tick);
  // Pixel Art Atelier (Sora)
  drawArtStation(ctx, 16, 3, tick);
  // Broadcast Ops Terminal (Raka)
  drawBroadcastConsole(ctx, 2, 9, time.lampsOn, tick);
  // Analytics Lounge (Mila)
  drawAnalyticsDesk(ctx, 9, 9, tick);
  // Coffee Bar
  drawCoffeeBar(ctx, 17, 9, tick);

  // Potted cozy pixel plants placed cleanly in hallway corners
  drawPlant(ctx, 6, 2);
  drawPlant(ctx, 14, 2);
  drawPlant(ctx, 6, 11);
  drawPlant(ctx, 14, 11);

  // Outer Studio Border Walls
  ctx.strokeStyle = '#3B281B';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);
}

function drawDeskWithComputer(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  cols: number,
  accent: string,
  lampsOn: boolean,
  tick: number,
): void {
  const x = gx * TILE_SIZE;
  const y = gy * TILE_SIZE;
  const w = cols * TILE_SIZE;
  const h = TILE_SIZE;

  // Shadow
  ctx.fillStyle = 'rgba(43, 33, 24, 0.22)';
  ctx.fillRect(x + 4, y + h - 2, w - 4, 6);

  // Wood desk top
  ctx.fillStyle = '#9C6B43';
  ctx.fillRect(x + 2, y + 4, w - 4, h - 6);
  ctx.fillStyle = '#B58156';
  ctx.fillRect(x + 4, y + 6, w - 8, h - 14);
  ctx.strokeStyle = '#3B281B';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 4, w - 4, h - 6);

  // Retro monitor
  const mx = x + w / 2 - 14;
  const my = y - 6;
  ctx.fillStyle = '#2B2118';
  ctx.fillRect(mx, my, 28, 20);
  ctx.fillStyle = accent;
  ctx.fillRect(mx + 3, my + 3, 22, 13);
  // Blinking cursor pixel on monitor
  if (Math.floor(tick / 20) % 2 === 0) {
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(mx + 6, my + 7, 10, 2);
    ctx.fillRect(mx + 6, my + 11, 14, 2);
  }
  // Monitor stand
  ctx.fillStyle = '#2B2118';
  ctx.fillRect(mx + 10, my + 20, 8, 4);

  // Warm desk lamp
  ctx.fillStyle = '#F2C94C';
  ctx.fillRect(x + 10, y + 2, 8, 8);
  if (lampsOn) {
    ctx.fillStyle = 'rgba(255, 220, 120, 0.22)';
    ctx.beginPath();
    ctx.arc(x + 14, y + 8, 22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawArtStation(ctx: CanvasRenderingContext2D, gx: number, gy: number, tick: number): void {
  const x = gx * TILE_SIZE;
  const y = gy * TILE_SIZE;
  const w = 3 * TILE_SIZE;

  ctx.fillStyle = '#A97850';
  ctx.fillRect(x + 2, y + 4, w - 4, TILE_SIZE - 6);
  ctx.strokeStyle = '#3B281B';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 4, w - 4, TILE_SIZE - 6);

  // Pixel art canvas on easel
  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(x + 24, y - 8, 28, 22);
  ctx.strokeStyle = '#2B2118';
  ctx.strokeRect(x + 24, y - 8, 28, 22);
  // Tiny colorful pixel painting
  ctx.fillStyle = '#87CEEB';
  ctx.fillRect(x + 26, y - 6, 24, 10);
  ctx.fillStyle = '#D96B27';
  ctx.fillRect(x + 30, y - 2, 10, 10);
  ctx.fillStyle = Math.floor(tick / 30) % 2 === 0 ? '#F7C948' : '#3B7A57';
  ctx.fillRect(x + 42, y - 4, 6, 6);

  // Color palette dots
  const dots = ['#D96B27', '#3B7A57', '#1E5F8A', '#F7C948'];
  dots.forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.fillRect(x + 62 + idx * 7, y + 10, 5, 5);
  });
}

function drawBroadcastConsole(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  lampsOn: boolean,
  tick: number,
): void {
  const x = gx * TILE_SIZE;
  const y = gy * TILE_SIZE;
  const w = 3 * TILE_SIZE;

  ctx.fillStyle = '#4A5568';
  ctx.fillRect(x + 2, y + 4, w - 4, TILE_SIZE - 6);
  ctx.strokeStyle = '#2B2118';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 4, w - 4, TILE_SIZE - 6);

  // Dual broadcast screens
  ctx.fillStyle = '#1A202C';
  ctx.fillRect(x + 10, y - 6, 30, 18);
  ctx.fillRect(x + 48, y - 6, 30, 18);
  ctx.fillStyle = '#56CCF2';
  ctx.fillRect(x + 13, y - 3, 24, 12);
  ctx.fillStyle = '#68D391';
  ctx.fillRect(x + 51, y - 3, 24, 12);

  // Blinking status LEDs
  const blink = Math.floor(tick / 15) % 2 === 0;
  ctx.fillStyle = blink ? '#F56565' : '#F6E05E';
  ctx.fillRect(x + 84, y + 10, 5, 5);
  if (lampsOn) {
    ctx.fillStyle = 'rgba(86, 204, 242, 0.16)';
    ctx.fillRect(x + 6, y - 8, 76, 26);
  }
}

function drawAnalyticsDesk(ctx: CanvasRenderingContext2D, gx: number, gy: number, tick: number): void {
  const x = gx * TILE_SIZE;
  const y = gy * TILE_SIZE;
  const w = 3 * TILE_SIZE;

  ctx.fillStyle = '#8F6442';
  ctx.fillRect(x + 2, y + 4, w - 4, TILE_SIZE - 6);
  ctx.strokeStyle = '#2B2118';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 4, w - 4, TILE_SIZE - 6);

  // Mini bar chart monitor
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(x + 26, y - 8, 42, 22);
  const pulse = Math.floor(tick / 25) % 3;
  ctx.fillStyle = '#F7C948';
  ctx.fillRect(x + 32, y + 2, 6, 8);
  ctx.fillStyle = '#38B2AC';
  ctx.fillRect(x + 42, y - 2 - pulse, 6, 12 + pulse);
  ctx.fillStyle = '#D96B27';
  ctx.fillRect(x + 52, y - 5, 6, 15);
}

function drawCoffeeBar(ctx: CanvasRenderingContext2D, gx: number, gy: number, tick: number): void {
  const x = gx * TILE_SIZE;
  const y = gy * TILE_SIZE;
  const w = 3 * TILE_SIZE;

  // Counter
  ctx.fillStyle = '#6B4423';
  ctx.fillRect(x + 2, y + 2, w - 4, TILE_SIZE - 4);
  ctx.fillStyle = '#B8895C';
  ctx.fillRect(x + 4, y + 4, w - 8, 10);
  ctx.strokeStyle = '#2B2118';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, w - 4, TILE_SIZE - 4);

  // Espresso machine
  ctx.fillStyle = '#C84B31';
  ctx.fillRect(x + 12, y - 10, 22, 18);
  ctx.fillStyle = '#2B2118';
  ctx.fillRect(x + 16, y - 4, 14, 10);
  // Warm mug
  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(x + 48, y - 2, 10, 10);
  ctx.fillStyle = '#5C3A21';
  ctx.fillRect(x + 50, y, 6, 4);

  // Rising steam animation
  const steamY = (tick % 30) * 0.25;
  ctx.fillStyle = 'rgba(255, 253, 247, 0.75)';
  ctx.fillRect(x + 51, y - 6 - steamY, 2, 4);
  ctx.fillRect(x + 55, y - 10 - steamY * 0.8, 2, 4);
}

function drawPlant(ctx: CanvasRenderingContext2D, gx: number, gy: number): void {
  const x = gx * TILE_SIZE + 6;
  const y = gy * TILE_SIZE + 4;
  ctx.fillStyle = '#B8502C';
  ctx.fillRect(x + 4, y + 14, 12, 10);
  ctx.fillStyle = '#3B7A57';
  ctx.fillRect(x + 2, y + 4, 16, 10);
  ctx.fillStyle = '#5B9A68';
  ctx.fillRect(x + 6, y, 8, 8);
}

export function drawPixelAgent(
  ctx: CanvasRenderingContext2D,
  agent: AgentState,
  pixelX: number,
  pixelY: number,
  isSelected: boolean,
  isMoving: boolean,
  tick: number,
): void {
  const bob = isMoving
    ? Math.sin(tick * 0.35) * 2.5
    : agent.status === 'working'
      ? Math.sin(tick * 0.2) * 1
      : 0;
  const x = Math.round(pixelX);
  const y = Math.round(pixelY + bob);

  // Selection ring
  if (isSelected) {
    ctx.strokeStyle = '#D96B27';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y - 4, 30, 36);
  }

  // Soft ground shadow
  ctx.fillStyle = 'rgba(43, 33, 24, 0.26)';
  ctx.fillRect(x + 6, Math.round(pixelY) + 26, 20, 5);

  const p = agent.palette;

  // Pixel character (crisp 2px grid blocks)
  // Hair
  ctx.fillStyle = p.hair;
  ctx.fillRect(x + 8, y - 2, 16, 8);
  ctx.fillRect(x + 6, y + 2, 20, 6);

  // Face / Skin
  ctx.fillStyle = p.skin;
  ctx.fillRect(x + 8, y + 4, 16, 10);

  // Eyes (blink occasionally)
  const blinking = (tick + agent.name.charCodeAt(0) * 13) % 140 < 6;
  ctx.fillStyle = '#2B2118';
  if (blinking) {
    ctx.fillRect(x + 11, y + 9, 3, 1);
    ctx.fillRect(x + 18, y + 9, 3, 1);
  } else {
    ctx.fillRect(x + 11, y + 8, 3, 3);
    ctx.fillRect(x + 18, y + 8, 3, 3);
  }

  // Torso / Shirt
  ctx.fillStyle = p.shirt;
  ctx.fillRect(x + 7, y + 14, 18, 9);
  ctx.fillStyle = p.accent;
  ctx.fillRect(x + 13, y + 15, 6, 4);

  // Legs (animated walk step)
  const step = isMoving ? (Math.floor(tick / 8) % 2 === 0 ? 1 : -1) : 0;
  ctx.fillStyle = p.pants;
  ctx.fillRect(x + 9, y + 23 + (step > 0 ? 1 : 0), 5, 5);
  ctx.fillRect(x + 18, y + 23 + (step < 0 ? 1 : 0), 5, 5);

  // Coffee cup icon if resting
  if (agent.status === 'resting') {
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(x + 25, y + 14, 6, 6);
    ctx.fillStyle = '#6B4423';
    ctx.fillRect(x + 26, y + 15, 4, 2);
  }

  // Working sparkle pulse
  if (agent.status === 'working') {
    ctx.fillStyle = Math.floor(tick / 12) % 2 === 0 ? '#F7C948' : '#D96B27';
    ctx.fillRect(x + 25, y - 4, 5, 5);
  }

  // Name & Level Tag under feet
  ctx.fillStyle = 'rgba(43, 33, 24, 0.85)';
  const tagText = `${agent.name} L${agent.level}`;
  ctx.font = 'bold 9px "Plus Jakarta Sans", sans-serif';
  const tw = ctx.measureText(tagText).width + 8;
  ctx.fillRect(x + 16 - tw / 2, Math.round(pixelY) + 31, tw, 13);
  ctx.fillStyle = '#FFFDF7';
  ctx.textAlign = 'center';
  ctx.fillText(tagText, x + 16, Math.round(pixelY) + 40);

  // Speech Bubble above head
  if (agent.speechBubble) {
    const text = agent.speechBubble.slice(0, 26);
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    const bw = Math.max(64, ctx.measureText(text).width + 14);
    const bx = Math.max(6, Math.min(GRID_COLS * TILE_SIZE - bw - 6, x + 16 - bw / 2));
    const by = y - 28;

    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(bx, by, bw, 20);
    ctx.strokeStyle = '#2B2118';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, 20);

    // Bubble pointer
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(x + 14, by + 19, 5, 4);
    ctx.fillStyle = '#2B2118';
    ctx.fillText(text, bx + bw / 2, by + 13);
  }
}
