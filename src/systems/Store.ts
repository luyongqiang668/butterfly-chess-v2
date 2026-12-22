import { CHECK_IN_REWARDS, DAILY_TASKS, PASS_LEVELS } from '../config/commerce';
import { GAME_SYSTEMS } from '../config/gameSystems';
import { ThemeId } from '../config/themes';
import { NodeChestReward } from '../core/puzzles';
import { PlatformAdapter } from '../platform/PlatformAdapter';
import { Analytics } from './Analytics';

export interface PlayerProfile {
  nickname: string;
  coins: number;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak: number;
  campaignStreak: number; // PRD 2.2 Streak Flame Bonus (resets on loss/quit)
  maxCombo: number;
  selectedTheme: ThemeId;
  unlockedThemes: ThemeId[];
  petTrialUntilMs: number; // Lv.10 24h trial card
  skinChargePercent: number; // PRD 2.2 Silhouette charge bar (0..100, +12% per level)
  permanentComboVfx: boolean; // Lv.20 permanent juice/leaf combo VFX
  titles: string[]; // e.g., '连跳新星'
  activeTitle: string;
  avatarFrames: string[]; // e.g., '残局棋圣'
  activeAvatarFrame: string;
  adProgress: Record<string, number>;
  inviteProgress: Record<string, number>;
  skinMastery: Record<string, number>;
  undoCards: number;
  undoShards: number; // PRD 3.1 Golden Egg: 3 shards -> 1 undo card
  hintCards: number;
  checkInStep: number;
  checkedInToday: boolean;
  taskProgress: Record<string, number>;
  taskClaimed: Record<string, boolean>;
  passXp: number;
  passClaimed: number[];
  puzzleStars: Record<number, number>;
  endgameStars: Record<number, number>;
  claimedChests: number[];
  highestClearedLevel: number;
  province: string;
  provinceTodayCount: number;
  weeklyClears: number;
  soundEnabled: boolean;
  bgmEnabled: boolean;
  seenRulesGuide: boolean;
}

const STORAGE_KEY = 'butterfly_chess_v2_profile';

function defaultProfile(): PlayerProfile {
  return {
    nickname: '蝴蝶棋手',
    coins: 420,
    rating: 1120,
    wins: 0,
    losses: 0,
    draws: 0,
    winStreak: 0,
    campaignStreak: 0,
    maxCombo: 0,
    selectedTheme: 'fruit',
    unlockedThemes: ['fruit'],
    petTrialUntilMs: 0,
    skinChargePercent: 16,
    permanentComboVfx: false,
    titles: [],
    activeTitle: '',
    avatarFrames: [],
    activeAvatarFrame: '',
    adProgress: { pet: 0, dessert: 0 },
    inviteProgress: { pet: 0 },
    skinMastery: { fruit: 10, pet: 0, guochao: 0, dessert: 0 },
    undoCards: 3,
    undoShards: 0,
    hintCards: 3,
    checkInStep: 0,
    checkedInToday: false,
    taskProgress: { play_1: 0, combo_2: 0, puzzle_1: 0, watch_ad: 0 },
    taskClaimed: {},
    passXp: 35,
    passClaimed: [],
    puzzleStars: {},
    endgameStars: {},
    claimedChests: [],
    highestClearedLevel: 0,
    province: '广东',
    provinceTodayCount: 0,
    weeklyClears: 0,
    soundEnabled: true,
    bgmEnabled: true,
    seenRulesGuide: false,
  };
}

export interface StoreCloudHooks {
  onSave?: (profile: PlayerProfile) => void;
  onMatchEnd?: (payload: {
    mode: string;
    levelId?: number;
    result: 'win' | 'loss' | 'draw';
    stars?: number;
    maxCombo: number;
    coinsEarned: number;
    skinId: string;
  }) => void;
}

export class Store {
  public profile: PlayerProfile;
  private platform: PlatformAdapter;
  private analytics: Analytics;
  private cloudHooks: StoreCloudHooks = {};

  constructor(platform: PlatformAdapter, analytics: Analytics) {
    this.platform = platform;
    this.analytics = analytics;
    this.profile = defaultProfile();
    const raw = platform.getStorage(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        this.profile = { ...defaultProfile(), ...parsed };
      } catch {
        // fallback to default
      }
    }
  }

  setCloudHooks(hooks: StoreCloudHooks): void {
    this.cloudHooks = hooks;
  }

  save(): void {
    this.platform.setStorage(STORAGE_KEY, JSON.stringify(this.profile));
    this.cloudHooks.onSave?.(this.profile);
  }

  isThemeUnlocked(id: ThemeId): boolean {
    if (this.profile.unlockedThemes.includes(id)) return true;
    if (id === 'pet' && this.profile.petTrialUntilMs > Date.now()) return true;
    return false;
  }

  isPetTrialActive(): boolean {
    return !this.profile.unlockedThemes.includes('pet') && this.profile.petTrialUntilMs > Date.now();
  }

  selectTheme(id: ThemeId): boolean {
    if (!this.isThemeUnlocked(id)) return false;
    this.profile.selectedTheme = id;
    this.save();
    return true;
  }

  unlockTheme(
    id: ThemeId,
    source: 'ad' | 'invite' | 'coins' | 'purchase' | 'pass' | 'checkin' | 'campaign_chest' | 'charge_bar'
  ): boolean {
    if (this.profile.unlockedThemes.includes(id)) return false;
    this.profile.unlockedThemes.push(id);
    this.profile.selectedTheme = id;
    this.save();
    this.analytics.track('skin_unlock', { skin_id: id, unlock_source: source });
    return true;
  }

  addCoins(amount: number): void {
    this.profile.coins = Math.max(0, this.profile.coins + amount);
    this.save();
  }

  spendCoins(amount: number): boolean {
    if (this.profile.coins < amount) return false;
    this.profile.coins -= amount;
    this.save();
    return true;
  }

  addUndoShard(): { synthesized: boolean; shards: number } {
    this.profile.undoShards += 1;
    let synthesized = false;
    if (this.profile.undoShards >= 3) {
      this.profile.undoShards -= 3;
      this.profile.undoCards += 1;
      synthesized = true;
    }
    this.save();
    return { synthesized, shards: this.profile.undoShards };
  }

  /**
   * Increment silhouette skin charge bar by +12% per level clear (PRD 2.2).
   */
  advanceSkinCharge(): {
    prevPercent: number;
    nextPercent: number;
    targetSkin: ThemeId;
    unlockedNow: boolean;
  } {
    const targetSkin: ThemeId = !this.profile.unlockedThemes.includes('pet')
      ? 'pet'
      : !this.profile.unlockedThemes.includes('dessert')
        ? 'dessert'
        : 'guochao';

    const inc = GAME_SYSTEMS.victory_juice_sequence.phase_2_settlement_pop.skin_fill_increment_percent;
    const prevPercent = this.profile.skinChargePercent;
    let nextPercent = Math.min(100, prevPercent + inc);
    let unlockedNow = false;

    if (nextPercent >= 100 && !this.profile.unlockedThemes.includes(targetSkin)) {
      this.unlockTheme(targetSkin, 'charge_bar');
      unlockedNow = true;
      nextPercent = 100;
    }
    this.profile.skinChargePercent = unlockedNow ? 0 : nextPercent;
    this.save();
    return { prevPercent, nextPercent, targetSkin, unlockedNow };
  }

  claimNodeChest(levelId: number, chest: NodeChestReward): boolean {
    if (this.profile.claimedChests.includes(levelId)) return false;
    this.profile.claimedChests.push(levelId);
    if (chest.coins) this.profile.coins += chest.coins;
    if (chest.undoCards) this.profile.undoCards += chest.undoCards;
    if (chest.hintCards) this.profile.hintCards += chest.hintCards;
    if (chest.trialSkin) {
      this.profile.petTrialUntilMs = Date.now() + chest.trialSkin.hours * 3600 * 1000;
    }
    if (chest.permanentSkin) {
      this.unlockTheme(chest.permanentSkin, 'campaign_chest');
    }
    if (chest.titleReward && !this.profile.titles.includes(chest.titleReward)) {
      this.profile.titles.push(chest.titleReward);
      this.profile.activeTitle = chest.titleReward;
    }
    if (chest.avatarFrameReward && !this.profile.avatarFrames.includes(chest.avatarFrameReward)) {
      this.profile.avatarFrames.push(chest.avatarFrameReward);
      this.profile.activeAvatarFrame = chest.avatarFrameReward;
    }
    if (chest.permanentComboVfx) {
      this.profile.permanentComboVfx = true;
    }
    this.save();
    return true;
  }

  resetCampaignStreak(): void {
    if (this.profile.campaignStreak !== 0) {
      this.profile.campaignStreak = 0;
      this.save();
    }
  }

  setProvince(prov: string): void {
    this.profile.province = prov;
    this.save();
  }

  addPassXp(xp: number): void {
    this.profile.passXp += xp;
    this.save();
  }

  getPassLevel(): number {
    let lv = 1;
    for (const p of PASS_LEVELS) {
      if (this.profile.passXp >= p.xpRequired) lv = p.level;
    }
    return lv;
  }

  recordTaskProgress(taskId: string, delta = 1): void {
    const def = DAILY_TASKS.find((t) => t.id === taskId);
    if (!def) return;
    const prev = this.profile.taskProgress[taskId] ?? 0;
    this.profile.taskProgress[taskId] = Math.min(def.target, prev + delta);
    this.save();
  }

  claimTask(taskId: string): { coins: number; passXp: number } | null {
    const def = DAILY_TASKS.find((t) => t.id === taskId);
    if (!def) return null;
    if (this.profile.taskClaimed[taskId]) return null;
    if ((this.profile.taskProgress[taskId] ?? 0) < def.target) return null;

    this.profile.taskClaimed[taskId] = true;
    this.profile.coins += def.rewardCoins;
    this.profile.passXp += def.rewardPassXp;
    this.save();
    return { coins: def.rewardCoins, passXp: def.rewardPassXp };
  }

  claimCheckIn(): { day: number; rewardText: string; unlockedSkin?: ThemeId } | null {
    if (this.profile.checkedInToday) return null;
    const nextIdx = this.profile.checkInStep % CHECK_IN_REWARDS.length;
    const reward = CHECK_IN_REWARDS[nextIdx];
    this.profile.checkInStep = Math.min(7, this.profile.checkInStep + 1);
    this.profile.checkedInToday = true;

    let unlockedSkin: ThemeId | undefined;
    if (reward.skinUnlock && !this.profile.unlockedThemes.includes(reward.skinUnlock)) {
      this.unlockTheme(reward.skinUnlock, 'checkin');
      unlockedSkin = reward.skinUnlock;
    } else if (reward.coins) {
      this.profile.coins += reward.coins;
    }
    if (reward.undoCards) this.profile.undoCards += reward.undoCards;
    if (reward.hintCards) this.profile.hintCards += reward.hintCards;
    this.profile.passXp += 35;
    this.save();
    return { day: reward.day, rewardText: reward.rewardText, unlockedSkin };
  }

  claimPassLevel(level: number): { rewardText: string; unlockedSkin?: ThemeId } | null {
    const def = PASS_LEVELS.find((p) => p.level === level);
    if (!def) return null;
    if (this.profile.passClaimed.includes(level)) return null;
    if (this.profile.passXp < def.xpRequired) return null;

    this.profile.passClaimed.push(level);
    let unlockedSkin: ThemeId | undefined;
    if (def.coins) this.profile.coins += def.coins;
    if (def.undoCards) this.profile.undoCards += def.undoCards;
    if (def.skinUnlock && !this.profile.unlockedThemes.includes(def.skinUnlock)) {
      this.unlockTheme(def.skinUnlock, 'pass');
      unlockedSkin = def.skinUnlock;
    }
    this.save();
    return { rewardText: def.rewardText, unlockedSkin };
  }

  recordMatchEnd(params: {
    mode: string;
    result: 'win' | 'loss' | 'draw';
    maxCombo: number;
    puzzleId?: number;
    puzzleStars?: number;
    endgameId?: number;
    endgameStars?: number;
    customCoins?: number; // When campaign roulette/formula handles coins directly
  }): {
    coinsEarned: number;
    ratingDelta: number;
    passXpEarned: number;
    prevHighestLevel: number;
  } {
    const isCampaign = params.mode === 'campaign' || params.mode === 'puzzle';
    const isEndgame = params.mode === 'endgame';
    const theme = this.profile.selectedTheme;
    const prevHighestLevel = this.profile.highestClearedLevel;
    this.profile.skinMastery[theme] = (this.profile.skinMastery[theme] ?? 0) + (params.result === 'win' ? 15 : 6);
    if (params.maxCombo > this.profile.maxCombo) this.profile.maxCombo = params.maxCombo;

    let coinsEarned = params.customCoins ?? 30;
    let ratingDelta = 0;
    let passXpEarned = 20;

    if (params.result === 'win') {
      this.profile.wins += 1;
      this.profile.winStreak += 1;
      if (isCampaign) {
        this.profile.campaignStreak += 1;
        this.profile.provinceTodayCount += 1;
        this.profile.weeklyClears += 1;
      }
      if (params.customCoins === undefined) {
        coinsEarned = params.mode === 'ranked' ? 120 : isCampaign || isEndgame ? 100 : 80;
        coinsEarned += Math.min(params.maxCombo * 15, 90);
      }
      ratingDelta = params.mode === 'ranked' ? 28 + Math.min(this.profile.winStreak * 4, 20) : 0;
      passXpEarned = 45;
    } else if (params.result === 'loss') {
      this.profile.losses += 1;
      this.profile.winStreak = 0;
      if (isCampaign) this.profile.campaignStreak = 0;
      coinsEarned = params.customCoins ?? 25;
      ratingDelta = params.mode === 'ranked' ? -14 : 0;
      passXpEarned = 18;
    } else {
      this.profile.draws += 1;
      coinsEarned = params.customCoins ?? 45;
      ratingDelta = params.mode === 'ranked' ? 5 : 0;
      passXpEarned = 25;
    }

    if (isCampaign && params.puzzleId && params.puzzleStars && params.result === 'win') {
      const prev = this.profile.puzzleStars[params.puzzleId] ?? 0;
      this.profile.puzzleStars[params.puzzleId] = Math.max(prev, params.puzzleStars);
      if (params.puzzleId > this.profile.highestClearedLevel) {
        this.profile.highestClearedLevel = params.puzzleId;
      }
      this.recordTaskProgress('puzzle_1', 1);
      this.platform.setUserCloudStorage(this.profile.highestClearedLevel, this.getTotalPuzzleStars());
    }

    if (isEndgame && params.endgameId && params.endgameStars && params.result === 'win') {
      const prev = this.profile.endgameStars[params.endgameId] ?? 0;
      this.profile.endgameStars[params.endgameId] = Math.max(prev, params.endgameStars);
      this.recordTaskProgress('puzzle_1', 1);
    }

    this.profile.coins += coinsEarned;
    this.profile.rating = Math.max(900, this.profile.rating + ratingDelta);
    this.profile.passXp += passXpEarned;
    this.recordTaskProgress('play_1', 1);
    this.save();

    this.cloudHooks.onMatchEnd?.({
      mode: params.mode,
      levelId: params.puzzleId ?? params.endgameId ?? 0,
      result: params.result,
      stars: params.puzzleStars ?? params.endgameStars ?? 0,
      maxCombo: params.maxCombo,
      coinsEarned,
      skinId: theme,
    });

    return { coinsEarned, ratingDelta, passXpEarned, prevHighestLevel };
  }

  getTotalPuzzleStars(): number {
    return Object.values(this.profile.puzzleStars).reduce((a, b) => a + b, 0);
  }

  getTotalEndgameStars(): number {
    return Object.values(this.profile.endgameStars).reduce((a, b) => a + b, 0);
  }

  getClearedEndgameCount(): number {
    return Object.values(this.profile.endgameStars).filter((s) => s > 0).length;
  }
}
