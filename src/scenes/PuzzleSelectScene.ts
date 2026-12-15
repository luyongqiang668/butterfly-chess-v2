import { getThemeById } from '../config/themes';
import {
  CAMPAIGN_LEVELS,
  CampaignLevel,
  formatCampaignGoalText,
  formatCampaignLimitText,
  formatCampaignStar3Text,
  getCampaignModeBadge,
} from '../core/campaign';
import {
  drawCard,
  drawPill,
  drawProgressBar,
  drawStar,
  drawTactileButton,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { GameLaunchConfig, Scene, SceneContext } from './SceneManager';

/**
 * 完整版 30 关冲关大地图（参考天天爱消除 & 连连看冲关设计）：
 * - 每一关均为完整 9v9 蝴蝶棋开局
 * - 清晰标注每关玩法徽章（吃子 / 连跳 / 限时 / 竞速 / 歼灭 / BOSS）
 * - 点击关卡节点弹出关卡目标确认卡（显示目标、步数/倒计时、3★线、宝箱预告），一键开打
 */
export class PuzzleSelectScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];
  private activeChapter: 1 | 2 | 3 = 1;
  private previewLevel: CampaignLevel | null = null;

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  onEnter(): void {
    this.ctx.leaderboard.refreshFriends();
    this.previewLevel = null;
    const highest = this.ctx.store.profile.highestClearedLevel;
    this.activeChapter = highest >= 20 ? 3 : highest >= 10 ? 2 : 1;
  }

  update(_dt: number, _timeSec: number): void {}

  render(c: CanvasRenderingContext2D, viewW: number, viewH: number, timeSec: number): void {
    this.hits = [];
    const profile = this.ctx.store.profile;
    const pal = getThemeById(profile.selectedTheme).palette;

    const bg = c.createLinearGradient(0, 0, 0, viewH);
    bg.addColorStop(0, pal.pageBgTop);
    bg.addColorStop(1, pal.pageBgBottom);
    c.fillStyle = bg;
    c.fillRect(0, 0, viewW, viewH);

    // Header
    const backRect = { x: 28, y: 40, w: 108, h: 56 };
    drawCard(c, backRect.x, backRect.y, backRect.w, backRect.h, 28, pal.cardBg, 'rgba(130,90,50,0.18)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('‹ 大厅', backRect.x + 54, backRect.y + 29);
    c.font = '900 31px "PingFang SC", sans-serif';
    c.fillText('完整版冲关 · 30关', viewW / 2 - 10, 68);
    c.restore();

    this.hits.push({
      id: 'puzzles_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    // Three-Tier Leaderboard Button on Top Right
    const lbRect = { x: viewW - 168, y: 40, w: 140, h: 56 };
    drawPill(c, lbRect.x, lbRect.y, lbRect.w, lbRect.h, '🏆 排行榜', '#E25B3B', '#FFFFFF', 21);
    this.hits.push({
      id: 'open_leaderboard_from_map',
      rect: lbRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('leaderboard');
      },
    });

    // Progress & Streak & Province Banner
    const totalStars = this.ctx.store.getTotalPuzzleStars();
    const maxStars = CAMPAIGN_LEVELS.length * 3;
    drawCard(c, 28, 112, viewW - 56, 108, 26, pal.cardBg, 'rgba(130,90,50,0.16)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 22px "PingFang SC", sans-serif';
    c.fillText(
      `完整 9v9 冲关 · 已通 ${profile.highestClearedLevel}/${CAMPAIGN_LEVELS.length} 关 · ${totalStars}/${maxStars}★`,
      52,
      146
    );
    c.fillStyle = pal.textSecondary;
    c.font = '600 18px "PingFang SC", sans-serif';
    c.fillText(
      `限步吃子 · 限时竞速 · 全歼BOSS · ${profile.province}队今日 +${profile.provinceTodayCount} 关`,
      52,
      180
    );
    c.restore();

    if (profile.campaignStreak >= 2) {
      const pct = Math.min(50, (profile.campaignStreak - 1) * 10);
      drawPill(
        c,
        viewW - 220,
        124,
        172,
        36,
        `🔥 ${profile.campaignStreak}连胜 +${pct}%`,
        '#FF5722',
        '#FFFFFF',
        18
      );
    }
    drawProgressBar(
      c,
      viewW - 220,
      174,
      172,
      16,
      profile.highestClearedLevel / CAMPAIGN_LEVELS.length,
      'rgba(130,90,50,0.14)',
      '#F4B400',
      '#E08E00'
    );

    // Chapter Switcher (3 Chapters of 10 levels)
    const chY = 236;
    const chapters: { id: 1 | 2 | 3; label: string }[] = [
      { id: 1, label: '启程 1~10' },
      { id: 2, label: '疾风 11~20' },
      { id: 3, label: '棋圣 21~30' },
    ];
    const chW = (viewW - 84) / 3;
    chapters.forEach((ch, idx) => {
      const cx = 28 + idx * (chW + 14);
      const active = this.activeChapter === ch.id;
      drawPill(
        c,
        cx,
        chY,
        chW,
        52,
        ch.label,
        active ? pal.accent : 'rgba(130,95,62,0.14)',
        active ? '#FFFFFF' : pal.textPrimary,
        21
      );
      this.hits.push({
        id: `chapter_${ch.id}`,
        rect: { x: cx, y: chY, w: chW, h: 52 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.activeChapter = ch.id;
        },
      });
    });

    // Winding S-Curve Campaign Map (10 nodes in 5 rows x 2 columns)
    const mapY = 308;
    const mapH = Math.max(880, viewH - mapY - 30);
    drawCard(c, 28, mapY, viewW - 56, mapH, 32, 'rgba(255, 250, 240, 0.9)', 'rgba(130,90,50,0.16)', true);

    const chapterLevels = CAMPAIGN_LEVELS.filter((l) => l.chapter === this.activeChapter);
    const rowStep = (mapH - 134) / 4;
    const nodeCoords: { x: number; y: number; lv: CampaignLevel }[] = [];

    chapterLevels.forEach((lv, i) => {
      const row = Math.floor(i / 2);
      const colInRow = i % 2;
      const isLeft = row % 2 === 0 ? colInRow === 0 : colInRow === 1;
      const nx = isLeft ? 210 : viewW - 210;
      const ny = mapY + 80 + row * rowStep;
      nodeCoords.push({ x: nx, y: ny, lv });
    });

    // Winding path
    c.save();
    c.lineCap = 'round';
    for (let i = 0; i < nodeCoords.length - 1; i++) {
      const a = nodeCoords[i];
      const b = nodeCoords[i + 1];
      const cleared = (profile.puzzleStars[a.lv.id] ?? 0) > 0;
      c.beginPath();
      c.moveTo(a.x, a.y);
      const midX = (a.x + b.x) / 2 + (a.x === b.x ? (a.x < viewW / 2 ? -42 : 42) : 0);
      const midY = (a.y + b.y) / 2;
      c.quadraticCurveTo(midX, midY, b.x, b.y);
      c.strokeStyle = cleared ? '#E89B2D' : 'rgba(160, 128, 96, 0.35)';
      c.lineWidth = cleared ? 10 : 8;
      c.setLineDash(cleared ? [] : [12, 10]);
      c.stroke();
    }
    c.restore();

    const nextPlayable = Math.min(CAMPAIGN_LEVELS.length, profile.highestClearedLevel + 1);
    for (const item of nodeCoords) {
      const { x, y, lv } = item;
      const stars = profile.puzzleStars[lv.id] ?? 0;
      const isCurrent = lv.id === nextPlayable;
      const hasChest = Boolean(lv.chest);
      const chestClaimed = profile.claimedChests.includes(lv.id);
      const pulse = isCurrent ? 1 + 0.06 * Math.sin(timeSec * 5) : 1;
      const rad = lv.isBoss ? 50 : 42;
      const badge = getCampaignModeBadge(lv);

      c.save();
      if (isCurrent) {
        c.beginPath();
        c.arc(x, y, (rad + 12) * pulse, 0, Math.PI * 2);
        c.fillStyle = 'rgba(232, 97, 60, 0.22)';
        c.fill();
      }

      // Node medallion
      c.beginPath();
      c.arc(x, y, rad, 0, Math.PI * 2);
      c.fillStyle = lv.isBoss
        ? '#C83E2B'
        : stars > 0
          ? '#36A86E'
          : isCurrent
            ? '#EF6D45'
            : '#D9C8B2';
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = lv.isBoss ? '#FFD166' : '#FFFDF8';
      c.stroke();

      // Mode badge pill perched on top-right of medallion
      drawPill(c, x + rad - 26, y - rad - 8, 58, 26, badge.label, badge.color, '#FFFFFF', 14);

      // Level Number
      c.fillStyle = '#FFFFFF';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 ${lv.isBoss ? 29 : 27}px "PingFang SC", sans-serif`;
      c.fillText(lv.isBoss ? `B${lv.id}` : String(lv.id), x, y - 1);

      // Title underneath
      c.fillStyle = pal.textPrimary;
      c.font = '800 18px "PingFang SC", sans-serif';
      const shortTitle = lv.title.length > 8 ? lv.title.slice(0, 8) + '…' : lv.title;
      c.fillText(shortTitle, x, y + rad + 18);

      // 3 Stars indicator
      for (let s = 0; s < 3; s++) {
        drawStar(
          c,
          x + (s - 1) * 24,
          y + rad + 40,
          9,
          4.2,
          5,
          s < stars ? '#F4B400' : '#DFD5C8'
        );
      }

      // Node Chest Indicator (Lv.5, 10, 15, 20, 25, 30)
      if (hasChest) {
        const cx = x < viewW / 2 ? x - 86 : x + 86;
        drawPill(
          c,
          cx - 56,
          y - 20,
          112,
          38,
          chestClaimed ? '宝箱已领' : lv.id === 30 ? '🎁 终极箱' : '🎁 节点箱',
          chestClaimed ? 'rgba(130,90,50,0.18)' : '#F4A62A',
          chestClaimed ? pal.textSecondary : '#FFFFFF',
          16
        );
      }

      // WeChat Friend Avatar Flags (地图插旗)
      const friendsHere = this.ctx.leaderboard.getFriendsAtLevel(lv.id);
      if (friendsHere.length > 0) {
        friendsHere.slice(0, 2).forEach((fr, fi) => {
          const fx = x + (x < viewW / 2 ? 78 : -78);
          const fy = y - 10 + fi * 38;
          c.beginPath();
          c.moveTo(x + (x < viewW / 2 ? rad : -rad), y);
          c.lineTo(fx, fy);
          c.strokeStyle = fr.avatarColor;
          c.lineWidth = 3;
          c.stroke();

          c.beginPath();
          c.arc(fx, fy, 18, 0, Math.PI * 2);
          c.fillStyle = fr.avatarColor;
          c.fill();
          c.lineWidth = 2.5;
          c.strokeStyle = '#FFFFFF';
          c.stroke();

          c.fillStyle = '#FFFFFF';
          c.font = '800 16px "PingFang SC", sans-serif';
          c.fillText(fr.avatarChar, fx, fy + 1);

          c.fillStyle = pal.textSecondary;
          c.font = '700 14px "PingFang SC", sans-serif';
          c.fillText(fr.nickname.slice(0, 4), fx, fy + 26);
        });
      }
      c.restore();

      this.hits.push({
        id: `map_lv_${lv.id}`,
        rect: { x: x - 64, y: y - 54, w: 128, h: 124 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.previewLevel = lv;
        },
      });
    }

    if (this.previewLevel) {
      this.renderLevelPreviewModal(c, viewW, viewH, this.previewLevel, pal);
    }
  }

  /**
   * Tiantian Aixiaochu style Pre-Level Mission Card (开局目标确认卡).
   */
  private renderLevelPreviewModal(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    lv: CampaignLevel,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const stars = this.ctx.store.profile.puzzleStars[lv.id] ?? 0;
    const badge = getCampaignModeBadge(lv);

    c.save();
    c.fillStyle = 'rgba(20, 13, 8, 0.72)';
    c.fillRect(0, 0, viewW, viewH);

    const cw = 620;
    const ch = lv.chest ? 620 : 540;
    const cx = (viewW - cw) / 2;
    const cy = (viewH - ch) / 2;

    drawCard(c, cx, cy, cw, ch, 34, '#FFFBF4', 'rgba(217, 155, 38, 0.42)', true);

    // Header badge
    drawPill(
      c,
      viewW / 2 - 150,
      cy - 28,
      300,
      58,
      `第 ${lv.id} 关 · ${badge.label}冲关`,
      badge.color,
      '#FFFFFF',
      28
    );

    c.textAlign = 'center';
    c.fillStyle = pal.textPrimary;
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText(lv.title, viewW / 2, cy + 72);

    c.fillStyle = pal.textSecondary;
    c.font = '600 20px "PingFang SC", sans-serif';
    c.fillText('完整 9v9 蝴蝶棋开局 · 双方满编对阵', viewW / 2, cy + 108);

    // Stars row
    for (let s = 0; s < 3; s++) {
      drawStar(c, viewW / 2 + (s - 1) * 52, cy + 150, 19, 8.5, 5, s < stars ? '#F4B400' : '#DFD5C8');
    }

    // Objective & Limit Box
    drawCard(c, cx + 34, cy + 188, cw - 68, 178, 22, 'rgba(130, 95, 62, 0.08)', 'rgba(130, 95, 62, 0.14)', false);
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 23px "PingFang SC", sans-serif';
    c.fillText(`🎯 过关目标：${formatCampaignGoalText(lv)}`, cx + 56, cy + 234);
    c.fillStyle = '#B84A1E';
    c.font = '700 21px "PingFang SC", sans-serif';
    c.fillText(`⏳ 关卡限制：${formatCampaignLimitText(lv)}`, cx + 56, cy + 282);
    c.fillStyle = pal.textSecondary;
    c.font = '600 20px "PingFang SC", sans-serif';
    c.fillText(`⭐ 三星条件：${formatCampaignStar3Text(lv)}（不悔棋）`, cx + 56, cy + 330);

    if (lv.chest) {
      drawPill(
        c,
        cx + 34,
        cy + 382,
        cw - 68,
        54,
        `🎁 通关即领：${lv.chest.summary}`,
        'rgba(244, 166, 42, 0.18)',
        '#9A5409',
        19
      );
    }

    const btnY = cy + ch - 104;
    const startRect = drawTactileButton(c, cx + 44, btnY, cw - 88, 76, '开始冲关', {
      bgTop: '#EF6D45',
      bgBottom: '#D64827',
      lipColor: '#9E3017',
      textColor: '#FFFFFF',
      fontSize: 30,
      radius: 26,
    });

    // Backdrop tap closes preview modal
    this.hits.push({
      id: 'preview_backdrop',
      rect: { x: 0, y: 0, w: viewW, h: viewH },
      onTap: () => {
        this.ctx.audio.playTap();
        this.previewLevel = null;
      },
    });
    this.hits.push({
      id: 'preview_card_guard',
      rect: { x: cx, y: cy, w: cw, h: ch },
      onTap: () => {},
    });
    this.hits.push({
      id: 'preview_start',
      rect: startRect,
      onTap: () => {
        this.ctx.audio.playTap();
        const chosen = lv;
        this.previewLevel = null;
        const cfg: GameLaunchConfig = { mode: 'campaign', campaignLevel: chosen };
        this.ctx.navigate('game', cfg);
      },
    });

    c.restore();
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
