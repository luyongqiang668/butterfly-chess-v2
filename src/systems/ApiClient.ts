import { APP_CONFIG, applyRemoteAppConfig, RemoteAppConfig } from '../config/gameSystems';
import { PlatformAdapter } from '../platform/PlatformAdapter';
import { AdManager } from './AdManager';
import { AnalyticsEvent } from './Analytics';
import { PlayerProfile, Store } from './Store';

declare const wx:
  | {
      login?: (opts: {
        success?: (res: { code?: string }) => void;
        fail?: () => void;
      }) => void;
      request?: (opts: {
        url: string;
        method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
        data?: unknown;
        header?: Record<string, string>;
        timeout?: number;
        success?: (res: { statusCode: number; data: unknown }) => void;
        fail?: (err: unknown) => void;
      }) => void;
    }
  | undefined;

const CLIENT_ID_KEY = 'butterfly_chess_v2_client_id';
const PLAYER_ID_KEY = 'butterfly_chess_v2_player_id';

export interface CloudAnnouncement {
  id: number;
  title: string;
  content: string;
  created_at: number;
}

export interface MatchReportPayload {
  mode: string;
  levelId?: number;
  result: 'win' | 'loss' | 'draw';
  stars?: number;
  turns?: number;
  captures?: number;
  maxCombo: number;
  durationSec?: number;
  coinsEarned: number;
  skinId: string;
}

/**
 * Unified backend API client supporting both WeChat Mini Game (`wx.request`)
 * and Web (`fetch`), with automatic graceful offline fallback when hosted on
 * static GitHub Pages or when no backend server is configured.
 */
export class ApiClient {
  private platform: PlatformAdapter;
  private baseUrl: string | null = null;
  private connected = false;
  private clientId: string;
  private playerId: string | null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private latestAnnouncement: CloudAnnouncement | null = null;
  private statusListeners: ((info: { connected: boolean; playerId: string | null; baseUrl: string | null }) => void)[] = [];

  constructor(platform: PlatformAdapter) {
    this.platform = platform;
    this.clientId = this.loadOrCreateClientId();
    this.playerId = platform.getStorage(PLAYER_ID_KEY);
    this.baseUrl = this.resolveBaseUrl();
  }

  private loadOrCreateClientId(): string {
    const existing = this.platform.getStorage(CLIENT_ID_KEY);
    if (existing) return existing;
    const generated = `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    this.platform.setStorage(CLIENT_ID_KEY, generated);
    return generated;
  }

  private resolveBaseUrl(): string | null {
    const configured = (APP_CONFIG.api_base_url || '').trim().replace(/\/+$/, '');
    if (configured) return configured;

    // On Web, auto-detect same-origin backend unless running on static GitHub Pages or file://
    if (this.platform.name === 'web' && typeof window !== 'undefined' && window.location) {
      const { protocol, hostname } = window.location;
      const isHttp = protocol === 'http:' || protocol === 'https:';
      const isStaticGithubPages = hostname.endsWith('.github.io');
      if (isHttp && !isStaticGithubPages) {
        return '';
      }
    }
    return null;
  }

  isConnected(): boolean {
    return this.connected;
  }

  getPlayerId(): string | null {
    return this.playerId;
  }

  getBaseUrl(): string | null {
    return this.baseUrl;
  }

  getLatestAnnouncement(): CloudAnnouncement | null {
    return this.latestAnnouncement;
  }

  onStatusChange(cb: (info: { connected: boolean; playerId: string | null; baseUrl: string | null }) => void): void {
    this.statusListeners.push(cb);
  }

  private notifyStatus(): void {
    const snapshot = { connected: this.connected, playerId: this.playerId, baseUrl: this.baseUrl };
    this.statusListeners.forEach((fn) => fn(snapshot));
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    endpoint: string,
    body?: unknown
  ): Promise<T | null> {
    if (this.baseUrl === null) return null;
    const url = `${this.baseUrl}${endpoint}`;

    if (this.platform.name === 'wechat' && typeof wx !== 'undefined' && wx?.request) {
      return new Promise<T | null>((resolve) => {
        wx.request!({
          url,
          method,
          data: body,
          header: { 'Content-Type': 'application/json' },
          timeout: 4000,
          success: (res) => {
            if (res.statusCode >= 200 && res.statusCode < 300 && res.data && typeof res.data === 'object') {
              resolve(res.data as T);
            } else {
              resolve(null);
            }
          },
          fail: () => resolve(null),
        });
      });
    }

    if (typeof fetch !== 'function') return null;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      const res = await fetch(url, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller?.signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  private getWeChatLoginCode(): Promise<string | null> {
    if (this.platform.name !== 'wechat' || typeof wx === 'undefined' || !wx?.login) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      wx.login!({
        success: (res) => resolve(res.code || null),
        fail: () => resolve(null),
      });
    });
  }

  async init(store: Store, adManager: AdManager, onConfigApplied?: () => void): Promise<void> {
    if (this.baseUrl === null) {
      this.connected = false;
      this.notifyStatus();
      return;
    }

    const health = await this.requestJson<{ ok?: boolean }>('GET', '/api/health');
    if (!health?.ok) {
      this.connected = false;
      this.notifyStatus();
      return;
    }

    this.connected = true;
    const wxCode = await this.getWeChatLoginCode();

    const loginRes = await this.requestJson<{
      ok?: boolean;
      playerId?: string;
      config?: Partial<RemoteAppConfig>;
    }>('POST', '/api/auth/login', {
      clientId: this.clientId,
      wxCode: wxCode || undefined,
      nickname: store.profile.nickname,
      province: store.profile.province,
    });

    if (loginRes?.ok && loginRes.playerId) {
      this.playerId = loginRes.playerId;
      this.platform.setStorage(PLAYER_ID_KEY, loginRes.playerId);
      if (loginRes.config) {
        applyRemoteAppConfig(loginRes.config);
        adManager.setAdEnabled(Boolean(loginRes.config.ad_enabled));
        if (typeof loginRes.config.daily_ad_limit === 'number') {
          adManager.setDailyLimit(loginRes.config.daily_ad_limit);
        }
        onConfigApplied?.();
      }
      this.platform.logApiCall('CloudSync', `已连接后端 · 玩家ID=${loginRes.playerId}`);
      this.notifyStatus();

      // Pull active announcements & push current local profile
      const cfgRes = await this.requestJson<{
        ok?: boolean;
        announcements?: CloudAnnouncement[];
      }>('GET', '/api/config');
      if (cfgRes?.ok && Array.isArray(cfgRes.announcements) && cfgRes.announcements.length > 0) {
        this.latestAnnouncement = cfgRes.announcements[0];
      }

      void this.syncProfileNow(store.profile);
    } else {
      this.notifyStatus();
    }
  }

  scheduleProfileSync(profile: PlayerProfile): void {
    if (!this.connected || !this.playerId) return;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.syncProfileNow(profile);
    }, 700);
  }

  async syncProfileNow(profile: PlayerProfile): Promise<void> {
    if (!this.connected || !this.playerId) return;
    await this.requestJson('PUT', `/api/player/${encodeURIComponent(this.playerId)}/sync`, {
      profile,
    });
  }

  reportMatch(nickname: string, payload: MatchReportPayload): void {
    if (!this.connected || !this.playerId) return;
    void this.requestJson('POST', '/api/matches', {
      playerId: this.playerId,
      nickname,
      ...payload,
    });
  }

  reportEvent(ev: AnalyticsEvent): void {
    if (!this.connected) return;
    void this.requestJson('POST', '/api/analytics/events', {
      playerId: this.playerId || this.clientId,
      id: ev.id,
      params: ev.params,
      timestamp: ev.timestamp,
    });
  }

  syncRoomCreate(params: {
    roomCode: string;
    hostName: string;
    rulePreset: string;
    starterChoice: string;
    themeId: string;
  }): void {
    if (!this.connected) return;
    void this.requestJson('POST', '/api/rooms', {
      ...params,
      hostId: this.playerId || this.clientId,
    });
  }

  syncRoomJoin(roomCode: string, guest: { id: string; nickname: string }): void {
    if (!this.connected) return;
    void this.requestJson('POST', `/api/rooms/${encodeURIComponent(roomCode)}/join`, {
      guestId: guest.id,
      guestName: guest.nickname,
    });
  }
}
