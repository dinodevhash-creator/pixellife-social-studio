import type { StudioZone } from '../../shared/types';

export const GRID_COLS = 22;
export const GRID_ROWS = 13;
export const TILE_SIZE = 32;

export interface GridPoint {
  x: number;
  y: number;
}

export interface ZoneSpot {
  zone: StudioZone;
  label: string;
  targetTile: GridPoint;
  area: { x: number; y: number; w: number; h: number };
  rugColor: string;
  rugTrim: string;
}

export const ZONE_SPOTS: Record<StudioZone, ZoneSpot> = {
  research_desk: {
    zone: 'research_desk',
    label: 'TREND DESK',
    targetTile: { x: 3, y: 4 },
    area: { x: 1, y: 2, w: 5, h: 4 },
    rugColor: '#E8D5B7',
    rugTrim: '#D96B27',
  },
  writer_desk: {
    zone: 'writer_desk',
    label: 'COPY STUDIO',
    targetTile: { x: 10, y: 4 },
    area: { x: 8, y: 2, w: 5, h: 4 },
    rugColor: '#D8E6D9',
    rugTrim: '#3B7A57',
  },
  design_easel: {
    zone: 'design_easel',
    label: 'PIXEL ATELIER',
    targetTile: { x: 17, y: 4 },
    area: { x: 15, y: 2, w: 6, h: 4 },
    rugColor: '#F2DDD0',
    rugTrim: '#C84B31',
  },
  meeting_table: {
    zone: 'meeting_table',
    label: 'IDEA TABLE',
    targetTile: { x: 10, y: 7 },
    area: { x: 8, y: 6, w: 5, h: 3 },
    rugColor: '#EFE4CE',
    rugTrim: '#B68A4A',
  },
  broadcast_terminal: {
    zone: 'broadcast_terminal',
    label: 'BROADCAST OPS',
    targetTile: { x: 3, y: 10 },
    area: { x: 1, y: 8, w: 5, h: 4 },
    rugColor: '#D6E4EE',
    rugTrim: '#1E5F8A',
  },
  analytics_lounge: {
    zone: 'analytics_lounge',
    label: 'GROWTH LOUNGE',
    targetTile: { x: 10, y: 10 },
    area: { x: 8, y: 9, w: 5, h: 3 },
    rugColor: '#D4EAE6',
    rugTrim: '#0F766E',
  },
  coffee_bar: {
    zone: 'coffee_bar',
    label: 'COFFEE BAR',
    targetTile: { x: 18, y: 10 },
    area: { x: 15, y: 8, w: 6, h: 4 },
    rugColor: '#EBD9C5',
    rugTrim: '#8B5A2B',
  },
};

// Blocked furniture coordinates so agents walk nicely around desks
const BLOCKED_TILES = new Set<string>([
  // Top wall
  ...Array.from({ length: GRID_COLS }, (_, x) => `${x},0`),
  ...Array.from({ length: GRID_COLS }, (_, x) => `${x},1`),
  // Research desk
  '2,3', '3,3', '4,3',
  // Writer desk
  '9,3', '10,3', '11,3',
  // Design easel & table
  '16,3', '17,3', '18,3',
  // Broadcast terminal
  '2,9', '3,9', '4,9',
  // Analytics desk
  '9,9', '10,9', '11,9',
  // Coffee counter
  '17,9', '18,9', '19,9',
]);

export function isWalkable(x: number, y: number): boolean {
  if (x < 1 || y < 2 || x >= GRID_COLS - 1 || y >= GRID_ROWS - 1) return false;
  return !BLOCKED_TILES.has(`${x},${y}`);
}

export function findPath(start: GridPoint, goal: GridPoint): GridPoint[] {
  const sx = Math.round(start.x);
  const sy = Math.round(start.y);
  const gx = Math.round(goal.x);
  const gy = Math.round(goal.y);

  if (sx === gx && sy === gy) return [];

  const queue: GridPoint[] = [{ x: sx, y: sy }];
  const visited = new Set<string>([`${sx},${sy}`]);
  const parent = new Map<string, GridPoint>();
  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === gx && cur.y === gy) {
      const path: GridPoint[] = [];
      let node: GridPoint | undefined = cur;
      while (node && !(node.x === sx && node.y === sy)) {
        path.unshift(node);
        node = parent.get(`${node.x},${node.y}`);
      }
      return path;
    }

    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      const key = `${nx},${ny}`;
      if (!visited.has(key) && (isWalkable(nx, ny) || (nx === gx && ny === gy))) {
        visited.add(key);
        parent.set(key, cur);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return [{ x: gx, y: gy }];
}
