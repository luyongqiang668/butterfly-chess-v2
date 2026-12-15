import { CHECK_IN_REWARDS, DAILY_TASKS, PASS_LEVELS } from '../config/commerce';
import { getThemeById } from '../config/themes';
import {
  drawCard,
  drawPill,
  drawProgressBar,
  drawTactileButton,
  HitRegion,
  pointInRect,
} from '../render/UIPrimitives';
import { Scene, SceneContext } from './SceneManager';

type TabId = 'checkin' | 'tasks' | 'pass';

export class CheckInScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];
  private activeTab: TabId = 'checkin';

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
    c.font = '900 34px "PingFang SC", sans-serif';
    c.fillText('福利中心与战令', viewW / 2, 68);
    c.restore();

    this.hits.push({
      id: 'checkin_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    // 3 Tabs
    const tabY = 124;
    const tabs: { id: TabId; label: string }[] = [
      { id: 'checkin', label: '七日签到' },
      { id: 'tasks', label: '每日任务' },
      { id: 'pass', label: '赛季战令' },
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
        58,
        t.label,
        active ? pal.accent : 'rgba(130, 95, 62, 0.14)',
        active ? '#FFFFFF' : pal.textPrimary,
        24
      );
      this.hits.push({
        id: `tab_${t.id}`,
        rect: { x: tx, y: tabY, w: tabW, h: 58 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.activeTab = t.id;
        },
      });
    });

    const bodyY = 212;
    if (this.activeTab === 'checkin') this.renderCheckIn(c, viewW, bodyY, pal);
    else if (this.activeTab === 'tasks') this.renderTasks(c, viewW, bodyY, pal);
    else this.renderPass(c, viewW, bodyY, pal);
  }

  private renderCheckIn(
    c: CanvasRenderingContext2D,
    viewW: number,
    startY: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const profile = this.ctx.store.profile;
    drawCard(c, 32, startY, viewW - 64, 720, 32, pal.cardBg, 'rgba(130,90,50,0.16)', true);

    c.save();
    c.textAlign = 'center';
    c.fillStyle = pal.textPrimary;
    c.font = '800 28px "PingFang SC", sans-serif';
    c.fillText('连续签到 7 天，免费领【萌宠潮玩】主题皮肤！', viewW / 2, startY + 54);
    c.restore();

    // Days 1..6 in 3x2 grid
    const cellW = (viewW - 140) / 3;
    const cellH = 148;
    for (let i = 0; i < 6; i++) {
      const item = CHECK_IN_REWARDS[i];
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = 56 + col * (cellW + 14);
      const cy = startY + 94 + row * (cellH + 16);
      const claimed = i < profile.checkInStep;
      const isNext = i === profile.checkInStep && !profile.checkedInToday;

      drawCard(
        c,
        cx,
        cy,
        cellW,
        cellH,
        22,
        claimed ? 'rgba(46, 157, 100, 0.14)' : isNext ? 'rgba(243, 161, 50, 0.2)' : 'rgba(130,90,50,0.06)',
        isNext ? '#E68A1E' : 'rgba(130,90,50,0.16)',
        false
      );
      c.save();
      c.textAlign = 'center';
      c.fillStyle = pal.textSecondary;
      c.font = '700 21px "PingFang SC", sans-serif';
      c.fillText(item.label, cx + cellW / 2, cy + 36);

      c.fillStyle = pal.textPrimary;
      c.font = '800 24px "PingFang SC", sans-serif';
      c.fillText(item.rewardText, cx + cellW / 2, cy + 84);

      c.fillStyle = claimed ? '#25915A' : isNext ? '#D66D12' : '#9B8572';
      c.font = '700 18px "PingFang SC", sans-serif';
      c.fillText(claimed ? '已领取 ✓' : isNext ? '今日可领' : '待解锁', cx + cellW / 2, cy + 122);
      c.restore();
    }

    // Day 7 grand banner
    const d7 = CHECK_IN_REWARDS[6];
    const d7Y = startY + 94 + 2 * (cellH + 16);
    const d7Claimed = profile.checkInStep >= 7;
    drawCard(c, 56, d7Y, viewW - 112, 134, 24, 'rgba(232, 97, 60, 0.12)', '#E25B3B', false);

    const petImg = this.ctx.assets.get('pet_top');
    if (petImg) c.drawImage(petImg as unknown as CanvasImageSource, 76, d7Y + 21, 92, 92);

    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#B83A1C';
    c.font = '900 28px "PingFang SC", sans-serif';
    c.fillText('第 7 天终极大奖：卡皮巴拉萌宠皮肤', 186, d7Y + 54);
    c.fillStyle = pal.textSecondary;
    c.font = '600 21px "PingFang SC", sans-serif';
    c.fillText(d7Claimed ? '已领取终极大奖 ✓' : `${d7.rewardText} · 次留核心福利`, 186, d7Y + 96);
    c.restore();

    // Claim CTA
    const btnY = d7Y + 158;
    const btnRect = drawTactileButton(
      c,
      80,
      btnY,
      viewW - 160,
      82,
      profile.checkedInToday ? '今日已完成签到 ✓（明日再来）' : '立即领取今日签到奖励',
      {
        bgTop: profile.checkedInToday ? '#A6A6A6' : '#EF6D45',
        bgBottom: profile.checkedInToday ? '#8C8C8C' : '#D64827',
        lipColor: profile.checkedInToday ? '#707070' : '#9E3017',
        textColor: '#FFFFFF',
        fontSize: 28,
        disabled: profile.checkedInToday,
      }
    );
    if (!profile.checkedInToday) {
      this.hits.push({
        id: 'do_checkin',
        rect: btnRect,
        onTap: () => {
          const res = this.ctx.store.claimCheckIn();
          if (res) {
            this.ctx.audio.playUnlock();
            this.ctx.showToast(`第 ${res.day} 天签到成功！获得 ${res.rewardText}`);
          }
        },
      });
    }
  }

  private renderTasks(
    c: CanvasRenderingContext2D,
    viewW: number,
    startY: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const profile = this.ctx.store.profile;
    DAILY_TASKS.forEach((task, idx) => {
      const ty = startY + idx * 156;
      drawCard(c, 32, ty, viewW - 64, 138, 26, pal.cardBg, 'rgba(130,90,50,0.16)', true);

      const cur = profile.taskProgress[task.id] ?? 0;
      const done = cur >= task.target;
      const claimed = Boolean(profile.taskClaimed[task.id]);

      c.save();
      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '800 26px "PingFang SC", sans-serif';
      c.fillText(task.title, 60, ty + 46);

      c.fillStyle = pal.textSecondary;
      c.font = '600 20px "PingFang SC", sans-serif';
      c.fillText(`奖励：金币 +${task.rewardCoins} · 战令 XP +${task.rewardPassXp}`, 60, ty + 82);
      c.restore();

      drawProgressBar(c, 60, ty + 100, 360, 16, cur / task.target, 'rgba(130,90,50,0.14)', '#3DB87A', '#24945A');

      const btnRect = drawTactileButton(
        c,
        viewW - 224,
        ty + 36,
        168,
        66,
        claimed ? '已领取' : done ? '领取奖励' : `${cur}/${task.target}`,
        {
          bgTop: claimed ? '#A6A6A6' : done ? '#3DB87A' : '#E5D8C7',
          bgBottom: claimed ? '#8C8C8C' : done ? '#25915A' : '#D3C3AE',
          lipColor: claimed ? '#707070' : done ? '#186B41' : '#AE9B83',
          textColor: claimed || done ? '#FFFFFF' : pal.textPrimary,
          fontSize: 22,
          disabled: claimed || !done,
        }
      );

      if (done && !claimed) {
        this.hits.push({
          id: `claim_task_${task.id}`,
          rect: btnRect,
          onTap: () => {
            const res = this.ctx.store.claimTask(task.id);
            if (res) {
              this.ctx.audio.playUnlock();
              this.ctx.showToast(`任务完成！获得 +${res.coins} 金币，战令 XP +${res.passXp}`);
            }
          },
        });
      }
    });
  }

  private renderPass(
    c: CanvasRenderingContext2D,
    viewW: number,
    startY: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const profile = this.ctx.store.profile;
    const lv = this.ctx.store.getPassLevel();

    // Header summary card
    drawCard(c, 32, startY, viewW - 64, 152, 28, '#3B2518', 'rgba(244, 196, 78, 0.45)', true);
    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#FFE08A';
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText(`夏日蝴蝶战令 · Lv.${lv}`, 62, startY + 52);
    c.fillStyle = '#F2E4D2';
    c.font = '600 21px "PingFang SC", sans-serif';
    c.fillText(`当前战令经验：${profile.passXp} / 450 XP（对局与任务自动累计）`, 62, startY + 90);
    c.restore();
    drawProgressBar(c, 62, startY + 114, viewW - 124, 18, profile.passXp / 450, 'rgba(255,255,255,0.18)', '#FFD166', '#F4A261');

    // 5 Pass levels
    PASS_LEVELS.forEach((lvl, idx) => {
      const py = startY + 176 + idx * 124;
      const reached = profile.passXp >= lvl.xpRequired;
      const claimed = profile.passClaimed.includes(lvl.level);

      drawCard(
        c,
        32,
        py,
        viewW - 64,
        108,
        22,
        pal.cardBg,
        reached && !claimed ? '#E68A1E' : 'rgba(130,90,50,0.16)',
        true
      );

      drawPill(c, 52, py + 28, 96, 52, `Lv.${lvl.level}`, reached ? '#E25B3B' : 'rgba(130,90,50,0.16)', reached ? '#FFFFFF' : pal.textSecondary, 24);

      c.save();
      c.textAlign = 'left';
      c.fillStyle = pal.textPrimary;
      c.font = '800 25px "PingFang SC", sans-serif';
      c.fillText(lvl.rewardText, 166, py + 45);
      c.fillStyle = pal.textSecondary;
      c.font = '600 19px "PingFang SC", sans-serif';
      c.fillText(`需要 ${lvl.xpRequired} XP`, 166, py + 78);
      c.restore();

      const btnRect = drawTactileButton(
        c,
        viewW - 208,
        py + 24,
        152,
        60,
        claimed ? '已领取' : reached ? '立即领取' : '未达成',
        {
          bgTop: claimed ? '#A6A6A6' : reached ? '#F3A132' : '#E5D8C7',
          bgBottom: claimed ? '#8C8C8C' : reached ? '#D67D15' : '#D3C3AE',
          lipColor: claimed ? '#707070' : reached ? '#9A5409' : '#AE9B83',
          textColor: claimed || reached ? '#FFFFFF' : pal.textSecondary,
          fontSize: 21,
          disabled: claimed || !reached,
        }
      );

      if (reached && !claimed) {
        this.hits.push({
          id: `claim_pass_${lvl.level}`,
          rect: btnRect,
          onTap: () => {
            const res = this.ctx.store.claimPassLevel(lvl.level);
            if (res) {
              this.ctx.audio.playUnlock();
              this.ctx.showToast(`战令 Lv.${lvl.level} 奖励已领取：${res.rewardText}`);
            }
          },
        });
      }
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
