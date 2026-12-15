import { getThemeById } from '../config/themes';
import { PUZZLES } from '../core/puzzles';
import {
  drawCard,
  drawPill,
  drawProgressBar,
  drawStar,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { GameLaunchConfig, Scene, SceneContext } from './SceneManager';

export class PuzzleSelectScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];
  private activeChapter: 1 | 2 | 3 = 1;

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  onEnter(): void {
    this.ctx.leaderboard.refreshFriends();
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
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText('30 关冲关地图', viewW / 2, 68);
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
    const lbRect = { x: viewW - 178, y: 40, w: 150, h: 56 };
    drawPill(c, lbRect.x, lbRect.y, lbRect.w, lbRect.h, '🏆 排行榜', '#E25B3B', '#FFFFFF', 22);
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
    const maxStars = PUZZLES.length * 3;
    drawCard(c, 28, 112, viewW - 56, 108, 26, pal.cardBg, 'rgba(130,90,50,0.16)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 22px "PingFang SC", sans-serif';
    c.fillText(
      `已通 ${profile.highestClearedLevel}/30 关 · ${totalStars}/${maxStars}★`,
      52,
      146
    );
    c.fillStyle = pal.textSecondary;
    c.font = '600 18px "PingFang SC", sans-serif';
    c.fillText(
      `悔棋碎片 ${profile.undoShards}/3 · ${profile.province}队今日 +${profile.provinceTodayCount} 关`,
      52,
      180
    );
    c.restore();

    if (profile.campaignStreak >= 2) {
      const pct = Math.min(50, (profile.campaignStreak - 1) * 10);
      drawPill(
        c,
        viewW - 236,
        126,
        186,
        36,
        `🔥 ${profile.campaignStreak}连胜 +${pct}%`,
        '#FF5722',
        '#FFFFFF',
        18
      );
    } else {
      drawPill(
        c,
        viewW - 236,
        126,
        186,
        36,
        `皮肤充能 ${profile.skinChargePercent}%`,
        'rgba(226, 91, 59, 0.14)',
        pal.accent,
        18
      );
    }
    drawProgressBar(c, viewW - 236, 174, 186, 16, profile.highestClearedLevel / 30, 'rgba(130,90,50,0.14)', '#F4B400', '#E08E00');

    // Chapter Switcher (3 Chapters of 10 levels)
    const chY = 236;
    const chapters: { id: 1 | 2 | 3; label: string }[] = [
      { id: 1, label: '第一章 1~10' },
      { id: 2, label: '第二章 11~20' },
      { id: 3, label: '终章 21~30' },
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

    // Winding S-Curve Campaign Map (10 nodes in 5 rows x 2 columns) with Friend Avatar Flags & Node Chests!
    const mapY = 308;
    const mapH = Math.max(880, viewH - mapY - 30);
    drawCard(c, 28, mapY, viewW - 56, mapH, 32, 'rgba(255, 250, 240, 0.9)', 'rgba(130,90,50,0.16)', true);

    const chapterLevels = PUZZLES.filter((p) => p.chapter === this.activeChapter);
    const rowStep = (mapH - 130) / 4;
    const nodeCoords: { x: number; y: number; pz: (typeof chapterLevels)[number] }[] = [];

    chapterLevels.forEach((pz, i) => {
      const row = Math.floor(i / 2);
      const colInRow = i % 2;
      // Snake S-curve: even rows go Left -> Right, odd rows go Right -> Left
      const isLeft = row % 2 === 0 ? colInRow === 0 : colInRow === 1;
      const nx = isLeft ? 210 : viewW - 210;
      const ny = mapY + 78 + row * rowStep;
      nodeCoords.push({ x: nx, y: ny, pz });
    });

    // Draw winding golden/wood path segments between consecutive levels
    c.save();
    c.lineCap = 'round';
    for (let i = 0; i < nodeCoords.length - 1; i++) {
      const a = nodeCoords[i];
      const b = nodeCoords[i + 1];
      const cleared = (profile.puzzleStars[a.pz.id] ?? 0) > 0;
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

    // Draw each level node, Node Chest badge, Boss crown, and WeChat Friend Avatar Flags!
    const nextPlayable = Math.min(30, profile.highestClearedLevel + 1);
    for (const item of nodeCoords) {
      const { x, y, pz } = item;
      const stars = profile.puzzleStars[pz.id] ?? 0;
      const isCurrent = pz.id === nextPlayable;
      const hasChest = Boolean(pz.chest);
      const chestClaimed = profile.claimedChests.includes(pz.id);
      const pulse = isCurrent ? 1 + 0.06 * Math.sin(timeSec * 5) : 1;
      const rad = pz.isBoss ? 50 : 42;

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
      c.fillStyle = pz.isBoss
        ? '#C83E2B'
        : stars > 0
          ? '#36A86E'
          : isCurrent
            ? '#EF6D45'
            : '#D9C8B2';
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = pz.isBoss ? '#FFD166' : '#FFFDF8';
      c.stroke();

      // Level Number
      c.fillStyle = '#FFFFFF';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 ${pz.isBoss ? 30 : 27}px "PingFang SC", sans-serif`;
      c.fillText(pz.isBoss ? `B${pz.id}` : String(pz.id), x, y - 2);

      // Title underneath
      c.fillStyle = pal.textPrimary;
      c.font = '800 19px "PingFang SC", sans-serif';
      const shortTitle = pz.title.length > 8 ? pz.title.slice(0, 8) + '…' : pz.title;
      c.fillText(shortTitle, x, y + rad + 20);

      // 3 Stars indicator
      for (let s = 0; s < 3; s++) {
        drawStar(
          c,
          x + (s - 1) * 24,
          y + rad + 42,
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
          chestClaimed ? '宝箱已领' : pz.id === 30 ? '🎁 终极箱' : '🎁 节点箱',
          chestClaimed ? 'rgba(130,90,50,0.18)' : '#F4A62A',
          chestClaimed ? pal.textSecondary : '#FFFFFF',
          16
        );
      }

      // WeChat Friend Avatar Flags (PRD 4.2: 地图插旗!)
      const friendsHere = this.ctx.leaderboard.getFriendsAtLevel(pz.id);
      if (friendsHere.length > 0) {
        friendsHere.slice(0, 2).forEach((fr, fi) => {
          const fx = x + (x < viewW / 2 ? 72 : -72);
          const fy = y - 14 + fi * 38;
          // Flag stem
          c.beginPath();
          c.moveTo(x + (x < viewW / 2 ? rad : -rad), y);
          c.lineTo(fx, fy);
          c.strokeStyle = fr.avatarColor;
          c.lineWidth = 3;
          c.stroke();

          // Friend avatar pin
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
        id: `map_lv_${pz.id}`,
        rect: { x: x - 64, y: y - 54, w: 128, h: 124 },
        onTap: () => {
          this.ctx.audio.playTap();
          const cfg: GameLaunchConfig = { mode: 'puzzle', puzzle: pz };
          this.ctx.navigate('game', cfg);
        },
      });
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
