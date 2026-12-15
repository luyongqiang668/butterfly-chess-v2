import { AIDifficulty } from './ai';
import { NodeChestReward } from './puzzles';
import { Player } from './topology';

/**
 * Campaign level objective types inspired by Tiantian Aixiaochu (step-limited goals)
 * and Lianliankan (countdown time-attack with capture time bonuses).
 * Every campaign level plays on the FULL standard 9 vs 9 Butterfly Chess board.
 */
export type CampaignGoalType =
  | 'capture_target' // Full 9v9: capture N enemy pieces (and optional combo) within maxTurns
  | 'timed_capture' // Full 9v9: capture N enemy pieces before countdown expires (+time on capture)
  | 'timed_victory' // Full 9v9: win full match (annihilation/stalemate) before countdown expires
  | 'annihilation'; // Full 9v9: win full match within maxTurns (Boss / milestone showdown)

export interface CampaignLevel {
  id: number;
  chapter: 1 | 2 | 3;
  title: string;
  subtitle: string;
  goalType: CampaignGoalType;
  targetCaptures?: number;
  minCombo?: number;
  maxTurns?: number;
  timeLimitSec?: number;
  /** Remaining turns (for step-limited) or remaining seconds (for timed) required for 3★ */
  star3Threshold: number;
  /** Remaining turns or remaining seconds required for 2★ */
  star2Threshold: number;
  baseCoins: number;
  aiDifficulty: AIDifficulty;
  isBoss?: boolean;
  chest?: NodeChestReward;
  forceGoldenEgg?: boolean;
}

export const CAPTURE_TIME_BONUS_SEC = 5;
export const COMBO_EXTRA_TIME_BONUS_SEC = 3;
export const RESCUE_EXTRA_TURNS = 5;
export const RESCUE_EXTRA_SECONDS = 30;

/**
 * 30-Level Full-Board Campaign (完整版 9v9 蝴蝶棋冲关模式):
 * - Chapter 1 (Lv.1~10): 启程牧场 — 新手友好 AI + 吃子目标 + 首次限时竞速 + 第10关 Boss
 * - Chapter 2 (Lv.11~20): 疾风峡谷 — 进阶节奏 + 连跳目标 + 限时全胜 + 第20关 Boss
 * - Chapter 3 (Lv.21~30): 棋圣之巅 — 高阶全歼决战 + 棋圣 AI + 第30关 终极 Boss
 */
export const CAMPAIGN_LEVELS: readonly CampaignLevel[] = [
  // ============ CHAPTER 1: 启程牧场 (Lv.1 ~ Lv.10) ============
  {
    id: 1,
    chapter: 1,
    title: '初战告捷',
    subtitle: '完整 9v9 开局 · 限步吃掉 3 枚敌子',
    goalType: 'capture_target',
    targetCaptures: 3,
    maxTurns: 16,
    star3Threshold: 8,
    star2Threshold: 4,
    baseCoins: 60,
    aiDifficulty: 'rookie',
  },
  {
    id: 2,
    chapter: 1,
    title: '步步为营',
    subtitle: '完整 9v9 开局 · 限步吃掉 4 枚敌子',
    goalType: 'capture_target',
    targetCaptures: 4,
    maxTurns: 18,
    star3Threshold: 8,
    star2Threshold: 4,
    baseCoins: 75,
    aiDifficulty: 'rookie',
    forceGoldenEgg: true,
  },
  {
    id: 3,
    chapter: 1,
    title: '极速开局',
    subtitle: '连连看竞速 · 75 秒内吃掉 4 子（吃子+5秒）',
    goalType: 'timed_capture',
    targetCaptures: 4,
    timeLimitSec: 75,
    star3Threshold: 30,
    star2Threshold: 15,
    baseCoins: 90,
    aiDifficulty: 'rookie',
  },
  {
    id: 4,
    chapter: 1,
    title: '连跳初试',
    subtitle: '吃掉 4 枚敌子并打出 1 次双连跳',
    goalType: 'capture_target',
    targetCaptures: 4,
    minCombo: 2,
    maxTurns: 20,
    star3Threshold: 8,
    star2Threshold: 4,
    baseCoins: 105,
    aiDifficulty: 'rookie',
  },
  {
    id: 5,
    chapter: 1,
    title: '牧场小考',
    subtitle: '限步吃掉 5 枚敌子 · 开启首个节点宝箱',
    goalType: 'capture_target',
    targetCaptures: 5,
    maxTurns: 20,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 120,
    aiDifficulty: 'rookie',
    forceGoldenEgg: true,
    chest: {
      chestId: 'chest_5',
      name: '【宝箱 1】初出茅庐补给箱',
      summary: '悔棋卡 ×1 + 提示卡 ×1 + 150 金币',
      undoCards: 1,
      hintCards: 1,
      coins: 150,
      teaserNote: '预告：击败第 10 关 BOSS 即可领取【卡皮巴拉】24h 体验卡！',
    },
  },
  {
    id: 6,
    chapter: 1,
    title: '疾风冲刺',
    subtitle: '85 秒内吃掉 5 枚敌子，稳控中心枢纽',
    goalType: 'timed_capture',
    targetCaptures: 5,
    timeLimitSec: 85,
    star3Threshold: 32,
    star2Threshold: 15,
    baseCoins: 130,
    aiDifficulty: 'easy',
  },
  {
    id: 7,
    chapter: 1,
    title: '双翼压制',
    subtitle: '限 22 步内吃掉 6 枚敌子',
    goalType: 'capture_target',
    targetCaptures: 6,
    maxTurns: 22,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 140,
    aiDifficulty: 'easy',
  },
  {
    id: 8,
    chapter: 1,
    title: '连击狂欢',
    subtitle: '吃掉 6 子并打出 1 次双连跳',
    goalType: 'capture_target',
    targetCaptures: 6,
    minCombo: 2,
    maxTurns: 24,
    star3Threshold: 8,
    star2Threshold: 4,
    baseCoins: 150,
    aiDifficulty: 'easy',
    forceGoldenEgg: true,
  },
  {
    id: 9,
    chapter: 1,
    title: '速战速决',
    subtitle: '90 秒限时竞速 · 吃掉 6 枚敌子',
    goalType: 'timed_capture',
    targetCaptures: 6,
    timeLimitSec: 90,
    star3Threshold: 32,
    star2Threshold: 15,
    baseCoins: 160,
    aiDifficulty: 'easy',
  },
  {
    id: 10,
    chapter: 1,
    title: '第一章 BOSS · 牧场守卫',
    subtitle: '完整 9v9 决战！击败对手领卡皮巴拉试用',
    goalType: 'annihilation',
    maxTurns: 34,
    star3Threshold: 10,
    star2Threshold: 4,
    baseCoins: 200,
    aiDifficulty: 'easy',
    isBoss: true,
    chest: {
      chestId: 'chest_10',
      name: '【宝箱 2】第一章 BOSS 秘宝',
      summary: '卡皮巴拉皮肤（24h 体验卡）+ 300 金币',
      coins: 300,
      trialSkin: { id: 'pet', hours: 24 },
      teaserNote: '卡皮巴拉 24h 体验已激活！通关第 30 关可永久解锁！',
    },
  },

  // ============ CHAPTER 2: 疾风峡谷 (Lv.11 ~ Lv.20) ============
  {
    id: 11,
    chapter: 2,
    title: '峡谷奇袭',
    subtitle: '限 20 步吃掉 6 枚敌子，节奏提速',
    goalType: 'capture_target',
    targetCaptures: 6,
    maxTurns: 20,
    star3Threshold: 6,
    star2Threshold: 3,
    baseCoins: 170,
    aiDifficulty: 'easy',
  },
  {
    id: 12,
    chapter: 2,
    title: '倒计时风暴',
    subtitle: '80 秒限时竞速 · 吃掉 6 枚敌子',
    goalType: 'timed_capture',
    targetCaptures: 6,
    timeLimitSec: 80,
    star3Threshold: 28,
    star2Threshold: 12,
    baseCoins: 180,
    aiDifficulty: 'easy',
  },
  {
    id: 13,
    chapter: 2,
    title: '中枢争夺',
    subtitle: '限 24 步吃掉 7 枚敌子，争夺 9 号中心',
    goalType: 'capture_target',
    targetCaptures: 7,
    maxTurns: 24,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 190,
    aiDifficulty: 'easy',
  },
  {
    id: 14,
    chapter: 2,
    title: '连跳风暴',
    subtitle: '吃掉 6 子并触发 1 次双连跳（进阶 AI）',
    goalType: 'capture_target',
    targetCaptures: 6,
    minCombo: 2,
    maxTurns: 24,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 200,
    aiDifficulty: 'medium',
    forceGoldenEgg: true,
  },
  {
    id: 15,
    chapter: 2,
    title: '峡谷里程碑',
    subtitle: '完整 9v9 歼灭战 · 赢限定称号「连跳新星」',
    goalType: 'annihilation',
    maxTurns: 32,
    star3Threshold: 9,
    star2Threshold: 4,
    baseCoins: 220,
    aiDifficulty: 'easy',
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
    title: '限时清扫',
    subtitle: '85 秒内吃掉 7 枚敌子（吃子加时）',
    goalType: 'timed_capture',
    targetCaptures: 7,
    timeLimitSec: 85,
    star3Threshold: 28,
    star2Threshold: 12,
    baseCoins: 225,
    aiDifficulty: 'medium',
  },
  {
    id: 17,
    chapter: 2,
    title: '铁壁合围',
    subtitle: '限 22 步吃掉 7 枚敌子，攻破进阶防线',
    goalType: 'capture_target',
    targetCaptures: 7,
    maxTurns: 22,
    star3Threshold: 6,
    star2Threshold: 3,
    baseCoins: 235,
    aiDifficulty: 'medium',
  },
  {
    id: 18,
    chapter: 2,
    title: '闪电决胜',
    subtitle: '限时 115 秒完整击败对手！',
    goalType: 'timed_victory',
    timeLimitSec: 115,
    star3Threshold: 38,
    star2Threshold: 18,
    baseCoins: 245,
    aiDifficulty: 'easy',
  },
  {
    id: 19,
    chapter: 2,
    title: '黄金连杀',
    subtitle: '吃掉 7 子并完成 1 次双连跳',
    goalType: 'capture_target',
    targetCaptures: 7,
    minCombo: 2,
    maxTurns: 25,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 255,
    aiDifficulty: 'medium',
    forceGoldenEgg: true,
  },
  {
    id: 20,
    chapter: 2,
    title: '第二章 BOSS · 峡谷统帅',
    subtitle: '完整 9v9 巅峰对决 · 赢永久连跳特效！',
    goalType: 'annihilation',
    maxTurns: 30,
    star3Threshold: 8,
    star2Threshold: 3,
    baseCoins: 300,
    aiDifficulty: 'medium',
    isBoss: true,
    chest: {
      chestId: 'chest_20',
      name: '【宝箱 4】第二章 BOSS 臻藏箱',
      summary: '永久连跳特效（果汁/落叶狂潮）+ 500 金币',
      coins: 500,
      permanentComboVfx: true,
      teaserNote: '永久高燃连跳粒子特效已激活！去微信好友榜炫耀你的战绩吧！',
    },
  },

  // ============ CHAPTER 3: 棋圣之巅 (Lv.21 ~ Lv.30) ============
  {
    id: 21,
    chapter: 3,
    title: '巅峰启程',
    subtitle: '限 20 步吃掉 7 枚敌子，步步精准',
    goalType: 'capture_target',
    targetCaptures: 7,
    maxTurns: 20,
    star3Threshold: 5,
    star2Threshold: 2,
    baseCoins: 270,
    aiDifficulty: 'medium',
  },
  {
    id: 22,
    chapter: 3,
    title: '分秒必争',
    subtitle: '75 秒限时吃掉 7 枚敌子',
    goalType: 'timed_capture',
    targetCaptures: 7,
    timeLimitSec: 75,
    star3Threshold: 25,
    star2Threshold: 10,
    baseCoins: 280,
    aiDifficulty: 'medium',
  },
  {
    id: 23,
    chapter: 3,
    title: '全面压制',
    subtitle: '限 28 步完整击败对手',
    goalType: 'annihilation',
    maxTurns: 28,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 290,
    aiDifficulty: 'medium',
  },
  {
    id: 24,
    chapter: 3,
    title: '极速歼灭',
    subtitle: '限时 110 秒完整击败进阶智将',
    goalType: 'timed_victory',
    timeLimitSec: 110,
    star3Threshold: 35,
    star2Threshold: 15,
    baseCoins: 300,
    aiDifficulty: 'medium',
    forceGoldenEgg: true,
  },
  {
    id: 25,
    chapter: 3,
    title: '终章前哨战',
    subtitle: '限 28 步完整决胜 · 距永久皮肤仅剩 5 关！',
    goalType: 'annihilation',
    maxTurns: 28,
    star3Threshold: 7,
    star2Threshold: 3,
    baseCoins: 330,
    aiDifficulty: 'medium',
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
    title: '连跳宗师',
    subtitle: '吃掉 8 子并完成 1 次双连跳',
    goalType: 'capture_target',
    targetCaptures: 8,
    minCombo: 2,
    maxTurns: 26,
    star3Threshold: 6,
    star2Threshold: 3,
    baseCoins: 320,
    aiDifficulty: 'medium',
  },
  {
    id: 27,
    chapter: 3,
    title: '限时突围',
    subtitle: '限时 100 秒完整击败对手',
    goalType: 'timed_victory',
    timeLimitSec: 100,
    star3Threshold: 30,
    star2Threshold: 12,
    baseCoins: 340,
    aiDifficulty: 'medium',
  },
  {
    id: 28,
    chapter: 3,
    title: '高压决战',
    subtitle: '限 30 步迎战棋圣 AI，全盘博弈',
    goalType: 'annihilation',
    maxTurns: 30,
    star3Threshold: 8,
    star2Threshold: 3,
    baseCoins: 360,
    aiDifficulty: 'hard',
  },
  {
    id: 29,
    chapter: 3,
    title: '棋圣门前',
    subtitle: '限时 115 秒击败棋圣 AI，直通终极战',
    goalType: 'timed_victory',
    timeLimitSec: 115,
    star3Threshold: 35,
    star2Threshold: 15,
    baseCoins: 380,
    aiDifficulty: 'hard',
  },
  {
    id: 30,
    chapter: 3,
    title: '终极 BOSS · 蝴蝶棋圣',
    subtitle: '完整 9v9 终极决战 · 通关永久领卡皮巴拉！',
    goalType: 'annihilation',
    maxTurns: 32,
    star3Threshold: 8,
    star2Threshold: 3,
    baseCoins: 500,
    aiDifficulty: 'hard',
    isBoss: true,
    chest: {
      chestId: 'chest_30',
      name: '【终极宝箱】毕业棋圣盛典',
      summary: '永久解锁【卡皮巴拉 VS 小鳄鱼】+ 头像框「蝴蝶棋圣」',
      permanentSkin: 'pet',
      avatarFrameReward: '蝴蝶棋圣',
      coins: 1000,
      showVictoryPoster: true,
      teaserNote: '恭喜通关全部 30 关！已生成你的专属毕业战绩海报，快去微信分享！',
    },
  },
];

export function getCampaignLevelById(id: number): CampaignLevel | undefined {
  return CAMPAIGN_LEVELS.find((l) => l.id === id);
}

export function isTimedCampaignLevel(lv: CampaignLevel): boolean {
  return lv.goalType === 'timed_capture' || lv.goalType === 'timed_victory';
}

export function getCampaignModeBadge(lv: CampaignLevel): { label: string; color: string } {
  if (lv.isBoss) return { label: 'BOSS', color: '#C83E2B' };
  switch (lv.goalType) {
    case 'capture_target':
      return { label: lv.minCombo ? '连跳' : '吃子', color: '#E26B38' };
    case 'timed_capture':
      return { label: '限时', color: '#2E86DE' };
    case 'timed_victory':
      return { label: '竞速', color: '#7D4CC8' };
    case 'annihilation':
      return { label: '歼灭', color: '#D67D15' };
  }
}

export function formatCampaignGoalText(lv: CampaignLevel): string {
  const comboPart = lv.minCombo ? ` + ${lv.minCombo}连跳` : '';
  switch (lv.goalType) {
    case 'capture_target':
      return `吃掉 ${lv.targetCaptures ?? 4} 枚敌子${comboPart}`;
    case 'timed_capture':
      return `限时吃掉 ${lv.targetCaptures ?? 4} 枚敌子${comboPart}`;
    case 'timed_victory':
      return '限时击败对手（全歼或困毙）';
    case 'annihilation':
      return '击败对手（吃光敌子或困毙）';
  }
}

export function formatCampaignLimitText(lv: CampaignLevel): string {
  if (isTimedCampaignLevel(lv)) {
    return `倒计时 ${lv.timeLimitSec ?? 90} 秒（吃子 +${CAPTURE_TIME_BONUS_SEC}秒）`;
  }
  return `限定 ${lv.maxTurns ?? 24} 步内达成`;
}

export function formatCampaignStar3Text(lv: CampaignLevel): string {
  if (isTimedCampaignLevel(lv)) {
    return `剩余 ≥ ${lv.star3Threshold} 秒获 3★`;
  }
  return `剩余 ≥ ${lv.star3Threshold} 步获 3★`;
}

/**
 * Evaluate whether a campaign level's victory goal has been reached.
 * Winning the full board (annihilation or stalemate) ALWAYS counts as clearing the level!
 */
export function isCampaignGoalMet(
  lv: CampaignLevel,
  stats: { p1Captured: number; maxCombo: number; winner: Player | 'draw' | null }
): boolean {
  if (stats.winner === 1) return true;
  if (lv.goalType === 'capture_target' || lv.goalType === 'timed_capture') {
    const needCaps = lv.targetCaptures ?? 4;
    const capOk = stats.p1Captured >= needCaps;
    const comboOk = lv.minCombo ? stats.maxCombo >= lv.minCombo : true;
    return capOk && comboOk;
  }
  return false;
}

export function computeCampaignStars(
  lv: CampaignLevel,
  stats: { remainingTurns: number; remainingSec: number; undosUsed: number }
): 1 | 2 | 3 {
  const metric = isTimedCampaignLevel(lv) ? stats.remainingSec : stats.remainingTurns;
  if (metric >= lv.star3Threshold && stats.undosUsed === 0) return 3;
  if (metric >= lv.star2Threshold) return 2;
  return 1;
}
