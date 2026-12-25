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
    void this.createOnlineRoom(params);
  }

  syncRoomJoin(roomCode: string, guest: { id: string; nickname: string }): void {
    if (!this.connected) return;
    void this.requestJson('POST', `/api/rooms/${encodeURIComponent(roomCode)}/join`, {
      guestId: guest.id,
      guestName: guest.nickname,
    });
  }

  getEffectivePlayerId(): string {
    return this.playerId || this.clientId;
  }

  async createOnlineRoom(params: {
    roomCode: string;
    hostName: string;
    rulePreset: string;
    starterChoice: string;
    themeId: string;
  }): Promise<{ ok: boolean; mySeat: 1 | 2; room: OnlineRoomSnapshot } | null> {
    if (!this.connected) return null;
    return this.requestJson<{ ok: boolean; mySeat: 1 | 2; room: OnlineRoomSnapshot }>('POST', '/api/rooms', {
      ...params,
      hostId: this.getEffectivePlayerId(),
    });
  }

  async joinOnlineRoom(
    roomCode: string,
    nickname: string
  ): Promise<{ ok: boolean; mySeat?: 1 | 2; room?: OnlineRoomSnapshot; error?: string } | null> {
    if (!this.connected) return null;
    return this.requestRawJson('POST', `/api/rooms/${encodeURIComponent(roomCode)}/join`, {
      guestId: this.getEffectivePlayerId(),
      guestName: nickname,
    });
  }

  async fetchOnlineRoom(roomCode: string): Promise<OnlineRoomSnapshot | null> {
    if (!this.connected) return null;
    const res = await this.requestJson<{ ok?: boolean; room?: OnlineRoomSnapshot }>(
      'GET',
      `/api/rooms/${encodeURIComponent(roomCode)}`
    );
    return res?.ok && res.room ? res.room : null;
  }

  async startOnlineRoom(
    roomCode: string
  ): Promise<{ ok: boolean; room?: OnlineRoomSnapshot; error?: string } | null> {
    if (!this.connected) return null;
    return this.requestRawJson('POST', `/api/rooms/${encodeURIComponent(roomCode)}/start`, {
      playerId: this.getEffectivePlayerId(),
    });
  }

  async submitOnlineMove(
    roomCode: string,
    from: number,
    to: number,
    expectedSeq: number
  ): Promise<{ ok: boolean; room?: OnlineRoomSnapshot; error?: string } | null> {
    if (!this.connected) return null;
    return this.requestRawJson('POST', `/api/rooms/${encodeURIComponent(roomCode)}/move`, {
      playerId: this.getEffectivePlayerId(),
      from,
      to,
      expectedSeq,
    });
  }

  async sendOnlineEmote(roomCode: string, text: string): Promise<void> {
    if (!this.connected) return;
    await this.requestJson('POST', `/api/rooms/${encodeURIComponent(roomCode)}/emote`, {
      playerId: this.getEffectivePlayerId(),
      text,
    });
  }

  async resignOnlineRoom(roomCode: string): Promise<OnlineRoomSnapshot | null> {
    if (!this.connected) return null;
    const res = await this.requestJson<{ ok?: boolean; room?: OnlineRoomSnapshot }>(
      'POST',
      `/api/rooms/${encodeURIComponent(roomCode)}/resign`,
      { playerId: this.getEffectivePlayerId() }
    );
    return res?.ok && res.room ? res.room : null;
  }

  async rematchOnlineRoom(roomCode: string): Promise<OnlineRoomSnapshot | null> {
    if (!this.connected) return null;
    const res = await this.requestJson<{ ok?: boolean; room?: OnlineRoomSnapshot }>(
      'POST',
      `/api/rooms/${encodeURIComponent(roomCode)}/rematch`,
      { playerId: this.getEffectivePlayerId() }
    );
    return res?.ok && res.room ? res.room : null;
  }

  private async requestRawJson<T>(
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
          timeout: 4500,
          success: (res) => {
            if (res.data && typeof res.data === 'object') resolve(res.data as T);
            else resolve(null);
          },
          fail: () => resolve(null),
        });
      });
    }
    if (typeof fetch !== 'function') return null;
    try {
      const res = await fetch(url, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  /**
   * Real-time room subscription:
   * - Uses native SSE (`EventSource`) on Web for instant <20ms move/join/emote push.
   * - Runs adaptive polling fallback (850ms on WeChat Mini Game or when SSE unavailable,
   *   4000ms drift-check while SSE is active) so both Web and WeChat stay rock-solid.
   */
  subscribeOnlineRoom(
    roomCode: string,
    onUpdate: (snapshot: OnlineRoomSnapshot) => void,
    onClosed?: () => void
  ): () => void {
    if (!this.connected || this.baseUrl === null) return () => {};

    let stopped = false;
    let sseOpen = false;
    let es: EventSource | null = null;

    if (this.platform.name === 'web' && typeof EventSource !== 'undefined') {
      try {
        es = new EventSource(`${this.baseUrl}/api/rooms/${encodeURIComponent(roomCode)}/stream`);
        es.onopen = () => {
          sseOpen = true;
        };
        es.onerror = () => {
          sseOpen = false;
        };
        es.addEventListener('room_state', (ev) => {
          if (stopped) return;
          try {
            const snap = JSON.parse((ev as MessageEvent).data) as OnlineRoomSnapshot;
            onUpdate(snap);
          } catch {
            // ignore malformed event
          }
        });
        es.addEventListener('room_closed', () => {
          if (!stopped) onClosed?.();
        });
      } catch {
        sseOpen = false;
      }
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      if (stopped) return;
      const snap = await this.fetchOnlineRoom(roomCode);
      if (stopped) return;
      if (snap) {
        onUpdate(snap);
      }
      timer = setTimeout(poll, sseOpen ? 4000 : 850);
    };
    timer = setTimeout(poll, sseOpen ? 3500 : 800);

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (es) {
        try {
          es.close();
        } catch {
          // ignore
        }
      }
    };
  }
}

export interface OnlineRoomMoveRecord {
  seq: number;
  player: 1 | 2;
  from: number;
  to: number;
  captured: number | null;
  comboContinued: boolean;
  comboCount: number;
  ts: number;
}

export interface OnlineRoomEmote {
  seq: number;
  player: 1 | 2;
  text: string;
  ts: number;
}

export interface OnlineRoomSnapshot {
  room_code: string;
  host_id: string;
  host_name: string;
  guest_id: string | null;
  guest_name: string | null;
  rule_preset: 'classic' | 'timed90' | 'capture5' | string;
  starter_choice: 'host' | 'guest' | 'random' | string;
  theme_id: string;
  status: 'waiting' | 'ready' | 'playing' | 'finished';
  board: (0 | 1 | 2)[];
  current_player: 1 | 2;
  combo_piece: number | null;
  combo_count: number;
  turn_count: number;
  moves_since_capture: number;
  p1_captured: number;
  p2_captured: number;
  game_status: string;
  winner: number | null;
  win_reason: string;
  move_seq: number;
  last_move: OnlineRoomMoveRecord | null;
  emote: OnlineRoomEmote | null;
  match_started_at: number;
  time_limit_sec: number;
  server_now: number;
}
