import { PlatformAdapter, TouchPoint } from './platform/PlatformAdapter';
import { AnalyticsScene } from './scenes/AnalyticsScene';
import { CheckInScene } from './scenes/CheckInScene';
import { EndgameSelectScene } from './scenes/EndgameSelectScene';
import { GameScene } from './scenes/GameScene';
import { LeaderboardScene } from './scenes/LeaderboardScene';
import { LobbyScene } from './scenes/LobbyScene';
import { ProfileScene } from './scenes/ProfileScene';
import { PuzzleSelectScene } from './scenes/PuzzleSelectScene';
import { RoomScene } from './scenes/RoomScene';
import { SceneManager } from './scenes/SceneManager';
import { ShopScene } from './scenes/ShopScene';
import { AdManager } from './systems/AdManager';
import { Analytics } from './systems/Analytics';
import { ApiClient } from './systems/ApiClient';
import { AssetLoader } from './systems/AssetLoader';
import { AudioManager } from './systems/AudioManager';
import { LeaderboardManager } from './systems/Leaderboard';
import { Store } from './systems/Store';

export class ButterflyChessApp {
  public readonly platform: PlatformAdapter;
  public readonly analytics: Analytics;
  public readonly store: Store;
  public readonly audio: AudioManager;
  public readonly assets: AssetLoader;
  public readonly adManager: AdManager;
  public readonly leaderboard: LeaderboardManager;
  public readonly apiClient: ApiClient;
  public readonly scenes: SceneManager;

  private ctx2d: CanvasRenderingContext2D;
  private logicalW = 750;
  private logicalH = 1460;
  private scale = 1;
  private lastTimeMs = 0;
  private ready = false;
  private loadProgress = 0;
  private fps = 60;
  private fpsCounter = 0;
  private fpsTimer = 0;
  private onFpsUpdate?: (fps: number) => void;
  private onConfigSync?: () => void;

  constructor(
    platform: PlatformAdapter,
    opts?: { onFpsUpdate?: (fps: number) => void; onConfigSync?: () => void }
  ) {
    this.platform = platform;
    this.onFpsUpdate = opts?.onFpsUpdate;
    this.onConfigSync = opts?.onConfigSync;
    this.analytics = new Analytics(platform);
    this.store = new Store(platform, this.analytics);
    this.audio = new AudioManager();
    this.audio.enabled = this.store.profile.soundEnabled;
    this.audio.bgmEnabled = this.store.profile.bgmEnabled;
    this.audio.setSceneContext(this.store.profile.selectedTheme, 'lobby');
    this.assets = new AssetLoader(platform);
    this.adManager = new AdManager(platform, this.analytics);
    this.leaderboard = new LeaderboardManager(platform, this.store);
    this.apiClient = new ApiClient(platform);

    this.store.setCloudHooks({
      onSave: (profile) => this.apiClient.scheduleProfileSync(profile),
      onMatchEnd: (payload) => this.apiClient.reportMatch(this.store.profile.nickname, payload),
    });
    this.analytics.onEvent((ev) => this.apiClient.reportEvent(ev));

    const canvas = platform.getCanvas();
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) throw new Error('Failed to acquire 2D canvas context');
    this.ctx2d = ctx2d;

    this.scenes = new SceneManager({
      platform: this.platform,
      store: this.store,
      analytics: this.analytics,
      audio: this.audio,
      assets: this.assets,
      adManager: this.adManager,
      leaderboard: this.leaderboard,
      apiClient: this.apiClient,
    });

    this.scenes.register('lobby', new LobbyScene(this.scenes.ctx));
    this.scenes.register('game', new GameScene(this.scenes.ctx));
    this.scenes.register('room', new RoomScene(this.scenes.ctx));
    this.scenes.register('shop', new ShopScene(this.scenes.ctx));
    this.scenes.register('checkin', new CheckInScene(this.scenes.ctx));
    this.scenes.register('puzzles', new PuzzleSelectScene(this.scenes.ctx));
    this.scenes.register('endgames', new EndgameSelectScene(this.scenes.ctx));
    this.scenes.register('profile', new ProfileScene(this.scenes.ctx));
    this.scenes.register('analytics', new AnalyticsScene(this.scenes.ctx));
    this.scenes.register('leaderboard', new LeaderboardScene(this.scenes.ctx));

    this.updateViewportMetrics();
    this.bindInputs();
  }

  private updateViewportMetrics(): void {
    const vp = this.platform.getViewportSize();
    this.logicalW = 750;
    this.scale = vp.width / this.logicalW;
    this.logicalH = Math.max(1280, Math.round(vp.height / this.scale));
  }

  private toLogical(pt: TouchPoint): TouchPoint {
    return {
      x: pt.x / this.scale,
      y: pt.y / this.scale,
    };
  }

  private bindInputs(): void {
    this.platform.onResize(() => this.updateViewportMetrics());
    this.platform.onPointerDown((pt) => {
      this.audio.unlock();
      if (!this.ready) return;
      const lp = this.toLogical(pt);
      this.scenes.handlePointerDown(lp.x, lp.y);
    });
    this.platform.onPointerMove((pt) => {
      if (!this.ready) return;
      const lp = this.toLogical(pt);
      this.scenes.handlePointerMove(lp.x, lp.y);
    });
    this.platform.onPointerUp((pt) => {
      if (!this.ready) return;
      const lp = this.toLogical(pt);
      this.scenes.handlePointerUp(lp.x, lp.y);
    });
  }

  private handleInviteQuery(query: Record<string, string>): boolean {
    const room = (query.room || '').trim();
    if (!room || !/^[A-Za-z0-9_-]{3,12}$/.test(room)) return false;
    const rule =
      query.rule === 'classic' || query.rule === 'timed90' || query.rule === 'capture5'
        ? query.rule
        : undefined;
    const starter =
      query.starter === 'host' || query.starter === 'guest' || query.starter === 'random'
        ? query.starter
        : undefined;
    this.scenes.navigate('room', {
      mode: 'wechat',
      joinRoomCode: room,
      hostName: query.host ? query.host.slice(0, 14) : '微信好友',
      rulePreset: rule,
      starterChoice: starter,
    });
    return true;
  }

  start(): void {
    this.leaderboard.refreshFriends();
    void this.apiClient.init(this.store, this.adManager, () => this.onConfigSync?.());
    this.platform.onShowQuery?.((query) => {
      if (this.ready) {
        this.handleInviteQuery(query);
      }
    });
    this.assets
      .preloadAll((done, total) => {
        this.loadProgress = done / Math.max(1, total);
      })
      .then(() => {
        this.ready = true;
        const launchQuery = this.platform.getLaunchQuery();
        if (!this.handleInviteQuery(launchQuery)) {
          this.scenes.navigate('lobby');
        }
      });

    const tick = (nowMs: number) => {
      if (this.lastTimeMs === 0) this.lastTimeMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
      this.lastTimeMs = nowMs;

      this.fpsCounter++;
      this.fpsTimer += dt;
      if (this.fpsTimer >= 0.5) {
        this.fps = Math.round(this.fpsCounter / this.fpsTimer);
        this.fpsCounter = 0;
        this.fpsTimer = 0;
        this.onFpsUpdate?.(this.fps);
      }

      this.renderFrame(dt, nowMs / 1000);
      this.platform.requestAnimationFrame(tick);
    };

    this.platform.requestAnimationFrame(tick);
  }

  private renderFrame(dt: number, timeSec: number): void {
    const vp = this.platform.getViewportSize();
    const ctx = this.ctx2d;
    const totalScale = this.scale * vp.dpr;

    ctx.save();
    ctx.setTransform(totalScale, 0, 0, totalScale, 0, 0);

    if (!this.ready) {
      ctx.fillStyle = '#FBF5EC';
      ctx.fillRect(0, 0, this.logicalW, this.logicalH);
      ctx.fillStyle = '#4A2F1B';
      ctx.font = '900 44px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('蝴蝶棋 2.0', this.logicalW / 2, this.logicalH / 2 - 40);
      ctx.fillStyle = '#866244';
      ctx.font = '600 22px "PingFang SC", sans-serif';
      ctx.fillText(`正在加载四套主题棋子素材… ${Math.round(this.loadProgress * 100)}%`, this.logicalW / 2, this.logicalH / 2 + 20);
    } else {
      this.scenes.update(dt, timeSec);
      this.scenes.render(ctx, this.logicalW, this.logicalH, timeSec);
    }

    ctx.restore();
  }

  getFps(): number {
    return this.fps;
  }
}
