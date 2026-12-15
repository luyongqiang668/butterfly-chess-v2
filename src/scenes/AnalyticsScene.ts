import { getThemeById } from '../config/themes';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { Scene, SceneContext } from './SceneManager';

export class AnalyticsScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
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
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText('PRD 5.1 埋点与研发规范', viewW / 2, 68);
    c.restore();

    this.hits.push({
      id: 'analytics_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    // 5 Core Event KPI tiles
    const summary = this.ctx.analytics.getSummary();
    const kpis = [
      { id: 'game_start', label: '对局开始', val: summary.game_start, color: '#3E8EDE' },
      { id: 'ad_show', label: '广告触发', val: summary.ad_show, color: '#E88A25' },
      { id: 'combo_jump', label: '连跳发生', val: summary.combo_jump, color: '#E25B3B' },
      { id: 'skin_unlock', label: '皮肤解锁', val: summary.skin_unlock, color: '#2E9D64' },
      { id: 'game_end', label: '对局结算', val: summary.game_end, color: '#7D5BA6' },
    ];

    const kpiW = (viewW - 96) / 5;
    kpis.forEach((k, idx) => {
      const kx = 32 + idx * (kpiW + 8);
      drawCard(c, kx, 120, kpiW, 114, 20, pal.cardBg, 'rgba(130,90,50,0.16)', true);
      c.save();
      c.textAlign = 'center';
      c.fillStyle = k.color;
      c.font = '900 34px "PingFang SC", sans-serif';
      c.fillText(String(k.val), kx + kpiW / 2, 166);
      c.fillStyle = pal.textSecondary;
      c.font = '700 18px "PingFang SC", sans-serif';
      c.fillText(k.label, kx + kpiW / 2, 206);
      c.restore();
    });

    // V1.0/V2.0 Remote Ad Switch & Engineering Metrics Card
    const adOn = this.ctx.adManager.isAdEnabled();
    const adUsed = this.ctx.adManager.getDailyAdCount();
    const adCap = this.ctx.adManager.getDailyLimit();
    drawCard(c, 32, 250, viewW - 64, 184, 24, '#2E221A', 'rgba(244,196,78,0.35)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#FFE08A';
    c.font = '800 23px "PingFang SC", sans-serif';
    c.fillText(
      `远程开关 app_config.ad_enabled = ${adOn ? 'true (V2.0)' : 'false (V1.0 零广告)'}`,
      54,
      288
    );

    c.fillStyle = '#F2E7DA';
    c.font = '600 19px "PingFang SC", sans-serif';
    c.fillText(`• 每日广告上限：${adUsed}/${adCap} 次（超限自动切回微信分享，绝不卡死）`, 54, 326);
    c.fillText('• 3 秒通关演出：0.35s 顿帧 + 爆金币 + 红章 + 剪影充能 + 400ms 切关', 54, 358);
    c.fillText('• 首包预算：8 枚 2.5D/3D 棋子 WebP 75.5 KB · 30 关 + 三层榜', 54, 390);
    c.restore();

    const toggleBtn = drawTactileButton(
      c,
      viewW - 234,
      262,
      180,
      46,
      adOn ? '切回 V1.0 零广告' : '试切 V2.0 广告态',
      {
        bgTop: adOn ? '#38B86D' : '#F3A132',
        bgBottom: adOn ? '#239453' : '#D67D15',
        lipColor: adOn ? '#166E3C' : '#9A5409',
        textColor: '#FFFFFF',
        fontSize: 18,
        radius: 16,
      }
    );
    this.hits.push({
      id: 'toggle_ad_phase',
      rect: toggleBtn,
      onTap: () => {
        this.ctx.audio.playTap();
        const next = !this.ctx.adManager.isAdEnabled();
        this.ctx.adManager.setAdEnabled(next);
        this.ctx.showToast(next ? '已热切至 V2.0 广告变现态 (ad_enabled=true)' : '已切回 V1.0 零广告推广态 (ad_enabled=false)');
      },
    });

    // Recent Events Stream Card
    const logY = 448;
    const logH = Math.max(360, viewH - logY - 118);
    drawCard(c, 32, logY, viewW - 64, logH, 26, pal.cardBg, 'rgba(130,90,50,0.16)', true);

    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    c.fillText('实时埋点事件流（最新在前）', 56, logY + 42);
    c.restore();

    const events = [...this.ctx.analytics.getEvents()].reverse();
    const maxRows = Math.max(4, Math.floor((logH - 76) / 68));

    if (events.length === 0) {
      c.save();
      c.textAlign = 'center';
      c.fillStyle = pal.textSecondary;
      c.font = '600 22px "PingFang SC", sans-serif';
      c.fillText('暂无埋点事件，开始一局对战或点击广告即可实时采集', viewW / 2, logY + logH / 2);
      c.restore();
    } else {
      events.slice(0, maxRows).forEach((ev, idx) => {
        const ey = logY + 66 + idx * 66;
        drawPill(c, 52, ey + 6, 154, 34, ev.id, 'rgba(226, 91, 59, 0.14)', pal.accent, 18);
        c.save();
        c.textAlign = 'left';
        c.fillStyle = pal.textPrimary;
        c.font = '700 20px "PingFang SC", sans-serif';
        c.fillText(`${ev.name}  [${ev.timeStr}]`, 218, ey + 28);

        c.fillStyle = pal.textSecondary;
        c.font = '500 17px monospace';
        const json = JSON.stringify(ev.params);
        c.fillText(json.length > 52 ? json.slice(0, 52) + '…' : json, 56, ey + 56);
        c.restore();
      });
    }

    // Bottom clear button
    const clearRect = drawTactileButton(c, 180, viewH - 96, viewW - 360, 64, '清空本地埋点日志', {
      bgTop: '#E5D8C7',
      bgBottom: '#D3C3AE',
      lipColor: '#AE9B83',
      textColor: pal.textPrimary,
      fontSize: 22,
    });
    this.hits.push({
      id: 'clear_analytics',
      rect: clearRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.analytics.clear();
        this.ctx.showToast('已清空埋点日志');
      },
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
