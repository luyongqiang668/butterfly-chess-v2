import { DAILY_TASKS, getRankForRating, PASS_LEVELS } from '../config/commerce';
import { getThemeById } from '../config/themes';
import { AIDifficulty } from '../core/ai';
import { CAMPAIGN_LEVELS } from '../core/campaign';
import { ENDGAME_CHALLENGES } from '../core/puzzles';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
  roundRectPath,
} from '../render/UIPrimitives';
import { GameLaunchConfig, Scene, SceneContext } from './SceneManager';

export class LobbyScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];
  private aiDifficulty: AIDifficulty = 'medium';

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  update(_dt: number, _timeSec: number): void {}

  render(c: CanvasRenderingContext2D, viewW: number, viewH: number, timeSec: number): void {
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

    c.save();
    c.fillStyle = 'rgba(255, 255, 255, 0.25)';
    c.beginPath();
    c.arc(viewW * 0.14, 210, 140, 0, Math.PI * 2);
    c.arc(viewW * 0.88, 280, 120, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Top Profile ("我的") Card + Coins + Sound
    const topY = 40;
    const profileRect = { x: 32, y: topY, w: 368, h: 86 };
    drawCard(
      c,
      profileRect.x,
      profileRect.y,
      profileRect.w,
      profileRect.h,
      43,
      pal.cardBg,
      profile.activeAvatarFrame ? '#E6A11E' : 'rgba(130,90,50,0.16)',
      true
    );
    c.save();
    c.beginPath();
    c.arc(76, topY + 43, 30, 0, Math.PI * 2);
    c.fillStyle = rank.color;
    c.fill();
    if (profile.activeAvatarFrame) {
      c.lineWidth = 4;
      c.strokeStyle = '#FFD166';
      c.stroke();
    }
    c.fillStyle = '#FFFDF8';
    c.font = '800 28px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(rank.badgeText, 76, topY + 44);

    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 23px "PingFang SC", sans-serif';
    c.fillText(profile.activeTitle ? `${rank.name}·${profile.activeTitle}` : rank.name, 116, topY + 30);
    c.fillStyle = pal.textSecondary;
    c.font = '600 18px "PingFang SC", sans-serif';
    c.fillText(`${profile.province}队 · 已通 ${profile.highestClearedLevel}/${CAMPAIGN_LEVELS.length} 关`, 116, topY + 59);
    c.restore();
    drawPill(c, 336, topY + 26, 52, 34, '我的', 'rgba(226, 91, 59, 0.14)', pal.accent, 16);

    this.hits.push({
      id: 'open_profile_top',
      rect: profileRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('profile');
      },
    });

    // Coins pill
    drawCard(c, 416, topY + 12, 198, 62, 31, pal.cardBg, 'rgba(217,155,38,0.28)', true);
    c.save();
    c.beginPath();
    c.arc(448, topY + 43, 18, 0, Math.PI * 2);
    c.fillStyle = '#F2B233';
    c.fill();
    c.fillStyle = '#FFF8DC';
    c.font = '900 20px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('¥', 448, topY + 44);
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    c.textAlign = 'left';
    c.fillText(String(profile.coins), 476, topY + 44);
    c.restore();

    // Audio (Music + SFX) toggle
    const soundRect = { x: 632, y: topY + 12, w: 86, h: 62 };
    const audioOn = profile.soundEnabled || profile.bgmEnabled;
    drawCard(c, soundRect.x, soundRect.y, soundRect.w, soundRect.h, 31, pal.cardBg, 'rgba(130,90,50,0.16)', true);
    c.save();
    c.fillStyle = audioOn ? pal.accent : '#A59B92';
    c.font = '800 21px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(audioOn ? '声音' : '静音', soundRect.x + 43, soundRect.y + 32);
    c.restore();
    this.hits.push({
      id: 'toggle_sound',
      rect: soundRect,
      onTap: () => {
        const nextOn = !(profile.soundEnabled || profile.bgmEnabled);
        profile.soundEnabled = nextOn;
        profile.bgmEnabled = nextOn;
        this.ctx.audio.enabled = nextOn;
        this.ctx.audio.setBgmEnabled(nextOn);
        this.ctx.store.save();
        if (nextOn) this.ctx.audio.playTap();
        this.ctx.showToast(nextOn ? '背景音乐与音效已开启' : '已切换静音模式');
      },
    });

    // Brand Title
    const titleY = 182;
    c.save();
    c.textAlign = 'center';
    c.fillStyle = pal.textPrimary;
    c.font = '900 54px "PingFang SC", "Hiragino Sans GB", sans-serif';
    c.fillText('蝴蝶棋 2.0', viewW / 2, titleY);
    c.fillStyle = pal.textSecondary;
    c.font = '600 21px "PingFang SC", sans-serif';
    c.fillText('完整 9v9 冲关模式 · 残局挑战 · 爽快连跳', viewW / 2, titleY + 38);
    c.restore();

    // Active Skin Showcase Hero Card
    const heroY = 242;
    const heroH = 264;
    drawCard(c, 36, heroY, viewW - 72, heroH, 34, pal.cardBg, 'rgba(140, 96, 54, 0.18)', true);

    const stripX = 56;
    const stripY = heroY + 18;
    const stripW = viewW - 112;
    const stripH = 154;
    const stripGrad = c.createLinearGradient(stripX, stripY, stripX, stripY + stripH);
    stripGrad.addColorStop(0, pal.boardSurfaceTop);
    stripGrad.addColorStop(1, pal.boardSurfaceBottom);
    c.save();
    roundRectPath(c, stripX, stripY, stripW, stripH, 24);
    c.fillStyle = stripGrad;
    c.fill();
    c.strokeStyle = pal.boardFrameOuter;
    c.lineWidth = 4;
    c.stroke();

    c.strokeStyle = pal.grooveOuter;
    c.globalAlpha = 0.28;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(stripX + 90, stripY + 32);
    c.lineTo(stripX + stripW - 90, stripY + stripH - 32);
    c.moveTo(stripX + 90, stripY + stripH - 32);
    c.lineTo(stripX + stripW - 90, stripY + 32);
    c.stroke();
    c.restore();

    const bob = Math.sin(timeSec * 2.4) * 5;
    const topImg = this.ctx.assets.get(theme.topAssetKey);
    const botImg = this.ctx.assets.get(theme.bottomAssetKey);
    const tokSize = 108;

    if (topImg) {
      c.save();
      c.shadowColor = 'rgba(40,20,10,0.28)';
      c.shadowBlur = 14;
      c.shadowOffsetY = 8;
      c.drawImage(
        topImg as unknown as CanvasImageSource,
        viewW / 2 - 188 - tokSize / 2,
        stripY + 77 - tokSize / 2 + bob,
        tokSize,
        tokSize
      );
      c.restore();
    }
    if (botImg) {
      c.save();
      c.shadowColor = 'rgba(40,20,10,0.28)';
      c.shadowBlur = 14;
      c.shadowOffsetY = 8;
      c.drawImage(
        botImg as unknown as CanvasImageSource,
        viewW / 2 + 188 - tokSize / 2,
        stripY + 77 - tokSize / 2 - bob,
        tokSize,
        tokSize
      );
      c.restore();
    }

    c.save();
    c.beginPath();
    c.arc(viewW / 2, stripY + 77, 32, 0, Math.PI * 2);
    c.fillStyle = pal.hubRing;
    c.fill();
    c.fillStyle = '#FFFDF5';
    c.font = '900 26px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VS', viewW / 2, stripY + 78);
    c.restore();

    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 25px "PingFang SC", sans-serif';
    c.fillText(`当前皮肤：${theme.name}`, 60, heroY + 206);
    c.fillStyle = pal.textSecondary;
    c.font = '600 19px "PingFang SC", sans-serif';
    c.fillText(`${theme.topName} vs ${theme.bottomName} · 充能 ${profile.skinChargePercent}%`, 60, heroY + 238);
    c.restore();

    const switchPillRect = { x: viewW - 196, y: heroY + 196, w: 138, h: 48 };
    drawPill(c, switchPillRect.x, switchPillRect.y, switchPillRect.w, switchPillRect.h, '更换皮肤', pal.accent, '#FFFFFF', 21);
    this.hits.push({
      id: 'hero_shop',
      rect: { x: 36, y: heroY, w: viewW - 72, h: heroH },
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('shop');
      },
    });

    // Primary CTA: 完整版 30 关冲关模式 (Base Mode!)
    const modesY = heroY + heroH + 26;
    const totalStars = this.ctx.store.getTotalPuzzleStars();
    const maxStars = CAMPAIGN_LEVELS.length * 3;
    const nextLv = Math.min(CAMPAIGN_LEVELS.length, profile.highestClearedLevel + 1);
    const campaignRect = drawTactileButton(
      c,
      40,
      modesY,
      viewW - 80,
      118,
      `冲关模式 · 第 ${nextLv} 关`,
      {
        bgTop: '#EF6D45',
        bgBottom: '#D64827',
        lipColor: '#9E3017',
        textColor: '#FFFFFF',
        fontSize: 35,
        radius: 30,
        subText: `完整 9v9 冲关 · 限步吃子/限时竞速 · ${totalStars}/${maxStars}★`,
      }
    );
    this.hits.push({
      id: 'mode_campaign_hero',
      rect: campaignRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('puzzles');
      },
    });

    // Row 2: 残局挑战专区 (Challenge) + AI 自由对战
    const row2Y = modesY + 140;
    const halfW = (viewW - 102) / 2;
    const diffLabel = this.aiDifficulty === 'easy' ? '入门' : this.aiDifficulty === 'medium' ? '进阶' : '棋圣';
    const clearedEg = this.ctx.store.getClearedEndgameCount();

    const endgameRect = drawTactileButton(c, 40, row2Y, halfW, 112, '残局挑战', {
      bgTop: '#9561D6',
      bgBottom: '#713FB3',
      lipColor: '#4E2685',
      textColor: '#FFFFFF',
      fontSize: 29,
      radius: 26,
      subText: `烧脑解谜 · 已破 ${clearedEg}/${ENDGAME_CHALLENGES.length} 局`,
    });
    this.hits.push({
      id: 'mode_endgame_challenge',
      rect: endgameRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('endgames');
      },
    });

    const aiRect = drawTactileButton(c, 62 + halfW, row2Y, halfW, 112, 'AI 自由对战', {
      bgTop: '#3DB87A',
      bgBottom: '#27955D',
      lipColor: '#1B6E43',
      textColor: '#FFFFFF',
      fontSize: 29,
      radius: 26,
      subText: `完整对局 · 难度：${diffLabel}`,
    });
    this.hits.push({
      id: 'mode_ai',
      rect: aiRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('game', { mode: 'ai', difficulty: this.aiDifficulty } as GameLaunchConfig);
      },
    });

    // Row 2b: 邀请好友组局 (RoomScene!) + 1v1 排位 + AI 难度切换
    const diffY = row2Y + 126;
    const roomPillW = Math.round(halfW * 0.58);
    const rankedPillW = halfW - roomPillW - 10;

    const roomPillRect = { x: 40, y: diffY, w: roomPillW, h: 46 };
    drawPill(c, roomPillRect.x, roomPillRect.y, roomPillRect.w, roomPillRect.h, '邀请好友组局', '#07C160', '#FFFFFF', 19);
    this.hits.push({
      id: 'mode_room_invite',
      rect: roomPillRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('room');
      },
    });

    const rankedMiniRect = { x: 50 + roomPillW, y: diffY, w: rankedPillW, h: 46 };
    drawPill(c, rankedMiniRect.x, rankedMiniRect.y, rankedMiniRect.w, rankedMiniRect.h, '1v1 排位', 'rgba(217, 130, 24, 0.16)', '#A85E08', 19);
    this.hits.push({
      id: 'mode_ranked',
      rect: rankedMiniRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('game', { mode: 'ranked', difficulty: 'medium' } as GameLaunchConfig);
      },
    });

    const diffs: { id: AIDifficulty; label: string }[] = [
      { id: 'easy', label: '入门' },
      { id: 'medium', label: '进阶' },
      { id: 'hard', label: '棋圣' },
    ];
    const pillW = (halfW - 16) / 3;
    diffs.forEach((d, idx) => {
      const px = 62 + halfW + idx * (pillW + 8);
      const active = this.aiDifficulty === d.id;
      drawPill(
        c,
        px,
        diffY,
        pillW,
        44,
        d.label,
        active ? '#2E9D64' : 'rgba(130, 95, 62, 0.14)',
        active ? '#FFFFFF' : pal.textSecondary,
        20
      );
      this.hits.push({
        id: `diff_${d.id}`,
        rect: { x: px, y: diffY, w: pillW, h: 44 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.aiDifficulty = d.id;
        },
      });
    });

    // Row 3: 三层排行榜入口 Banner
    const lbY = diffY + 62;
    const lbRect = drawTactileButton(c, 40, lbY, viewW - 80, 96, '三层排行榜 · 好友 / 省份 / 30人周赛', {
      bgTop: '#4A96DF',
      bgBottom: '#2F75BC',
      lipColor: '#1E5289',
      textColor: '#FFFFFF',
      fontSize: 27,
      radius: 24,
      subText: `已为 ${profile.province}队 贡献 +${profile.provinceTodayCount} 关 · 本周冲关 ${profile.weeklyClears} 关`,
    });
    this.hits.push({
      id: 'mode_leaderboard',
      rect: lbRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('leaderboard');
      },
    });

    // Bottom Dock (皮肤商城 / 签到与战令 / 我的·规则)
    const dockH = 122;
    const dockY = Math.max(lbY + 116, viewH - dockH - 28);
    const dockW = (viewW - 96) / 3;

    const hasCheckInDot =
      !profile.checkedInToday ||
      DAILY_TASKS.some((t) => (profile.taskProgress[t.id] ?? 0) >= t.target && !profile.taskClaimed[t.id]) ||
      PASS_LEVELS.some((p) => profile.passXp >= p.xpRequired && !profile.passClaimed.includes(p.level));

    const dockItems: { id: 'shop' | 'checkin' | 'profile'; title: string; sub: string; badge?: string; dot?: boolean }[] = [
      { id: 'shop', title: '皮肤商城', sub: `${profile.unlockedThemes.length}/4 套主题`, badge: '4套皮肤' },
      { id: 'checkin', title: '签到与战令', sub: `战令 Lv.${this.ctx.store.getPassLevel()}`, dot: hasCheckInDot },
      { id: 'profile', title: '我的', sub: '规则玩法 · 战绩', badge: '规则' },
    ];

    dockItems.forEach((item, idx) => {
      const dx = 36 + idx * (dockW + 12);
      drawCard(c, dx, dockY, dockW, dockH, 24, pal.cardBg, 'rgba(130, 95, 62, 0.18)', true);

      c.save();
      c.textAlign = 'center';
      c.fillStyle = pal.textPrimary;
      c.font = '800 25px "PingFang SC", sans-serif';
      c.fillText(item.title, dx + dockW / 2, dockY + 54);
      c.fillStyle = pal.textSecondary;
      c.font = '600 18px "PingFang SC", sans-serif';
      c.fillText(item.sub, dx + dockW / 2, dockY + 88);

      if (item.dot) {
        c.beginPath();
        c.arc(dx + dockW - 22, dockY + 22, 10, 0, Math.PI * 2);
        c.fillStyle = '#E63946';
        c.fill();
      } else if (item.badge) {
        drawPill(c, dx + dockW / 2 - 44, dockY + 10, 88, 26, item.badge, 'rgba(226, 91, 59, 0.14)', pal.accent, 15);
      }
      c.restore();

      this.hits.push({
        id: `dock_${item.id}`,
        rect: { x: dx, y: dockY, w: dockW, h: dockH },
        onTap: () => {
          this.ctx.audio.playTap();
          this.ctx.navigate(item.id);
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
