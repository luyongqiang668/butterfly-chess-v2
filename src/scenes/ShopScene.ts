import { getThemeById, SkinTheme, THEMES } from '../config/themes';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
  roundRectPath,
} from '../render/UIPrimitives';
import { Scene, SceneContext } from './SceneManager';

export class ShopScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  update(_dt: number, _timeSec: number): void {}

  render(c: CanvasRenderingContext2D, viewW: number, viewH: number, _timeSec: number): void {
    this.hits = [];
    const profile = this.ctx.store.profile;
    const activeTheme = getThemeById(profile.selectedTheme);
    const pal = activeTheme.palette;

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
    c.fillText('主题皮肤商城', viewW / 2, 68);
    c.restore();

    this.hits.push({
      id: 'shop_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    drawPill(c, viewW - 190, 44, 160, 48, `金币 ${profile.coins}`, 'rgba(242, 178, 51, 0.2)', '#8A5400', 22);

    const isV1 = this.ctx.adManager.isFallbackMode();
    c.save();
    c.textAlign = 'center';
    c.fillStyle = pal.textSecondary;
    c.font = '600 20px "PingFang SC", sans-serif';
    c.fillText(
      isV1
        ? 'V1.0 推广期（零广告）：支持闯关充能、微信分享助力与金币免费解锁'
        : 'V2.0 商业化态：支持激励视频、好友助力、战令与直购解锁',
      viewW / 2,
      122
    );
    c.restore();

    const startY = 152;
    const cardH = Math.min(278, Math.floor((viewH - startY - 40) / 4) - 14);
    const cardGap = 16;

    THEMES.forEach((th, idx) => {
      const cy = startY + idx * (cardH + cardGap);
      this.renderThemeCard(c, th, 32, cy, viewW - 64, cardH);
    });
  }

  private renderThemeCard(
    c: CanvasRenderingContext2D,
    th: SkinTheme,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const profile = this.ctx.store.profile;
    const unlocked = this.ctx.store.isThemeUnlocked(th.id);
    const isTrial = th.id === 'pet' && this.ctx.store.isPetTrialActive();
    const equipped = profile.selectedTheme === th.id;
    const isV1 = this.ctx.adManager.isFallbackMode();

    drawCard(
      c,
      x,
      y,
      w,
      h,
      28,
      'rgba(255, 253, 249, 0.96)',
      equipped ? th.palette.accent : 'rgba(130, 95, 62, 0.18)',
      true
    );

    const swW = 212;
    const swH = h - 32;
    const swX = x + 18;
    const swY = y + 16;

    c.save();
    const grad = c.createLinearGradient(swX, swY, swX, swY + swH);
    grad.addColorStop(0, th.palette.boardSurfaceTop);
    grad.addColorStop(1, th.palette.boardSurfaceBottom);
    roundRectPath(c, swX, swY, swW, swH, 20);
    c.fillStyle = grad;
    c.fill();
    c.strokeStyle = th.palette.boardFrameOuter;
    c.lineWidth = 3;
    c.stroke();

    const imgTop = this.ctx.assets.get(th.topAssetKey);
    const imgBot = this.ctx.assets.get(th.bottomAssetKey);
    const tokSz = Math.min(92, swH * 0.48);

    if (imgTop) {
      c.drawImage(imgTop as unknown as CanvasImageSource, swX + 18, swY + swH / 2 - tokSz / 2 - 10, tokSz, tokSz);
    }
    if (imgBot) {
      c.drawImage(
        imgBot as unknown as CanvasImageSource,
        swX + swW - tokSz - 18,
        swY + swH / 2 - tokSz / 2 + 10,
        tokSz,
        tokSz
      );
    }
    c.restore();

    const rx = swX + swW + 22;
    const rw = w - swW - 56;

    c.save();
    c.textAlign = 'left';
    c.fillStyle = '#3E2718';
    c.font = '900 28px "PingFang SC", sans-serif';
    c.fillText(`${th.code} ${th.name}`, rx, y + 44);

    const badgeText = equipped
      ? isTrial
        ? '24h 体验中'
        : '当前使用中'
      : isTrial
        ? '24h 体验卡'
        : th.id === 'pet' && isV1
          ? '冲关/分享解锁'
          : th.unlock.tag;

    drawPill(
      c,
      x + w - 166,
      y + 20,
      146,
      36,
      badgeText,
      equipped ? '#2E9D64' : 'rgba(226, 91, 59, 0.14)',
      equipped ? '#FFFFFF' : '#C84B28',
      17
    );

    c.fillStyle = '#735640';
    c.font = '600 20px "PingFang SC", sans-serif';
    c.fillText(`${th.topName} VS ${th.bottomName}`, rx, y + 80);

    c.fillStyle = '#92745C';
    c.font = '500 18px "PingFang SC", sans-serif';
    const hint =
      th.id === 'pet'
        ? `冲关充能 ${profile.skinChargePercent}% · 第10关试用 / 第30关永久`
        : th.unlock.unlockHint;
    c.fillText(hint, rx, y + 112);
    c.restore();

    const btnY = y + h - 82;
    if (unlocked) {
      const btnRect = drawTactileButton(
        c,
        rx,
        btnY,
        rw,
        60,
        equipped ? '已装备 ✓' : isTrial ? '装备 24h 体验皮肤' : '立即装备使用',
        {
          bgTop: equipped ? '#A9B5AD' : '#3AB576',
          bgBottom: equipped ? '#8E9B92' : '#25915A',
          lipColor: equipped ? '#727E76' : '#186B41',
          textColor: '#FFFFFF',
          fontSize: 23,
          disabled: equipped,
        }
      );
      if (!equipped) {
        this.hits.push({
          id: `equip_${th.id}`,
          rect: btnRect,
          onTap: () => {
            this.ctx.audio.playSelect();
            this.ctx.store.selectTheme(th.id);
            this.ctx.audio.setSceneContext(th.id, 'lobby');
            this.ctx.showToast(`已装备【${th.name}】主题与专属配乐`);
          },
        });
      }
      return;
    }

    const halfBtn = (rw - 12) / 2;

    if (th.id === 'pet') {
      const done = isV1 ? profile.inviteProgress.pet ?? 0 : profile.adProgress.pet ?? 0;
      const req = isV1 ? th.unlock.invitesRequired ?? 2 : th.unlock.adsRequired ?? 3;
      const r1 = drawTactileButton(
        c,
        rx,
        btnY,
        halfBtn,
        60,
        isV1 ? `分享助力 (${done}/${req})` : `看视频 (${done}/${req})`,
        {
          bgTop: '#F3A132',
          bgBottom: '#D67D15',
          lipColor: '#9A5409',
          textColor: '#FFFFFF',
          fontSize: 20,
        }
      );
      this.hits.push({
        id: 'unlock_pet_primary',
        rect: r1,
        onTap: () => {
          this.ctx.adManager.showRewardedVideo(
            'SL_SETTLEMENT_ROULETTE',
            () => {
              const next = (profile.adProgress.pet ?? 0) + 1;
              profile.adProgress.pet = next;
              this.ctx.store.save();
              if (next >= 3) {
                this.ctx.store.unlockTheme('pet', 'ad');
                this.ctx.showToast('恭喜解锁并装备【萌宠潮玩】皮肤！');
              } else {
                this.ctx.showToast(`进度 +1！再看 ${3 - next} 次即可免费解锁`);
              }
            },
            () => {
              this.ctx.platform
                .shareInvite('帮我助力解锁《蝴蝶棋》卡皮巴拉皮肤！')
                .then(() => {
                  const next = (profile.inviteProgress.pet ?? 0) + 1;
                  profile.inviteProgress.pet = next;
                  this.ctx.store.save();
                  if (next >= 2) {
                    this.ctx.audio.playUnlock();
                    this.ctx.store.unlockTheme('pet', 'invite');
                    this.ctx.showToast('好友助力达成！已永久解锁【萌宠潮玩】');
                  } else {
                    this.ctx.audio.playTap();
                    this.ctx.showToast(`微信助力成功 (${next}/2)，再分享 1 次立得皮肤`);
                  }
                });
            },
            '解锁【萌宠潮玩】皮肤'
          );
        },
      });

      const coinPrice = th.unlock.coinsPrice ?? 600;
      const r2 = drawTactileButton(c, rx + halfBtn + 12, btnY, halfBtn, 60, `${coinPrice} 金币解锁`, {
        bgTop: '#4A96DF',
        bgBottom: '#2F75BC',
        lipColor: '#1E5289',
        textColor: '#FFFFFF',
        fontSize: 20,
      });
      this.hits.push({
        id: 'unlock_pet_coins',
        rect: r2,
        onTap: () => this.tryCoinUnlock(th, coinPrice),
      });
    } else if (th.id === 'guochao') {
      const passLv = this.ctx.store.getPassLevel();
      const canPassUnlock = passLv >= (th.unlock.passLevelRequired ?? 5);
      const r1 = drawTactileButton(
        c,
        rx,
        btnY,
        halfBtn,
        60,
        canPassUnlock ? '战令 Lv.5 免费领' : `战令 Lv.${passLv}/5 领`,
        {
          bgTop: '#D94B38',
          bgBottom: '#B52D1E',
          lipColor: '#7E1A10',
          textColor: '#FFF8E6',
          fontSize: 20,
        }
      );
      this.hits.push({
        id: 'unlock_guochao_pass',
        rect: r1,
        onTap: () => {
          if (canPassUnlock) {
            this.ctx.audio.playUnlock();
            this.ctx.store.unlockTheme('guochao', 'pass');
            this.ctx.audio.setSceneContext('guochao', 'lobby');
            this.ctx.showToast('恭喜！战令达标免费解锁【国潮福运】');
          } else {
            this.ctx.audio.playTap();
            this.ctx.navigate('checkin');
            this.ctx.showToast('完成每日签到与对局任务升级战令即可免费领！');
          }
        },
      });

      const coinPrice = th.unlock.coinsPrice ?? 1200;
      const r2 = drawTactileButton(c, rx + halfBtn + 12, btnY, halfBtn, 60, `${coinPrice} 金币兑换`, {
        bgTop: '#D9A036',
        bgBottom: '#B67D1B',
        lipColor: '#82560C',
        textColor: '#FFFFFF',
        fontSize: 20,
      });
      this.hits.push({
        id: 'unlock_guochao_coins',
        rect: r2,
        onTap: () => this.tryCoinUnlock(th, coinPrice),
      });
    } else {
      const done = profile.adProgress.dessert ?? 0;
      const req = th.unlock.adsRequired ?? 3;
      const r1 = drawTactileButton(
        c,
        rx,
        btnY,
        halfBtn,
        60,
        isV1 ? `分享助力 (${done}/${req})` : `看视频 (${done}/${req})`,
        {
          bgTop: '#EC7A97',
          bgBottom: '#D45778',
          lipColor: '#9C3450',
          textColor: '#FFFFFF',
          fontSize: 20,
        }
      );
      this.hits.push({
        id: 'unlock_dessert_primary',
        rect: r1,
        onTap: () => {
          const advance = () => {
            const next = (profile.adProgress.dessert ?? 0) + 1;
            profile.adProgress.dessert = next;
            this.ctx.store.save();
            if (next >= req) {
              this.ctx.audio.playUnlock();
              this.ctx.store.unlockTheme('dessert', isV1 ? 'invite' : 'ad');
              this.ctx.showToast('恭喜解锁并装备【夏日甜品】皮肤！');
            } else {
              this.ctx.showToast(`进度 +1 (${next}/${req})，继续加油！`);
            }
          };
          this.ctx.adManager.showRewardedVideo(
            'SL_SETTLEMENT_ROULETTE',
            advance,
            () => {
              this.ctx.platform.shareInvite('邀请你体验《蝴蝶棋》夏日甜品皮肤！').then(advance);
            },
            '解锁【夏日甜品】皮肤'
          );
        },
      });

      const coinPrice = th.unlock.coinsPrice ?? 800;
      const r2 = drawTactileButton(c, rx + halfBtn + 12, btnY, halfBtn, 60, `${coinPrice} 金币解锁`, {
        bgTop: '#67B882',
        bgBottom: '#499964',
        lipColor: '#306E45',
        textColor: '#FFFFFF',
        fontSize: 20,
      });
      this.hits.push({
        id: 'unlock_dessert_coins',
        rect: r2,
        onTap: () => this.tryCoinUnlock(th, coinPrice),
      });
    }
  }

  private tryCoinUnlock(th: SkinTheme, price: number): void {
    if (this.ctx.store.spendCoins(price)) {
      this.ctx.audio.playUnlock();
      this.ctx.store.unlockTheme(th.id, 'coins');
      this.ctx.showToast(`兑换成功！已装备【${th.name}】主题皮肤`);
    } else {
      this.ctx.audio.playTap();
      this.ctx.showToast(`金币不足（需要 ${price}，当前 ${this.ctx.store.profile.coins}）`);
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
