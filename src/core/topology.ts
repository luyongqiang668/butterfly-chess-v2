export type Player = 1 | 2; // 1 = Bottom camp (Player/Defender), 2 = Top camp (AI/Opponent/Attacker)
export type Cell = 0 | Player;

export interface NodeCoord {
  id: number;
  x: number; // 750rpx logical coordinate
  y: number; // relative to board box (0..BOARD_BOX_HEIGHT)
  row: number; // 0..6
  col: number; // 0..2 (center hub is 1)
  zone: 'top' | 'hub' | 'bottom';
}

export interface JumpEdge {
  over: number;
  to: number;
}

export interface BoardEdge {
  a: number;
  b: number;
  isOuter: boolean;
}

export const BOARD_BOX_WIDTH = 750;
export const BOARD_BOX_HEIGHT = 820;
export const SOCKET_RADIUS_RPX = 43; // 86rpx carved concave socket diameter
export const HUB_SOCKET_RADIUS_RPX = 47; // 94rpx grand center hub socket
export const TOKEN_DIAMETER_RPX = 72; // 72rpx piece sits cleanly INSIDE the 86rpx carved socket!
export const HITBOX_RADIUS_RPX = 48; // 96rpx diameter = 48px hitbox on 375px screen (>= 44px)
export const CENTER_HUB_ID = 9;

/**
 * 19-point Gulugufe (Butterfly Chess) topology with STRICT mathematical collinearity:
 * Every radiating spine passes through Center Hub (375, 410) at an exact slope dx/dy = 7/8 (0.875),
 * guaranteeing ruler-straight lines with 0.000° bend while keeping throat horizontal spacing
 * at 112 rpx (zero overlap even with 86 rpx carved recessed wooden sockets).
 *
 * Vertical distances from hub (y = 410):
 * - Row 2 / Row 4 (throat): dy = ±128 -> dx = ±112  (x = 263, 375, 487; y = 282 / 538)
 * - Row 1 / Row 5 (middle): dy = ±232 -> dx = ±203  (x = 172, 375, 578; y = 178 / 642)
 * - Row 0 / Row 6 (outer):  dy = ±336 -> dx = ±294  (x =  81, 375, 669; y =  74 / 746)
 */
export const NODES: readonly NodeCoord[] = [
  // Top Triangle (Attacker / Player 2 initial camp)
  { id: 0, x: 81, y: 74, row: 0, col: 0, zone: 'top' },
  { id: 1, x: 375, y: 74, row: 0, col: 1, zone: 'top' },
  { id: 2, x: 669, y: 74, row: 0, col: 2, zone: 'top' },

  { id: 3, x: 172, y: 178, row: 1, col: 0, zone: 'top' },
  { id: 4, x: 375, y: 178, row: 1, col: 1, zone: 'top' },
  { id: 5, x: 578, y: 178, row: 1, col: 2, zone: 'top' },

  { id: 6, x: 263, y: 282, row: 2, col: 0, zone: 'top' },
  { id: 7, x: 375, y: 282, row: 2, col: 1, zone: 'top' },
  { id: 8, x: 487, y: 282, row: 2, col: 2, zone: 'top' },

  // Center Hub (Strategic Throat)
  { id: 9, x: 375, y: 410, row: 3, col: 1, zone: 'hub' },

  // Bottom Triangle (Defender / Player 1 initial camp)
  { id: 10, x: 263, y: 538, row: 4, col: 0, zone: 'bottom' },
  { id: 11, x: 375, y: 538, row: 4, col: 1, zone: 'bottom' },
  { id: 12, x: 487, y: 538, row: 4, col: 2, zone: 'bottom' },

  { id: 13, x: 172, y: 642, row: 5, col: 0, zone: 'bottom' },
  { id: 14, x: 375, y: 642, row: 5, col: 1, zone: 'bottom' },
  { id: 15, x: 578, y: 642, row: 5, col: 2, zone: 'bottom' },

  { id: 16, x: 81, y: 746, row: 6, col: 0, zone: 'bottom' },
  { id: 17, x: 375, y: 746, row: 6, col: 1, zone: 'bottom' },
  { id: 18, x: 669, y: 746, row: 6, col: 2, zone: 'bottom' },
];

/**
 * All 9 collinear straight lines of the 19-node Butterfly Chess board:
 * - 6 horizontal wing crossbars
 * - 3 radiating spines passing through Center Hub 9
 */
export const LINES: readonly (readonly number[])[] = [
  // Horizontal crossbars
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [10, 11, 12],
  [13, 14, 15],
  [16, 17, 18],
  // Radiating lines through center hub (9)
  [0, 3, 6, 9, 12, 15, 18], // Top-left wing edge -> Center -> Bottom-right wing edge
  [1, 4, 7, 9, 11, 14, 17], // Center vertical spine
  [2, 5, 8, 9, 10, 13, 16], // Top-right wing edge -> Center -> Bottom-left wing edge
];

export const OUTER_LINE_INDICES = new Set<number>([0, 5, 6, 8]);

const OUTER_EDGE_KEYS = new Set<string>([
  '0-1', '1-2',
  '16-17', '17-18',
  '0-3', '3-6', '6-9', '9-12', '12-15', '15-18',
  '2-5', '5-8', '8-9', '9-10', '10-13', '13-16',
]);

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export const ADJACENTS: readonly (readonly number[])[] = (() => {
  const map: Set<number>[] = Array.from({ length: 19 }, () => new Set<number>());
  for (const line of LINES) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      map[a].add(b);
      map[b].add(a);
    }
  }
  return map.map((s) => Array.from(s).sort((x, y) => x - y));
})();

export const JUMPS: readonly (readonly JumpEdge[])[] = (() => {
  const map: JumpEdge[][] = Array.from({ length: 19 }, () => []);
  const seen = new Set<string>();
  for (const line of LINES) {
    for (let i = 0; i < line.length - 2; i++) {
      const a = line[i];
      const mid = line[i + 1];
      const c = line[i + 2];
      const k1 = `${a}-${mid}-${c}`;
      if (!seen.has(k1)) {
        seen.add(k1);
        map[a].push({ over: mid, to: c });
      }
      const k2 = `${c}-${mid}-${a}`;
      if (!seen.has(k2)) {
        seen.add(k2);
        map[c].push({ over: mid, to: a });
      }
    }
  }
  return map;
})();

export const EDGES: readonly BoardEdge[] = (() => {
  const seen = new Set<string>();
  const edges: BoardEdge[] = [];
  for (const line of LINES) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const k = edgeKey(a, b);
      if (!seen.has(k)) {
        seen.add(k);
        edges.push({ a, b, isOuter: OUTER_EDGE_KEYS.has(k) });
      }
    }
  }
  return edges;
})();

/**
 * Find the closest node within HITBOX_RADIUS_RPX using Voronoi nearest-neighbor
 * resolution so tight regions never mis-register taps.
 */
export function hitTestNode(boardX: number, boardY: number, radiusRpx = HITBOX_RADIUS_RPX): number {
  let bestId = -1;
  let bestDistSq = radiusRpx * radiusRpx;
  for (const n of NODES) {
    const dx = boardX - n.x;
    const dy = boardY - n.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      bestId = n.id;
    }
  }
  return bestId;
}
