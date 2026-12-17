import { getRankForRating } from '../config/commerce';
import { getThemeById } from '../config/themes';
import { CAMPAIGN_LEVELS } from '../core/campaign';
import { ENDGAME_CHALLENGES } from '../core/puzzles';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { Scene, SceneContext } from './SceneManager';

/**
 * 「我的」个人中心页面：
 * - 个人名片、段位与冲关/残局战绩总览
 * - 「规则玩法」纯文案指南入口（玩家随时可来查看，首次进入不强制弹窗）
 * - 音效开关、皮肤仓库快捷入口与研发埋点/开关入口
 */
export class ProfileScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  update(_dt: number, _timeSec: number): void {}

  render(c: CanvasRenderingContext2D, viewW: number, viewH: number, _timeSec: number): void {
    this.hits = [];
    const profile = this.ctx.store.profile;
    const theme = getThemeById(profile.selectedTheme);
    const pal = theme.palette;
    const rank = getRankForRating(profile.rating);

    const bg = c.createLinearGradient(0, 0, 0, viewH);
    bg.addColorStop(0, pal.pageBgTop);
    bg.addColorStop(1, pal.pageBgBottom);
    c.fillStyle = bg;
    c.fillRect(0, 0, viewW, viewH);

    // Header
    const backRect = { x: 28, y: 40, w: 112, h: 56 };
    drawCard(c, backRect.x, backRect.y, backRect.w, backRect.h, 28, pal.cardBg, 'rgba(130,90,50,0.18)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('‹ 大厅', backRect.x + 56, backRect.y + 29);
    c.font = '900 34px "PingFang SC", sans-serif';
    c.fillText('我的', viewW / 2, 68);
    c.restore();

    this.hits.push({
      id: 'profile_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    // Player Hero Card
    const heroY = 122;
    drawCard(c, 32, heroY, viewW - 64, 180, 30, pal.cardBg, 'rgba(130,90,50,0.18)', true);
    c.save();
    c.beginPath();
    c.arc(106, heroY + 90, 48, 0, Math.PI * 2);
    c.fillStyle = rank.color;
    c.fill();
    if (profile.activeAvatarFrame) {
      c.lineWidth = 5;
      c.strokeStyle = '#FFD166';
      c.stroke();
    }
    c.fillStyle = '#FFFFFF';
    c.font = '900 40px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(rank.badgeText, 106, heroY + 92);

    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText(profile.nickname, 178, heroY + 62);
    c.fillStyle = pal.textSecondary;
    c.font = '600 21px "PingFang SC", sans-serif';
    c.fillText(
      `${rank.name}${profile.activeTitle ? ` · ${profile.activeTitle}` : ''} · 积分 ${profile.rating}`,
      178,
      heroY + 102
    );
    c.fillText(`${profile.province}队 · 金币 ¥${profile.coins} · 最高连跳 ×${Math.max(1, profile.maxCombo)}`, 178, heroY + 138);
    c.restore();

    // Stats Grid (3 Cards)
    const statsY = heroY + 200;
    const statW = (viewW - 88) / 3;
    const statItems = [
      {
        label: '完整冲关',
        value: `${profile.highestClearedLevel}/${CAMPAIGN_LEVELS.length}`,
        sub: `${this.ctx.store.getTotalPuzzleStars()}/${CAMPAIGN_LEVELS.length * 3}★`,
      },
      {
        label: '残局挑战',
        value: `${this.ctx.store.getClearedEndgameCount()}/${ENDGAME_CHALLENGES.length}`,
        sub: `${this.ctx.store.getTotalEndgameStars()}/${ENDGAME_CHALLENGES.length * 3}★`,
      },
      {
        label: '累计胜场',
        value: String(profile.wins),
        sub: `连胜 ${profile.winStreak} 场`,
      },
    ];

    statItems.forEach((st, idx) => {
      const sx = 32 + idx * (statW + 12);
      drawCard(c, sx, statsY, statW, 128, 24, pal.cardBg, 'rgba(130,90,50,0.16)', true);
      c.save();
      c.textAlign = 'center';
      c.fillStyle = pal.accent;
      c.font = '900 34px "PingFang SC", sans-serif';
      c.fillText(st.value, sx + statW / 2, statsY + 46);
      c.fillStyle = pal.textPrimary;
      c.font = '800 21px "PingFang SC", sans-serif';
      c.fillText(st.label, sx + statW / 2, statsY + 84);
      c.fillStyle = pal.textSecondary;
      c.font = '600 17px "PingFang SC", sans-serif';
      c.fillText(st.sub, sx + statW / 2, statsY + 110);
      c.restore();
    });

    // Featured Action: 规则玩法 (Pure Text Rules Guide!)
    const menuY = statsY + 154;
    const rulesRect = drawTactileButton(c, 32, menuY, viewW - 64, 108, '📖 规则玩法说明', {
      bgTop: '#3DB87A',
      bgBottom: '#26945C',
      lipColor: '#196C42',
      textColor: '#FFFFFF',
      fontSize: 31,
      radius: 28,
      subText: '查看蝴蝶棋完整开局、走子跳吃、连跳与冲关目标规则',
    });
    this.hits.push({
      id: 'profile_open_rules',
      rect: rulesRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.openRulesGuide();
      },
    });

    // Menu List Rows
    const rows: {
      id: string;
      title: string;
      sub: string;
      pillText: string;
      pillBg: string;
      pillColor: string;
      onTap: () => void;
    }[] = [
      {
        id: 'profile_bgm',
        title: '场景背景音乐',
        sub: `随主题自动切换配乐（当前：${theme.name}）`,
        pillText: profile.bgmEnabled ? '已开启' : '已关闭',
        pillBg: profile.bgmEnabled ? 'rgba(43, 150, 94, 0.16)' : 'rgba(130, 95, 62, 0.14)',
        pillColor: profile.bgmEnabled ? '#248250' : pal.textSecondary,
        onTap: () => {
          profile.bgmEnabled = !profile.bgmEnabled;
          this.ctx.audio.setBgmEnabled(profile.bgmEnabled);
          this.ctx.store.save();
          if (profile.soundEnabled) this.ctx.audio.playTap();
          this.ctx.showToast(profile.bgmEnabled ? '场景背景音乐已开启' : '背景音乐已关闭');
        },
      },
      {
        id: 'profile_sound',
        title: '棋盘物理音效',
        sub: '实木/玉石落子、连跳和弦与结算音效',
        pillText: profile.soundEnabled ? '已开启' : '已静音',
        pillBg: profile.soundEnabled ? 'rgba(43, 150, 94, 0.16)' : 'rgba(130, 95, 62, 0.14)',
        pillColor: profile.soundEnabled ? '#248250' : pal.textSecondary,
        onTap: () => {
          profile.soundEnabled = !profile.soundEnabled;
          this.ctx.audio.enabled = profile.soundEnabled;
          this.ctx.store.save();
          if (profile.soundEnabled) this.ctx.audio.playTap();
          this.ctx.showToast(profile.soundEnabled ? '棋盘音效已开启' : '棋盘音效已静音');
        },
      },
      {
        id: 'profile_shop',
        title: '我的皮肤与配乐主题',
        sub: `当前：${theme.name}（已解锁 ${profile.unlockedThemes.length}/4 套）`,
        pillText: '去更换 ›',
        pillBg: 'rgba(226, 91, 59, 0.14)',
        pillColor: pal.accent,
        onTap: () => {
          this.ctx.audio.playTap();
          this.ctx.navigate('shop');
        },
      },
      {
        id: 'profile_analytics',
        title: '版本策略与数据埋点',
        sub: this.ctx.adManager.isAdEnabled() ? '当前：V2.0 广告变现态' : '当前：V1.0 零广告纯净版',
        pillText: 'PRD 5.1 ›',
        pillBg: 'rgba(130, 95, 62, 0.14)',
        pillColor: pal.textPrimary,
        onTap: () => {
          this.ctx.audio.playTap();
          this.ctx.navigate('analytics');
        },
      },
    ];

    let rowY = menuY + 130;
    const rowH = 104;
    for (const r of rows) {
      drawCard(c, 32, rowY, viewW - 64, rowH, 24, pal.cardBg, 'rgba(130,90,50,0.16)', true);
      c.save();
      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '800 26px "PingFang SC", sans-serif';
      c.fillText(r.title, 58, rowY + 42);
      c.fillStyle = pal.textSecondary;
      c.font = '600 19px "PingFang SC", sans-serif';
      c.fillText(r.sub, 58, rowY + 76);
      c.restore();

      drawPill(c, viewW - 196, rowY + 30, 140, 44, r.pillText, r.pillBg, r.pillColor, 20);
      this.hits.push({
        id: r.id,
        rect: { x: 32, y: rowY, w: viewW - 64, h: rowH },
        onTap: r.onTap,
      });
      rowY += rowH + 16;
    }
  }

  onPointerDown(x: number, y: number): void {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      if (pointInRect(x, y, this.hits[i].rect)) {
        this.hits[i].onTap();
        return;
      }
    }
  }
}
