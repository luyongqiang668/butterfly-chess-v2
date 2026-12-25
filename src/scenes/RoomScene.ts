import { getRankForRating } from '../config/commerce';
import { getThemeById, THEMES } from '../config/themes';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
  roundRectPath,
} from '../render/UIPrimitives';
import { OnlineRoomSnapshot } from '../systems/ApiClient';
import {
  GameLaunchConfig,
  RoomMatchConfig,
  RoomRulePreset,
  Scene,
  SceneContext,
} from './SceneManager';

interface RoomGuest {
  id: string;
  nickname: string;
  avatarChar: string;
  avatarColor: string;
  subtitle: string;
  isLocal2P?: boolean;
  isRealOnline?: boolean;
}

interface QuickFriendItem {
  id: string;
  nickname: string;
  avatarChar: string;
  avatarColor: string;
  clearedLevel: number;
  online: boolean;
}

function generateRoomCode(): string {
  return String(1000 + Math.floor(Math.random() * 9000));
}

/**
 * 「邀请好友组局 / 好友约战房间」界面：
 * - 支持「微信好友实时联机（SSE/轮询同步落子）」与「好友同屏面对面 (2P)」双模式
 * - 精致双人 VS 席位卡（带虚线空位脉冲动效、好友实时入座通知与棋子阵营预览）
 * - 快捷邀请好友 / AI 陪练 + 微信转发带房号直达卡片 + 房间号一键复制
 * - 自定义房间局规（完整 9v9 / 90秒限时竞速 / 先吃 5 子速战）、先手设置与同步主题棋盘
 */
export class RoomScene implements Scene {
  private ctx: SceneContext;
  private hits: HitRegion[] = [];

  private roomCode = generateRoomCode();
  private roomMode: 'wechat' | 'local2p' = 'wechat';
  private rulePreset: RoomRulePreset = 'classic';
  private starterChoice: 'host' | 'guest' | 'random' = 'host';
  private guest: RoomGuest | null = null;
  private pendingInvite: { friend: QuickFriendItem; remainingSec: number } | null = null;
  private friendPage = 0;

  // Real-time online multiplayer room sync state
  private mySeat: 1 | 2 = 1;
  private isOnlineRoomActive = false;
  private onlineSnapshot: OnlineRoomSnapshot | null = null;
  private unsubOnlineRoom: (() => void) | null = null;
  private transitioningToGame = false;

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  private buildInviteQuery(): string {
    const host = encodeURIComponent(this.ctx.store.profile.nickname.slice(0, 12));
    return `room=${encodeURIComponent(this.roomCode)}&host=${host}&rule=${this.rulePreset}&starter=${this.starterChoice}&theme=${this.ctx.store.profile.selectedTheme}`;
  }

  private stopOnlineSubscription(): void {
    if (this.unsubOnlineRoom) {
      this.unsubOnlineRoom();
      this.unsubOnlineRoom = null;
    }
  }

  private startOnlineSubscription(code: string): void {
    this.stopOnlineSubscription();
    if (!this.ctx.apiClient.isConnected()) return;
    this.unsubOnlineRoom = this.ctx.apiClient.subscribeOnlineRoom(
      code,
      (snap) => this.applyOnlineSnapshot(snap),
      () => {
        this.isOnlineRoomActive = false;
        this.onlineSnapshot = null;
        this.guest = null;
        this.ctx.showToast(`房间 #${code} 已被关闭`);
      }
    );
  }

  private applyOnlineSnapshot(snap: OnlineRoomSnapshot): void {
    const prevGuestId = this.onlineSnapshot?.guest_id ?? null;
    this.onlineSnapshot = snap;
    this.isOnlineRoomActive = true;
    this.roomCode = snap.room_code;

    if (snap.rule_preset === 'classic' || snap.rule_preset === 'timed90' || snap.rule_preset === 'capture5') {
      this.rulePreset = snap.rule_preset;
    }
    if (snap.starter_choice === 'host' || snap.starter_choice === 'guest' || snap.starter_choice === 'random') {
      this.starterChoice = snap.starter_choice;
    }

    const myId = this.ctx.apiClient.getEffectivePlayerId();
    if (snap.host_id === myId) {
      this.mySeat = 1;
      if (snap.guest_id && snap.guest_name) {
        const newlyJoined = prevGuestId !== snap.guest_id;
        this.guest = {
          id: snap.guest_id,
          nickname: snap.guest_name,
          avatarChar: snap.guest_name.slice(0, 1) || '友',
          avatarColor: '#07C160',
          subtitle: '真人在线 · 实时同步落子',
          isRealOnline: true,
        };
        if (newlyJoined) {
          this.ctx.audio.playRoomJoin();
          this.ctx.showToast(`好友 ${snap.guest_name} 已在线入座房间 #${snap.room_code}！`);
        }
      } else {
        if (this.guest?.isRealOnline) this.guest = null;
      }
    } else {
      this.mySeat = 2;
      this.guest = {
        id: snap.host_id,
        nickname: snap.host_name,
        avatarChar: snap.host_name.slice(0, 1) || '主',
        avatarColor: '#E25B3B',
        subtitle: `房主在线 · 房#${snap.room_code}`,
        isRealOnline: true,
      };
    }

    // Both Host and Guest automatically enter GameScene together as soon as status === 'playing'!
    if (snap.status === 'playing' && !this.transitioningToGame) {
      this.enterOnlineMatch(snap);
    }
  }

  private enterOnlineMatch(snap: OnlineRoomSnapshot): void {
    this.transitioningToGame = true;
    this.stopOnlineSubscription();
    const oppName = this.mySeat === 1 ? snap.guest_name || '微信好友' : snap.host_name || '房主';
    const roomConfig: RoomMatchConfig = {
      roomCode: snap.room_code,
      opponentName: this.mySeat === 1 ? `好友 · ${oppName}` : `房主 · ${oppName}`,
      isLocal2P: false,
      isOnlinePvP: true,
      mySeat: this.mySeat,
      hostName: snap.host_name,
      guestName: snap.guest_name || '微信好友',
      rulePreset:
        snap.rule_preset === 'timed90' || snap.rule_preset === 'capture5' ? snap.rule_preset : 'classic',
      startingPlayer: snap.current_player === 2 ? 2 : 1,
    };
    const cfg: GameLaunchConfig = {
      mode: 'online_pvp',
      roomConfig,
    };
    this.ctx.audio.playUnlock();
    this.ctx.navigate('game', cfg);
  }

  private syncCurrentRoomToCloud(): void {
    if (!this.ctx.apiClient.isConnected() || this.roomMode !== 'wechat') return;
    if (this.mySeat !== 1) return;
    void this.ctx.apiClient
      .createOnlineRoom({
        roomCode: this.roomCode,
        hostName: this.ctx.store.profile.nickname,
        rulePreset: this.rulePreset,
        starterChoice: this.starterChoice,
        themeId: this.ctx.store.profile.selectedTheme,
      })
      .then((res) => {
        if (res?.ok && res.room) {
          this.mySeat = res.mySeat;
          this.isOnlineRoomActive = true;
          this.onlineSnapshot = res.room;
          this.startOnlineSubscription(res.room.room_code);
        }
      });
  }

  onExit(): void {
    this.stopOnlineSubscription();
  }

  onEnter(params?: unknown): void {
    this.transitioningToGame = false;
    this.stopOnlineSubscription();
    this.ctx.leaderboard.refreshFriends();
    const p = params as
      | {
          mode?: 'wechat' | 'local2p';
          preInviteName?: string;
          joinRoomCode?: string;
          hostName?: string;
          rulePreset?: RoomRulePreset;
          starterChoice?: 'host' | 'guest' | 'random';
        }
      | undefined;

    if (p?.mode) {
      this.roomMode = p.mode;
    }
    if (p?.rulePreset === 'classic' || p?.rulePreset === 'timed90' || p?.rulePreset === 'capture5') {
      this.rulePreset = p.rulePreset;
    }
    if (p?.starterChoice === 'host' || p?.starterChoice === 'guest' || p?.starterChoice === 'random') {
      this.starterChoice = p.starterChoice;
    }

    this.pendingInvite = null;

    if (p?.joinRoomCode) {
      this.roomMode = 'wechat';
      this.roomCode = p.joinRoomCode.slice(0, 8);
      const fallbackHostName = (p.hostName || '微信好友').slice(0, 14);
      this.mySeat = 2;

      const tryOnlineJoin = () => {
        if (!this.ctx.apiClient.isConnected()) return false;
        void this.ctx.apiClient
          .joinOnlineRoom(this.roomCode, this.ctx.store.profile.nickname)
          .then((res) => {
            if (res?.ok && res.room) {
              this.mySeat = res.mySeat || 2;
              this.applyOnlineSnapshot(res.room);
              this.startOnlineSubscription(this.roomCode);
              this.ctx.audio.playRoomJoin();
              this.ctx.showToast(`已实时连入 ${res.room.host_name} 的联机房 #${this.roomCode}！`);
            } else if (res?.error) {
              this.ctx.showToast(res.error);
            }
          });
        return true;
      };

      // Set immediate UI state so offline static preview / slow network still feels instant
      this.guest = {
        id: `invite_host_${this.roomCode}`,
        nickname: fallbackHostName,
        avatarChar: fallbackHostName.slice(0, 1) || '友',
        avatarColor: '#07C160',
        subtitle: this.ctx.apiClient.isConnected() ? `正在连入联机房 #${this.roomCode}…` : `房主邀请 · 房#${this.roomCode}`,
      };

      if (!tryOnlineJoin()) {
        // If ApiClient finishes connecting slightly after cold launch, auto-join once connected!
        this.ctx.apiClient.onStatusChange(({ connected }) => {
          if (connected && !this.isOnlineRoomActive && this.roomCode === p.joinRoomCode?.slice(0, 8)) {
            tryOnlineJoin();
          }
        });
        this.ctx.audio.playRoomJoin();
        this.ctx.showToast(`已通过微信邀请加入 ${fallbackHostName} 的房间 #${this.roomCode}！`);
      }
      return;
    }

    this.mySeat = 1;
    this.isOnlineRoomActive = false;
    this.onlineSnapshot = null;

    if (this.roomMode === 'local2p') {
      this.seatLocalPartner();
    } else if (p?.preInviteName) {
      this.guest = {
        id: 'pre_friend',
        nickname: p.preInviteName,
        avatarChar: p.preInviteName.slice(0, 1),
        avatarColor: '#3BA96B',
        subtitle: '微信好友 · 已准备',
      };
    } else {
      this.guest = null;
    }
    this.syncCurrentRoomToCloud();
  }

  private seatLocalPartner(): void {
    this.guest = {
      id: 'local_p2',
      nickname: '同屏好友 (P2)',
      avatarChar: '友',
      avatarColor: '#2F75BC',
      subtitle: '面对面轮流落子',
      isLocal2P: true,
    };
  }

  private getQuickFriends(): QuickFriendItem[] {
    const rows = this.ctx.leaderboard.getFriendRankings().filter((r) => !r.isSelf);
    return rows.map((r, idx) => ({
      id: r.id,
      nickname: r.nickname,
      avatarChar: r.avatarChar,
      avatarColor: r.avatarColor,
      clearedLevel: r.clearedLevel,
      online: idx < 4,
    }));
  }

  private sendInviteToFriend(fr: QuickFriendItem): void {
    this.ctx.audio.playTap();
    this.roomMode = 'wechat';
    this.guest = null;
    this.pendingInvite = { friend: fr, remainingSec: 0.9 };
    this.ctx.platform
      .shareInvite(
        `房间 #${this.roomCode}｜来《蝴蝶棋 2.0》和我组局切磋一把！`,
        this.buildInviteQuery()
      )
      .then(() => {
        this.ctx.showToast(`已向 ${fr.nickname} 发送约战卡片（房#${this.roomCode}）`);
      });
  }

  private triggerDirectWeChatInvite(): void {
    this.ctx.audio.playTap();
    this.roomMode = 'wechat';
    const title = `房间 #${this.roomCode}｜来《蝴蝶棋 2.0》和我在线实时对弈！`;
    const query = this.buildInviteQuery();
    this.syncCurrentRoomToCloud();

    if (this.ctx.platform.name === 'wechat') {
      this.ctx.platform.shareInvite(title, query).then(() => {
        this.ctx.showToast(
          this.ctx.apiClient.isConnected()
            ? `已拉起微信邀请卡，好友点开即可实时在线对弈（房#${this.roomCode}）`
            : `已拉起微信好友邀请卡（房#${this.roomCode}）`
        );
      });
      return;
    }

    // When online backend is connected, copy real invite URL & wait for real friend over SSE/polling!
    if (this.ctx.apiClient.isConnected()) {
      this.ctx.platform.shareInvite(title, query).then(() => {
        this.ctx.showToast(`已复制联机房 #${this.roomCode} 邀请链接，好友打开即可实时同步落子！`);
      });
      return;
    }

    // Offline static preview fallback: copy URL + allow quick AI friend preview seating
    this.ctx.platform.shareInvite(title, query).then(() => {
      const friends = this.getQuickFriends();
      if (friends.length > 0 && !this.guest) {
        this.pendingInvite = {
          friend: friends[Math.floor(Math.random() * Math.min(3, friends.length))],
          remainingSec: 0.9,
        };
        this.ctx.showToast(`已复制房间 #${this.roomCode} 邀请链接，正在等待好友入座…`);
      } else {
        this.ctx.showToast(`已复制房间 #${this.roomCode} 微信邀请链接，快发给好友！`);
      }
    });
  }

  private copyRoomInviteText(): void {
    const ruleLabel =
      this.rulePreset === 'classic'
        ? '完整 9v9 经典对局'
        : this.rulePreset === 'timed90'
          ? '90秒限时竞速'
          : '先吃 5 子速战';
    let urlSuffix = '';
    if (
      this.ctx.platform.name === 'web' &&
      typeof window !== 'undefined' &&
      window.location &&
      /^https?:$/.test(window.location.protocol)
    ) {
      urlSuffix = `\n点击直接进房：${window.location.origin}${window.location.pathname}?${this.buildInviteQuery()}`;
    }
    const text = `【蝴蝶棋 2.0 在线约战】房间号 #${this.roomCode}（${ruleLabel}），点开即刻实时联机对弈！${urlSuffix}`;
    this.ctx.audio.playTap();
    this.ctx.platform.copyToClipboard(text).then((ok) => {
      this.ctx.showToast(
        ok ? `已复制联机邀请口令 #${this.roomCode}，可直接发给微信好友` : `房间号 #${this.roomCode}（请手动复制分享）`
      );
    });
  }

  private launchMatch(): void {
    // True real-time online multiplayer launch when both players are seated on the backend!
    if (
      this.roomMode === 'wechat' &&
      this.isOnlineRoomActive &&
      this.guest?.isRealOnline &&
      this.ctx.apiClient.isConnected()
    ) {
      this.ctx.audio.playTap();
      void this.ctx.apiClient.startOnlineRoom(this.roomCode).then((res) => {
        if (res?.ok && res.room) {
          this.enterOnlineMatch(res.room);
        } else {
          this.ctx.showToast(res?.error || '启动联机对局失败，请稍后重试');
        }
      });
      return;
    }

    const starter: 1 | 2 =
      this.starterChoice === 'host' ? 1 : this.starterChoice === 'guest' ? 2 : Math.random() < 0.5 ? 1 : 2;
    const isLocal = this.roomMode === 'local2p';
    const oppName = isLocal
      ? '同屏好友（P2）'
      : this.guest
        ? `好友 · ${this.guest.nickname}`
        : '微信好友';

    const roomConfig: RoomMatchConfig = {
      roomCode: this.roomCode,
      opponentName: oppName,
      isLocal2P: isLocal,
      isOnlinePvP: false,
      rulePreset: this.rulePreset,
      startingPlayer: starter,
    };

    const cfg: GameLaunchConfig = {
      mode: isLocal ? 'local2p' : 'ranked',
      difficulty: 'medium',
      roomConfig,
    };
    this.ctx.audio.playUnlock();
    this.ctx.navigate('game', cfg);
  }

  update(dt: number, _timeSec: number): void {
    if (this.pendingInvite) {
      this.pendingInvite.remainingSec -= dt;
      if (this.pendingInvite.remainingSec <= 0) {
        const fr = this.pendingInvite.friend;
        this.pendingInvite = null;
        this.guest = {
          id: fr.id,
          nickname: fr.nickname,
          avatarChar: fr.avatarChar,
          avatarColor: fr.avatarColor,
          subtitle: `已通 ${fr.clearedLevel} 关 · 已准备`,
        };
        this.ctx.apiClient.syncRoomJoin(this.roomCode, { id: fr.id, nickname: fr.nickname });
        this.ctx.audio.playRoomJoin();
        this.ctx.showToast(`好友 ${fr.nickname} 已加入房间 #${this.roomCode}！`);
      }
    }
  }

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

    // Subtle decorative halo behind VS arena
    c.save();
    c.fillStyle = 'rgba(255, 255, 255, 0.24)';
    c.beginPath();
    c.arc(viewW * 0.5, 315, 220, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 1. Header Bar
    const backRect = { x: 28, y: 36, w: 112, h: 54 };
    drawCard(c, backRect.x, backRect.y, backRect.w, backRect.h, 27, pal.cardBg, 'rgba(130,90,50,0.18)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 23px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('‹ 大厅', backRect.x + 56, backRect.y + 28);
    c.font = '900 32px "PingFang SC", sans-serif';
    c.fillText('好友约战房间', viewW / 2 - 14, 63);
    c.restore();

    this.hits.push({
      id: 'room_back',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('lobby');
      },
    });

    // Room Code Pill (tap to copy!)
    const codeRect = { x: viewW - 196, y: 39, w: 168, h: 48 };
    drawPill(c, codeRect.x, codeRect.y, codeRect.w, codeRect.h, `房号 #${this.roomCode}`, 'rgba(226, 91, 59, 0.14)', pal.accent, 20);
    this.hits.push({
      id: 'room_copy_top',
      rect: codeRect,
      onTap: () => this.copyRoomInviteText(),
    });

    // 2. Dual Mode Switcher (微信好友约战 / 同屏面对面)
    const tabY = 108;
    const tabW = (viewW - 72) / 2;
    const modes: { id: 'wechat' | 'local2p'; label: string }[] = [
      { id: 'wechat', label: '微信好友约战' },
      { id: 'local2p', label: '面对面同屏 (2P)' },
    ];
    modes.forEach((m, idx) => {
      const tx = 28 + idx * (tabW + 16);
      const active = this.roomMode === m.id;
      drawPill(
        c,
        tx,
        tabY,
        tabW,
        52,
        m.label,
        active ? (m.id === 'wechat' ? '#07C160' : '#2F75BC') : 'rgba(130, 95, 62, 0.14)',
        active ? '#FFFFFF' : pal.textPrimary,
        22
      );
      this.hits.push({
        id: `room_mode_${m.id}`,
        rect: { x: tx, y: tabY, w: tabW, h: 52 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.roomMode = m.id;
          this.pendingInvite = null;
          if (m.id === 'local2p') {
            this.seatLocalPartner();
          } else if (this.guest?.isLocal2P) {
            this.guest = null;
          }
        },
      });
    });

    // 3. Hero VS Seating Arena Card
    const arenaY = 176;
    const arenaH = 298;
    drawCard(c, 28, arenaY, viewW - 56, arenaH, 32, pal.cardBg, 'rgba(140, 96, 54, 0.22)', true);

    // Inner subtle wood-grain stage backdrop
    const stageGrad = c.createLinearGradient(44, arenaY + 14, 44, arenaY + arenaH - 14);
    stageGrad.addColorStop(0, pal.boardSurfaceTop);
    stageGrad.addColorStop(1, pal.boardSurfaceBottom);
    c.save();
    roundRectPath(c, 42, arenaY + 14, viewW - 84, arenaH - 28, 24);
    c.fillStyle = stageGrad;
    c.globalAlpha = 0.42;
    c.fill();
    c.restore();

    // Seat Cards: Left (Host) & Right (Guest)
    const seatW = 266;
    const seatH = 248;
    const seatY = arenaY + 25;
    const leftSeatX = 52;
    const rightSeatX = viewW - 52 - seatW;

    // --- LEFT SEAT (HOST) ---
    drawCard(c, leftSeatX, seatY, seatW, seatH, 24, '#FFFDF9', 'rgba(217, 155, 38, 0.42)', true);
    drawPill(c, leftSeatX + 16, seatY + 14, 72, 28, '房主', '#F2A52C', '#FFFFFF', 16);
    drawPill(c, leftSeatX + seatW - 96, seatY + 14, 80, 28, '已准备', 'rgba(43, 150, 94, 0.16)', '#248250', 16);

    c.save();
    c.beginPath();
    c.arc(leftSeatX + seatW / 2, seatY + 94, 42, 0, Math.PI * 2);
    c.fillStyle = rank.color;
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#FFD166';
    c.stroke();
    c.fillStyle = '#FFFFFF';
    c.font = '900 34px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(rank.badgeText, leftSeatX + seatW / 2, seatY + 95);

    c.fillStyle = pal.textPrimary;
    c.font = '800 23px "PingFang SC", sans-serif';
    c.fillText(profile.nickname, leftSeatX + seatW / 2, seatY + 158);
    c.fillStyle = pal.textSecondary;
    c.font = '600 17px "PingFang SC", sans-serif';
    c.fillText(`${rank.name} · 下方阵营`, leftSeatX + seatW / 2, seatY + 186);
    c.restore();

    const botImg = this.ctx.assets.get(theme.bottomAssetKey);
    if (botImg) {
      c.drawImage(botImg as unknown as CanvasImageSource, leftSeatX + seatW / 2 - 21, seatY + 198, 42, 42);
    }

    // --- CENTER VS MEDALLION ---
    const vsX = viewW / 2;
    const vsY = arenaY + 132;
    const vsPulse = 1 + 0.05 * Math.sin(timeSec * 3.4);
    c.save();
    c.beginPath();
    c.arc(vsX, vsY, 40 * vsPulse, 0, Math.PI * 2);
    c.fillStyle = 'rgba(232, 97, 60, 0.16)';
    c.fill();

    c.beginPath();
    c.arc(vsX, vsY, 32, 0, Math.PI * 2);
    c.fillStyle = pal.hubRing;
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = '#FFFDF5';
    c.stroke();

    c.fillStyle = '#FFFFFF';
    c.font = '900 25px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VS', vsX, vsY + 1);
    c.restore();

    const ruleShort =
      this.rulePreset === 'classic' ? '完整 9v9' : this.rulePreset === 'timed90' ? '限时 90s' : '先吃 5 子';
    drawPill(c, vsX - 54, vsY + 46, 108, 32, ruleShort, 'rgba(74, 47, 27, 0.12)', pal.textPrimary, 16);

    // --- RIGHT SEAT (GUEST / WAITING) ---
    if (this.guest) {
      drawCard(c, rightSeatX, seatY, seatW, seatH, 24, '#FFFDF9', 'rgba(43, 150, 94, 0.42)', true);
      drawPill(
        c,
        rightSeatX + 16,
        seatY + 14,
        82,
        28,
        this.guest.isLocal2P ? '同屏P2' : '已入座',
        'rgba(43, 150, 94, 0.16)',
        '#248250',
        16
      );

      if (!this.guest.isLocal2P) {
        const clearRect = { x: rightSeatX + seatW - 76, y: seatY + 14, w: 62, h: 28 };
        drawPill(c, clearRect.x, clearRect.y, clearRect.w, clearRect.h, '换人', 'rgba(130,90,50,0.14)', pal.textSecondary, 15);
        this.hits.push({
          id: 'room_clear_guest',
          rect: clearRect,
          onTap: () => {
            this.ctx.audio.playTap();
            this.guest = null;
          },
        });
      }

      c.save();
      c.beginPath();
      c.arc(rightSeatX + seatW / 2, seatY + 94, 42, 0, Math.PI * 2);
      c.fillStyle = this.guest.avatarColor;
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = '#FFFFFF';
      c.stroke();
      c.fillStyle = '#FFFFFF';
      c.font = '900 34px "PingFang SC", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(this.guest.avatarChar, rightSeatX + seatW / 2, seatY + 95);

      c.fillStyle = pal.textPrimary;
      c.font = '800 22px "PingFang SC", sans-serif';
      const gName = this.guest.nickname.length > 9 ? this.guest.nickname.slice(0, 9) + '…' : this.guest.nickname;
      c.fillText(gName, rightSeatX + seatW / 2, seatY + 158);
      c.fillStyle = pal.textSecondary;
      c.font = '600 17px "PingFang SC", sans-serif';
      c.fillText(this.guest.subtitle, rightSeatX + seatW / 2, seatY + 186);
      c.restore();

      const topImg = this.ctx.assets.get(theme.topAssetKey);
      if (topImg) {
        c.drawImage(topImg as unknown as CanvasImageSource, rightSeatX + seatW / 2 - 21, seatY + 198, 42, 42);
      }
    } else {
      // Empty dashed invite seat with pulsing "+" button!
      c.save();
      roundRectPath(c, rightSeatX, seatY, seatW, seatH, 24);
      c.fillStyle = 'rgba(255, 253, 249, 0.85)';
      c.fill();
      c.setLineDash([10, 8]);
      c.lineWidth = 3;
      c.strokeStyle = this.pendingInvite ? '#F2A52C' : '#07C160';
      c.stroke();
      c.setLineDash([]);

      const plusPulse = 1 + 0.06 * Math.sin(timeSec * 4.5);
      c.beginPath();
      c.arc(rightSeatX + seatW / 2, seatY + 92, 40 * plusPulse, 0, Math.PI * 2);
      c.fillStyle = this.pendingInvite ? 'rgba(242, 165, 44, 0.16)' : 'rgba(7, 193, 96, 0.14)';
      c.fill();

      c.beginPath();
      c.arc(rightSeatX + seatW / 2, seatY + 92, 32, 0, Math.PI * 2);
      c.fillStyle = this.pendingInvite ? '#F2A52C' : '#07C160';
      c.fill();

      c.fillStyle = '#FFFFFF';
      c.font = '900 38px "PingFang SC", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(this.pendingInvite ? '…' : '+', rightSeatX + seatW / 2, seatY + 93);

      c.fillStyle = pal.textPrimary;
      c.font = '800 21px "PingFang SC", sans-serif';
      c.fillText(
        this.pendingInvite ? `等待 ${this.pendingInvite.friend.nickname.slice(0, 5)} 加入` : '等待好友入座',
        rightSeatX + seatW / 2,
        seatY + 156
      );
      c.fillStyle = pal.textSecondary;
      c.font = '600 17px "PingFang SC", sans-serif';
      c.fillText(
        this.pendingInvite ? '正在同步房间对局…' : '点击拉起微信好友邀请',
        rightSeatX + seatW / 2,
        seatY + 186
      );
      c.restore();

      drawPill(
        c,
        rightSeatX + 42,
        seatY + 202,
        seatW - 84,
        34,
        this.pendingInvite ? '邀请已发送' : '邀请微信好友',
        this.pendingInvite ? 'rgba(242, 165, 44, 0.2)' : '#07C160',
        this.pendingInvite ? '#9A5409' : '#FFFFFF',
        17
      );

      this.hits.push({
        id: 'room_empty_seat_invite',
        rect: { x: rightSeatX, y: seatY, w: seatW, h: seatH },
        onTap: () => {
          this.triggerDirectWeChatInvite();
        },
      });
    }

    // 4. Quick-Invite WeChat Friends Strip
    const frY = 492;
    const frH = 212;
    drawCard(c, 28, frY, viewW - 56, frH, 28, pal.cardBg, 'rgba(130, 90, 50, 0.16)', true);

    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 23px "PingFang SC", sans-serif';
    c.fillText('快捷邀请微信好友', 52, frY + 38);
    c.restore();

    const allFriends = this.getQuickFriends();
    const totalPages = Math.max(1, Math.ceil(allFriends.length / 3));
    if (totalPages > 1) {
      const nextBtn = { x: viewW - 156, y: frY + 16, w: 108, h: 34 };
      drawPill(c, nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, '换一批 ›', 'rgba(130,90,50,0.12)', pal.textSecondary, 17);
      this.hits.push({
        id: 'room_friends_next',
        rect: nextBtn,
        onTap: () => {
          this.ctx.audio.playTap();
          this.friendPage = (this.friendPage + 1) % totalPages;
        },
      });
    }

    const visibleFriends = allFriends.slice(this.friendPage * 3, this.friendPage * 3 + 3);
    const fCardW = (viewW - 124) / 3;
    visibleFriends.forEach((fr, idx) => {
      const fx = 48 + idx * (fCardW + 14);
      const fy = frY + 60;
      const fh = 136;
      const isSeated = this.guest?.id === fr.id;

      drawCard(
        c,
        fx,
        fy,
        fCardW,
        fh,
        20,
        isSeated ? 'rgba(7, 193, 96, 0.10)' : 'rgba(130, 95, 62, 0.06)',
        isSeated ? '#07C160' : 'rgba(130, 95, 62, 0.14)',
        false
      );

      c.save();
      c.beginPath();
      c.arc(fx + fCardW / 2, fy + 34, 22, 0, Math.PI * 2);
      c.fillStyle = fr.avatarColor;
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.font = '800 20px "PingFang SC", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(fr.avatarChar, fx + fCardW / 2, fy + 35);

      if (fr.online) {
        c.beginPath();
        c.arc(fx + fCardW / 2 + 17, fy + 48, 6.5, 0, Math.PI * 2);
        c.fillStyle = '#07C160';
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = '#FFFFFF';
        c.stroke();
      }

      c.fillStyle = pal.textPrimary;
      c.font = '700 18px "PingFang SC", sans-serif';
      c.fillText(fr.nickname.slice(0, 6), fx + fCardW / 2, fy + 74);
      c.restore();

      drawPill(
        c,
        fx + 18,
        fy + 92,
        fCardW - 36,
        32,
        isSeated ? '已入座 ✓' : '邀请组局',
        isSeated ? 'rgba(7, 193, 96, 0.18)' : '#07C160',
        isSeated ? '#07964A' : '#FFFFFF',
        16
      );

      this.hits.push({
        id: `room_invite_${fr.id}`,
        rect: { x: fx, y: fy, w: fCardW, h: fh },
        onTap: () => {
          if (isSeated) {
            this.ctx.showToast(`${fr.nickname} 已在房间中，点击下方立即开局！`);
            return;
          }
          this.sendInviteToFriend(fr);
        },
      });
    });

    // 5. Room Rules & Board Theme Settings Card
    const setY = 720;
    const setH = 290;
    drawCard(c, 28, setY, viewW - 56, setH, 28, pal.cardBg, 'rgba(130, 90, 50, 0.16)', true);

    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 21px "PingFang SC", sans-serif';
    c.fillText('对局规则', 52, setY + 42);
    c.fillText('先手设置', 52, setY + 114);
    c.fillText('房间棋盘', 52, setY + 188);
    c.restore();

    const ruleOpts: { id: RoomRulePreset; label: string }[] = [
      { id: 'classic', label: '完整 9v9' },
      { id: 'timed90', label: '限时 90 秒' },
      { id: 'capture5', label: '先吃 5 子胜' },
    ];
    const optStartX = 166;
    const optW = (viewW - optStartX - 50 - 20) / 3;
    ruleOpts.forEach((opt, idx) => {
      const rx = optStartX + idx * (optW + 10);
      const active = this.rulePreset === opt.id;
      drawPill(
        c,
        rx,
        setY + 18,
        optW,
        46,
        opt.label,
        active ? pal.accent : 'rgba(130, 95, 62, 0.12)',
        active ? '#FFFFFF' : pal.textPrimary,
        19
      );
      this.hits.push({
        id: `room_rule_${opt.id}`,
        rect: { x: rx, y: setY + 18, w: optW, h: 46 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.rulePreset = opt.id;
          this.syncCurrentRoomToCloud();
        },
      });
    });

    const starterOpts: { id: 'host' | 'guest' | 'random'; label: string }[] = [
      { id: 'host', label: '房主先手' },
      { id: 'guest', label: '好友先手' },
      { id: 'random', label: '随机先手' },
    ];
    starterOpts.forEach((opt, idx) => {
      const rx = optStartX + idx * (optW + 10);
      const active = this.starterChoice === opt.id;
      drawPill(
        c,
        rx,
        setY + 90,
        optW,
        46,
        opt.label,
        active ? '#2E9D64' : 'rgba(130, 95, 62, 0.12)',
        active ? '#FFFFFF' : pal.textPrimary,
        19
      );
      this.hits.push({
        id: `room_starter_${opt.id}`,
        rect: { x: rx, y: setY + 90, w: optW, h: 46 },
        onTap: () => {
          this.ctx.audio.playTap();
          this.starterChoice = opt.id;
          this.syncCurrentRoomToCloud();
        },
      });
    });

    const thW = (viewW - 96 - 30) / 4;
    THEMES.forEach((th, idx) => {
      const tx = 48 + idx * (thW + 10);
      const ty = setY + 212;
      const unlocked = this.ctx.store.isThemeUnlocked(th.id);
      const active = profile.selectedTheme === th.id;

      drawPill(
        c,
        tx,
        ty,
        thW,
        54,
        unlocked ? th.name : `${th.name} · 锁`,
        active ? pal.accent : 'rgba(130, 95, 62, 0.12)',
        active ? '#FFFFFF' : unlocked ? pal.textPrimary : '#9A8B7E',
        18
      );
      this.hits.push({
        id: `room_theme_${th.id}`,
        rect: { x: tx, y: ty, w: thW, h: 54 },
        onTap: () => {
          this.ctx.audio.playTap();
          if (unlocked) {
            this.ctx.store.selectTheme(th.id);
            this.ctx.audio.setSceneContext(th.id, 'room');
            this.syncCurrentRoomToCloud();
            this.ctx.showToast(`房间棋盘与配乐已切换为【${th.name}】`);
          } else {
            this.ctx.navigate('shop');
          }
        },
      });
    });

    // 5b. Theme Music & Room Perks Strip (fills tall-screen balance cleanly!)
    const perkY = setY + setH + 18;
    const perkH = 114;
    drawCard(c, 28, perkY, viewW - 56, perkH, 26, pal.cardBg, 'rgba(130, 90, 50, 0.16)', true);
    const bgmStyleNames: Record<string, string> = {
      fruit: '阳光原木马林巴轻乐',
      pet: '森林漫步卡林巴轻乐',
      guochao: '宫廷五声古筝清韵',
      dessert: '午后甜品钢片琴轻乐',
    };
    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 21px "PingFang SC", sans-serif';
    c.fillText(`房间配乐：${bgmStyleNames[theme.id] ?? theme.name}`, 52, perkY + 42);
    c.fillStyle = pal.textSecondary;
    c.font = '600 18px "PingFang SC", sans-serif';
    c.fillText('好友约战完赛双方各得金币与战令经验，不消耗体力', 52, perkY + 80);
    c.restore();

    const bgmBtnRect = { x: viewW - 196, y: perkY + 26, w: 144, h: 46 };
    drawPill(
      c,
      bgmBtnRect.x,
      bgmBtnRect.y,
      bgmBtnRect.w,
      bgmBtnRect.h,
      profile.bgmEnabled ? '配乐：开启' : '配乐：关闭',
      profile.bgmEnabled ? 'rgba(43, 150, 94, 0.16)' : 'rgba(130, 95, 62, 0.14)',
      profile.bgmEnabled ? '#248250' : pal.textSecondary,
      19
    );
    this.hits.push({
      id: 'room_toggle_bgm',
      rect: bgmBtnRect,
      onTap: () => {
        profile.bgmEnabled = !profile.bgmEnabled;
        this.ctx.audio.setBgmEnabled(profile.bgmEnabled);
        this.ctx.store.save();
        if (profile.soundEnabled) this.ctx.audio.playTap();
        this.ctx.showToast(profile.bgmEnabled ? '已开启房间主题配乐' : '已关闭背景音乐');
      },
    });

    // 6. Bottom Primary CTA & Secondary Tools (crisp pure Chinese typography, zero emoji overlap!)
    const ctaY = Math.max(perkY + perkH + 22, viewH - 210);
    const canStart = this.roomMode === 'local2p' || this.guest !== null;

    const mainBtnRect = drawTactileButton(
      c,
      36,
      ctaY,
      viewW - 72,
      96,
      canStart ? '立即开始对局' : '转发微信好友 / 群邀请组局',
      {
        bgTop: canStart ? '#EF6D45' : '#1AD16B',
        bgBottom: canStart ? '#D64827' : '#07B455',
        lipColor: canStart ? '#9E3017' : '#05863F',
        textColor: '#FFFFFF',
        fontSize: 31,
        radius: 28,
        subText: canStart
          ? `${this.roomMode === 'local2p' ? '面对面同屏 2P' : `对手：${this.guest?.nickname}`} · ${ruleShort} · ${theme.name}`
          : `发送房间 #${this.roomCode} 邀请卡 · 好友点开即入座开打`,
      }
    );
    this.hits.push({
      id: 'room_primary_cta',
      rect: mainBtnRect,
      onTap: () => {
        if (canStart) {
          this.launchMatch();
        } else {
          this.triggerDirectWeChatInvite();
        }
      },
    });

    const secY = ctaY + 112;
    const secW = (viewW - 88) / 2;

    const copyBtnRect = { x: 36, y: secY, w: secW, h: 58 };
    drawCard(c, copyBtnRect.x, copyBtnRect.y, copyBtnRect.w, copyBtnRect.h, 29, pal.cardBg, 'rgba(130,90,50,0.2)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 21px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('复制房间口令', copyBtnRect.x + secW / 2, copyBtnRect.y + 30);
    c.restore();
    this.hits.push({
      id: 'room_copy_bottom',
      rect: copyBtnRect,
      onTap: () => this.copyRoomInviteText(),
    });

    const refreshBtnRect = { x: 52 + secW, y: secY, w: secW, h: 58 };
    drawCard(c, refreshBtnRect.x, refreshBtnRect.y, refreshBtnRect.w, refreshBtnRect.h, 29, pal.cardBg, 'rgba(130,90,50,0.2)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 21px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('换个房间号', refreshBtnRect.x + secW / 2, refreshBtnRect.y + 30);
    c.restore();
    this.hits.push({
      id: 'room_refresh_code',
      rect: refreshBtnRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.roomCode = generateRoomCode();
        this.pendingInvite = null;
        if (this.roomMode === 'wechat') this.guest = null;
        this.syncCurrentRoomToCloud();
        this.ctx.showToast(`已切换新房间号 #${this.roomCode}`);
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
