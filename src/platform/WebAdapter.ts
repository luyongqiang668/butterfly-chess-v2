import { CanvasLike, ImageLike, PlatformAdapter, TouchPoint } from './PlatformAdapter';

export interface ApiLogEntry {
  time: string;
  api: string;
  detail: string;
}

export class WebAdapter implements PlatformAdapter {
  readonly name = 'web' as const;
  private canvas: HTMLCanvasElement;
  private downListeners: ((pt: TouchPoint) => void)[] = [];
  private moveListeners: ((pt: TouchPoint) => void)[] = [];
  private upListeners: ((pt: TouchPoint) => void)[] = [];
  private apiLogListeners: ((entry: ApiLogEntry) => void)[] = [];
  private isPointerDown = false;
  private width = 390;
  private height = 800;
  private dpr = 2;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.syncSize();

    const getPoint = (clientX: number, clientY: number): TouchPoint => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.isPointerDown = true;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const pt = getPoint(e.clientX, e.clientY);
      this.downListeners.forEach((fn) => fn(pt));
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isPointerDown) return;
      e.preventDefault();
      const pt = getPoint(e.clientX, e.clientY);
      this.moveListeners.forEach((fn) => fn(pt));
    });

    const finish = (e: PointerEvent) => {
      if (!this.isPointerDown) return;
      this.isPointerDown = false;
      e.preventDefault();
      const pt = getPoint(e.clientX, e.clientY);
      this.upListeners.forEach((fn) => fn(pt));
    };

    this.canvas.addEventListener('pointerup', finish);
    this.canvas.addEventListener('pointercancel', finish);
  }

  private syncSize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.width = Math.max(300, Math.round(rect.width || 390));
    this.height = Math.max(520, Math.round(rect.height || 780));
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  getCanvas(): CanvasLike {
    return this.canvas;
  }

  getViewportSize() {
    return { width: this.width, height: this.height, dpr: this.dpr };
  }

  onResize(cb: () => void): void {
    const handle = () => {
      const prevW = this.width;
      const prevH = this.height;
      this.syncSize();
      if (this.width !== prevW || this.height !== prevH) cb();
    };
    window.addEventListener('resize', handle);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(handle);
      ro.observe(this.canvas);
    }
  }

  onPointerDown(cb: (pt: TouchPoint) => void): void {
    this.downListeners.push(cb);
  }

  onPointerMove(cb: (pt: TouchPoint) => void): void {
    this.moveListeners.push(cb);
  }

  onPointerUp(cb: (pt: TouchPoint) => void): void {
    this.upListeners.push(cb);
  }

  createImage(): ImageLike {
    return new Image();
  }

  vibrateShort(type: 'heavy' | 'medium' | 'light' = 'medium'): void {
    this.logApiCall('wx.vibrateShort', `{ type: "${type}" }`);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = type === 'heavy' ? 28 : type === 'medium' ? 16 : 8;
      try {
        navigator.vibrate(ms);
      } catch {
        // ignore
      }
    }
  }

  getStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setStorage(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  }

  showRewardedVideoAd(scene: string): Promise<boolean> {
    this.logApiCall('wx.createRewardedVideoAd', `scene="${scene}" (激励视频模拟完播)`);
    return Promise.resolve(true);
  }

  shareInvite(title: string, query = ''): Promise<boolean> {
    let shareUrl = '';
    if (query && typeof window !== 'undefined' && window.location && /^https?:$/.test(window.location.protocol)) {
      shareUrl = `${window.location.origin}${window.location.pathname}?${query}`;
    }
    this.logApiCall(
      'wx.shareAppMessage',
      `title="${title}"${query ? ` query="${query}"` : ''}${shareUrl ? ` url="${shareUrl}"` : ''}`
    );
    if (shareUrl) {
      void this.copyToClipboard(`${title}\n${shareUrl}`);
    }
    return Promise.resolve(true);
  }

  async copyToClipboard(text: string): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to textarea fallback (mobile WeChat WebView)
    }
    try {
      if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      }
    } catch {
      // ignore
    }
    return false;
  }

  getLaunchQuery(): Record<string, string> {
    const out: Record<string, string> = {};
    if (typeof window !== 'undefined' && window.location && window.location.search) {
      try {
        const sp = new URLSearchParams(window.location.search);
        sp.forEach((v, k) => {
          out[k] = v;
        });
      } catch {
        // ignore
      }
    }
    return out;
  }

  getFriendCloudStorage(): Promise<
    {
      id: string;
      nickname: string;
      avatarColor: string;
      avatarChar: string;
      clearedLevel: number;
      totalStars: number;
    }[]
  > {
    this.logApiCall('wx.getFriendCloudStorage', 'keyList=["cleared_level","total_stars"] (返回模拟好友榜)');
    return Promise.resolve([
      { id: 'f1', nickname: '小橘子阿林', avatarColor: '#E86B4A', avatarChar: '林', clearedLevel: 2, totalStars: 6 },
      { id: 'f2', nickname: '草莓奶盖', avatarColor: '#E56B8B', avatarChar: '莓', clearedLevel: 5, totalStars: 14 },
      { id: 'f3', nickname: '佛系卡皮', avatarColor: '#D98E2B', avatarChar: '皮', clearedLevel: 10, totalStars: 27 },
      { id: 'f4', nickname: '阿杰爱下棋', avatarColor: '#3E9D90', avatarChar: '杰', clearedLevel: 15, totalStars: 41 },
      { id: 'f5', nickname: '抹茶大福酱', avatarColor: '#58A66A', avatarChar: '茶', clearedLevel: 20, totalStars: 55 },
      { id: 'f6', nickname: '棋圣老周', avatarColor: '#4B74D9', avatarChar: '周', clearedLevel: 26, totalStars: 74 },
    ]);
  }

  setUserCloudStorage(clearedLevel: number, totalStars: number): void {
    this.logApiCall(
      'wx.setUserCloudStorage',
      `cleared_level=${clearedLevel}, total_stars=${totalStars}`
    );
  }

  requestAnimationFrame(cb: (time: number) => void): number {
    return window.requestAnimationFrame(cb);
  }

  logApiCall(api: string, detail: string): void {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const entry: ApiLogEntry = { time, api, detail };
    this.apiLogListeners.forEach((fn) => fn(entry));
  }

  onApiLog(cb: (entry: ApiLogEntry) => void): void {
    this.apiLogListeners.push(cb);
  }
}
