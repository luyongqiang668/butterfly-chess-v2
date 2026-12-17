import { getThemeById } from '../config/themes';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { PROVINCE_LIST } from '../systems/Leaderboard';
import { Scene, SceneContext } from './SceneManager';

type BoardTab = 'friends' | 'province' | 'weekly';

export class LeaderboardScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];
  private activeTab: BoardTab = 'friends';
  private weeklyPage = 0; // 30 players paginated 8 per page

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  onEnter(params?: unknown): void {
    const p = params as { tab?: BoardTab } | undefined;
    if (p?.tab) this.activeTab = p.tab;
    this.weeklyPage = 0;
    this.ctx.leaderboard.refreshFriends();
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
    const backRect = { x: 28, y: 40, w: 108, h: 56 };
    drawCard(c, backRect.x, backRect.y, backRect.w, backRect.h, 28, pal.cardBg, 'rgba(130,90,50,0.18)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('‹ 返回', backRect.x + 54, backRect.y + 29);
    c.font = '900 34px "PingFang SC", sans-serif';
    c.fillText('冲关三层排行榜', viewW / 2, 68);
    c.restore();

    this.hits.push({
      id: 'lb_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('puzzles');
      },
    });

    // 3-Tier Tabs
    const tabY = 122;
    const tabs: { id: BoardTab; label: string }[] = [
      { id: 'friends', label: '微信好友榜' },
      { id: 'province', label: '地域省份榜' },
      { id: 'weekly', label: '30人小组周赛' },
    ];
    const tabW = (viewW - 96) / 3;
    tabs.forEach((t, idx) => {
      const tx = 36 + idx * (tabW + 12);
      const active = this.activeTab === t.id;
      drawPill(
        c,
        tx,
        tabY,
        tabW,
        56,
        t.label,
        active ? pal.accent : 'rgba(130, 95, 62, 0.14)',
        active ? '#FFFFFF' : pal.textPrimary,
        22
      );
      this.hits.push({
        id: `lb_tab_${t.id}`,
        rect: { x: tx, y: tabY, w: tabW, h: 56 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.activeTab = t.id;
        },
      });
    });

    const bodyY = 204;
    if (this.activeTab === 'friends') this.renderFriendsTab(c, viewW, viewH, bodyY, pal);
    else if (this.activeTab === 'province') this.renderProvinceTab(c, viewW, viewH, bodyY, pal);
    else this.renderWeeklyTab(c, viewW, viewH, bodyY, pal);
  }

  private renderFriendsTab(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    startY: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const rows = this.ctx.leaderboard.getFriendRankings();

    // Banner
    drawCard(c, 32, startY, viewW - 64, 96, 24, '#362318', 'rgba(244,196,78,0.4)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#FFE08A';
    c.font = '800 24px "PingFang SC", sans-serif';
    c.fillText('微信好友地图插旗榜 · 实时同步云托管', 58, startY + 38);
    c.fillStyle = '#EEDFD0';
    c.font = '600 19px "PingFang SC", sans-serif';
    c.fillText('每超越 1 名好友，结算页弹出炫耀卡片，邀好友一起冲关！', 58, startY + 72);
    c.restore();

    const listY = startY + 116;
    rows.slice(0, 8).forEach((row, idx) => {
      const ry = listY + idx * 96;
      drawCard(
        c,
        32,
        ry,
        viewW - 64,
        84,
        22,
        row.isSelf ? 'rgba(232, 97, 60, 0.14)' : pal.cardBg,
        row.isSelf ? pal.accent : 'rgba(130,90,50,0.14)',
        true
      );

      // Rank badge
      const rankColor = row.rank === 1 ? '#E69F00' : row.rank === 2 ? '#8A9AA8' : row.rank === 3 ? '#B87344' : pal.textSecondary;
      c.save();
      c.textAlign = 'center';
      c.fillStyle = rankColor;
      c.font = '900 28px "PingFang SC", sans-serif';
      c.fillText(String(row.rank), 72, ry + 44);

      // Avatar circle
      c.beginPath();
      c.arc(130, ry + 42, 26, 0, Math.PI * 2);
      c.fillStyle = row.avatarColor;
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.font = '800 24px "PingFang SC", sans-serif';
      c.textBaseline = 'middle';
      c.fillText(row.avatarChar, 130, ry + 43);

      // Name & progress
      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '800 24px "PingFang SC", sans-serif';
      c.fillText(row.nickname, 174, ry + 32);
      c.fillStyle = pal.textSecondary;
      c.font = '600 19px "PingFang SC", sans-serif';
      c.fillText(`累计 ${row.totalStars} ★ · 已在闯关地图插旗`, 174, ry + 60);

      // Stage pill
      drawPill(
        c,
        viewW - 196,
        ry + 20,
        142,
        44,
        `第 ${row.clearedLevel} 关`,
        row.isSelf ? pal.accent : 'rgba(130,90,50,0.12)',
        row.isSelf ? '#FFFFFF' : pal.textPrimary,
        21
      );
      c.restore();
    });

    const halfW = (viewW - 96) / 2;
    const roomRect = drawTactileButton(c, 40, viewH - 114, halfW, 76, '建房邀请约战', {
      bgTop: '#1AD16B',
      bgBottom: '#07B455',
      lipColor: '#05863F',
      textColor: '#FFFFFF',
      fontSize: 24,
    });
    this.hits.push({
      id: 'lb_open_room',
      rect: roomRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('room', { mode: 'wechat' });
      },
    });

    const shareRect = drawTactileButton(c, 56 + halfW, viewH - 114, halfW, 76, '分享炫耀进度', {
      bgTop: '#EF6D45',
      bgBottom: '#D64827',
      lipColor: '#9E3017',
      textColor: '#FFFFFF',
      fontSize: 24,
    });
    this.hits.push({
      id: 'lb_share_friends',
      rect: shareRect,
      onTap: () => {
        this.ctx.audio.playTap();
        const lv = this.ctx.store.profile.highestClearedLevel;
        this.ctx.platform
          .shareInvite(`我在《蝴蝶棋 2.0》已冲破第 ${lv} 关，快来好友榜超越我！`)
          .then(() => this.ctx.showToast('已拉起微信好友分享卡片！'));
      },
    });
  }

  private renderProvinceTab(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    startY: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const profile = this.ctx.store.profile;
    const rows = this.ctx.leaderboard.getProvinceRankings();

    // Province Contribution Hero Card
    drawCard(c, 32, startY, viewW - 64, 126, 26, '#362318', 'rgba(244,196,78,0.4)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#FFE08A';
    c.font = '900 28px "PingFang SC", sans-serif';
    c.fillText(`当前归属战队：${profile.province}队`, 58, startY + 42);
    c.fillStyle = '#F2E4D2';
    c.font = '600 20px "PingFang SC", sans-serif';
    c.fillText(`今日已为 ${profile.province}队 贡献 +${profile.provinceTodayCount} 关`, 58, startY + 84);
    c.restore();

    const switchBtn = drawTactileButton(c, viewW - 224, startY + 34, 168, 56, '切换省份', {
      bgTop: '#F3A132',
      bgBottom: '#D67D15',
      lipColor: '#9A5409',
      textColor: '#FFFFFF',
      fontSize: 21,
    });
    this.hits.push({
      id: 'switch_province',
      rect: switchBtn,
      onTap: () => {
        this.ctx.audio.playTap();
        const idx = PROVINCE_LIST.indexOf(profile.province as (typeof PROVINCE_LIST)[number]);
        const next = PROVINCE_LIST[(idx + 1) % PROVINCE_LIST.length];
        this.ctx.store.setProvince(next);
        this.ctx.showToast(`已切换归属地域战队：${next}队`);
      },
    });

    const listY = startY + 146;
    rows.slice(0, 9).forEach((row, idx) => {
      const ry = listY + idx * 82;
      if (ry + 74 > viewH - 36) return;
      drawCard(
        c,
        32,
        ry,
        viewW - 64,
        72,
        20,
        row.isSelfProvince ? 'rgba(232, 97, 60, 0.14)' : pal.cardBg,
        row.isSelfProvince ? pal.accent : 'rgba(130,90,50,0.14)',
        true
      );
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = row.rank <= 3 ? '#D97B18' : pal.textSecondary;
      c.font = '900 26px "PingFang SC", sans-serif';
      c.fillText(`#${row.rank}`, 74, ry + 37);

      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '800 24px "PingFang SC", sans-serif';
      c.fillText(`${row.province}队${row.isSelfProvince ? '（我的战队）' : ''}`, 124, ry + 37);

      c.textAlign = 'right';
      c.fillStyle = pal.accent;
      c.font = '800 23px "PingFang SC", sans-serif';
      c.fillText(`${row.totalClears.toLocaleString()} 关`, viewW - 58, ry + 37);
      c.restore();
    });
  }

  private renderWeeklyTab(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    startY: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const all = this.ctx.leaderboard.getWeeklyGroupRankings();
    const selfRow = all.find((r) => r.isSelf);
    const countdown = this.ctx.leaderboard.getWeeklyCountdownText();

    // Weekly League Header
    drawCard(c, 32, startY, viewW - 64, 126, 26, '#362318', 'rgba(244,196,78,0.4)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#FFE08A';
    c.font = '900 26px "PingFang SC", sans-serif';
    c.fillText(`每周 30 人冲关小组赛 · ${countdown}`, 58, startY + 42);
    c.fillStyle = '#F2E4D2';
    c.font = '600 20px "PingFang SC", sans-serif';
    c.fillText(
      `你的小组排名：第 ${selfRow?.rank ?? 30} 名（本周已通 ${selfRow?.weeklyClears ?? 0} 关）· 前 3 名瓜分大奖`,
      58,
      startY + 84
    );
    c.restore();

    const perPage = 8;
    const totalPages = Math.ceil(all.length / perPage);
    const pageRows = all.slice(this.weeklyPage * perPage, (this.weeklyPage + 1) * perPage);

    const listY = startY + 146;
    pageRows.forEach((row, idx) => {
      const ry = listY + idx * 84;
      if (ry + 74 > viewH - 110) return;

      const isTop3 = row.rank <= 3;
      drawCard(
        c,
        32,
        ry,
        viewW - 64,
        74,
        20,
        row.isSelf ? 'rgba(232, 97, 60, 0.16)' : isTop3 ? 'rgba(255, 248, 225, 0.96)' : pal.cardBg,
        row.isSelf ? pal.accent : isTop3 ? '#E6A11E' : 'rgba(130,90,50,0.14)',
        true
      );

      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = isTop3 ? '#D97B18' : pal.textSecondary;
      c.font = '900 25px "PingFang SC", sans-serif';
      c.fillText(String(row.rank), 68, ry + 38);

      c.beginPath();
      c.arc(118, ry + 37, 22, 0, Math.PI * 2);
      c.fillStyle = row.avatarColor;
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.font = '800 20px "PingFang SC", sans-serif';
      c.fillText(row.avatarChar, 118, ry + 38);

      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '800 22px "PingFang SC", sans-serif';
      c.fillText(row.nickname, 154, row.prizeText ? ry + 26 : ry + 38);

      if (row.prizeText) {
        c.fillStyle = '#C87812';
        c.font = '700 16px "PingFang SC", sans-serif';
        c.fillText(row.prizeText, 154, ry + 54);
      }

      drawPill(
        c,
        viewW - 180,
        ry + 17,
        126,
        40,
        `${row.weeklyClears} 关`,
        row.isSelf ? pal.accent : 'rgba(130,90,50,0.12)',
        row.isSelf ? '#FFFFFF' : pal.textPrimary,
        20
      );
      c.restore();
    });

    // Pagination Controls
    const navY = viewH - 94;
    const prevRect = drawTactileButton(c, 56, navY, 180, 60, '‹ 上一页', {
      bgTop: '#EAE0D3',
      bgBottom: '#D8C9B6',
      lipColor: '#B5A28B',
      textColor: pal.textPrimary,
      fontSize: 22,
      disabled: this.weeklyPage === 0,
    });
    if (this.weeklyPage > 0) {
      this.hits.push({
        id: 'wg_prev',
        rect: prevRect,
        onTap: () => {
          this.ctx.audio.playTap();
          this.weeklyPage--;
        },
      });
    }

    c.save();
    c.textAlign = 'center';
    c.fillStyle = pal.textSecondary;
    c.font = '700 22px "PingFang SC", sans-serif';
    c.fillText(`第 ${this.weeklyPage + 1} / ${totalPages} 页（共 30 人）`, viewW / 2, navY + 32);
    c.restore();

    const nextRect = drawTactileButton(c, viewW - 236, navY, 180, 60, '下一页 ›', {
      bgTop: '#EAE0D3',
      bgBottom: '#D8C9B6',
      lipColor: '#B5A28B',
      textColor: pal.textPrimary,
      fontSize: 22,
      disabled: this.weeklyPage >= totalPages - 1,
    });
    if (this.weeklyPage < totalPages - 1) {
      this.hits.push({
        id: 'wg_next',
        rect: nextRect,
        onTap: () => {
          this.ctx.audio.playTap();
          this.weeklyPage++;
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
