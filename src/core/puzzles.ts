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
  chapter: 1 | 2 | 3;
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
  forceGoldenEgg?: boolean; // Optional guarantee on teaching/hook levels
}

function makeBoard(p1Nodes: number[], p2Nodes: number[]): Cell[] {
  const b: Cell[] = new Array(19).fill(0);
  for (const n of p1Nodes) b[n] = 1;
  for (const n of p2Nodes) b[n] = 2;
  return b;
}

/**
 * 30-Level Campaign Curve matching PRD Section 4.1:
 * - Lv.1-4:  新手连跳教学 (1:1 ~ 3:3)
 * - Lv.5:    首个小钩子 (3:4) + 【宝箱 1】
 * - Lv.6-9:  策略进阶卡点 (4:4 ~ 5:6)
 * - Lv.10:   第一章 Boss (5:6 敌占中心) + 【宝箱 2】卡皮巴拉 24h 体验卡
 * - Lv.15:   中期留存锚点 (7:7) + 【宝箱 3】称号“连跳新星”
 * - Lv.20:   第二章 Boss (8:8 敌占中心) + 【宝箱 4】永久连跳特效
 * - Lv.25:   终章前哨锚点 (9:9 残局) + 【宝箱 5】
 * - Lv.30:   毕业终极 Boss (9:9 全劣势) + 【终极宝箱】永久解锁卡皮巴拉 + 头像框“残局棋圣”
 */
export const PUZZLES: readonly EndgamePuzzle[] = [
  // ============ CHAPTER 1 (Lv.1 ~ Lv.10) ============
  {
    id: 1,
    chapter: 1,
    title: '初见连跳',
    subtitle: '跨过中心咽喉，爽快首胜',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 50,
    aiDifficulty: 'easy',
    hintText: '选中 11 号位，直接跳过中心 9 号位吃子获胜！',
    board: makeBoard([11], [9]),
  },
  {
    id: 2,
    chapter: 1,
    title: '咽喉二连',
    subtitle: '一子双连跳，直捣上翼',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 65,
    aiDifficulty: 'easy',
    hintText: '用 11 号位连续跳过 9 号与 4 号位完成双连跳！',
    board: makeBoard([11, 14], [9, 4]),
    forceGoldenEgg: true,
  },
  {
    id: 3,
    chapter: 1,
    title: '蝴蝶穿心',
    subtitle: '斜线三连破阵清盘',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 80,
    aiDifficulty: 'easy',
    hintText: '从 16 号位起跳，沿 13→9→7 一口气打出三连跳！',
    board: makeBoard([16, 17], [13, 9, 7]),
  },
  {
    id: 4,
    chapter: 1,
    title: '翼尖横扫',
    subtitle: '横纵切换三连暴击',
    difficulty: 1,
    parTurns: 1,
    baseCoins: 100,
    aiDifficulty: 'easy',
    hintText: '从 18 号位横跳至 16，再纵贯中心 9 号位三连清盘！',
    board: makeBoard([18, 14, 15], [17, 13, 9]),
  },
  {
    id: 5,
    chapter: 1,
    title: '小钩子试炼',
    subtitle: '3对4 破局连跳，开启首个宝箱',
    difficulty: 1,
    parTurns: 2,
    baseCoins: 120,
    aiDifficulty: 'easy',
    hintText: '先用 18 号位四连横扫 17→13→9→7，瞬间清屏！',
    board: makeBoard([18, 11, 12], [17, 13, 9, 7]),
    forceGoldenEgg: true,
    chest: {
      chestId: 'chest_5',
      name: '【宝箱 1】初出茅庐补给箱',
      summary: '悔棋卡 ×1 + 提示卡 ×1 + 150 金币',
      undoCards: 1,
      hintCards: 1,
      coins: 150,
      teaserNote: '预告：通关第 10 关即可开启【卡皮巴拉】24h 体验卡！',
    },
  },
  {
    id: 6,
    chapter: 1,
    title: '双翼突围',
    subtitle: '4对4 争夺中轴线控制权',
    difficulty: 2,
    parTurns: 3,
    baseCoins: 125,
    aiDifficulty: 'easy',
    hintText: '用 12 号位跨过中心 9 号位触发连跳，瓦解上三角防线！',
    board: makeBoard([12, 13, 14, 17], [9, 7, 5, 1]),
  },
  {
    id: 7,
    chapter: 1,
    title: '星芒五连',
    subtitle: '4对5 找准折返角一穿五',
    difficulty: 2,
    parTurns: 2,
    baseCoins: 135,
    aiDifficulty: 'easy',
    hintText: '从 18 号位发起五连跳：18→16→10→8→6→0！',
    board: makeBoard([18, 11, 14, 15], [17, 13, 9, 7, 3]),
  },
  {
    id: 8,
    chapter: 1,
    title: '岔路抉择',
    subtitle: '5对5 中心多线择优清扫',
    difficulty: 2,
    parTurns: 3,
    baseCoins: 145,
    aiDifficulty: 'medium',
    hintText: '先用 15 号位吃 12 落中心 9，再向左上方 6 号方向连续折返！',
    board: makeBoard([15, 13, 14, 16, 17], [12, 6, 4, 8, 0]),
    forceGoldenEgg: true,
  },
  {
    id: 9,
    chapter: 1,
    title: '咽喉伏击',
    subtitle: '5对6 巧避陷阱反手吃子',
    difficulty: 2,
    parTurns: 4,
    baseCoins: 150,
    aiDifficulty: 'medium',
    hintText: '优先用 18 号位发起六连清扫或抢占上翼制高点！',
    board: makeBoard([18, 11, 12, 14, 15], [17, 13, 9, 7, 3, 1]),
  },
  {
    id: 10,
    chapter: 1,
    title: '第一章 Boss · 咽喉霸主',
    subtitle: '5对6 敌占中心枢纽，破阵领卡皮巴拉试用！',
    difficulty: 2,
    parTurns: 5,
    baseCoins: 180,
    aiDifficulty: 'medium',
    isBoss: true,
    hintText: '敌军强占中心 9 号位！立刻用 11 号位中路穿心反跳，打开突破口！',
    board: makeBoard([11, 12, 14, 15, 16], [9, 6, 5, 4, 3, 1]),
    chest: {
      chestId: 'chest_10',
      name: '【宝箱 2】第一章 Boss 秘宝',
      summary: '卡皮巴拉皮肤（24h 体验卡）+ 300 金币',
      coins: 300,
      trialSkin: { id: 'pet', hours: 24 },
      teaserNote: '卡皮巴拉 24h 体验已激活！通关第 30 关可永久解锁！',
    },
  },

  // ============ CHAPTER 2 (Lv.11 ~ Lv.20) ============
  {
    id: 11,
    chapter: 2,
    title: '困兽之斗',
    subtitle: '经典困毙教学，不战而胜',
    difficulty: 2,
    parTurns: 1,
    baseCoins: 160,
    aiDifficulty: 'medium',
    hintText: '把 4 号位顶到 3 号位，彻底封死左上角对手的出路！',
    board: makeBoard([1, 2, 4, 6, 14], [0]),
  },
  {
    id: 12,
    chapter: 2,
    title: '闭环奇袭',
    subtitle: '5对5 穿心后转圈五连清屏',
    difficulty: 2,
    parTurns: 2,
    baseCoins: 170,
    aiDifficulty: 'medium',
    hintText: '从 15 号位跳进中心 9，沿 6→4→8→10 完成闭环五连！',
    board: makeBoard([15, 11, 14, 17, 18], [12, 6, 4, 8, 10]),
  },
  {
    id: 13,
    chapter: 2,
    title: '双翼合流',
    subtitle: '6对6 左右翼交替压迫',
    difficulty: 2,
    parTurns: 5,
    baseCoins: 180,
    aiDifficulty: 'medium',
    hintText: '用 10 号位沿右斜线抢占中心后，联动下排稳步蚕食。',
    board: makeBoard([10, 11, 13, 14, 17, 18], [9, 7, 5, 3, 1, 0]),
  },
  {
    id: 14,
    chapter: 2,
    title: '斜刺突破',
    subtitle: '6对6 撕裂上三角防线',
    difficulty: 2,
    parTurns: 5,
    baseCoins: 190,
    aiDifficulty: 'medium',
    hintText: '12 号位跨中心直击上翼，打开连跳通道！',
    board: makeBoard([12, 10, 13, 15, 16, 17], [9, 7, 6, 4, 2, 1]),
    forceGoldenEgg: true,
  },
  {
    id: 15,
    chapter: 2,
    title: '连跳新星试炼',
    subtitle: '7对7 中盘混战，赢限定称号',
    difficulty: 2,
    parTurns: 6,
    baseCoins: 210,
    aiDifficulty: 'medium',
    hintText: '先手用 11 号位吃掉中心 9，建立中轴双子纵深优势！',
    board: makeBoard([10, 11, 12, 14, 16, 17, 18], [9, 6, 4, 5, 3, 1, 2]),
    chest: {
      chestId: 'chest_15',
      name: '【宝箱 3】中期成长锚点礼盒',
      summary: '悔棋卡 ×2 + 提示卡 ×1 + 称号「连跳新星」',
      undoCards: 2,
      hintCards: 1,
      titleReward: '连跳新星',
      teaserNote: '已解锁专属称号【连跳新星】，冲向第 20 关解锁永久连跳特效！',
    },
  },
  {
    id: 16,
    chapter: 2,
    title: '中轴绞杀',
    subtitle: '7对7 纵贯中路的战术对决',
    difficulty: 2,
    parTurns: 6,
    baseCoins: 215,
    aiDifficulty: 'medium',
    hintText: '切勿盲目送子，利用 14→11→7 连续纵深推进！',
    board: makeBoard([10, 11, 13, 14, 15, 16, 18], [9, 8, 5, 4, 3, 2, 0]),
  },
  {
    id: 17,
    chapter: 2,
    title: '翼侧反击',
    subtitle: '7对7 左翼诱敌右翼穿插',
    difficulty: 3,
    parTurns: 6,
    baseCoins: 225,
    aiDifficulty: 'medium',
    hintText: '12 号位跨过中心 9 直落 6 号位，随后横扫上排！',
    board: makeBoard([11, 12, 13, 14, 15, 16, 17], [9, 7, 5, 4, 2, 1, 0]),
  },
  {
    id: 18,
    chapter: 2,
    title: '沙漏风暴',
    subtitle: '8对8 高密度交错混战',
    difficulty: 3,
    parTurns: 7,
    baseCoins: 235,
    aiDifficulty: 'medium',
    hintText: '8对8 密集混战期，先破中心 9 号位再防对手反跳！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 18], [9, 7, 5, 4, 3, 2, 1, 0]),
  },
  {
    id: 19,
    chapter: 2,
    title: '金翼诱饵',
    subtitle: '8对8 精准计算双步连杀',
    difficulty: 3,
    parTurns: 7,
    baseCoins: 245,
    aiDifficulty: 'medium',
    hintText: '优先保留下排后援，用 10 号位穿过中心切断敌方左右翼联系！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 17, 18], [9, 6, 5, 4, 3, 2, 1, 0]),
    forceGoldenEgg: true,
  },
  {
    id: 20,
    chapter: 2,
    title: '第二章 Boss · 沙漏领主',
    subtitle: '8对8 敌占中心强阵，赢永久连跳特效！',
    difficulty: 3,
    parTurns: 8,
    baseCoins: 280,
    aiDifficulty: 'medium',
    isBoss: true,
    hintText: 'Boss 坐镇中心 9 号位！10 号位先吃 9 占 8，紧接着联动全军合围！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17], [9, 6, 7, 5, 4, 3, 1, 0]),
    chest: {
      chestId: 'chest_20',
      name: '【宝箱 4】第二章 Boss 臻藏箱',
      summary: '永久连跳特效（果汁/落叶狂潮）+ 500 金币',
      coins: 500,
      permanentComboVfx: true,
      teaserNote: '永久高燃连跳粒子特效已激活！去微信好友榜炫耀你的战绩吧！',
    },
  },

  // ============ CHAPTER 3 (Lv.21 ~ Lv.30) ============
  {
    id: 21,
    chapter: 3,
    title: '终章启幕',
    subtitle: '8对8 残局阵型转换',
    difficulty: 3,
    parTurns: 8,
    baseCoins: 260,
    aiDifficulty: 'medium',
    hintText: '用 11 号位沿中轴突破，保持 13/15 两翼策应！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 18], [9, 6, 8, 5, 4, 3, 2, 1]),
  },
  {
    id: 22,
    chapter: 3,
    title: '步步紧逼',
    subtitle: '9对8 阵地战压制推进',
    difficulty: 3,
    parTurns: 8,
    baseCoins: 270,
    aiDifficulty: 'medium',
    hintText: '子力占优，抢占中心咽喉后逐步压缩敌军活动空间！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [8, 7, 5, 4, 3, 2, 1, 0]),
  },
  {
    id: 23,
    chapter: 3,
    title: '蝴蝶破茧',
    subtitle: '9对8 全盘标准阵微调实战',
    difficulty: 3,
    parTurns: 8,
    baseCoins: 280,
    aiDifficulty: 'medium',
    hintText: '利用 12 号位反击 9 号位，切入敌阵右翼！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [9, 8, 7, 5, 4, 3, 2, 1]),
  },
  {
    id: 24,
    chapter: 3,
    title: '孤影穿林',
    subtitle: '六连绝技再现江湖',
    difficulty: 3,
    parTurns: 1,
    baseCoins: 290,
    aiDifficulty: 'hard',
    hintText: '从 18 号位一口气打出 18→16→10→8→6→0→2 史诗六连！',
    board: makeBoard([18, 14, 15], [17, 13, 9, 7, 3, 1]),
    forceGoldenEgg: true,
  },
  {
    id: 25,
    chapter: 3,
    title: '终章前哨战',
    subtitle: '9对9 满盘残局，距永久皮肤仅剩 5 关！',
    difficulty: 3,
    parTurns: 9,
    baseCoins: 320,
    aiDifficulty: 'medium',
    hintText: '标准满盘对垒！11 号位先吃中心 9，开启 9v9 大决战！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [9, 6, 8, 5, 4, 3, 2, 1, 0]),
    chest: {
      chestId: 'chest_25',
      name: '【宝箱 5】终章前哨大礼包',
      summary: '悔棋卡 ×3 + 提示卡 ×2 + 800 金币',
      undoCards: 3,
      hintCards: 2,
      coins: 800,
      teaserNote: '距离永久解锁【卡皮巴拉 VS 小鳄鱼】仅剩最后 5 关！',
    },
  },
  {
    id: 26,
    chapter: 3,
    title: '左右互搏',
    subtitle: '9对9 咽喉双向拉锯战',
    difficulty: 3,
    parTurns: 9,
    baseCoins: 310,
    aiDifficulty: 'medium',
    hintText: '先手用 12 号位吃 9 占 6，打乱对手左翼队列！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [9, 7, 8, 5, 4, 3, 2, 1, 0]),
  },
  {
    id: 27,
    chapter: 3,
    title: '中盘大决战',
    subtitle: '9对9 标准开局完整博弈',
    difficulty: 3,
    parTurns: 10,
    baseCoins: 320,
    aiDifficulty: 'medium',
    hintText: '双方均势满编开局，稳控中心 9 号位是制胜关键！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [0, 1, 2, 3, 4, 5, 6, 7, 8]),
  },
  {
    id: 28,
    chapter: 3,
    title: '双翼绞杀阵',
    subtitle: '9对9 高压进攻阵型破解',
    difficulty: 3,
    parTurns: 10,
    baseCoins: 340,
    aiDifficulty: 'medium',
    hintText: '10 号位率先跳吃中心 9，随后用中轴棋子持续施压！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [9, 6, 7, 5, 4, 3, 2, 1, 0]),
  },
  {
    id: 29,
    chapter: 3,
    title: '棋圣门前',
    subtitle: '9对9 终极战前最后考验',
    difficulty: 3,
    parTurns: 10,
    baseCoins: 360,
    aiDifficulty: 'medium',
    hintText: '善用提示卡寻找隐藏连跳，一举拿下通往终极 Boss 的门票！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [9, 6, 8, 5, 4, 3, 2, 1, 0]),
  },
  {
    id: 30,
    chapter: 3,
    title: '终极 Boss · 残局棋圣',
    subtitle: '9对9 敌占中枢决战，通关永久领卡皮巴拉！',
    difficulty: 3,
    parTurns: 12,
    baseCoins: 500,
    aiDifficulty: 'medium',
    isBoss: true,
    hintText: '终极一战！从 10 号位跃过中心 9 奇袭 8 号位，步步蚕食荣登残局棋圣！',
    board: makeBoard([10, 11, 12, 13, 14, 15, 16, 17, 18], [9, 6, 7, 5, 4, 3, 2, 1, 0]),
    chest: {
      chestId: 'chest_30',
      name: '【终极宝箱】毕业棋圣盛典',
      summary: '永久解锁【卡皮巴拉 VS 小鳄鱼】+ 头像框「残局棋圣」',
      permanentSkin: 'pet',
      avatarFrameReward: '残局棋圣',
      coins: 1000,
      showVictoryPoster: true,
      teaserNote: '恭喜通关全部 30 关！已生成你的专属毕业战绩海报，快去微信分享！',
    },
  },
];

export function getPuzzleById(id: number): EndgamePuzzle | undefined {
  return PUZZLES.find((p) => p.id === id);
}
