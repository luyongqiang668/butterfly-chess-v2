import { AdSlotId } from '../config/gameSystems';
import { getThemeById } from '../config/themes';
import { AIDifficulty } from '../core/ai';
import { CampaignLevel } from '../core/campaign';
import { EndgamePuzzle } from '../core/puzzles';
import { PlatformAdapter } from '../platform/PlatformAdapter';
import { handleRulesGuideTap, renderRulesGuideModal } from '../render/RulesGuideModal';
import { drawCard, drawProgressBar, drawTactileButton, HitRegion, pointInRect } from '../render/UIPrimitives';
import { AdManager } from '../systems/AdManager';
import { Analytics } from '../systems/Analytics';
import { ApiClient } from '../systems/ApiClient';
import { AssetLoader } from '../systems/AssetLoader';
import { AudioManager } from '../systems/AudioManager';
import { LeaderboardManager } from '../systems/Leaderboard';
import { Store } from '../systems/Store';

export type SceneName =
  | 'lobby'
  | 'game'
  | 'room'
  | 'shop'
  | 'checkin'
  | 'puzzles'
  | 'endgames'
  | 'profile'
  | 'analytics'
  | 'leaderboard';

export type GameMode = 'campaign' | 'endgame' | 'ranked' | 'ai' | 'local2p' | 'online_pvp';

export type RoomRulePreset = 'classic' | 'timed90' | 'capture5';

export interface RoomMatchConfig {
  roomCode: string;
  opponentName: string;
  isLocal2P: boolean;
  isOnlinePvP?: boolean;
  mySeat?: 1 | 2;
  hostName?: string;
  guestName?: string;
  rulePreset: RoomRulePreset;
  startingPlayer: 1 | 2;
}

export interface GameLaunchConfig {
  mode: GameMode;
  difficulty?: AIDifficulty;
  campaignLevel?: CampaignLevel;
  endgame?: EndgamePuzzle;
  roomConfig?: RoomMatchConfig;
}

export interface Scene {
  onEnter?(params?: unknown): void;
  onExit?(): void;
  update(dt: number, timeSec: number): void;
  render(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, timeSec: number): void;
  onPointerDown(x: number, y: number): void;
  onPointerMove?(x: number, y: number): void;
  onPointerUp?(x: number, y: number): void;
}

interface ToastItem {
  text: string;
  life: number;
  maxLife: number;
}

interface AdOverlayState {
  sceneLabel: string;
  sceneKey: AdSlotId;
  elapsed: number;
  duration: number;
  onComplete: () => void;
}

export interface SceneContext {
  platform: PlatformAdapter;
  store: Store;
  analytics: Analytics;
  audio: AudioManager;
  assets: AssetLoader;
  adManager: AdManager;
  leaderboard: LeaderboardManager;
  apiClient: ApiClient;
  navigate(name: SceneName, params?: unknown): void;
  showToast(text: string): void;
  openRulesGuide(): void;
  isRulesGuideOpen(): boolean;
  viewWidth: number;
  viewHeight: number;
}

export class SceneManager {
  private scenes = new Map<SceneName, Scene>();
  private activeName: SceneName = 'lobby';
  private activeScene: Scene | null = null;
  private toast: ToastItem | null = null;
  private adOverlay: AdOverlayState | null = null;
  private adHitRegions: HitRegion[] = [];
  private rulesGuideOpen = false;
  private rulesGuideHits: HitRegion[] = [];
  public ctx: SceneContext;

  constructor(deps: {
    platform: PlatformAdapter;
    store: Store;
    analytics: Analytics;
    audio: AudioManager;
    assets: AssetLoader;
    adManager: AdManager;
    leaderboard: LeaderboardManager;
    apiClient: ApiClient;
  }) {
    this.ctx = {
      ...deps,
      navigate: (name, params) => this.navigate(name, params),
      showToast: (text) => this.showToast(text),
      openRulesGuide: () => this.openRulesGuide(),
      isRulesGuideOpen: () => this.rulesGuideOpen,
      viewWidth: 750,
      viewHeight: 1460,
    };

    deps.adManager.setCallbacks({
      onNotify: (msg) => this.showToast(msg),
      onShowSimulatedAd: (sceneId, label, onComplete) => {
        this.adOverlay = {
          sceneKey: sceneId,
          sceneLabel: label,
          elapsed: 0,
          duration: 1.8,
          onComplete,
        };
      },
    });
  }

  register(name: SceneName, scene: Scene): void {
    this.scenes.set(name, scene);
  }

  navigate(name: SceneName, params?: unknown): void {
    const next = this.scenes.get(name);
    if (!next) return;
    this.rulesGuideOpen = false;
    this.activeScene?.onExit?.();
    this.activeName = name;
    this.activeScene = next;
    const mood = name === 'game' ? 'game' : name === 'room' ? 'room' : 'lobby';
    this.ctx.audio.setSceneContext(this.ctx.store.profile.selectedTheme, mood);
    this.activeScene.onEnter?.(params);
  }

  getActiveName(): SceneName {
    return this.activeName;
  }

  showToast(text: string): void {
    this.toast = { text, life: 0, maxLife: 2.3 };
  }

  openRulesGuide(): void {
    this.rulesGuideOpen = true;
    this.ctx.store.profile.seenRulesGuide = true;
    this.ctx.store.save();
  }

  update(dt: number, timeSec: number): void {
    if (this.toast) {
      this.toast.life += dt;
      if (this.toast.life >= this.toast.maxLife) this.toast = null;
    }
    if (this.adOverlay) {
      this.adOverlay.elapsed = Math.min(this.adOverlay.duration, this.adOverlay.elapsed + dt);
    }
    this.activeScene?.update(dt, timeSec);
  }

  render(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, timeSec: number): void {
    this.ctx.viewWidth = viewW;
    this.ctx.viewHeight = viewH;

    this.activeScene?.render(ctx, viewW, viewH, timeSec);

    if (this.rulesGuideOpen) {
      const theme = getThemeById(this.ctx.store.profile.selectedTheme);
      this.rulesGuideHits = renderRulesGuideModal(ctx, viewW, viewH, theme, () => {
        this.ctx.audio.playTap();
        this.rulesGuideOpen = false;
      });
    } else {
      this.rulesGuideHits = [];
    }

    if (this.adOverlay) {
      this.renderAdOverlay(ctx, viewW, viewH);
    }

    if (this.toast) {
      this.renderToast(ctx, viewW);
    }
  }

  private renderAdOverlay(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    const ad = this.adOverlay!;
    this.adHitRegions = [];

    ctx.save();
    ctx.fillStyle = 'rgba(20, 14, 10, 0.74)';
    ctx.fillRect(0, 0, viewW, viewH);

    const cw = 600;
    const ch = 430;
    const cx = (viewW - cw) / 2;
    const cy = (viewH - ch) / 2;

    drawCard(ctx, cx, cy, cw, ch, 32, '#FFFBF4', 'rgba(217, 142, 43, 0.35)', true);

    ctx.fillStyle = '#E0603B';
    ctx.font = '800 21px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`V2.0 激励视频槽位 [${ad.sceneKey}] · 模拟演示`, viewW / 2, cy + 54);

    ctx.fillStyle = '#3E2718';
    ctx.font = '800 32px "PingFang SC", sans-serif';
    ctx.fillText(ad.sceneLabel, viewW / 2, cy + 114);

    drawCard(ctx, cx + 44, cy + 152, cw - 88, 124, 20, '#2A211B', 'rgba(255,255,255,0.1)', false);
    const pct = ad.elapsed / ad.duration;
    const remain = Math.max(0, Math.ceil(ad.duration - ad.elapsed));

    ctx.fillStyle = '#FFE08A';
    ctx.font = '700 25px "PingFang SC", sans-serif';
    ctx.fillText(
      pct >= 1 ? '激励视频已完播，点击领取奖励！' : `广告播放中… ${remain} 秒后获得奖励`,
      viewW / 2,
      cy + 202
    );

    drawProgressBar(ctx, cx + 80, cy + 234, cw - 160, 18, pct, 'rgba(255,255,255,0.18)', '#FFB703', '#FB8500');

    const ready = pct >= 1;
    const btnRect = drawTactileButton(
      ctx,
      cx + 64,
      cy + 314,
      cw - 128,
      74,
      ready ? '领取奖励并继续' : '快速跳过演示（立即领奖）',
      {
        bgTop: ready ? '#38B86D' : '#E87A3C',
        bgBottom: ready ? '#269454' : '#CF5D24',
        lipColor: ready ? '#1C6F3E' : '#9B4216',
        textColor: '#FFFFFF',
        fontSize: 27,
      }
    );

    this.adHitRegions.push({
      id: 'ad_claim',
      rect: btnRect,
      onTap: () => {
        const cb = ad.onComplete;
        this.adOverlay = null;
        this.ctx.audio.playUnlock();
        cb();
      },
    });
    ctx.restore();
  }

  private renderToast(ctx: CanvasRenderingContext2D, viewW: number): void {
    const t = this.toast!;
    const alpha = t.life > t.maxLife - 0.35 ? (t.maxLife - t.life) / 0.35 : Math.min(1, t.life / 0.12);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '700 23px "PingFang SC", sans-serif';
    const textW = ctx.measureText(t.text).width;
    const w = Math.min(viewW - 44, Math.max(240, textW + 58));
    const h = 58;
    const x = (viewW - w) / 2;
    const y = 36;

    drawCard(ctx, x, y, w, h, 29, 'rgba(42, 28, 18, 0.94)', 'rgba(255, 224, 138, 0.4)', true);
    ctx.fillStyle = '#FFF9EE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.text, viewW / 2, y + h / 2 + 1);
    ctx.restore();
  }

  handlePointerDown(x: number, y: number): void {
    if (this.adOverlay) {
      for (const r of this.adHitRegions) {
        if (pointInRect(x, y, r.rect)) {
          r.onTap();
          return;
        }
      }
      return;
    }
    if (this.rulesGuideOpen) {
      handleRulesGuideTap(x, y, this.rulesGuideHits);
      return;
    }
    this.activeScene?.onPointerDown(x, y);
  }

  handlePointerMove(x: number, y: number): void {
    if (this.adOverlay || this.rulesGuideOpen) return;
    this.activeScene?.onPointerMove?.(x, y);
  }

  handlePointerUp(x: number, y: number): void {
    if (this.adOverlay || this.rulesGuideOpen) return;
    this.activeScene?.onPointerUp?.(x, y);
  }
}
