import { APP_CONFIG, AdSlotId } from '../config/gameSystems';
import { CanvasLike, ImageLike, PlatformAdapter, TouchPoint } from './PlatformAdapter';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

const SHARE_TITLE_DEFAULT = '蝴蝶棋 2.0 · 19点沙漏爽快连跳，快来和我冲 30 关！';
const SHARE_IMAGE_URL = 'assets/share_cover.png';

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

    // Enable passive share menu & register required WeChat Mini Game share handlers
    if (typeof wx.showShareMenu === 'function') {
      try {
        wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
      } catch {
        // ignore
      }
    }
    if (typeof wx.onShareAppMessage === 'function') {
      wx.onShareAppMessage(() => ({
        title: SHARE_TITLE_DEFAULT,
        imageUrl: SHARE_IMAGE_URL,
      }));
    }
    if (typeof wx.onShareTimeline === 'function') {
      wx.onShareTimeline(() => ({
        title: SHARE_TITLE_DEFAULT,
        imageUrl: SHARE_IMAGE_URL,
      }));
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

  showRewardedVideoAd(scene: string): Promise<boolean> {
    return new Promise((resolve) => {
      const slotMap = APP_CONFIG.ad_unit_ids as Record<string, string>;
      const adUnitId = slotMap[scene as AdSlotId] ?? '';
      const isRealUnit =
        adUnitId.startsWith('adunit-') &&
        !adUnitId.endsWith('-reserved') &&
        !adUnitId.endsWith('-demo');

      if (typeof wx.createRewardedVideoAd === 'function' && isRealUnit) {
        try {
          const ad = wx.createRewardedVideoAd({ adUnitId });
          const onClose = (res: { isEnded?: boolean }) => {
            ad.offClose(onClose);
            resolve(Boolean(res && res.isEnded));
          };
          ad.onClose(onClose);
          ad.show().catch(() => {
            ad.load().then(() => ad.show()).catch(() => resolve(true));
          });
        } catch {
          resolve(true);
        }
      } else {
        // V1.0 zero-ad or unconfigured Traffic Master fallback
        resolve(true);
      }
    });
  }

  shareInvite(title: string, query = ''): Promise<boolean> {
    return new Promise((resolve) => {
      const payload = {
        title: title || SHARE_TITLE_DEFAULT,
        imageUrl: SHARE_IMAGE_URL,
        query,
      };
      this.logApiCall('wx.shareAppMessage', `title="${payload.title}" query="${query}"`);
      if (typeof wx.shareAppMessage === 'function') {
        try {
          wx.shareAppMessage(payload);
        } catch {
          // ignore
        }
      }
      resolve(true);
    });
  }

  copyToClipboard(text: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof wx.setClipboardData === 'function') {
        try {
          wx.setClipboardData({
            data: text,
            success: () => resolve(true),
            fail: () => resolve(false),
          });
          return;
        } catch {
          // ignore
        }
      }
      resolve(false);
    });
  }

  getLaunchQuery(): Record<string, string> {
    const out: Record<string, string> = {};
    if (typeof wx.getLaunchOptionsSync === 'function') {
      try {
        const opts = wx.getLaunchOptionsSync();
        if (opts && opts.query && typeof opts.query === 'object') {
          for (const [k, v] of Object.entries(opts.query)) {
            if (v !== undefined && v !== null) out[k] = String(v);
          }
        }
      } catch {
        // ignore
      }
    }
    return out;
  }

  onShowQuery(cb: (query: Record<string, string>) => void): void {
    if (typeof wx.onShow === 'function') {
      try {
        wx.onShow((res: { query?: Record<string, unknown> }) => {
          if (res && res.query && typeof res.query === 'object') {
            const out: Record<string, string> = {};
            for (const [k, v] of Object.entries(res.query)) {
              if (v !== undefined && v !== null) out[k] = String(v);
            }
            if (Object.keys(out).length > 0) cb(out);
          }
        });
      } catch {
        // ignore
      }
    }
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
      // Note: wx.getFriendCloudStorage is only available in OpenDataContext;
      // guard safely in the main domain so WeChat DevTools never throws.
      if (typeof wx.getFriendCloudStorage === 'function') {
        try {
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
        } catch {
          resolve([]);
        }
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
