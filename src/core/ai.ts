import {
  applyTurnPath,
  countPieces,
  GameState,
  getAllTurnPaths,
  getJumpMovesFrom,
  getWinner,
  MultiStepPath,
  opponentOf,
} from './rules';
import { CENTER_HUB_ID, Player } from './topology';

export type AIDifficulty = 'rookie' | 'easy' | 'medium' | 'hard';

const NODE_WEIGHTS: readonly number[] = [
  4, 6, 4,       // row 0
  7, 10, 7,      // row 1
  12, 15, 12,    // row 2 (throat)
  24,            // node 9 (Center Hub)
  12, 15, 12,    // row 4 (throat)
  7, 10, 7,      // row 5
  4, 6, 4,       // row 6
];

function evaluateState(state: GameState, perspective: Player): number {
  const winner = getWinner(state.status);
  if (winner !== null) {
    if (winner === 'draw') return 0;
    return winner === perspective ? 10000 : -10000;
  }

  const enemy = opponentOf(perspective);
  let score = 0;

  for (let i = 0; i < 19; i++) {
    const c = state.board[i];
    if (c === perspective) {
      score += 110 + NODE_WEIGHTS[i];
      score += getJumpMovesFrom(state.board, i, perspective).length * 14;
    } else if (c === enemy) {
      score -= 110 + NODE_WEIGHTS[i];
      score -= getJumpMovesFrom(state.board, i, enemy).length * 14;
    }
  }

  if (state.board[CENTER_HUB_ID] === perspective) score += 10;
  else if (state.board[CENTER_HUB_ID] === enemy) score -= 10;

  // Favor active initiative slightly
  if (state.currentPlayer === perspective) score += 8;
  else score -= 8;

  return score;
}

function orderPaths(paths: MultiStepPath[]): MultiStepPath[] {
  return [...paths].sort((a, b) => {
    const capDiff = b.capturedNodes.length - a.capturedNodes.length;
    if (capDiff !== 0) return capDiff;
    const hubA = a.finalTo === CENTER_HUB_ID ? 1 : 0;
    const hubB = b.finalTo === CENTER_HUB_ID ? 1 : 0;
    return hubB - hubA;
  });
}

function alphabeta(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingPlayer: Player
): number {
  const winner = getWinner(state.status);
  if (winner !== null) {
    if (winner === 'draw') return 0;
    return winner === maximizingPlayer ? 10000 + depth * 50 : -10000 - depth * 50;
  }
  if (depth <= 0) {
    return evaluateState(state, maximizingPlayer);
  }

  const paths = orderPaths(getAllTurnPaths(state));
  if (paths.length === 0) {
    return evaluateState(state, maximizingPlayer);
  }

  const isMax = state.currentPlayer === maximizingPlayer;
  if (isMax) {
    let best = -Infinity;
    for (const p of paths) {
      const next = applyTurnPath(state, p);
      const val = alphabeta(next, depth - 1, alpha, beta, maximizingPlayer);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const p of paths) {
      const next = applyTurnPath(state, p);
      const val = alphabeta(next, depth - 1, alpha, beta, maximizingPlayer);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function chooseAIMove(state: GameState, difficulty: AIDifficulty): MultiStepPath | null {
  const paths = orderPaths(getAllTurnPaths(state));
  if (paths.length === 0) return null;
  if (paths.length === 1) return paths[0];

  const player = state.currentPlayer;

  if (difficulty === 'rookie') {
    // Beginner-friendly full-board AI: plays actively toward center without harsh punishment,
    // leaving natural capture & multi-jump opportunities for new players.
    const nonCaptures = paths.filter((p) => p.capturedNodes.length === 0);
    if (nonCaptures.length > 0 && Math.random() < 0.58) {
      return nonCaptures[Math.floor(Math.random() * nonCaptures.length)];
    }
    const scored = paths.map((p) => {
      const next = applyTurnPath(state, p);
      const base = evaluateState(next, player) * 0.35;
      const jitter = (Math.random() - 0.5) * 180;
      return { path: p, score: base + jitter };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].path;
  }

  if (difficulty === 'easy') {
    // Prefer captures 65% of the time, otherwise light heuristic + jitter
    const scored = paths.map((p) => {
      const next = applyTurnPath(state, p);
      const base = evaluateState(next, player);
      const jitter = (Math.random() - 0.5) * 90;
      return { path: p, score: base + jitter };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].path;
  }

  const depth = difficulty === 'hard' ? 4 : 2;
  let bestScore = -Infinity;
  let bestCandidates: MultiStepPath[] = [];

  for (const p of paths) {
    const next = applyTurnPath(state, p);
    const val = alphabeta(next, depth - 1, -Infinity, Infinity, player);
    if (val > bestScore) {
      bestScore = val;
      bestCandidates = [p];
    } else if (val === bestScore) {
      bestCandidates.push(p);
    }
  }

  return bestCandidates[Math.floor(Math.random() * bestCandidates.length)];
}

/**
 * Compute optimal recommended move/combo path for the current player (PRD 4.1 求助/提示).
 */
export function computeHint(state: GameState): MultiStepPath | null {
  const paths = orderPaths(getAllTurnPaths(state));
  if (paths.length === 0) return null;
  if (paths.length === 1) return paths[0];

  const player = state.currentPlayer;
  const totalPieces = countPieces(state.board, 1) + countPieces(state.board, 2);
  const depth = totalPieces <= 8 ? 5 : 4;

  let bestScore = -Infinity;
  let bestPath = paths[0];

  for (const p of paths) {
    const next = applyTurnPath(state, p);
    const val = alphabeta(next, depth - 1, -Infinity, Infinity, player);
    if (val > bestScore) {
      bestScore = val;
      bestPath = p;
    }
  }
  return bestPath;
}
