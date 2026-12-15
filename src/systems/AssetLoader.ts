import { ImageLike, PlatformAdapter } from '../platform/PlatformAdapter';

export const ASSET_KEYS = [
  'fruit_top',
  'fruit_bottom',
  'pet_top',
  'pet_bottom',
  'guochao_top',
  'guochao_bottom',
  'dessert_top',
  'dessert_bottom',
] as const;

export type AssetKey = (typeof ASSET_KEYS)[number];

/**
 * Optional global map injected in single-file standalone HTML builds
 * so all 8 piece sprites load instantaneously with zero network requests.
 */
declare global {
  interface Window {
    __INLINE_PIECE_ASSETS__?: Record<string, string>;
  }
}

export class AssetLoader {
  private images = new Map<string, ImageLike>();
  private loaded = new Set<string>();
  private platform: PlatformAdapter;

  constructor(platform: PlatformAdapter) {
    this.platform = platform;
  }

  preloadAll(onProgress?: (done: number, total: number) => void): Promise<void> {
    const inlineMap =
      typeof window !== 'undefined' && window.__INLINE_PIECE_ASSETS__
        ? window.__INLINE_PIECE_ASSETS__
        : undefined;

    let completed = 0;
    const total = ASSET_KEYS.length;

    const tasks = ASSET_KEYS.map(
      (key) =>
        new Promise<void>((resolve) => {
          const img = this.platform.createImage();
          img.onload = () => {
            this.loaded.add(key);
            completed++;
            onProgress?.(completed, total);
            resolve();
          };
          img.onerror = () => {
            completed++;
            onProgress?.(completed, total);
            resolve();
          };
          this.images.set(key, img);
          if (inlineMap && inlineMap[key]) {
            img.src = inlineMap[key];
          } else {
            img.src = `assets/pieces/${key}.png`;
          }
        })
    );

    return Promise.all(tasks).then(() => {});
  }

  get(key: string): ImageLike | null {
    if (!this.loaded.has(key)) return null;
    return this.images.get(key) ?? null;
  }
}
