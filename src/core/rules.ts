import { ADJACENTS, Cell, JUMPS, Player } from './topology';

export interface MoveAction {
  from: number;
  to: number;
  captured?: number; // Node index of captured enemy piece
}

export interface MultiStepPath {
  from: number;
  steps: MoveAction[]; // 1 step for normal move, 1..N steps for single/combo jump
  finalTo: number;
  capturedNodes: number[];
}

export type GameStatus =
  | 'playing'
  | 'p1_win_annihilation'
  | 'p2_win_annihilation'
  | 'p1_win_stalemate'
  | 'p2_win_stalemate'
  | 'draw_30_moves'
  | 'draw_repetition';

export interface GameState {
  board: Cell[]; // length 19
  currentPlayer: Player;
  /**
   * When non-null, currentPlayer is mid-combo and MUST continue jumping
   * with this piece (or end turn only if no more jumps exist—here combo
   * automatically continues until no jumps remain, or player may stop if optional;
   * per PRD 1.2: "落子后若新落点仍满足跳吃条件，可连续跳吃多个敌方棋子，直到无跳吃落点为止").
   */
  comboPiece: number | null;
  comboCount: number;
  turnCount: number;
  movesSinceCapture: number;
  p1Captured: number; // how many P2 pieces P1 has eaten
  p2Captured: number; // how many P1 pieces P2 has eaten
  positionHistory: Record<string, number>;
  status: GameStatus;
  lastMove: MoveAction | null;
}

export const DRAW_NO_CAPTURE_LIMIT = 30; // PRD 1.2: 连续 30 回合无吃子判和

export function opponentOf(p: Player): Player {
  return p === 1 ? 2 : 1;
}

export function createInitialBoard(): Cell[] {
  const board: Cell[] = new Array(19).fill(0);
  // Top triangle (0..8) = Player 2 (Attacker / AI / Top camp)
  for (let i = 0; i <= 8; i++) board[i] = 2;
  // Center Hub (9) = Empty
  board[9] = 0;
  // Bottom triangle (10..18) = Player 1 (Defender / User / Bottom camp)
  for (let i = 10; i <= 18; i++) board[i] = 1;
  return board;
}

export function boardHash(board: readonly Cell[], player: Player): string {
  return `${player}:${board.join('')}`;
}

export function createInitialState(startingPlayer: Player = 1, customBoard?: Cell[]): GameState {
  const board = customBoard ? [...customBoard] : createInitialBoard();
  const initialHash = boardHash(board, startingPlayer);
  const state: GameState = {
    board,
    currentPlayer: startingPlayer,
    comboPiece: null,
    comboCount: 0,
    turnCount: 0,
    movesSinceCapture: 0,
    p1Captured: 0,
    p2Captured: 0,
    positionHistory: { [initialHash]: 1 },
    status: 'playing',
    lastMove: null,
  };
  state.status = evaluateStatus(state);
  return state;
}

export function cloneState(s: GameState): GameState {
  return {
    ...s,
    board: [...s.board],
    positionHistory: { ...s.positionHistory },
    lastMove: s.lastMove ? { ...s.lastMove } : null,
  };
}

export function countPieces(board: readonly Cell[], player: Player): number {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === player) count++;
  }
  return count;
}

export function getJumpMovesFrom(board: readonly Cell[], from: number, player: Player): MoveAction[] {
  if (board[from] !== player) return [];
  const enemy = opponentOf(player);
  const res: MoveAction[] = [];
  for (const j of JUMPS[from]) {
    if (board[j.over] === enemy && board[j.to] === 0) {
      res.push({ from, to: j.to, captured: j.over });
    }
  }
  return res;
}

export function getSimpleMovesFrom(board: readonly Cell[], from: number, player: Player): MoveAction[] {
  if (board[from] !== player) return [];
  const res: MoveAction[] = [];
  for (const to of ADJACENTS[from]) {
    if (board[to] === 0) {
      res.push({ from, to });
    }
  }
  return res;
}

/**
 * Get all legal single-step actions for a specific piece in the current GameState.
 */
export function getLegalMovesForPiece(state: GameState, from: number): MoveAction[] {
  if (state.status !== 'playing') return [];
  if (state.board[from] !== state.currentPlayer) return [];
  if (state.comboPiece !== null) {
    if (from !== state.comboPiece) return [];
    return getJumpMovesFrom(state.board, from, state.currentPlayer);
  }
  const jumps = getJumpMovesFrom(state.board, from, state.currentPlayer);
  const simples = getSimpleMovesFrom(state.board, from, state.currentPlayer);
  return [...jumps, ...simples];
}

/**
 * Get all legal single-step actions for the current player.
 */
export function getAllLegalMoves(state: GameState): MoveAction[] {
  if (state.status !== 'playing') return [];
  if (state.comboPiece !== null) {
    return getJumpMovesFrom(state.board, state.comboPiece, state.currentPlayer);
  }
  const moves: MoveAction[] = [];
  for (let i = 0; i < 19; i++) {
    if (state.board[i] === state.currentPlayer) {
      moves.push(...getJumpMovesFrom(state.board, i, state.currentPlayer));
      moves.push(...getSimpleMovesFrom(state.board, i, state.currentPlayer));
    }
  }
  return moves;
}

/**
 * Compute all full combo jump chains starting from a given piece (used for
 * previewing combo trajectories and for AI search).
 */
export function getComboChainsFrom(
  board: readonly Cell[],
  from: number,
  player: Player
): MultiStepPath[] {
  const results: MultiStepPath[] = [];

  function dfs(curBoard: Cell[], curNode: number, steps: MoveAction[], captured: number[]) {
    const jumps = getJumpMovesFrom(curBoard, curNode, player);
    if (jumps.length === 0) {
      if (steps.length > 0) {
        results.push({
          from,
          steps: [...steps],
          finalTo: curNode,
          capturedNodes: [...captured],
        });
      }
      return;
    }
    for (const j of jumps) {
      const nextBoard = [...curBoard];
      nextBoard[j.from] = 0;
      nextBoard[j.captured!] = 0;
      nextBoard[j.to] = player;
      steps.push(j);
      captured.push(j.captured!);
      dfs(nextBoard, j.to, steps, captured);
      steps.pop();
      captured.pop();
    }
  }

  dfs([...board], from, [], []);
  return results;
}

/**
 * Get all complete turn options (either a full jump chain or a 1-step simple move)
 * for AI evaluation and hint computation.
 */
export function getAllTurnPaths(state: GameState): MultiStepPath[] {
  if (state.status !== 'playing') return [];
  const paths: MultiStepPath[] = [];

  if (state.comboPiece !== null) {
    return getComboChainsFrom(state.board, state.comboPiece, state.currentPlayer);
  }

  for (let i = 0; i < 19; i++) {
    if (state.board[i] !== state.currentPlayer) continue;
    const chains = getComboChainsFrom(state.board, i, state.currentPlayer);
    paths.push(...chains);
    const simples = getSimpleMovesFrom(state.board, i, state.currentPlayer);
    for (const m of simples) {
      paths.push({
        from: i,
        steps: [m],
        finalTo: m.to,
        capturedNodes: [],
      });
    }
  }
  return paths;
}

export function evaluateStatus(state: GameState): GameStatus {
  const p1Count = countPieces(state.board, 1);
  const p2Count = countPieces(state.board, 2);
  if (p2Count === 0) return 'p1_win_annihilation';
  if (p1Count === 0) return 'p2_win_annihilation';

  if (state.comboPiece === null) {
    // Check if current player has any legal move
    let hasMove = false;
    for (let i = 0; i < 19; i++) {
      if (state.board[i] === state.currentPlayer) {
        if (
          getJumpMovesFrom(state.board, i, state.currentPlayer).length > 0 ||
          getSimpleMovesFrom(state.board, i, state.currentPlayer).length > 0
        ) {
          hasMove = true;
          break;
        }
      }
    }
    if (!hasMove) {
      return state.currentPlayer === 1 ? 'p2_win_stalemate' : 'p1_win_stalemate';
    }
    if (state.movesSinceCapture >= DRAW_NO_CAPTURE_LIMIT * 2) {
      // 30 full rounds (60 plies) without capture
      return 'draw_30_moves';
    }
    const h = boardHash(state.board, state.currentPlayer);
    if ((state.positionHistory[h] ?? 0) >= 3) {
      return 'draw_repetition';
    }
  }

  return 'playing';
}

export interface ApplyMoveResult {
  nextState: GameState;
  wasCapture: boolean;
  comboContinued: boolean;
  comboCount: number; // total captures in this turn so far
}

/**
 * Apply a single MoveAction to state (immutable).
 * Automatically detects whether the piece can keep combo-jumping.
 */
export function applyMove(state: GameState, action: MoveAction): ApplyMoveResult {
  const legal = getLegalMovesForPiece(state, action.from).find(
    (m) => m.to === action.to && m.captured === action.captured
  );
  if (!legal) {
    throw new Error(`Illegal move from ${action.from} to ${action.to}`);
  }

  const next = cloneState(state);
  const player = state.currentPlayer;
  next.board[action.from] = 0;
  next.board[action.to] = player;
  next.lastMove = { ...action };

  const wasCapture = action.captured !== undefined;
  let comboContinued = false;
  let totalCombo = state.comboCount;

  if (wasCapture) {
    next.board[action.captured!] = 0;
    next.movesSinceCapture = 0;
    totalCombo = state.comboCount + 1;
    if (player === 1) next.p1Captured += 1;
    else next.p2Captured += 1;

    // Check if enemy is already annihilated
    const enemyLeft = countPieces(next.board, opponentOf(player));
    const furtherJumps = enemyLeft > 0 ? getJumpMovesFrom(next.board, action.to, player) : [];

    if (furtherJumps.length > 0) {
      // Continue combo with the same piece!
      next.comboPiece = action.to;
      next.comboCount = totalCombo;
      comboContinued = true;
    } else {
      // Turn completes
      next.comboPiece = null;
      next.comboCount = 0;
      next.turnCount += 1;
      next.currentPlayer = opponentOf(player);
      const h = boardHash(next.board, next.currentPlayer);
      next.positionHistory[h] = (next.positionHistory[h] ?? 0) + 1;
    }
  } else {
    next.comboPiece = null;
    next.comboCount = 0;
    next.turnCount += 1;
    next.movesSinceCapture += 1;
    next.currentPlayer = opponentOf(player);
    const h = boardHash(next.board, next.currentPlayer);
    next.positionHistory[h] = (next.positionHistory[h] ?? 0) + 1;
  }

  next.status = evaluateStatus(next);

  return {
    nextState: next,
    wasCapture,
    comboContinued,
    comboCount: totalCombo,
  };
}

/**
 * Apply an entire MultiStepPath (used by AI or one-tap combo execution).
 */
export function applyTurnPath(state: GameState, path: MultiStepPath): GameState {
  let cur = state;
  for (const step of path.steps) {
    cur = applyMove(cur, step).nextState;
  }
  return cur;
}

export function getWinner(status: GameStatus): Player | 'draw' | null {
  switch (status) {
    case 'p1_win_annihilation':
    case 'p1_win_stalemate':
      return 1;
    case 'p2_win_annihilation':
    case 'p2_win_stalemate':
      return 2;
    case 'draw_30_moves':
    case 'draw_repetition':
      return 'draw';
    default:
      return null;
  }
}
