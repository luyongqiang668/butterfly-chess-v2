import { CanvasLike, ImageLike, PlatformAdapter, TouchPoint } from './PlatformAdapter';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

export class WeChatAdapter implements PlatformAdapter {
  readonly name = 'wechat' as const;
  private canvas: CanvasLike;
  private dpr = 2;
  private width = 375;
  private height = 667;

  constructor() {
    const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.dpr = info.pixelRatio || 2;
    this.width = info.windowWidth || 375;
    this.height = info.windowHeight || 667;
    this.canvas = wx.createCanvas();
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    }
  }

  getCanvas(): CanvasLike {
    return this.canvas;
  }

  getViewportSize() {
    return { width: this.width, height: this.height, dpr: this.dpr };
  }

  onResize(cb: () => void): void {
    if (typeof wx.onWindowResize === 'function') {
      wx.onWindowResize((res: { windowWidth: number; windowHeight: number }) => {
        this.width = res.windowWidth;
        this.height = res.windowHeight;
        this.canvas.width = Math.round(this.width * this.dpr);
        this.canvas.height = Math.round(this.height * this.dpr);
        cb();
      });
    }
  }

  onPointerDown(cb: (pt: TouchPoint) => void): void {
    wx.onTouchStart((e: any) => {
      const t = e.touches && e.touches[0];
      if (t) cb({ x: t.clientX, y: t.clientY });
    });
  }

  onPointerMove(cb: (pt: TouchPoint) => void): void {
    wx.onTouchMove((e: any) => {
      const t = e.touches && e.touches[0];
      if (t) cb({ x: t.clientX, y: t.clientY });
    });
  }

  onPointerUp(cb: (pt: TouchPoint) => void): void {
    wx.onTouchEnd((e: any) => {
      const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
      if (t) cb({ x: t.clientX, y: t.clientY });
    });
  }

  createImage(): ImageLike {
    return wx.createImage();
  }

  vibrateShort(type: 'heavy' | 'medium' | 'light' = 'medium'): void {
    if (typeof wx.vibrateShort === 'function') {
      try {
        wx.vibrateShort({ type });
      } catch {
        // Ignore on unsupported devices
      }
    }
  }

  getStorage(key: string): string | null {
    try {
      const v = wx.getStorageSync(key);
      return v ? String(v) : null;
    } catch {
      return null;
    }
  }

  setStorage(key: string, value: string): void {
    try {
      wx.setStorageSync(key, value);
    } catch {
      // Ignore quota errors
    }
  }

  showRewardedVideoAd(_scene: string): Promise<boolean> {
    return new Promise((resolve) => {
      // Replace adUnitId with production WeChat Traffic Master adUnitId before release
      const adUnitId = 'adunit-butterfly-chess-v2-demo';
      if (typeof wx.createRewardedVideoAd === 'function' && adUnitId.startsWith('adunit-') && !adUnitId.endsWith('-demo')) {
        const ad = wx.createRewardedVideoAd({ adUnitId });
        const onClose = (res: { isEnded?: boolean }) => {
          ad.offClose(onClose);
          resolve(Boolean(res && res.isEnded));
        };
        ad.onClose(onClose);
        ad.show().catch(() => {
          ad.load().then(() => ad.show()).catch(() => resolve(true));
        });
      } else {
        // Development / DevTools preview fallback
        resolve(true);
      }
    });
  }

  shareInvite(title: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof wx.shareAppMessage === 'function') {
        wx.shareAppMessage({ title });
      }
      resolve(true);
    });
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
    return new Promise((resolve) => {
      if (typeof wx.getFriendCloudStorage === 'function') {
        wx.getFriendCloudStorage({
          keyList: ['cleared_level', 'total_stars'],
          success: (res: { data?: any[] }) => {
            const palette = ['#E86B4A', '#3CA678', '#4A8FE2', '#D9942A', '#9A63C9', '#3AA6B8'];
            const list = (res.data || []).map((item: any, idx: number) => {
              const kv: Record<string, number> = {};
              for (const entry of item.KVDataList || []) {
                kv[entry.key] = Number(entry.value) || 0;
              }
              const name = String(item.nickname || `微信好友${idx + 1}`);
              return {
                id: String(item.openid || `wx_friend_${idx}`),
                nickname: name,
                avatarColor: palette[idx % palette.length],
                avatarChar: name.slice(0, 1),
                clearedLevel: kv.cleared_level || 1,
                totalStars: kv.total_stars || 3,
              };
            });
            resolve(list);
          },
          fail: () => resolve([]),
        });
      } else {
        resolve([]);
      }
    });
  }

  setUserCloudStorage(clearedLevel: number, totalStars: number): void {
    if (typeof wx.setUserCloudStorage === 'function') {
      try {
        wx.setUserCloudStorage({
          KVDataList: [
            { key: 'cleared_level', value: String(clearedLevel) },
            { key: 'total_stars', value: String(totalStars) },
          ],
        });
      } catch {
        // ignore
      }
    }
  }

  requestAnimationFrame(cb: (time: number) => void): number {
    return requestAnimationFrame(cb);
  }

  logApiCall(api: string, detail: string): void {
    console.log(`[WX-API] ${api}: ${detail}`);
  }
}
