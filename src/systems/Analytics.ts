import { PlatformAdapter } from '../platform/PlatformAdapter';

export type AnalyticsEventId =
  | 'game_start'
  | 'ad_show'
  | 'combo_jump'
  | 'skin_unlock'
  | 'game_end';

export interface AnalyticsEvent {
  id: AnalyticsEventId;
  name: string;
  timestamp: number;
  timeStr: string;
  params: Record<string, string | number | boolean>;
}

const EVENT_NAMES: Record<AnalyticsEventId, string> = {
  game_start: '对局开始',
  ad_show: '广告触发',
  combo_jump: '连跳发生',
  skin_unlock: '皮肤解锁',
  game_end: '对局结算',
};

const STORAGE_KEY = 'butterfly_chess_v2_analytics';

export class Analytics {
  private events: AnalyticsEvent[] = [];
  private listeners: ((ev: AnalyticsEvent) => void)[] = [];
  private platform: PlatformAdapter;

  constructor(platform: PlatformAdapter) {
    this.platform = platform;
    const raw = platform.getStorage(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.events = parsed.slice(-80);
      } catch {
        // ignore corrupted storage
      }
    }
  }

  track(id: AnalyticsEventId, params: Record<string, string | number | boolean>): AnalyticsEvent {
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const ev: AnalyticsEvent = {
      id,
      name: EVENT_NAMES[id],
      timestamp: Date.now(),
      timeStr,
      params,
    };
    this.events.push(ev);
    if (this.events.length > 80) this.events.shift();
    this.platform.setStorage(STORAGE_KEY, JSON.stringify(this.events));
    this.platform.logApiCall(`track:${id}`, JSON.stringify(params));
    this.listeners.forEach((fn) => fn(ev));
    return ev;
  }

  getEvents(): readonly AnalyticsEvent[] {
    return this.events;
  }

  getSummary(): Record<AnalyticsEventId, number> {
    const counts: Record<AnalyticsEventId, number> = {
      game_start: 0,
      ad_show: 0,
      combo_jump: 0,
      skin_unlock: 0,
      game_end: 0,
    };
    for (const e of this.events) {
      counts[e.id] = (counts[e.id] ?? 0) + 1;
    }
    return counts;
  }

  clear(): void {
    this.events = [];
    this.platform.setStorage(STORAGE_KEY, '[]');
  }

  onEvent(cb: (ev: AnalyticsEvent) => void): void {
    this.listeners.push(cb);
  }
}
