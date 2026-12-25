export interface TouchPoint {
  x: number; // CSS/logical pixel X relative to canvas
  y: number; // CSS/logical pixel Y relative to canvas
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}

export interface ImageLike {
  src: string;
  width: number;
  height: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onload: ((...args: any[]) => any) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onerror: ((...args: any[]) => any) | null;
}

export interface FriendCloudEntry {
  id: string;
  nickname: string;
  avatarColor: string;
  avatarChar: string;
  clearedLevel: number;
  totalStars: number;
}

export interface PlatformAdapter {
  readonly name: 'wechat' | 'web';
  getCanvas(): CanvasLike;
  getViewportSize(): { width: number; height: number; dpr: number };
  onResize(cb: () => void): void;
  onPointerDown(cb: (pt: TouchPoint) => void): void;
  onPointerMove(cb: (pt: TouchPoint) => void): void;
  onPointerUp(cb: (pt: TouchPoint) => void): void;
  createImage(): ImageLike;
  vibrateShort(type?: 'heavy' | 'medium' | 'light'): void;
  getStorage(key: string): string | null;
  setStorage(key: string, value: string): void;
  showRewardedVideoAd(scene: string): Promise<boolean>;
  shareInvite(title: string, query?: string): Promise<boolean>;
  copyToClipboard(text: string): Promise<boolean>;
  getLaunchQuery(): Record<string, string>;
  onShowQuery?(cb: (query: Record<string, string>) => void): void;
  getFriendCloudStorage(): Promise<FriendCloudEntry[]>;
  setUserCloudStorage(clearedLevel: number, totalStars: number): void;
  requestAnimationFrame(cb: (time: number) => void): number;
  logApiCall(api: string, detail: string): void;
  onApiLog?(cb: (entry: { time: string; api: string; detail: string }) => void): void;
}
