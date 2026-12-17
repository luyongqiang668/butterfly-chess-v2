import {
  applyTurnPath,
  boardHash,
  countPieces,
  GameState,
  getAllTurnPaths,
  getJumpMovesFrom,
  getWinner,
  MultiStepPath,
  opponentOf,
} from './rules';
import { CENTER_HUB_ID, NODES, Player } from './topology';

export type AIDifficulty = 'rookie' | 'easy' | 'medium' | 'hard';

const NODE_WEIGHTS: readonly number[] = [
  4, 6, 4,       // row 0
  8, 11, 8,      // row 1
  14, 17, 14,    // row 2 (throat)
  28,            // node 9 (Center Hub)
  14, 17, 14,    // row 4 (throat)
  8, 11, 8,      // row 5
  4, 6, 4,       // row 6
];

/**
 * Forward progress score (0..6) in the player's attacking direction:
 * - Player 2 (top) attacks downward: row 0 -> row 6
 * - Player 1 (bottom) attacks upward: row 6 -> row 0
 */
function forwardProgress(nodeId: number, player: Player): number {
  const row = NODES[nodeId].row;
  return player === 2 ? row : 6 - row;
}

/**
 * Average minimum distance from `player`'s pieces to the nearest enemy piece.
 * Lower distance = active engagement; higher distance = passive camping.
 */
function engagementScore(state: GameState, player: Player): number {
  const enemy = opponentOf(player);
  const myNodes: number[] = [];
  const enemyNodes: number[] = [];
  for (let i = 0; i < 19; i++) {
    if (state.board[i] === player) myNodes.push(i);
    else if (state.board[i] === enemy) enemyNodes.push(i);
  }
  if (myNodes.length === 0 || enemyNodes.length === 0) return 0;

  let sumMinDist = 0;
  for (const m of myNodes) {
    let best = 1e9;
    const nm = NODES[m];
    for (const e of enemyNodes) {
      const ne = NODES[e];
      const d = Math.hypot(nm.x - ne.x, nm.y - ne.y);
      if (d < best) best = d;
    }
    sumMinDist += best;
  }
  const avgDist = sumMinDist / myNodes.length;
  // Normalize around ~240 rpx typical midgame distance; closer pieces yield positive score
  return Math.max(-30, Math.min(35, (280 - avgDist) * 0.14));
}

function evaluateState(state: GameState, perspective: Player, aggression = 1.0): number {
  const winner = getWinner(state.status);
  if (winner !== null) {
    if (winner === 'draw') return -120; // Discourage playing for lifeless draws
    return winner === perspective ? 10000 : -10000;
  }

  const enemy = opponentOf(perspective);
  let score = 0;
  let myForwardSum = 0;
  let myCount = 0;
  let enemyCount = 0;

  for (let i = 0; i < 19; i++) {
    const c = state.board[i];
    if (c === perspective) {
      myCount++;
      const fwd = forwardProgress(i, perspective);
      myForwardSum += fwd;
      score += 110 + NODE_WEIGHTS[i];
      score += fwd * 4.2 * aggression;
      // Bonus for crossing center hub into enemy territory
      if (fwd >= 3) score += 7 * aggression;
      score += getJumpMovesFrom(state.board, i, perspective).length * 16;
    } else if (c === enemy) {
      enemyCount++;
      const efwd = forwardProgress(i, enemy);
      score -= 110 + NODE_WEIGHTS[i];
      score -= efwd * 2.2;
      score -= getJumpMovesFrom(state.board, i, enemy).length * 15;
    }
  }

  if (state.board[CENTER_HUB_ID] === perspective) score += 14 * aggression;
  else if (state.board[CENTER_HUB_ID] === enemy) score -= 12;

  // Reward opening up the board through active exchanges (fair 1-for-1 trades beat passive waiting!)
  const totalCaptured = state.p1Captured + state.p2Captured;
  score += totalCaptured * 5.5 * aggression;

  // Reward advancing average frontline and closing distance to enemy pieces
  if (myCount > 0) {
    score += (myForwardSum / myCount) * 6 * aggression;
  }
  score += engagementScore(state, perspective) * aggression;

  // Penalize stalling without captures so AI breaks deadlocks instead of turtling
  if (state.movesSinceCapture >= 3) {
    score -= (state.movesSinceCapture - 2) * 4.5 * aggression;
  }

  // Slight tempo initiative bonus
  if (state.currentPlayer === perspective) score += 8;
  else score -= 8;

  // Slight edge when ahead in material to press the attack rather than stall
  if (myCount > enemyCount) {
    score += (myCount - enemyCount) * 8;
  }

  return score;
}

function orderPaths(paths: MultiStepPath[], player: Player): MultiStepPath[] {
  return [...paths].sort((a, b) => {
    const capDiff = b.capturedNodes.length - a.capturedNodes.length;
    if (capDiff !== 0) return capDiff;
    const hubA = a.finalTo === CENTER_HUB_ID ? 1 : 0;
    const hubB = b.finalTo === CENTER_HUB_ID ? 1 : 0;
    if (hubB !== hubA) return hubB - hubA;
    const fwdA = forwardProgress(a.finalTo, player) - forwardProgress(a.from, player);
    const fwdB = forwardProgress(b.finalTo, player) - forwardProgress(b.from, player);
    return fwdB - fwdA;
  });
}

/**
 * Quiescence search resolves tactical capture chains at depth 0 so even-depth
 * searches NEVER suffer from horizon panic (mistaking fair 1-for-1 trades for blunders).
 */
function quiescence(
  state: GameState,
  qDepth: number,
  alpha: number,
  beta: number,
  maximizingPlayer: Player,
  aggression: number
): number {
  const winner = getWinner(state.status);
  if (winner !== null) {
    if (winner === 'draw') return -120;
    return winner === maximizingPlayer ? 10000 + qDepth * 20 : -10000 - qDepth * 20;
  }

  const standPat = evaluateState(state, maximizingPlayer, aggression);
  if (qDepth <= 0) return standPat;

  const isMax = state.currentPlayer === maximizingPlayer;
  if (isMax) {
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
  } else {
    if (standPat <= alpha) return alpha;
    if (standPat < beta) beta = standPat;
  }

  const capturePaths = orderPaths(
    getAllTurnPaths(state).filter((p) => p.capturedNodes.length > 0),
    state.currentPlayer
  );
  if (capturePaths.length === 0) return standPat;

  if (isMax) {
    let best = standPat;
    for (const p of capturePaths) {
      const next = applyTurnPath(state, p);
      const val = quiescence(next, qDepth - 1, alpha, beta, maximizingPlayer, aggression);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = standPat;
    for (const p of capturePaths) {
      const next = applyTurnPath(state, p);
      const val = quiescence(next, qDepth - 1, alpha, beta, maximizingPlayer, aggression);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function alphabeta(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingPlayer: Player,
  aggression: number
): number {
  const winner = getWinner(state.status);
  if (winner !== null) {
    if (winner === 'draw') return -120;
    return winner === maximizingPlayer ? 10000 + depth * 50 : -10000 - depth * 50;
  }
  if (depth <= 0) {
    return quiescence(state, 3, alpha, beta, maximizingPlayer, aggression);
  }

  const paths = orderPaths(getAllTurnPaths(state), state.currentPlayer);
  if (paths.length === 0) {
    return evaluateState(state, maximizingPlayer, aggression);
  }

  const isMax = state.currentPlayer === maximizingPlayer;
  if (isMax) {
    let best = -Infinity;
    for (const p of paths) {
      const next = applyTurnPath(state, p);
      const val = alphabeta(next, depth - 1, alpha, beta, maximizingPlayer, aggression);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const p of paths) {
      const next = applyTurnPath(state, p);
      const val = alphabeta(next, depth - 1, alpha, beta, maximizingPlayer, aggression);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

/**
 * Root-level anti-turtling & deadlock-breaking bonus/penalty:
 * - Strongly penalizes repeating positions or passively shuffling in the back row
 * - Escalates forward engagement and trade-initiation bonuses when quiet moves pile up
 *   so the player NEVER has to sacrifice a piece just to break an AI turtle!
 */
function rootActivityAdjustment(
  state: GameState,
  path: MultiStepPath,
  nextState: GameState,
  player: Player,
  difficulty: AIDifficulty
): number {
  let adj = 0;
  const quiet = state.movesSinceCapture;
  const isCapture = path.capturedNodes.length > 0;
  const fromFwd = forwardProgress(path.from, player);
  const toFwd = forwardProgress(path.finalTo, player);
  const deltaFwd = toFwd - fromFwd;

  // 1. Strongly discourage repeating any already-visited board state (kills back-and-forth stalling!)
  const nextHash = boardHash(nextState.board, nextState.currentPlayer);
  const priorVisits = state.positionHistory[nextHash] ?? 0;
  if (priorVisits > 0) {
    adj -= 140 * priorVisits;
  }

  // 2. Encourage active captures & fair exchanges
  if (isCapture) {
    adj += 36 + path.capturedNodes.length * 14;
  } else {
    // Forward advance bonus; escalates sharply when several plies pass without a capture!
    const pressure = 1 + Math.min(4, Math.floor(quiet / 2)) * 0.75;
    if (deltaFwd > 0) {
      adj += (18 + toFwd * 4) * pressure;
    } else if (deltaFwd === 0) {
      // Lateral shuffle inside back rows (row 0/1 for P2) is penalized when stalling
      if (fromFwd <= 1) {
        adj -= (18 + quiet * 10);
      } else if (quiet >= 3) {
        adj -= 10 * pressure;
      }
    } else {
      // Retreating backward without capturing is strongly penalized
      adj -= (26 + quiet * 12);
    }

    // Center hub / throat contest bonus
    if (path.finalTo === CENTER_HUB_ID) {
      adj += 22 * pressure;
    }

    // Deadlock-breaker: if 4+ plies without a capture, reward moves that create jump tension or
    // step into contested squares so action resumes instead of forcing the human to suicide!
    if (quiet >= 4) {
      const myNewJumps = getJumpMovesFrom(nextState.board, path.finalTo, player).length;
      adj += myNewJumps * 24;
      if (toFwd >= 3) {
        adj += 26 + (quiet - 3) * 10;
      }
    }
  }

  // Rookie / Easy play even more boldly forward so early stages feel brisk and dynamic
  if (difficulty === 'rookie' && !isCapture) {
    if (deltaFwd > 0) adj += 28;
    if (deltaFwd < 0) adj -= 32;
  } else if (difficulty === 'easy' && !isCapture) {
    if (deltaFwd > 0) adj += 16;
  }

  return adj;
}

export function chooseAIMove(state: GameState, difficulty: AIDifficulty): MultiStepPath | null {
  const player = state.currentPlayer;
  const paths = orderPaths(getAllTurnPaths(state), player);
  if (paths.length === 0) return null;
  if (paths.length === 1) return paths[0];

  // Escalate evaluation aggression as quiet (no-capture) moves accumulate
  const quiet = state.movesSinceCapture;
  const aggression = 1.0 + Math.min(1.6, quiet * 0.22);

  if (difficulty === 'rookie') {
    // Beginner-friendly & proactive: eagerly advances toward center and initiates action,
    // never turtles in back row, while leaving natural counter-jump chances for new players.
    const scored = paths.map((p) => {
      const next = applyTurnPath(state, p);
      const base = evaluateState(next, player, aggression * 1.15) * 0.32;
      const activity = rootActivityAdjustment(state, p, next, player, 'rookie');
      // Occasionally skip optimal capture 30% of the time if an advancing move exists so beginners shine
      const gentlePenalty = p.capturedNodes.length > 0 && Math.random() < 0.25 ? -35 : 0;
      const jitter = (Math.random() - 0.5) * 58;
      return { path: p, score: base + activity + gentlePenalty + jitter };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].path;
  }

  if (difficulty === 'easy') {
    // Proactive casual AI: sees immediate 1-ply tactics + quiescence trades, presses forward eagerly.
    const scored = paths.map((p) => {
      const next = applyTurnPath(state, p);
      const tactical = quiescence(next, 2, -Infinity, Infinity, player, aggression);
      const activity = rootActivityAdjustment(state, p, next, player, 'easy');
      const jitter = (Math.random() - 0.5) * 44;
      return { path: p, score: tactical + activity + jitter };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].path;
  }

  // Medium (depth 2 + quiescence) and Hard (depth 3 + quiescence):
  // Quiescence resolves fair 1-for-1 exchanges cleanly while rootActivityAdjustment prevents turtling!
  const depth = difficulty === 'hard' ? 3 : 2;
  let bestScore = -Infinity;
  let bestCandidates: MultiStepPath[] = [];

  for (const p of paths) {
    const next = applyTurnPath(state, p);
    const searchVal = alphabeta(next, depth - 1, -Infinity, Infinity, player, aggression);
    const activity = rootActivityAdjustment(state, p, next, player, difficulty);
    const val = searchVal + activity;
    if (val > bestScore + 3) {
      bestScore = val;
      bestCandidates = [p];
    } else if (Math.abs(val - bestScore) <= 3) {
      bestCandidates.push(p);
    }
  }

  return bestCandidates[Math.floor(Math.random() * bestCandidates.length)];
}

/**
 * Compute optimal recommended move/combo path for the current player (PRD 4.1 求助/提示).
 */
export function computeHint(state: GameState): MultiStepPath | null {
  const player = state.currentPlayer;
  const paths = orderPaths(getAllTurnPaths(state), player);
  if (paths.length === 0) return null;
  if (paths.length === 1) return paths[0];

  const totalPieces = countPieces(state.board, 1) + countPieces(state.board, 2);
  const depth = totalPieces <= 8 ? 5 : 4;

  let bestScore = -Infinity;
  let bestPath = paths[0];

  for (const p of paths) {
    const next = applyTurnPath(state, p);
    const val = alphabeta(next, depth - 1, -Infinity, Infinity, player, 1.0);
    if (val > bestScore) {
      bestScore = val;
      bestPath = p;
    }
  }
  return bestPath;
}
