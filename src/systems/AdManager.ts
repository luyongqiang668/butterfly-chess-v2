import { AdSlotId, APP_CONFIG, GAME_SYSTEMS } from '../config/gameSystems';
import { PlatformAdapter } from '../platform/PlatformAdapter';
import { Analytics } from './Analytics';

const DAILY_AD_STORAGE_KEY = 'butterfly_chess_v1_daily_ad_cap';

interface DailyAdRecord {
  date: string;
  count: number;
}

export interface AdTriggerCallbacks {
  onShowSimulatedAd?: (sceneId: AdSlotId, label: string, onComplete: () => void) => void;
  onNotify?: (msg: string) => void;
}

/**
 * Unified V1.0/V2.0 AdManager (PRD Section 1.2).
 * - V1.0 default (ad_enabled = false): zero ad popups, routes strictly to onFallback()
 *   (free claim or WeChat friend share).
 * - V2.0 (ad_enabled = true): invokes wx.createRewardedVideoAd with automatic zero-crash
 *   onError/no-fill fallback that grants reward directly and shows friendly toast.
 * - Enforces daily ad limit (15/day); automatically switches to WeChat share mode once hit.
 */
export class AdManager {
  private platform: PlatformAdapter;
  private analytics: Analytics;
  private adEnabled: boolean;
  private dailyLimit: number;
  private simulateErrorOnce = false;
  private callbacks: AdTriggerCallbacks = {};

  constructor(platform: PlatformAdapter, analytics: Analytics) {
    this.platform = platform;
    this.analytics = analytics;
    this.adEnabled = APP_CONFIG.ad_enabled;
    this.dailyLimit = GAME_SYSTEMS.version_strategy.daily_ad_limit ?? 15;
  }

  setCallbacks(cb: AdTriggerCallbacks): void {
    this.callbacks = cb;
  }

  isAdEnabled(): boolean {
    return this.adEnabled;
  }

  /**
   * Allows remote config sync (or QA hot-toggle) to flip V1.0 <-> V2.0 at runtime.
   */
  setAdEnabled(enabled: boolean): void {
    this.adEnabled = enabled;
    this.platform.logApiCall(
      'RemoteConfig.ad_enabled',
      `${enabled} (${enabled ? 'V2.0 广告变现态' : 'V1.0 零广告增长态'})`
    );
  }

  setDailyLimit(limit: number): void {
    if (Number.isFinite(limit) && limit > 0) {
      this.dailyLimit = Math.round(limit);
    }
  }

  setSimulateAdErrorOnce(flag: boolean): void {
    this.simulateErrorOnce = flag;
  }

  private todayKey(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  getDailyAdCount(): number {
    const raw = this.platform.getStorage(DAILY_AD_STORAGE_KEY);
    if (!raw) return 0;
    try {
      const rec = JSON.parse(raw) as DailyAdRecord;
      if (rec.date === this.todayKey()) return rec.count || 0;
    } catch {
      // ignore
    }
    return 0;
  }

  getDailyLimit(): number {
    return this.dailyLimit;
  }

  private incrementDailyAdCount(): number {
    const next = this.getDailyAdCount() + 1;
    const rec: DailyAdRecord = { date: this.todayKey(), count: next };
    this.platform.setStorage(DAILY_AD_STORAGE_KEY, JSON.stringify(rec));
    return next;
  }

  isDailyLimitReached(): boolean {
    return this.getDailyAdCount() >= this.dailyLimit;
  }

  /**
   * Returns whether this slot will currently run in V1/fallback (no-ad) mode.
   */
  isFallbackMode(): boolean {
    return !this.adEnabled || this.isDailyLimitReached();
  }

  getSlotLabel(sceneId: AdSlotId, extra?: { multiplier?: number }): string {
    const useFallback = this.isFallbackMode();
    if (sceneId === 'SL_SETTLEMENT_ROULETTE') {
      const m = extra?.multiplier ? ` ×${extra.multiplier}` : '暴击';
      return useFallback ? `免费领${m}（分享可炫耀）` : `看视频领${m}`;
    }
    if (sceneId === 'SL_IN_GAME_HINT') {
      return useFallback ? '分享好友领提示' : '看视频领提示';
    }
    if (sceneId === 'SL_IN_GAME_UNDO') {
      return useFallback ? '分享好友领悔棋' : '看视频领悔棋';
    }
    if (sceneId === 'SL_BOSS_SKIP_OR_REVIVE') {
      return useFallback ? '分享好友助力跳关' : '看视频跳关/复活';
    }
    return useFallback ? '免费领取' : '看视频领取';
  }

  /**
   * Core PRD 1.2 unified entry:
   * AdManager.showRewardedVideo(sceneId, onSuccess, onFallback)
   */
  showRewardedVideo(
    sceneId: AdSlotId,
    onSuccess: () => void,
    onFallback: () => void,
    displayLabel?: string
  ): void {
    // Rule 1: V1.0 default (ad_enabled === false) -> direct fallback without error
    if (!this.adEnabled) {
      this.platform.logApiCall(
        'AdManager.showRewardedVideo',
        `scene=${sceneId} -> V1.0 ad_enabled=false, 自动走 onFallback()`
      );
      onFallback();
      return;
    }

    // Rule 3: Daily ad cap (15/day) -> auto downgrade to WeChat share fallback
    if (this.isDailyLimitReached()) {
      this.platform.logApiCall(
        'AdManager.showRewardedVideo',
        `scene=${sceneId} -> 今日已达上限 ${this.dailyLimit}/${this.dailyLimit}，自动切回微信分享`
      );
      this.callbacks.onNotify?.('今日观看已达上限，已为您切换好友分享模式');
      onFallback();
      return;
    }

    // V2.0 Active Rewarded Video Flow
    const unitId = APP_CONFIG.ad_unit_ids[sceneId] ?? 'adunit-reserved';
    this.analytics.track('ad_show', {
      ad_scene: sceneId,
      ad_unit_id: unitId,
      daily_index: this.getDailyAdCount() + 1,
    });

    // Simulate / handle ad load failure gracefully (Rule 2: never error/block!)
    if (this.simulateErrorOnce) {
      this.simulateErrorOnce = false;
      this.platform.logApiCall(
        'AdManager.onError',
        `scene=${sceneId} 无广告填充 -> 自动兜底发放奖励`
      );
      this.callbacks.onNotify?.('今日福利已直接为您开启');
      onSuccess();
      return;
    }

    const completeSuccess = () => {
      this.incrementDailyAdCount();
      onSuccess();
    };

    if (this.platform.name === 'wechat') {
      this.platform
        .showRewardedVideoAd(sceneId)
        .then((ended) => {
          if (ended) {
            completeSuccess();
          } else {
            this.callbacks.onNotify?.('看完视频即可领取奖励哦');
          }
        })
        .catch(() => {
          // Rule 2 strict no-crash guarantee
          this.callbacks.onNotify?.('今日福利已直接为您开启');
          completeSuccess();
        });
      return;
    }

    // Web preview V2.0 simulated ad modal
    if (this.callbacks.onShowSimulatedAd) {
      this.platform.showRewardedVideoAd(sceneId);
      this.callbacks.onShowSimulatedAd(sceneId, displayLabel ?? this.getSlotLabel(sceneId), completeSuccess);
    } else {
      completeSuccess();
    }
  }
}
