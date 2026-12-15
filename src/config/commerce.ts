import { ThemeId } from './themes';

export interface RankTier {
  id: string;
  name: string;
  minRating: number;
  color: string;
  badgeText: string;
}

export const RANK_TIERS: readonly RankTier[] = [
  { id: 'bronze', name: '青铜新秀', minRating: 0, color: '#B07D56', badgeText: '铜' },
  { id: 'silver', name: '白银巧手', minRating: 1100, color: '#7D8E9B', badgeText: '银' },
  { id: 'gold', name: '黄金弈客', minRating: 1250, color: '#D99B26', badgeText: '金' },
  { id: 'platinum', name: '铂金智将', minRating: 1450, color: '#3E9EA8', badgeText: '铂' },
  { id: 'diamond', name: '钻石棋魂', minRating: 1700, color: '#4B74D9', badgeText: '钻' },
  { id: 'master', name: '宗师国手', minRating: 2000, color: '#C84B31', badgeText: '宗' },
  { id: 'saint', name: '蝴蝶棋圣', minRating: 2400, color: '#D49A2A', badgeText: '圣' },
];

export function getRankForRating(rating: number): RankTier {
  let current = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (rating >= tier.minRating) current = tier;
  }
  return current;
}

export interface CheckInDay {
  day: number;
  label: string;
  rewardText: string;
  coins?: number;
  undoCards?: number;
  hintCards?: number;
  skinUnlock?: ThemeId;
}

export const CHECK_IN_REWARDS: readonly CheckInDay[] = [
  { day: 1, label: '第1天', rewardText: '金币 ×150', coins: 150 },
  { day: 2, label: '第2天', rewardText: '悔棋卡 ×2', undoCards: 2 },
  { day: 3, label: '第3天', rewardText: '金币 ×250', coins: 250 },
  { day: 4, label: '第4天', rewardText: '提示卡 ×2', hintCards: 2 },
  { day: 5, label: '第5天', rewardText: '金币 ×350', coins: 350 },
  { day: 6, label: '第6天', rewardText: '道具礼包', undoCards: 2, hintCards: 2 },
  { day: 7, label: '第7天', rewardText: '萌宠皮肤/600币', coins: 600, skinUnlock: 'pet' },
];

export interface DailyTaskDef {
  id: string;
  title: string;
  target: number;
  rewardCoins: number;
  rewardPassXp: number;
}

export const DAILY_TASKS: readonly DailyTaskDef[] = [
  { id: 'play_1', title: '完成 1 局任意对战', target: 1, rewardCoins: 120, rewardPassXp: 40 },
  { id: 'combo_2', title: '局内触发 1 次 2 连跳以上', target: 1, rewardCoins: 150, rewardPassXp: 50 },
  { id: 'puzzle_1', title: '通关 1 个残局挑战', target: 1, rewardCoins: 180, rewardPassXp: 60 },
  { id: 'watch_ad', title: '观看 1 次激励视频', target: 1, rewardCoins: 200, rewardPassXp: 50 },
];

export interface PassLevelReward {
  level: number;
  xpRequired: number;
  rewardText: string;
  coins?: number;
  undoCards?: number;
  skinUnlock?: ThemeId;
}

export const PASS_LEVELS: readonly PassLevelReward[] = [
  { level: 1, xpRequired: 0, rewardText: '金币 ×100', coins: 100 },
  { level: 2, xpRequired: 80, rewardText: '悔棋卡 ×3', undoCards: 3 },
  { level: 3, xpRequired: 180, rewardText: '夏日甜品皮肤', skinUnlock: 'dessert' },
  { level: 4, xpRequired: 300, rewardText: '金币 ×400', coins: 400 },
  { level: 5, xpRequired: 450, rewardText: '国潮福运皮肤', skinUnlock: 'guochao' },
];

export const IN_GAME_EMOTES = [
  { id: 'nice', label: '妙手!', text: '这步走得漂亮！' },
  { id: 'sweat', label: '危!', text: '差点被连跳清盘！' },
  { id: 'cool', label: '看招', text: '准备接我的连跳吧！' },
  { id: 'gg', label: '承让', text: '好局，再来一盘！' },
] as const;
