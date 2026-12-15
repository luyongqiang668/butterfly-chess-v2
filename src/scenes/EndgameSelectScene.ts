import { getThemeById } from '../config/themes';
import { ENDGAME_CHALLENGES } from '../core/puzzles';
import {
  drawCard,
  drawPill,
  drawProgressBar,
  drawStar,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { GameLaunchConfig, Scene, SceneContext } from './SceneManager';

/**
 * 残局挑战专区（12 关精选高光残局解谜）：
 * 独立于主线 30 关完整版冲关模式，供玩家挑战一穿二、一穿六与经典困毙残局。
 */
export class EndgameSelectScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];
  private activeChapter: 1 | 2 = 1;

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  onEnter(): void {
    const cleared = this.ctx.store.getClearedEndgameCount();
    this.activeChapter = cleared >= 6 ? 2 : 1;
  }

  update(_dt: number, _timeSec: number): void {}

  render(c: CanvasRenderingContext2D, viewW: number, viewH: number, _timeSec: number): void {
    this.hits = [];
    const profile = this.ctx.store.profile;
    const pal = getThemeById(profile.selectedTheme).palette;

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
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText('残局挑战专区', viewW / 2, 68);
    c.restore();

    this.hits.push({
      id: 'endgames_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    // Summary Banner
    const cleared = this.ctx.store.getClearedEndgameCount();
    const totalStars = this.ctx.store.getTotalEndgameStars();
    const maxStars = ENDGAME_CHALLENGES.length * 3;
    drawCard(c, 28, 114, viewW - 56, 112, 26, '#3A233A', 'rgba(196, 148, 255, 0.35)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#FFE4A3';
    c.font = '800 24px "PingFang SC", sans-serif';
    c.fillText(`精选残局解谜 · 已破 ${cleared}/${ENDGAME_CHALLENGES.length} 局`, 54, 152);
    c.fillStyle = '#E8D8F2';
    c.font = '600 19px "PingFang SC", sans-serif';
    c.fillText('极限连跳、一穿六与经典困毙挑战，与主线冲关独立计星', 54, 186);
    c.restore();

    drawPill(c, viewW - 196, 128, 144, 38, `${totalStars}/${maxStars}★`, 'rgba(255, 224, 138, 0.2)', '#FFE4A3', 20);
    drawProgressBar(c, viewW - 196, 178, 144, 16, cleared / ENDGAME_CHALLENGES.length, 'rgba(255,255,255,0.16)', '#C084FC', '#9333EA');

    // Chapter Tabs (2 sections of 6 endgames)
    const tabY = 244;
    const tabs: { id: 1 | 2; label: string }[] = [
      { id: 1, label: '经典破阵 · 第 1~6 局' },
      { id: 2, label: '大师绝杀 · 第 7~12 局' },
    ];
    const tabW = (viewW - 72) / 2;
    tabs.forEach((t, idx) => {
      const tx = 28 + idx * (tabW + 16);
      const active = this.activeChapter === t.id;
      drawPill(
        c,
        tx,
        tabY,
        tabW,
        54,
        t.label,
        active ? '#7E4CC4' : 'rgba(130, 95, 62, 0.14)',
        active ? '#FFFFFF' : pal.textPrimary,
        22
      );
      this.hits.push({
        id: `eg_tab_${t.id}`,
        rect: { x: tx, y: tabY, w: tabW, h: 54 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.activeChapter = t.id;
        },
      });
    });

    // 2-Column x 3-Row Grid of 6 Endgame Challenge Cards
    const items = ENDGAME_CHALLENGES.filter((e) => e.chapter === this.activeChapter);
    const gridY = 320;
    const cardW = (viewW - 76) / 2;
    const cardH = 266;
    const gapX = 20;
    const gapY = 20;

    items.forEach((eg, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = 28 + col * (cardW + gapX);
      const cy = gridY + row * (cardH + gapY);
      const stars = profile.endgameStars[eg.id] ?? 0;

      drawCard(
        c,
        cx,
        cy,
        cardW,
        cardH,
        26,
        pal.cardBg,
        eg.isBoss ? '#C83E2B' : stars > 0 ? 'rgba(54, 168, 110, 0.4)' : 'rgba(130, 90, 50, 0.18)',
        true
      );

      // Badge & Difficulty
      const badgeColor = eg.isBoss ? '#C83E2B' : eg.difficulty === 1 ? '#2E9D64' : eg.difficulty === 2 ? '#D98014' : '#7E4CC4';
      const badgeText = eg.isBoss ? '终极残局' : eg.difficulty === 1 ? '入门残局' : eg.difficulty === 2 ? '进阶残局' : '大师残局';
      drawPill(c, cx + 18, cy + 18, 118, 34, badgeText, badgeColor, '#FFFFFF', 17);

      // Number badge on right
      c.save();
      c.textAlign = 'right';
      c.fillStyle = pal.textSecondary;
      c.font = '800 20px "PingFang SC", sans-serif';
      c.fillText(`#${String(eg.id).padStart(2, '0')}`, cx + cardW - 20, cy + 40);

      // Title & Subtitle
      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '900 26px "PingFang SC", sans-serif';
      const titleText = eg.title.length > 9 ? eg.title.slice(0, 9) + '…' : eg.title;
      c.fillText(titleText, cx + 20, cy + 92);

      c.fillStyle = pal.textSecondary;
      c.font = '600 18px "PingFang SC", sans-serif';
      const subText = eg.subtitle.length > 14 ? eg.subtitle.slice(0, 14) + '…' : eg.subtitle;
      c.fillText(subText, cx + 20, cy + 126);

      c.fillStyle = '#8A5400';
      c.font = '700 17px "PingFang SC", sans-serif';
      c.fillText(`三星目标：≤ ${eg.parTurns} 步 · 奖 ${eg.baseCoins} 币`, cx + 20, cy + 160);
      c.restore();

      // 3 Stars
      for (let s = 0; s < 3; s++) {
        drawStar(
          c,
          cx + 38 + s * 32,
          cy + 204,
          12,
          5.5,
          5,
          s < stars ? '#F4B400' : '#DFD5C8'
        );
      }

      // Challenge CTA pill
      drawPill(
        c,
        cx + cardW - 122,
        cy + 186,
        104,
        40,
        stars > 0 ? '再战' : '挑战 ›',
        stars > 0 ? 'rgba(54, 168, 110, 0.16)' : '#7E4CC4',
        stars > 0 ? '#248250' : '#FFFFFF',
        19
      );

      this.hits.push({
        id: `eg_card_${eg.id}`,
        rect: { x: cx, y: cy, w: cardW, h: cardH },
        onTap: () => {
          this.ctx.audio.playTap();
          const cfg: GameLaunchConfig = { mode: 'endgame', endgame: eg };
          this.ctx.navigate('game', cfg);
        },
      });
    });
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
