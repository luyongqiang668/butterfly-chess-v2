import appConfigJson from './app_config.json';
import gameSystemsJson from './game_systems_v1.json';

export type AdSlotId =
  | 'SL_SETTLEMENT_ROULETTE'
  | 'SL_IN_GAME_HINT'
  | 'SL_IN_GAME_UNDO'
  | 'SL_BOSS_SKIP_OR_REVIVE';

export interface DynamicTitleRule {
  condition: string;
  badge: string;
  color: string;
}

export interface GameSystemsConfig {
  version_strategy: {
    current_phase: string;
    ad_enabled: boolean;
    daily_ad_limit: number;
    fallback_action_in_v1: string;
  };
  ad_slots_reserved: Record<AdSlotId, { type: string; v1_mode: string }>;
  victory_juice_sequence: {
    phase_1_finishing_blow: {
      slow_motion_scale: number;
      slow_motion_duration_ms: number;
      screen_shake_intensity: number;
      haptic_pattern: string[];
      surviving_pieces_to_coins: {
        enabled: boolean;
        interval_ms: number;
        pitch_step_up: number;
      };
    };
    phase_2_settlement_pop: {
      dynamic_titles: DynamicTitleRule[];
      skin_fill_increment_percent: number;
      skin_fill_animation_ms: number;
      roulette_multipliers: number[];
    };
    phase_3_seamless_next_level: {
      skip_lobby_transition: boolean;
      piece_drop_in_duration_ms: number;
      piece_drop_stagger_ms: number;
    };
  };
  single_level_rewards: {
    star_coin_bonus: { '1_star': number; '2_star': number; '3_star': number };
    win_streak_bonus: number[];
    golden_piece_egg: {
      spawn_chance: number;
      trigger_condition: string;
      reward_type: string;
    };
  };
}

export interface RemoteAppConfig {
  app_version: string;
  remote_phase: string;
  api_base_url?: string;
  ad_enabled: boolean;
  daily_ad_limit: number;
  ad_unit_ids: Record<AdSlotId, string>;
}

export const GAME_SYSTEMS: GameSystemsConfig = gameSystemsJson as GameSystemsConfig;
export const APP_CONFIG: RemoteAppConfig = {
  ...(appConfigJson as RemoteAppConfig),
  ad_enabled: Boolean(appConfigJson.ad_enabled && gameSystemsJson.version_strategy.ad_enabled),
};

export function applyRemoteAppConfig(remote: Partial<RemoteAppConfig>): void {
  if (typeof remote.app_version === 'string') APP_CONFIG.app_version = remote.app_version;
  if (typeof remote.remote_phase === 'string') APP_CONFIG.remote_phase = remote.remote_phase;
  if (typeof remote.ad_enabled === 'boolean') APP_CONFIG.ad_enabled = remote.ad_enabled;
  if (typeof remote.daily_ad_limit === 'number' && remote.daily_ad_limit > 0) {
    APP_CONFIG.daily_ad_limit = remote.daily_ad_limit;
  }
  if (remote.ad_unit_ids && typeof remote.ad_unit_ids === 'object') {
    APP_CONFIG.ad_unit_ids = {
      ...APP_CONFIG.ad_unit_ids,
      ...remote.ad_unit_ids,
    };
  }
}

/**
 * Pure formula from PRD Section 3.1:
 * TotalCoins = BaseCoins * (1 + StarBonus + StreakBonus) * RouletteMultiplier
 */
export function computeLevelRewardCoins(params: {
  baseCoins: number;
  stars: 1 | 2 | 3;
  winStreak: number; // consecutive clears including this one (>=1)
  rouletteMultiplier: number;
}): {
  starBonus: number;
  streakBonus: number;
  baseSubtotal: number;
  totalCoins: number;
} {
  const starMap = GAME_SYSTEMS.single_level_rewards.star_coin_bonus;
  const starBonus = params.stars === 3 ? starMap['3_star'] : params.stars === 2 ? starMap['2_star'] : starMap['1_star'];

  const streakTable = GAME_SYSTEMS.single_level_rewards.win_streak_bonus;
  // streak=1 -> index 0 (0.0); streak=2 -> index 1 (+0.1); ... streak>=5 -> index 4 (+0.5)
  const streakIdx = Math.max(0, Math.min(streakTable.length - 1, params.winStreak - 1));
  const streakBonus = streakTable[streakIdx] ?? 0;

  const baseSubtotal = Math.round(params.baseCoins * (1 + starBonus + streakBonus));
  const totalCoins = Math.round(params.baseCoins * (1 + starBonus + streakBonus) * params.rouletteMultiplier);
  return { starBonus, streakBonus, baseSubtotal, totalCoins };
}

/**
 * Evaluate PRD Section 2.2 dynamic victory badge stamp.
 */
export function evaluateVictoryStamp(stats: {
  maxCombo: number;
  playerLost: number;
  playerLeft: number;
  durationSec: number;
}): { badge: string; color: string } {
  const rules = GAME_SYSTEMS.victory_juice_sequence.phase_2_settlement_pop.dynamic_titles;
  for (const r of rules) {
    if (r.condition === 'max_combo >= 3' && stats.maxCombo >= 3) return { badge: r.badge, color: r.color };
    if (r.condition === 'player_lost == 0' && stats.playerLost === 0) return { badge: r.badge, color: r.color };
    if (r.condition === 'player_left == 1' && stats.playerLeft === 1) return { badge: r.badge, color: r.color };
    if (r.condition === 'duration_sec <= 12' && stats.durationSec <= 12) return { badge: r.badge, color: r.color };
    if (r.condition === 'default') return { badge: r.badge, color: r.color };
  }
  return { badge: '漂亮绝杀·步步为营', color: '#52C41A' };
}
