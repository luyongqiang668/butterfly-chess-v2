import { AIDifficulty } from './ai';
import { Cell } from './topology';

export interface NodeChestReward {
  chestId: string;
  name: string;
  summary: string;
  coins?: number;
  undoCards?: number;
  hintCards?: number;
  trialSkin?: { id: 'pet'; hours: number };
  permanentSkin?: 'pet';
  titleReward?: string;
  avatarFrameReward?: string;
  permanentComboVfx?: boolean;
  teaserNote?: string;
  showVictoryPoster?: boolean;
}

export interface EndgamePuzzle {
  id: number;
  chapter: 1 | 2;
  title: string;
  subtitle: string;
  difficulty: 1 | 2 | 3;
  parTurns: number;
  baseCoins: number;
  aiDifficulty: AIDifficulty;
  isBoss?: boolean;
  hintText: string;
  board: Cell[]; // length 19; Player 1 (bottom) moves first
  chest?: NodeChestReward;
  forceGoldenEgg?: boolean;
}

function makeBoard(p1Nodes: number[], p2Nodes: number[]): Cell[] {
  const b: Cell[] = new Array(19).fill(0);
  for (const n of p1Nodes) b[n] = 1;
  for (const n of p2Nodes) b[n] = 2;
  return b;
}

/**
 * Curated 12-Level Endgame Challenge Pack (残局挑战专区).
 * Separated from the main 30-level full-board Campaign so players who love
 * one-turn multi-jump combos & stalemate puzzles have a dedicated Challenge Arena!
 */
export const ENDGAME_CHALLENGES: readonly EndgamePuzzle[] = [
  // ============ 挑战一区：经典破阵 (1 ~ 6) ============
  {
    id: 1,
    chapter: 1,
    title: '咽喉二连',
    subtitle: '一子双连跳，直捣上翼',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 80,
    aiDifficulty: 'easy',
    hintText: '用下方中路棋子连续跳过中心与上排中位完成双连跳！',
    board: makeBoard([11, 14], [9, 4]),
  },
  {
    id: 2,
    chapter: 1,
    title: '蝴蝶穿心',
    subtitle: '斜线三连破阵清盘',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 95,
    aiDifficulty: 'easy',
    hintText: '从左下底角起跳，沿斜线穿过中心一口气打出三连跳！',
    board: makeBoard([16, 17], [13, 9, 7]),
  },
  {
    id: 3,
    chapter: 1,
    title: '翼尖横扫',
    subtitle: '横纵切换三连暴击',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 110,
    aiDifficulty: 'easy',
    hintText: '从右下底角横跳至左下底角，再沿斜线贯通中心三连清盘！',
    board: makeBoard([18, 14, 15], [17, 13, 9]),
  },
  {
    id: 4,
    chapter: 1,
    title: '四连清屏',
    subtitle: '3对4 破局四连一击制胜',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 130,
    aiDifficulty: 'easy',
    hintText: '用右下底角发起四连横扫，瞬间清屏！',
    board: makeBoard([18, 11, 12], [17, 13, 9, 7]),
    forceGoldenEgg: true,
  },
  {
    id: 5,
    chapter: 1,
    title: '星芒五连',
    subtitle: '4对5 找准折返角一穿五',
    difficulty: 2,
    parTurns: 1,
    baseCoins: 150,
    aiDifficulty: 'easy',
    hintText: '从右下底角发起折返五连跳，一路横扫至上翼！',
    board: makeBoard([18, 11, 14, 15], [17, 13, 9, 7, 3]),
  },
  {
    id: 6,
    chapter: 1,
    title: '困兽之斗',
    subtitle: '经典困毙残局，不战而胜',
    difficulty: 2,
    parTurns: 1,
    baseCoins: 160,
    aiDifficulty: 'medium',
    hintText: '把上中位棋子横移顶到左翼，彻底封死左上角对手全部出路！',
    board: makeBoard([1, 2, 4, 6, 14], [0]),
  },

  // ============ 挑战二区：大师绝杀 (7 ~ 12) ============
  {
    id: 7,
    chapter: 2,
    title: '闭环奇袭',
    subtitle: '5对5 穿心后转圈五连清屏',
    difficulty: 2,
    parTurns: 2,
    baseCoins: 180,
    aiDifficulty: 'medium',
    hintText: '从右中翼跳进中心，再沿咽喉与上排完成闭环五连！',
    board: makeBoard([15, 11, 14, 17, 18], [12, 6, 4, 8, 10]),
  },
  {
    id: 8,
    chapter: 2,
    title: '双翼突围',
    subtitle: '4对4 争夺中轴线控制权',
    difficulty: 2,
    parTurns: 3,
    baseCoins: 190,
    aiDifficulty: 'medium',
    hintText: '用右咽喉棋子跨过中心触发连跳，瓦解上三角防线！',
    board: makeBoard([12, 13, 14, 17], [9, 7, 5, 1]),
  },
  {
    id: 9,
    chapter: 2,
    title: '岔路抉择',
    subtitle: '5对5 中心多线择优清扫',
    difficulty: 2,
    parTurns: 3,
    baseCoins: 210,
    aiDifficulty: 'medium',
    hintText: '先用右中翼吃子落中心，再向左上咽喉方向连续折返！',
    board: makeBoard([15, 13, 14, 16, 17], [12, 6, 4, 8, 0]),
    forceGoldenEgg: true,
  },
  {
    id: 10,
    chapter: 2,
    title: '咽喉伏击',
    subtitle: '5对6 巧避陷阱反手吃子',
    difficulty: 3,
    parTurns: 2,
    baseCoins: 230,
    aiDifficulty: 'medium',
    hintText: '优先用右下底角发起长链连跳清扫上翼！',
    board: makeBoard([18, 11, 12, 14, 15], [17, 13, 9, 7, 3, 1]),
  },
  {
    id: 11,
    chapter: 2,
    title: '孤影穿林',
    subtitle: '史诗六连绝技，一口气清盘',
    difficulty: 3,
    parTurns: 1,
    baseCoins: 260,
    aiDifficulty: 'hard',
    hintText: '从右下底角发起折返六连跳，横贯全盘一举清空！',
    board: makeBoard([18, 14, 15], [17, 13, 9, 7, 3, 1]),
    forceGoldenEgg: true,
  },
  {
    id: 12,
    chapter: 2,
    title: '终极残局 · 咽喉霸主',
    subtitle: '5对6 敌占中心残局决战',
    difficulty: 3,
    parTurns: 5,
    baseCoins: 320,
    aiDifficulty: 'hard',
    isBoss: true,
    hintText: '敌军强占中心！立刻用下方中路穿心反跳，打开突破口！',
    board: makeBoard([11, 12, 14, 15, 16], [9, 6, 5, 4, 3, 1]),
  },
];

// Keep alias export for backwards compatibility
export const PUZZLES = ENDGAME_CHALLENGES;

export function getEndgameById(id: number): EndgamePuzzle | undefined {
  return ENDGAME_CHALLENGES.find((p) => p.id === id);
}

export function getPuzzleById(id: number): EndgamePuzzle | undefined {
  return getEndgameById(id);
}
