import { getRankForRating, IN_GAME_EMOTES } from '../config/commerce';
import {
  computeLevelRewardCoins,
  evaluateVictoryStamp,
  GAME_SYSTEMS,
} from '../config/gameSystems';
import { getThemeById, ThemeId, THEMES } from '../config/themes';
import { AIDifficulty, chooseAIMove, computeHint } from '../core/ai';
import { EndgamePuzzle, getPuzzleById, NodeChestReward } from '../core/puzzles';
import {
  applyMove,
  cloneState,
  countPieces,
  createInitialState,
  GameState,
  getLegalMovesForPiece,
  getWinner,
  MoveAction,
  MultiStepPath,
} from '../core/rules';
import {
  BOARD_BOX_HEIGHT,
  BOARD_BOX_WIDTH,
  hitTestNode,
  NODES,
  Player,
} from '../core/topology';
import {
  BoardRenderer,
  DragState,
  DropInPieceAnim,
  PieceFlightAnim,
  ScatterPieceAnim,
} from '../render/BoardRenderer';
import { ParticleSystem } from '../render/ParticleSystem';
import {
  drawCard,
  drawPill,
  drawProgressBar,
  drawStar,
  drawTactileButton,
  HitRegion,
  pointInRect,
  roundRectPath,
} from '../render/UIPrimitives';
import { GameLaunchConfig, GameMode, Scene, SceneContext } from './SceneManager';

interface BonusSweepState {
  remainingNodes: number[];
  timer: number;
  poppedCount: number;
  finishWait: number;
}

interface SettlementData {
  result: 'win' | 'loss' | 'draw';
  reasonText: string;
  baseCoins: number;
  starBonus: number;
  streakBonus: number;
  streakCount: number;
  coinsEarned: number; // current claimed coins
  ratingDelta: number;
  passXpEarned: number;
  puzzleStars?: 1 | 2 | 3;
  // Phase 2 Blind-Box Components
  stampBadge: string;
  stampColor: string;
  stampElapsed: number;
  stampThudPlayed: boolean;
  skinCharge?: {
    targetSkin: ThemeId;
    prevPercent: number;
    nextPercent: number;
    unlockedNow: boolean;
    elapsed: number;
    durationSec: number;
  };
  roulette?: {
    active: boolean;
    phase: number; // oscillates 0..1..0
    lockedMultiplier: number | null;
    claimed: boolean;
  };
  goldenEggRewardText?: string;
  chestClaimed?: NodeChestReward;
  overtakenFriendName?: string;
  provinceNote?: string;
  showPosterModal?: boolean;
}

export class GameScene implements Scene {
  private ctx: SceneContext;
  private renderer = new BoardRenderer();
  private particles = new ParticleSystem();
  private hits: HitRegion[] = [];

  private mode: GameMode = 'ranked';
  private difficulty: AIDifficulty = 'medium';
  private puzzle: EndgamePuzzle | null = null;
  private opponentName = '旗鼓相当的棋手';

  private state: GameState = createInitialState(1);
  private history: GameState[] = [];
  private selectedNode = -1;
  private legalMoves: MoveAction[] = [];
  private hintPath: MultiStepPath | null = null;

  private flight: PieceFlightAnim | null = null;
  private pendingMove: MoveAction | null = null;
  private drag: DragState | null = null;
  private pointerDownNode = -1;
  private pointerDownPos = { x: 0, y: 0 };

  private aiQueue: MoveAction[] = [];
  private aiTimer = 0;

  private matchStartTime = 0;
  private matchMaxCombo = 0;
  private initialP1Count = 9;
  private p1TurnsUsed = 0;
  private undosUsed = 0;

  // PRD 3.1 Golden Piece Easter Egg
  private goldenEggNode = -1;
  private goldenEggCaptured = false;

  // PRD 2.1 Phase 1 Hit-Stop, Screen Shake & Bonus Sweep
  private hitStopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private bonusSweep: BonusSweepState | null = null;
  private sweptNodes = new Set<number>();

  // PRD 2.3 Phase 3 Seamless Next-Level Transition
  private scatterPieces: ScatterPieceAnim[] = [];
  private scatterTargetPuzzle: EndgamePuzzle | null = null;
  private dropInPieces: DropInPieceAnim[] = [];

  private showEmoteMenu = false;
  private showSkinQuickBar = false;
  private activeEmote: { text: string; player: Player; life: number } | null = null;
  private settlement: SettlementData | null = null;

  private boardOffsetX = 0;
  private boardOffsetY = 236;

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
  }

  onEnter(params?: unknown): void {
    const cfg = (params as GameLaunchConfig | undefined) ?? { mode: 'ranked', difficulty: 'medium' };
    this.mode = cfg.mode;
    this.difficulty = cfg.difficulty ?? 'medium';
    this.puzzle = cfg.puzzle ?? null;
    this.configureOpponentName();
    this.resetMatch(false);
  }

  private configureOpponentName(): void {
    if (this.mode === 'ranked') {
      const names = ['松鼠棋圣', '抹茶小团子', '南风落子', '橘猫连跳王', '青竹弈客'];
      this.opponentName = names[Math.floor(Math.random() * names.length)];
      this.difficulty = this.ctx.store.profile.rating >= 1350 ? 'hard' : 'medium';
    } else if (this.mode === 'ai') {
      this.opponentName =
        this.difficulty === 'easy'
          ? 'AI · 入门陪练'
          : this.difficulty === 'medium'
            ? 'AI · 进阶智将'
            : 'AI · 蝴蝶棋圣';
    } else if (this.mode === 'local2p') {
      this.opponentName = '上方玩家（P2）';
    } else if (this.puzzle) {
      this.opponentName = `第 ${this.puzzle.id} 关 · ${this.puzzle.title}`;
      this.difficulty = this.puzzle.aiDifficulty;
    }
  }

  private resetMatch(withDropInAnim: boolean): void {
    this.state = createInitialState(1, this.puzzle ? [...this.puzzle.board] : undefined);
    this.initialP1Count = countPieces(this.state.board, 1);
    this.history = [];
    this.selectedNode = -1;
    this.legalMoves = [];
    this.hintPath = null;
    this.flight = null;
    this.pendingMove = null;
    this.drag = null;
    this.aiQueue = [];
    this.aiTimer = 0;
    this.matchStartTime = Date.now();
    this.matchMaxCombo = 0;
    this.p1TurnsUsed = 0;
    this.undosUsed = 0;
    this.hitStopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.bonusSweep = null;
    this.sweptNodes.clear();
    this.scatterPieces = [];
    this.scatterTargetPuzzle = null;
    this.dropInPieces = [];
    this.showEmoteMenu = false;
    this.showSkinQuickBar = false;
    this.activeEmote = null;
    this.settlement = null;
    this.particles.clear();

    // PRD 3.1 Golden Piece Easter Egg spawn
    this.goldenEggNode = -1;
    this.goldenEggCaptured = false;
    if (this.mode === 'puzzle' && this.puzzle) {
      const chance = GAME_SYSTEMS.single_level_rewards.golden_piece_egg.spawn_chance;
      if (this.puzzle.forceGoldenEgg || Math.random() < chance) {
        const enemies: number[] = [];
        for (let i = 0; i < 19; i++) {
          if (this.state.board[i] === 2) enemies.push(i);
        }
        if (enemies.length > 0) {
          this.goldenEggNode = enemies[Math.floor(Math.random() * enemies.length)];
        }
      }
    }

    // PRD 2.3 Phase 3: Staggered 400ms rain-drop entry (25ms stagger per piece)
    if (withDropInAnim) {
      const cfg = GAME_SYSTEMS.victory_juice_sequence.phase_3_seamless_next_level;
      const staggerSec = cfg.piece_drop_stagger_ms / 1000;
      const totalDur = cfg.piece_drop_in_duration_ms / 1000;
      const pieces: DropInPieceAnim[] = [];
      let idx = 0;
      for (let i = 0; i < 19; i++) {
        const cell = this.state.board[i];
        if (cell !== 0) {
          pieces.push({
            nodeId: i,
            player: cell,
            delaySec: idx * staggerSec,
            durationSec: Math.max(0.18, totalDur - Math.min(0.18, idx * staggerSec * 0.4)),
            elapsedSec: 0,
            clacked: false,
          });
          idx++;
        }
      }
      this.dropInPieces = pieces;
    }

    this.ctx.analytics.track('game_start', {
      mode: this.mode,
      skin_id: this.ctx.store.profile.selectedTheme,
      puzzle_id: this.puzzle ? this.puzzle.id : 0,
    });
  }

  private startSeamlessNextLevel(nextPuzzle: EndgamePuzzle): void {
    // Phase 3a: Scatter existing pieces outward to left & right sides (no Lobby jump, no black loading!)
    const out: ScatterPieceAnim[] = [];
    for (let i = 0; i < 19; i++) {
      const cell = this.state.board[i];
      if (cell === 0 || this.sweptNodes.has(i)) continue;
      const n = NODES[i];
      const dir = n.x < BOARD_BOX_WIDTH / 2 ? -1 : 1;
      out.push({
        x: n.x,
        y: n.y,
        vx: dir * (280 + Math.random() * 140),
        vy: -80 + (Math.random() - 0.5) * 140,
        player: cell,
        progress: 0,
      });
    }

    this.settlement = null;
    this.bonusSweep = null;
    this.sweptNodes.clear();
    this.particles.clear();
    this.puzzle = nextPuzzle;
    this.configureOpponentName();

    if (out.length > 0) {
      this.scatterPieces = out;
      this.scatterTargetPuzzle = nextPuzzle;
    } else {
      this.resetMatch(true);
    }
  }

  private isHumanTurn(): boolean {
    if (this.state.status !== 'playing') return false;
    if (this.bonusSweep || this.scatterPieces.length > 0 || this.dropInPieces.length > 0) return false;
    if (this.mode === 'local2p') return true;
    return this.state.currentPlayer === 1;
  }

  private startAnimatedMove(action: MoveAction, saveHistory: boolean): void {
    if (saveHistory && this.state.comboPiece === null) {
      this.history.push(cloneState(this.state));
      if (this.history.length > 20) this.history.shift();
    }
    const player = this.state.currentPlayer;
    this.selectedNode = -1;
    this.legalMoves = [];
    this.hintPath = null;
    this.drag = null;

    // Detect PRD 2.1 Finishing Blow before landing so we trigger 0.35s slow-motion hit-stop!
    let isFinishingBlow = false;
    if (player === 1) {
      try {
        const preview = applyMove(this.state, action);
        if (
          preview.nextState.status === 'p1_win_annihilation' ||
          preview.nextState.status === 'p1_win_stalemate'
        ) {
          isFinishingBlow = true;
          this.hitStopTimer =
            GAME_SYSTEMS.victory_juice_sequence.phase_1_finishing_blow.slow_motion_duration_ms / 1000;
        }
      } catch {
        // ignore preview error
      }
    }

    this.pendingMove = action;
    this.flight = {
      player,
      fromNode: action.from,
      toNode: action.to,
      isJump: action.captured !== undefined,
      progress: 0,
      isFinishingBlow,
    };
  }

  private commitPendingMove(): void {
    if (!this.pendingMove) return;
    const action = this.pendingMove;
    const mover = this.state.currentPlayer;
    const wasFinishing = Boolean(this.flight?.isFinishingBlow);
    this.pendingMove = null;
    this.flight = null;
    this.hitStopTimer = 0;

    const theme = getThemeById(this.ctx.store.profile.selectedTheme);
    const prevTurn = this.state.turnCount;
    const res = applyMove(this.state, action);
    this.state = res.nextState;

    if (mover === 1 && !res.comboContinued && this.state.turnCount > prevTurn) {
      this.p1TurnsUsed += 1;
    }

    const enhancedVfx = this.ctx.store.profile.permanentComboVfx;

    if (res.wasCapture) {
      const capCoord = NODES[action.captured!];
      const colors = mover === 2 ? theme.particleBottomColors : theme.particleTopColors;
      const shape = theme.id === 'guochao' ? 'petal' : theme.id === 'pet' ? 'star' : 'circle';
      this.particles.spawnCaptureBurst(
        this.boardOffsetX + capCoord.x,
        this.boardOffsetY + capCoord.y,
        colors,
        res.comboCount,
        shape,
        enhancedVfx
      );
      this.ctx.audio.playCapture(res.comboCount, theme.captureSoundStyle);
      this.ctx.platform.vibrateShort(res.comboCount >= 2 ? 'heavy' : 'medium');

      // Check PRD 3.1 Golden Piece Easter Egg jump-capture!
      if (mover === 1 && action.captured === this.goldenEggNode) {
        this.goldenEggCaptured = true;
        this.goldenEggNode = -1;
        this.particles.spawnFloatingNotice(
          this.boardOffsetX + capCoord.x,
          this.boardOffsetY + capCoord.y - 44,
          '捕获金橘宝箱子!',
          '#FFE066',
          '#8A4B00'
        );
      }

      if (mover === 1 && res.comboCount > this.matchMaxCombo) {
        this.matchMaxCombo = res.comboCount;
      }

      if (res.comboCount >= 2) {
        this.ctx.analytics.track('combo_jump', {
          combo_count: res.comboCount,
          player: mover,
          skin_id: theme.id,
        });
        if (mover === 1) {
          this.ctx.store.recordTaskProgress('combo_2', 1);
        }
      }
    } else {
      this.ctx.audio.playMove();
      this.ctx.platform.vibrateShort('light');
    }

    if (res.comboContinued && this.isHumanTurn() && this.state.comboPiece !== null) {
      this.selectedNode = this.state.comboPiece;
      this.legalMoves = getLegalMovesForPiece(this.state, this.selectedNode);
    }

    // Check game end
    if (this.state.status !== 'playing') {
      const winner = getWinner(this.state.status);
      if (winner === 1 && (wasFinishing || this.mode === 'puzzle')) {
        this.triggerPhase1VictoryJuice(action.to);
      } else {
        this.finishMatch();
      }
      return;
    }

    if (!this.isHumanTurn() && this.aiQueue.length === 0) {
      this.aiTimer = 0.4;
    } else if (!this.isHumanTurn() && this.aiQueue.length > 0) {
      this.aiTimer = 0.26;
    }
  }

  /**
   * PRD 2.1 Phase 1 (0.0s ~ 1.2s): Dual heavy haptics + Screen shake + Full-screen VFX + Bonus Sweep coins!
   */
  private triggerPhase1VictoryJuice(finishingNode: number): void {
    const p1Cfg = GAME_SYSTEMS.victory_juice_sequence.phase_1_finishing_blow;
    const theme = getThemeById(this.ctx.store.profile.selectedTheme);
    const coord = NODES[finishingNode];

    // Screen Shake
    this.shakeTimer = 0.34;
    this.shakeIntensity = p1Cfg.screen_shake_intensity;

    // Dual heavy haptic pattern: heavy -> 80ms -> heavy
    this.ctx.platform.vibrateShort('heavy');
    setTimeout(() => this.ctx.platform.vibrateShort('heavy'), 80);

    // Full-screen celebration particle burst
    const shape = theme.id === 'guochao' ? 'petal' : theme.id === 'pet' ? 'star' : 'circle';
    this.particles.spawnFullScreenCelebration(
      this.boardOffsetX + coord.x,
      this.boardOffsetY + coord.y,
      [...theme.particleTopColors, ...theme.particleBottomColors, '#FFD166'],
      shape
    );

    // Bonus Sweep: collect surviving Player 1 pieces to sequentially explode into flying coins!
    const survivors: number[] = [];
    for (let i = 0; i < 19; i++) {
      if (this.state.board[i] === 1) survivors.push(i);
    }

    if (p1Cfg.surviving_pieces_to_coins.enabled && survivors.length > 0) {
      this.bonusSweep = {
        remainingNodes: survivors,
        timer: 0.08,
        poppedCount: 0,
        finishWait: 0.42,
      };
    } else {
      this.finishMatch();
    }
  }

  private finishMatch(): void {
    const winner = getWinner(this.state.status);
    let result: 'win' | 'loss' | 'draw' = 'draw';
    let reasonText = '双方握手言和';

    if (this.mode === 'local2p') {
      result = winner === 'draw' ? 'draw' : 'win';
      if (winner === 1) reasonText = '下方玩家（P1）获胜！';
      else if (winner === 2) reasonText = '上方玩家（P2）获胜！';
    } else {
      if (winner === 1) {
        result = 'win';
        reasonText =
          this.state.status === 'p1_win_stalemate'
            ? '绝妙围堵 · 困毙大胜！'
            : '清屏处决 · 爽快通关！';
      } else if (winner === 2) {
        result = 'loss';
        reasonText =
          this.state.status === 'p2_win_stalemate'
            ? '无路可走 · 惜败困局'
            : '棋子耗尽 · 下局必胜';
      } else {
        reasonText =
          this.state.status === 'draw_30_moves' ? '连续30回合无吃子 · 和棋' : '循环局面 · 和棋';
      }
    }

    const durationSec = Math.max(1, Math.round((Date.now() - this.matchStartTime) / 1000));
    const playerLeft = countPieces(this.state.board, 1);
    const playerLost = Math.max(0, this.initialP1Count - playerLeft);

    // PRD 3.1 Star Rating Criteria:
    // 3★: turns <= par_steps && undosUsed === 0
    // 2★: turns <= par_steps + 2
    // 1★: clear
    let puzzleStars: 1 | 2 | 3 | undefined;
    if (this.puzzle && result === 'win') {
      if (this.p1TurnsUsed <= this.puzzle.parTurns && this.undosUsed === 0) puzzleStars = 3;
      else if (this.p1TurnsUsed <= this.puzzle.parTurns + 2) puzzleStars = 2;
      else puzzleStars = 1;
    }

    // PRD 3.1 Base Formula (Roulette Multiplier starts at 1 until player stops pointer!)
    const baseCoins = this.puzzle ? this.puzzle.baseCoins : result === 'win' ? 100 : 25;
    const nextStreak =
      this.mode === 'puzzle' && result === 'win' ? this.ctx.store.profile.campaignStreak + 1 : 0;

    const rewardCalc =
      result === 'win' && puzzleStars
        ? computeLevelRewardCoins({
            baseCoins,
            stars: puzzleStars,
            winStreak: nextStreak,
            rouletteMultiplier: 1,
          })
        : { starBonus: 0, streakBonus: 0, baseSubtotal: baseCoins, totalCoins: baseCoins };

    const matchRes = this.ctx.store.recordMatchEnd({
      mode: this.mode,
      result,
      maxCombo: this.matchMaxCombo,
      puzzleId: this.puzzle?.id,
      puzzleStars,
      customCoins: this.mode === 'puzzle' ? rewardCalc.totalCoins : undefined,
    });

    // Dynamic Stamp (PRD 2.2)
    const stamp =
      result === 'win'
        ? evaluateVictoryStamp({
            maxCombo: this.matchMaxCombo,
            playerLost,
            playerLeft,
            durationSec,
          })
        : { badge: result === 'draw' ? '势均力敌·握手言和' : '再接再厉·卷土重来', color: '#8C7A6B' };

    // Skin Silhouette Charge Bar (+12% per win, PRD 2.2)
    let skinCharge: SettlementData['skinCharge'];
    if (result === 'win' && this.mode === 'puzzle') {
      const ch = this.ctx.store.advanceSkinCharge();
      skinCharge = {
        ...ch,
        elapsed: 0,
        durationSec:
          GAME_SYSTEMS.victory_juice_sequence.phase_2_settlement_pop.skin_fill_animation_ms / 1000,
      };
      this.ctx.audio.playChargeRise();
    }

    // Golden Piece Easter Egg Drop (PRD 3.1)
    let goldenEggRewardText: string | undefined;
    if (result === 'win' && this.goldenEggCaptured) {
      if (Math.random() < 0.5) {
        const sh = this.ctx.store.addUndoShard();
        goldenEggRewardText = sh.synthesized
          ? '金橘彩蛋：3 碎片合成悔棋卡 ×1！'
          : `金橘彩蛋：道具碎片 +1（当前 ${sh.shards}/3）`;
      } else {
        this.ctx.store.addCoins(100);
        goldenEggRewardText = '金橘彩蛋：额外掉落 +100 金币！';
      }
    }

    // Node Chest Claim (Lv.5, 10, 15, 20, 25, 30)
    let chestClaimed: NodeChestReward | undefined;
    if (result === 'win' && this.puzzle?.chest) {
      if (this.ctx.store.claimNodeChest(this.puzzle.id, this.puzzle.chest)) {
        chestClaimed = this.puzzle.chest;
      }
    }

    // Friend Overtake Detection (PRD 4.2)
    let overtakenFriendName: string | undefined;
    if (result === 'win' && this.mode === 'puzzle') {
      const fr = this.ctx.leaderboard.detectOvertakenFriend(
        matchRes.prevHighestLevel,
        this.ctx.store.profile.highestClearedLevel
      );
      if (fr) overtakenFriendName = fr.nickname;
    }

    // Province contribution note (PRD 4.2)
    const provinceNote =
      result === 'win' && this.mode === 'puzzle'
        ? `今日为 ${this.ctx.store.profile.province}队 贡献 +1 关（累计 +${this.ctx.store.profile.provinceTodayCount} 关）`
        : undefined;

    this.ctx.analytics.track('game_end', {
      mode: this.mode,
      result,
      turns: this.state.turnCount,
      captures: this.state.p1Captured + this.state.p2Captured,
      max_combo: this.matchMaxCombo,
      duration_sec: durationSec,
      skin_id: this.ctx.store.profile.selectedTheme,
    });

    if (result === 'win') this.ctx.audio.playVictory();
    else this.ctx.audio.playDefeat();

    this.settlement = {
      result,
      reasonText,
      baseCoins,
      starBonus: rewardCalc.starBonus,
      streakBonus: rewardCalc.streakBonus,
      streakCount: this.ctx.store.profile.campaignStreak,
      coinsEarned: matchRes.coinsEarned,
      ratingDelta: matchRes.ratingDelta,
      passXpEarned: matchRes.passXpEarned,
      puzzleStars,
      stampBadge: stamp.badge,
      stampColor: stamp.color,
      stampElapsed: 0,
      stampThudPlayed: false,
      skinCharge,
      roulette:
        result === 'win'
          ? { active: true, phase: 0.25, lockedMultiplier: null, claimed: false }
          : undefined,
      goldenEggRewardText,
      chestClaimed,
      overtakenFriendName,
      provinceNote,
      showPosterModal: Boolean(chestClaimed?.showVictoryPoster),
    };
  }

  private getCurrentRouletteMultiplier(phase: number): number {
    const mults = GAME_SYSTEMS.victory_juice_sequence.phase_2_settlement_pop.roulette_multipliers;
    const pos = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2); // smooth 0..1..0 pendulum
    const idx = Math.min(mults.length - 1, Math.floor(pos * mults.length));
    return mults[idx] ?? 2;
  }

  update(dt: number, _timeSec: number): void {
    this.particles.update(dt);

    if (this.activeEmote) {
      this.activeEmote.life -= dt;
      if (this.activeEmote.life <= 0) this.activeEmote = null;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // Phase 3a: Outgoing Scatter Animation
    if (this.scatterPieces.length > 0) {
      let done = true;
      for (const sp of this.scatterPieces) {
        sp.progress = Math.min(1, sp.progress + dt * 5.2);
        if (sp.progress < 1) done = false;
      }
      if (done) {
        const next = this.scatterTargetPuzzle;
        this.scatterPieces = [];
        this.scatterTargetPuzzle = null;
        if (next) {
          this.puzzle = next;
          this.configureOpponentName();
        }
        this.resetMatch(true);
      }
      return;
    }

    // Phase 3b: Incoming Staggered Rain-Drop Animation (400ms, 25ms stagger)
    if (this.dropInPieces.length > 0) {
      let allLanded = true;
      this.dropInPieces.forEach((dp, idx) => {
        dp.elapsedSec += dt;
        const localT = (dp.elapsedSec - dp.delaySec) / Math.max(0.01, dp.durationSec);
        if (localT >= 0.78 && !dp.clacked) {
          dp.clacked = true;
          this.ctx.audio.playDropClack(idx);
        }
        if (localT < 1) allLanded = false;
      });
      if (allLanded) {
        this.dropInPieces = [];
      }
      return;
    }

    // Phase 1 Bonus Sweep: surviving pieces explode into gold coins every 120ms!
    if (this.bonusSweep) {
      const cfg = GAME_SYSTEMS.victory_juice_sequence.phase_1_finishing_blow.surviving_pieces_to_coins;
      const intervalSec = cfg.interval_ms / 1000;
      if (this.bonusSweep.remainingNodes.length > 0) {
        this.bonusSweep.timer -= dt;
        if (this.bonusSweep.timer <= 0) {
          const nodeId = this.bonusSweep.remainingNodes.shift()!;
          this.sweptNodes.add(nodeId);
          const coord = NODES[nodeId];
          this.particles.spawnCoinFly(
            this.boardOffsetX + coord.x,
            this.boardOffsetY + coord.y,
            this.ctx.viewWidth - 110,
            66,
            '+15'
          );
          this.ctx.audio.playCoinPop(this.bonusSweep.poppedCount, cfg.pitch_step_up);
          this.ctx.platform.vibrateShort('light');
          this.bonusSweep.poppedCount++;
          this.bonusSweep.timer = intervalSec;
        }
      } else {
        this.bonusSweep.finishWait -= dt;
        if (this.bonusSweep.finishWait <= 0) {
          this.bonusSweep = null;
          this.finishMatch();
        }
      }
      return;
    }

    // Phase 2 Settlement Animations (Stamp slam, Skin charge fill, Roulette oscillation)
    if (this.settlement) {
      this.settlement.stampElapsed += dt;
      if (!this.settlement.stampThudPlayed && this.settlement.stampElapsed >= 0.14) {
        this.settlement.stampThudPlayed = true;
        this.ctx.audio.playStampThud();
      }
      if (this.settlement.skinCharge) {
        this.settlement.skinCharge.elapsed = Math.min(
          this.settlement.skinCharge.durationSec,
          this.settlement.skinCharge.elapsed + dt
        );
      }
      if (this.settlement.roulette && this.settlement.roulette.active && !this.settlement.roulette.claimed) {
        this.settlement.roulette.phase = (this.settlement.roulette.phase + dt * 0.78) % 1;
      }
      return;
    }

    // Piece flight animation (with PRD 2.1 Hit-Stop 0.3x time scale on finishing blow!)
    if (this.flight) {
      let timeScale = 1.0;
      if (this.flight.isFinishingBlow && this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
        timeScale = GAME_SYSTEMS.victory_juice_sequence.phase_1_finishing_blow.slow_motion_scale;
      }
      const speed = this.flight.isJump ? 4.4 : 5.6;
      this.flight.progress += dt * speed * timeScale;
      if (this.flight.progress >= 1) {
        this.commitPendingMove();
      }
      return;
    }

    // AI Turn Execution
    if (!this.isHumanTurn() && this.state.status === 'playing') {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        if (this.aiQueue.length === 0) {
          const best = chooseAIMove(this.state, this.difficulty);
          if (best && best.steps.length > 0) {
            this.aiQueue = [...best.steps];
          }
        }
        const nextStep = this.aiQueue.shift();
        if (nextStep) {
          this.startAnimatedMove(nextStep, false);
        }
      }
    }
  }

  render(c: CanvasRenderingContext2D, viewW: number, viewH: number, timeSec: number): void {
    this.hits = [];
    const profile = this.ctx.store.profile;
    const theme = getThemeById(profile.selectedTheme);
    const pal = theme.palette;

    const bg = c.createLinearGradient(0, 0, 0, viewH);
    bg.addColorStop(0, pal.pageBgTop);
    bg.addColorStop(1, pal.pageBgBottom);
    c.fillStyle = bg;
    c.fillRect(0, 0, viewW, viewH);

    // Apply decaying Screen Shake transform (PRD 2.1)
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      const mag = this.shakeIntensity * (this.shakeTimer / 0.34);
      shakeX = (Math.random() - 0.5) * 2 * mag;
      shakeY = (Math.random() - 0.5) * 2 * mag;
    }

    this.boardOffsetX = (viewW - BOARD_BOX_WIDTH) / 2;
    this.boardOffsetY = Math.max(208, Math.round((viewH - BOARD_BOX_HEIGHT) / 2) - 24);

    c.save();
    c.translate(shakeX, shakeY);

    this.renderTopHud(c, viewW, theme);

    // Compute Phase 1 Hit-Stop Spotlight coordinate
    let spotlight: { x: number; y: number; dimAlpha: number } | null = null;
    if (this.flight?.isFinishingBlow) {
      const a = NODES[this.flight.fromNode];
      const b = NODES[this.flight.toNode];
      const t = this.flight.progress;
      spotlight = {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 90,
        dimAlpha: 0.32,
      };
    }

    this.renderer.render(c, {
      state: this.state,
      theme,
      assets: this.ctx.assets,
      timeSec,
      offsetX: this.boardOffsetX,
      offsetY: this.boardOffsetY,
      selectedNode: this.selectedNode,
      legalMoves: this.legalMoves,
      hintPath: this.hintPath,
      flight: this.flight,
      drag: this.drag,
      showNodeIds: Boolean(this.puzzle),
      goldenEggNode: this.goldenEggNode,
      sweptNodes: this.sweptNodes,
      finishingSpotlight: spotlight,
      scatterPieces: this.scatterPieces.length > 0 ? this.scatterPieces : undefined,
      dropInPieces: this.dropInPieces.length > 0 ? this.dropInPieces : undefined,
    });

    this.particles.render(c);
    this.renderBottomHud(c, viewW, viewH, theme);

    if (this.activeEmote) {
      const ey =
        this.activeEmote.player === 1
          ? this.boardOffsetY + BOARD_BOX_HEIGHT - 36
          : this.boardOffsetY + 34;
      drawCard(c, viewW / 2 - 170, ey - 32, 340, 62, 31, '#2D1E14', 'rgba(255, 224, 138, 0.5)', true);
      c.save();
      c.fillStyle = '#FFF9EB';
      c.font = '700 24px "PingFang SC", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(this.activeEmote.text, viewW / 2, ey);
      c.restore();
    }

    if (this.showEmoteMenu) this.renderEmoteDrawer(c, viewW, viewH, pal);
    if (this.showSkinQuickBar) this.renderQuickSkinDrawer(c, viewW, viewH, pal);

    c.restore();

    if (this.settlement) {
      if (this.settlement.showPosterModal) {
        this.renderGraduationPoster(c, viewW, viewH, theme);
      } else {
        this.renderSettlementModal(c, viewW, viewH, theme);
      }
    }
  }

  private renderTopHud(c: CanvasRenderingContext2D, viewW: number, theme: ReturnType<typeof getThemeById>): void {
    const pal = theme.palette;
    const profile = this.ctx.store.profile;
    const p2Count = countPieces(this.state.board, 2);
    const isP2Turn = this.state.currentPlayer === 2 && this.state.status === 'playing';

    const backRect = { x: 28, y: 38, w: 112, h: 54 };
    drawCard(c, backRect.x, backRect.y, backRect.w, backRect.h, 27, pal.cardBg, 'rgba(130,90,50,0.18)', true);
    c.save();
    c.fillStyle = pal.textPrimary;
    c.font = '800 23px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(this.mode === 'puzzle' ? '‹ 地图' : '‹ 大厅', backRect.x + 56, backRect.y + 28);
    c.restore();
    this.hits.push({
      id: 'back_nav',
      rect: backRect,
      onTap: () => {
        this.ctx.audio.playTap();
        // PRD 2.2: quitting mid-level resets campaign win streak!
        if (this.mode === 'puzzle' && this.state.status === 'playing' && this.state.turnCount > 0) {
          this.ctx.store.resetCampaignStreak();
        }
        this.ctx.navigate(this.mode === 'puzzle' ? 'puzzles' : 'lobby');
      },
    });

    // Center Turn + Streak Pill
    const streakTag =
      this.mode === 'puzzle' && profile.campaignStreak >= 2
        ? ` · 🔥${profile.campaignStreak}连胜`
        : '';
    const modeLabel =
      this.mode === 'ranked'
        ? '1v1 排位赛'
        : this.mode === 'ai'
          ? 'AI 人机对战'
          : this.mode === 'local2p'
            ? '好友同屏'
            : `第${this.puzzle?.id}关${this.puzzle?.isBoss ? ' BOSS' : ''}`;
    drawPill(
      c,
      viewW / 2 - 140,
      42,
      280,
      46,
      `${modeLabel} · 第${this.state.turnCount + 1}步${streakTag}`,
      'rgba(74, 47, 27, 0.1)',
      pal.textPrimary,
      19
    );

    // Top-right Coin counter (Target destination for Bonus Sweep flying coins!)
    drawPill(c, viewW - 182, 42, 154, 46, `¥ ${profile.coins}`, 'rgba(242, 178, 51, 0.22)', '#8A5400', 21);

    // Opponent Strip
    const cardY = 108;
    drawCard(
      c,
      30,
      cardY,
      viewW - 60,
      86,
      26,
      pal.cardBg,
      isP2Turn ? theme.topRingColor : 'rgba(130,90,50,0.15)',
      true
    );

    const topImg = this.ctx.assets.get(theme.topAssetKey);
    if (topImg) {
      c.drawImage(topImg as unknown as CanvasImageSource, 46, cardY + 11, 64, 64);
    }

    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    c.fillText(this.opponentName, 124, cardY + 34);
    c.fillStyle = pal.textSecondary;
    c.font = '600 19px "PingFang SC", sans-serif';
    const sub = this.puzzle
      ? `${this.puzzle.subtitle}${this.goldenEggNode >= 0 ? ' · 含金橘彩蛋' : ''}`
      : `阵营：${theme.topName} · 剩余 ${p2Count} 子`;
    c.fillText(sub.length > 23 ? sub.slice(0, 23) + '…' : sub, 124, cardY + 64);
    c.restore();

    if (isP2Turn) {
      drawPill(
        c,
        viewW - 204,
        cardY + 21,
        156,
        44,
        this.mode === 'local2p' ? '上方回合' : '对手思考中…',
        theme.topRingColor,
        '#FFFFFF',
        19
      );
    } else {
      const restartRect = { x: viewW - 152, y: cardY + 21, w: 104, h: 44 };
      drawPill(c, restartRect.x, restartRect.y, restartRect.w, restartRect.h, '重开本关', 'rgba(130,90,50,0.14)', pal.textPrimary, 19);
      this.hits.push({
        id: 'restart_inline',
        rect: restartRect,
        onTap: () => {
          this.ctx.audio.playTap();
          this.resetMatch(false);
          this.ctx.showToast('本关已重置');
        },
      });
    }
  }

  private renderBottomHud(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    theme: ReturnType<typeof getThemeById>
  ): void {
    const pal = theme.palette;
    const profile = this.ctx.store.profile;
    const p1Count = countPieces(this.state.board, 1);
    const isP1Turn = this.state.currentPlayer === 1 && this.state.status === 'playing';
    const hudY = Math.min(viewH - 228, this.boardOffsetY + BOARD_BOX_HEIGHT + 12);

    drawCard(
      c,
      30,
      hudY,
      viewW - 60,
      84,
      26,
      pal.cardBg,
      isP1Turn ? theme.bottomRingColor : 'rgba(130,90,50,0.15)',
      true
    );

    const botImg = this.ctx.assets.get(theme.bottomAssetKey);
    if (botImg) {
      c.drawImage(botImg as unknown as CanvasImageSource, 46, hudY + 10, 64, 64);
    }

    c.save();
    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '800 24px "PingFang SC", sans-serif';
    const rank = getRankForRating(profile.rating);
    c.fillText(this.mode === 'local2p' ? '下方玩家（P1）' : `${profile.nickname} · ${rank.name}`, 124, hudY + 33);
    c.fillStyle = pal.textSecondary;
    c.font = '600 19px "PingFang SC", sans-serif';
    const parInfo = this.puzzle ? ` · 三星≤${this.puzzle.parTurns}步` : '';
    c.fillText(`剩 ${p1Count} 子 · 已吃 ${this.state.p1Captured} 子${parInfo}`, 124, hudY + 62);
    c.restore();

    if (this.state.comboPiece !== null && isP1Turn) {
      drawPill(c, viewW - 224, hudY + 20, 176, 44, `连跳中 ×${this.state.comboCount} 继续!`, '#E8613C', '#FFFFFF', 20);
    } else if (isP1Turn) {
      drawPill(c, viewW - 188, hudY + 20, 140, 44, '轮到你落子', theme.bottomRingColor, '#FFFFFF', 20);
    }

    const barY = hudY + 98;
    const btnW = (viewW - 96) / 4;
    const btnH = 82;
    const isV1 = this.ctx.adManager.isFallbackMode();

    const tools = [
      {
        id: 'tool_undo',
        label: '悔棋',
        sub: profile.undoCards > 0 ? `余 ${profile.undoCards} 张` : isV1 ? '分享领悔棋' : '看视频免费',
        bgTop: '#F7F1E8',
        bgBottom: '#EAE0D2',
        lip: '#C8B8A2',
        text: pal.textPrimary,
        action: () => this.handleUndo(),
      },
      {
        id: 'tool_hint',
        label: '提示',
        sub: profile.hintCards > 0 ? `余 ${profile.hintCards} 张` : isV1 ? '分享领提示' : '看视频免费',
        bgTop: '#F7F1E8',
        bgBottom: '#EAE0D2',
        lip: '#C8B8A2',
        text: pal.textPrimary,
        action: () => this.handleHint(),
      },
      {
        id: 'tool_emote',
        label: '表情',
        sub: '局内互动',
        bgTop: '#F7F1E8',
        bgBottom: '#EAE0D2',
        lip: '#C8B8A2',
        text: pal.textPrimary,
        action: () => {
          this.ctx.audio.playTap();
          this.showSkinQuickBar = false;
          this.showEmoteMenu = !this.showEmoteMenu;
        },
      },
      {
        id: 'tool_skin',
        label: '换肤',
        sub: theme.name,
        bgTop: '#FFE9D6',
        bgBottom: '#F7D3B5',
        lip: '#D3A37E',
        text: '#7A3418',
        action: () => {
          this.ctx.audio.playTap();
          this.showEmoteMenu = false;
          this.showSkinQuickBar = !this.showSkinQuickBar;
        },
      },
    ];

    tools.forEach((t, idx) => {
      const bx = 30 + idx * (btnW + 12);
      const rect = drawTactileButton(c, bx, barY, btnW, btnH, t.label, {
        bgTop: t.bgTop,
        bgBottom: t.bgBottom,
        lipColor: t.lip,
        textColor: t.text,
        fontSize: 24,
        radius: 20,
        subText: t.sub,
      });
      this.hits.push({ id: t.id, rect, onTap: t.action });
    });
  }

  private renderEmoteDrawer(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const dy = viewH - 336;
    drawCard(c, 36, dy, viewW - 72, 102, 26, '#FFFDF9', 'rgba(130,90,50,0.25)', true);
    const w = (viewW - 116) / 4;
    IN_GAME_EMOTES.forEach((em, idx) => {
      const ex = 50 + idx * (w + 6);
      const rect = { x: ex, y: dy + 16, w, h: 70 };
      drawPill(c, rect.x, rect.y, rect.w, rect.h, em.label, 'rgba(226, 91, 59, 0.12)', pal.textPrimary, 22);
      this.hits.push({
        id: `emote_${em.id}`,
        rect,
        onTap: () => {
          this.ctx.audio.playSelect();
          this.activeEmote = { text: em.text, player: 1, life: 2.0 };
          this.showEmoteMenu = false;
        },
      });
    });
  }

  private renderQuickSkinDrawer(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    pal: ReturnType<typeof getThemeById>['palette']
  ): void {
    const dy = viewH - 352;
    drawCard(c, 32, dy, viewW - 64, 118, 26, '#FFFDF9', 'rgba(130,90,50,0.25)', true);
    const w = (viewW - 104) / 4;
    THEMES.forEach((th, idx) => {
      const sx = 44 + idx * (w + 6);
      const unlocked = this.ctx.store.isThemeUnlocked(th.id);
      const active = this.ctx.store.profile.selectedTheme === th.id;
      const rect = { x: sx, y: dy + 14, w, h: 90 };

      drawCard(
        c,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        18,
        active ? 'rgba(232, 97, 60, 0.16)' : 'rgba(130, 90, 50, 0.06)',
        active ? pal.accent : 'rgba(130, 90, 50, 0.15)',
        false
      );
      const img = this.ctx.assets.get(th.topAssetKey);
      if (img) {
        c.drawImage(img as unknown as CanvasImageSource, rect.x + w / 2 - 22, rect.y + 8, 44, 44);
      }
      c.save();
      c.textAlign = 'center';
      c.fillStyle = unlocked ? pal.textPrimary : '#999';
      c.font = '700 18px "PingFang SC", sans-serif';
      c.fillText(unlocked ? th.name : `${th.name}🔒`, rect.x + w / 2, rect.y + 72);
      c.restore();

      this.hits.push({
        id: `qskin_${th.id}`,
        rect,
        onTap: () => {
          this.ctx.audio.playTap();
          if (unlocked) {
            this.ctx.store.selectTheme(th.id);
            this.showSkinQuickBar = false;
            this.ctx.showToast(`已切换【${th.name}】主题`);
          } else {
            this.showSkinQuickBar = false;
            this.ctx.navigate('shop');
          }
        },
      });
    });
  }

  /**
   * PRD 2.2 Phase 2: Blind-Box Settlement Modal integrating ALL 4 visual components:
   * 1) Dynamic Victory Red Stamp  2) Skin Silhouette Charge Bar (+12%)
   * 3) Oscillating Roulette Pointer [×2,×3,×5,×3,×2]  4) Win-Streak Flame Bonus
   * + Node Chest + Golden Egg Drop + Friend Overtake Share + Province Contribution
   */
  private renderSettlementModal(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    theme: ReturnType<typeof getThemeById>
  ): void {
    const s = this.settlement!;
    const pal = theme.palette;

    c.save();
    c.fillStyle = 'rgba(22, 14, 8, 0.72)';
    c.fillRect(0, 0, viewW, viewH);

    const cw = 656;
    const ch = Math.min(viewH - 80, s.result === 'win' ? 1050 : 720);
    const cx = (viewW - cw) / 2;
    const cy = Math.max(44, (viewH - ch) / 2);

    drawCard(c, cx, cy, cw, ch, 36, '#FFFBF4', 'rgba(217, 155, 38, 0.4)', true);

    // Top Header Banner
    const headerColor = s.result === 'win' ? '#E25B3B' : s.result === 'draw' ? '#3E8E9E' : '#7B695E';
    drawPill(
      c,
      viewW / 2 - 150,
      cy - 30,
      300,
      62,
      s.result === 'win'
        ? this.puzzle
          ? `第 ${this.puzzle.id} 关通关！`
          : '对局胜利！'
        : s.result === 'draw'
          ? '旗鼓相当 · 和棋'
          : '挑战惜败',
      headerColor,
      '#FFFFFF',
      30
    );

    // Component 4: Win-Streak Flame Badge (top-right corner, starting from 2 consecutive clears)
    if (s.result === 'win' && s.streakCount >= 2) {
      const pct = Math.round(s.streakBonus * 100);
      drawPill(c, cx + cw - 196, cy + 16, 174, 42, `🔥 ${s.streakCount}连胜 +${pct}%`, '#FF5722', '#FFFFFF', 19);
    }

    // Component 1: Animated Dynamic Victory Stamp (slams in with spring overshoot!)
    const stampT = Math.min(1, s.stampElapsed / 0.24);
    const stampScale = stampT < 1 ? 2.1 - 1.1 * Math.pow(stampT, 2) : 1.0;
    c.save();
    c.translate(viewW / 2, cy + 78);
    c.rotate(-0.045);
    c.scale(stampScale, stampScale);
    roundRectPath(c, -186, -28, 372, 56, 14);
    c.fillStyle = `${s.stampColor}18`;
    c.fill();
    c.strokeStyle = s.stampColor;
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = s.stampColor;
    c.font = '900 28px "PingFang SC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(`【${s.stampBadge}】`, 0, 1);
    c.restore();

    let curY = cy + 122;

    // 3 Stars + Reward Formula Breakdown
    if (s.puzzleStars) {
      for (let i = 0; i < 3; i++) {
        drawStar(
          c,
          viewW / 2 + (i - 1) * 72,
          curY + 18,
          25,
          11,
          5,
          i < s.puzzleStars ? '#F4B400' : '#E0D6C8',
          '#C28A00'
        );
      }
      curY += 56;
    }

    // Coins & Formula Summary Strip
    drawCard(c, cx + 34, curY, cw - 68, 108, 22, 'rgba(130, 95, 62, 0.08)', 'rgba(130, 95, 62, 0.14)', false);
    c.save();
    c.textAlign = 'center';
    c.fillStyle = '#C87812';
    c.font = '900 34px "PingFang SC", sans-serif';
    c.fillText(`获得金币 +${s.coinsEarned}`, viewW / 2, curY + 42);
    c.fillStyle = pal.textSecondary;
    c.font = '600 18px "PingFang SC", sans-serif';
    const multTag = s.roulette?.lockedMultiplier ? ` × 指针${s.roulette.lockedMultiplier}倍` : '';
    const formulaText =
      this.mode === 'puzzle'
        ? `基础 ${s.baseCoins} × (1 + 星级${Math.round(s.starBonus * 100)}% + 连胜${Math.round(s.streakBonus * 100)}%)${multTag}`
        : `总步数 ${this.state.turnCount} · 最高连跳 ×${Math.max(1, this.matchMaxCombo)} · 战令XP +${s.passXpEarned}`;
    c.fillText(formulaText, viewW / 2, curY + 80);
    c.restore();
    curY += 122;

    // Golden Egg / Node Chest / Province / Overtake Banners
    if (s.goldenEggRewardText) {
      drawPill(c, cx + 44, curY, cw - 88, 42, `🍊 ${s.goldenEggRewardText}`, 'rgba(245, 158, 11, 0.18)', '#9A5409', 19);
      curY += 52;
    }

    if (s.chestClaimed) {
      drawCard(c, cx + 34, curY, cw - 68, 92, 20, 'rgba(232, 97, 60, 0.12)', '#E25B3B', false);
      c.save();
      c.textAlign = 'left';
      c.fillStyle = '#B83A1C';
      c.font = '900 22px "PingFang SC", sans-serif';
      c.fillText(`🎁 ${s.chestClaimed.name}：${s.chestClaimed.summary}`, cx + 52, curY + 34);
      if (s.chestClaimed.teaserNote) {
        c.fillStyle = pal.textSecondary;
        c.font = '600 17px "PingFang SC", sans-serif';
        c.fillText(s.chestClaimed.teaserNote, cx + 52, curY + 68);
      }
      c.restore();
      curY += 104;
    }

    // Component 2: Skin Silhouette Charge Bar (+12% per level clear!)
    if (s.skinCharge) {
      const sc = s.skinCharge;
      const fillT = Math.min(1, sc.elapsed / Math.max(0.01, sc.durationSec));
      const eased = 1 - Math.pow(1 - fillT, 3);
      const displayPct = Math.round(sc.prevPercent + (sc.nextPercent - sc.prevPercent) * eased);
      const targetTheme = getThemeById(sc.targetSkin);

      drawCard(c, cx + 34, curY, cw - 68, 128, 22, '#2F2118', 'rgba(255, 214, 102, 0.35)', false);

      // Silhouette 3D icon on left with golden glow
      const img = this.ctx.assets.get(targetTheme.topAssetKey);
      c.save();
      c.beginPath();
      c.arc(cx + 98, curY + 64, 44, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 209, 102, 0.16)';
      c.fill();
      if (img) {
        c.globalAlpha = sc.unlockedNow ? 1 : 0.38 + (displayPct / 100) * 0.52;
        c.drawImage(img as unknown as CanvasImageSource, cx + 58, curY + 24, 80, 80);
      }
      c.restore();

      c.save();
      c.textAlign = 'left';
      c.fillStyle = '#FFE08A';
      c.font = '800 22px "PingFang SC", sans-serif';
      c.fillText(
        sc.unlockedNow
          ? `✨ 充能满格！已永久解锁【${targetTheme.name}】`
          : `皮肤剪影灌注：${targetTheme.name} (+12%)`,
        cx + 158,
        curY + 42
      );
      c.fillStyle = '#E8D8C8';
      c.font = '600 18px "PingFang SC", sans-serif';
      c.fillText(`当前充能进度：${displayPct}% / 100%`, cx + 158, curY + 74);
      c.restore();

      drawProgressBar(c, cx + 158, curY + 90, cw - 216, 20, displayPct / 100, 'rgba(255,255,255,0.16)', '#FFD166', '#FB8500');
      curY += 142;
    }

    // Friend Overtake & Province Contribution Row (PRD 4.2)
    if (s.overtakenFriendName) {
      const ovRect = drawTactileButton(
        c,
        cx + 34,
        curY,
        cw - 68,
        58,
        `🎉 你已超越好友 ${s.overtakenFriendName}，去微信炫耀一下`,
        {
          bgTop: '#38B86D',
          bgBottom: '#239453',
          lipColor: '#166E3C',
          textColor: '#FFFFFF',
          fontSize: 21,
          radius: 18,
        }
      );
      this.hits.push({
        id: 'share_overtake',
        rect: ovRect,
        onTap: () => {
          this.ctx.audio.playTap();
          this.ctx.platform
            .shareInvite(`我在《蝴蝶棋》超越了好友 ${s.overtakenFriendName}，快来挑战我！`)
            .then(() => this.ctx.showToast('炫耀战报已分享给微信好友！'));
        },
      });
      curY += 72;
    } else if (s.provinceNote) {
      c.save();
      c.textAlign = 'center';
      c.fillStyle = '#2B7A54';
      c.font = '700 19px "PingFang SC", sans-serif';
      c.fillText(`🚩 ${s.provinceNote}`, viewW / 2, curY + 18);
      c.restore();
      curY += 36;
    }

    // Component 3: Dynamic Roulette Multiplier Pointer Bar [×2, ×3, ×5, ×3, ×2]
    if (s.roulette) {
      const mults = GAME_SYSTEMS.victory_juice_sequence.phase_2_settlement_pop.roulette_multipliers;
      const segColors = ['#E09F3E', '#E87A3C', '#E63946', '#E87A3C', '#E09F3E'];
      const barX = cx + 44;
      const barW = cw - 88;
      const barH = 44;
      const segW = barW / mults.length;

      c.save();
      roundRectPath(c, barX, curY + 16, barW, barH, 14);
      c.clip();
      mults.forEach((m, i) => {
        c.fillStyle = segColors[i % segColors.length];
        c.fillRect(barX + i * segW, curY + 16, segW + 1, barH);
        c.fillStyle = '#FFFFFF';
        c.font = '900 24px "PingFang SC", sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`×${m}`, barX + (i + 0.5) * segW, curY + 39);
      });
      c.restore();

      // Pointer triangle oscillating above the bar
      const ptrNorm = 0.5 - 0.5 * Math.cos(s.roulette.phase * Math.PI * 2);
      const ptrX = barX + 16 + ptrNorm * (barW - 32);
      c.save();
      c.beginPath();
      c.moveTo(ptrX, curY + 18);
      c.lineTo(ptrX - 14, curY - 4);
      c.lineTo(ptrX + 14, curY - 4);
      c.closePath();
      c.fillStyle = '#2B1B10';
      c.fill();
      c.strokeStyle = '#FFD166';
      c.lineWidth = 3;
      c.stroke();
      c.restore();

      const liveMult = s.roulette.lockedMultiplier ?? this.getCurrentRouletteMultiplier(s.roulette.phase);
      const rouletteBtnY = curY + 72;
      const btnText = s.roulette.claimed
        ? `已定格领取 ×${liveMult} 倍暴击 ✓`
        : this.ctx.adManager.getSlotLabel('SL_SETTLEMENT_ROULETTE', { multiplier: liveMult });

      const rRect = drawTactileButton(c, cx + 44, rouletteBtnY, cw - 88, 74, btnText, {
        bgTop: s.roulette.claimed ? '#A5A5A5' : '#F4A62A',
        bgBottom: s.roulette.claimed ? '#8A8A8A' : '#D98014',
        lipColor: s.roulette.claimed ? '#6E6E6E' : '#9B5608',
        textColor: '#FFFFFF',
        fontSize: 25,
        disabled: s.roulette.claimed,
      });

      if (!s.roulette.claimed) {
        this.hits.push({
          id: 'claim_roulette',
          rect: rRect,
          onTap: () => {
            if (!s.roulette || s.roulette.claimed) return;
            const locked = this.getCurrentRouletteMultiplier(s.roulette.phase);
            s.roulette.active = false;
            s.roulette.lockedMultiplier = locked;

            const grant = () => {
              if (!s.roulette || s.roulette.claimed) return;
              s.roulette.claimed = true;
              const recalc = computeLevelRewardCoins({
                baseCoins: s.baseCoins,
                stars: s.puzzleStars ?? 1,
                winStreak: Math.max(1, s.streakCount),
                rouletteMultiplier: locked,
              });
              const extra = Math.max(0, recalc.totalCoins - s.coinsEarned);
              s.coinsEarned = recalc.totalCoins;
              this.ctx.store.addCoins(extra);
              this.ctx.audio.playUnlock();
              this.ctx.showToast(`暴击定格 ×${locked}！额外入账 +${extra} 金币`);
            };

            this.ctx.adManager.showRewardedVideo(
              'SL_SETTLEMENT_ROULETTE',
              grant,
              () => {
                // V1.0 zero-ad: immediate free spin grant (optional share!)
                grant();
              },
              `倍率指针暴击 ×${locked}`
            );
          },
        });
      }
      curY = rouletteBtnY + 90;
    } else if (s.result === 'loss' && this.puzzle) {
      // Defeat Boss Skip / Revive Slot (SL_BOSS_SKIP_OR_REVIVE)
      const skipLabel = this.ctx.adManager.getSlotLabel('SL_BOSS_SKIP_OR_REVIVE');
      const skipRect = drawTactileButton(c, cx + 44, curY + 12, cw - 88, 72, skipLabel, {
        bgTop: '#F3A132',
        bgBottom: '#D67D15',
        lipColor: '#9A5409',
        textColor: '#FFFFFF',
        fontSize: 25,
      });
      this.hits.push({
        id: 'boss_skip_revive',
        rect: skipRect,
        onTap: () => {
          const skipToNext = () => {
            if (!this.puzzle) return;
            const nextPz = getPuzzleById(this.puzzle.id + 1);
            this.ctx.store.recordMatchEnd({
              mode: 'puzzle',
              result: 'win',
              maxCombo: 1,
              puzzleId: this.puzzle.id,
              puzzleStars: 1,
              customCoins: 50,
            });
            if (nextPz) {
              this.ctx.showToast(`助力成功！无缝切入第 ${nextPz.id} 关`);
              this.startSeamlessNextLevel(nextPz);
            } else {
              this.ctx.navigate('puzzles');
            }
          };
          this.ctx.adManager.showRewardedVideo(
            'SL_BOSS_SKIP_OR_REVIVE',
            skipToNext,
            () => {
              this.ctx.platform
                .shareInvite(`我在《蝴蝶棋》第 ${this.puzzle?.id} 关遇阻，快来助我一臂之力！`)
                .then(skipToNext);
            },
            '跳关 / 复活助力'
          );
        },
      });
      curY += 100;
    }

    // Bottom Navigation Actions: Seamless Next Level (Phase 3!) + Map/Lobby
    const actY = Math.min(cy + ch - 96, curY + 8);
    const halfW = (cw - 104) / 2;
    const nextPuzzle =
      this.puzzle && s.result === 'win' ? getPuzzleById(this.puzzle.id + 1) : undefined;

    const primaryLabel =
      this.puzzle?.id === 30 && s.result === 'win'
        ? '查看毕业战绩海报'
        : nextPuzzle
          ? `无缝进入第 ${nextPuzzle.id} 关 ›`
          : '再来一局';

    const primaryRect = drawTactileButton(c, cx + 44, actY, halfW, 74, primaryLabel, {
      bgTop: '#3DB87A',
      bgBottom: '#26945C',
      lipColor: '#196C42',
      textColor: '#FFFFFF',
      fontSize: 24,
    });
    this.hits.push({
      id: 'settle_next',
      rect: primaryRect,
      onTap: () => {
        this.ctx.audio.playTap();
        if (this.puzzle?.id === 30 && s.result === 'win') {
          s.showPosterModal = true;
        } else if (nextPuzzle) {
          // PRD 2.3 Phase 3: Seamless scatter + 400ms drop-in, zero lobby transition!
          this.startSeamlessNextLevel(nextPuzzle);
        } else {
          this.resetMatch(true);
        }
      },
    });

    const backLabel = this.mode === 'puzzle' ? '返回闯关地图' : '返回大厅';
    const lobbyRect = drawTactileButton(c, cx + 60 + halfW, actY, halfW, 74, backLabel, {
      bgTop: '#EAE0D3',
      bgBottom: '#D8C9B6',
      lipColor: '#B5A28B',
      textColor: pal.textPrimary,
      fontSize: 24,
    });
    this.hits.push({
      id: 'settle_lobby',
      rect: lobbyRect,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate(this.mode === 'puzzle' ? 'puzzles' : 'lobby');
      },
    });

    c.restore();
  }

  /**
   * PRD 4.1 Level 30 Graduation Victory Poster with Mini Program Code & Share CTA.
   */
  private renderGraduationPoster(
    c: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    _theme: ReturnType<typeof getThemeById>
  ): void {
    const profile = this.ctx.store.profile;
    c.save();
    c.fillStyle = 'rgba(18, 10, 6, 0.84)';
    c.fillRect(0, 0, viewW, viewH);

    const pw = 620;
    const ph = 860;
    const px = (viewW - pw) / 2;
    const py = (viewH - ph) / 2;

    const grad = c.createLinearGradient(px, py, px, py + ph);
    grad.addColorStop(0, '#5B1A15');
    grad.addColorStop(1, '#2D110E');
    roundRectPath(c, px, py, pw, ph, 36);
    c.fillStyle = grad;
    c.fill();
    c.strokeStyle = '#F0C45C';
    c.lineWidth = 5;
    c.stroke();

    c.textAlign = 'center';
    c.fillStyle = '#FFE08A';
    c.font = '900 44px "PingFang SC", sans-serif';
    c.fillText('🏆 残局棋圣 · 毕业荣耀', viewW / 2, py + 82);

    c.fillStyle = '#F5E4D0';
    c.font = '700 24px "PingFang SC", sans-serif';
    c.fillText(`${profile.nickname} · ${profile.province}队 · 30/30 全通`, viewW / 2, py + 134);

    // Capybara vs Crocodile permanent trophy showcase
    const petTop = this.ctx.assets.get('pet_top');
    const petBot = this.ctx.assets.get('pet_bottom');
    if (petTop) c.drawImage(petTop as unknown as CanvasImageSource, viewW / 2 - 170, py + 176, 146, 146);
    if (petBot) c.drawImage(petBot as unknown as CanvasImageSource, viewW / 2 + 24, py + 176, 146, 146);

    drawCard(c, px + 44, py + 354, pw - 88, 178, 22, 'rgba(255,248,235,0.1)', 'rgba(240,196,92,0.4)', false);
    c.fillStyle = '#FFE08A';
    c.font = '800 26px "PingFang SC", sans-serif';
    c.fillText('已永久解锁【卡皮巴拉 VS 呆萌小鳄鱼】', viewW / 2, py + 404);
    c.fillStyle = '#FFF5E4';
    c.font = '600 22px "PingFang SC", sans-serif';
    c.fillText(`累计星数 ${this.ctx.store.getTotalPuzzleStars()}/90 ★ · 最高连跳 ×${Math.max(1, profile.maxCombo)}`, viewW / 2, py + 452);
    c.fillText('专属头像框「残局棋圣」已佩戴生效', viewW / 2, py + 496);

    // Simulated WeChat Mini Program Code badge
    drawCard(c, px + 44, py + 556, pw - 88, 128, 22, '#FFFBF4', 'rgba(240,196,92,0.4)', false);
    c.beginPath();
    c.arc(px + 114, py + 620, 44, 0, Math.PI * 2);
    c.fillStyle = '#2B965E';
    c.fill();
    c.fillStyle = '#FFFFFF';
    c.font = '900 18px "PingFang SC", sans-serif';
    c.fillText('小程序码', px + 114, py + 621);

    c.textAlign = 'left';
    c.fillStyle = '#3E2718';
    c.font = '800 24px "PingFang SC", sans-serif';
    c.fillText('长按识别体验《蝴蝶棋 2.0》', px + 178, py + 604);
    c.fillStyle = '#7C5F47';
    c.font = '600 19px "PingFang SC", sans-serif';
    c.fillText('微信好友扫码一起冲 30 关，赢限定萌宠皮肤！', px + 178, py + 642);

    const shareBtn = drawTactileButton(c, px + 44, py + 712, pw - 88, 72, '转发微信好友 / 群炫耀战绩', {
      bgTop: '#38B86D',
      bgBottom: '#239453',
      lipColor: '#166E3C',
      textColor: '#FFFFFF',
      fontSize: 26,
    });
    this.hits.push({
      id: 'poster_share',
      rect: shareBtn,
      onTap: () => {
        this.ctx.audio.playUnlock();
        this.ctx.platform
          .shareInvite('我已通关《蝴蝶棋》全部 30 关荣登【残局棋圣】，永久领到了卡皮巴拉皮肤！')
          .then(() => this.ctx.showToast('毕业战绩海报已分享给微信好友！'));
      },
    });

    const closeBtn = { x: viewW / 2 - 90, y: py + 802, w: 180, h: 44 };
    drawPill(c, closeBtn.x, closeBtn.y, closeBtn.w, closeBtn.h, '返回闯关地图', 'rgba(255,255,255,0.16)', '#FFF8E6', 20);
    this.hits.push({
      id: 'poster_close',
      rect: closeBtn,
      onTap: () => {
        this.ctx.audio.playTap();
        this.ctx.navigate('puzzles');
      },
    });

    c.restore();
  }

  private handleUndo(): void {
    this.ctx.audio.playTap();
    if (this.flight || this.settlement || this.bonusSweep) return;
    if (this.history.length === 0) {
      this.ctx.showToast('当前没有可悔棋的步骤');
      return;
    }
    if (this.undosUsed >= 2) {
      this.ctx.showToast('本局悔棋次数已达上限（限2次）');
      return;
    }

    const doUndo = () => {
      const prev = this.history.pop();
      if (prev) {
        this.state = prev;
        this.selectedNode = -1;
        this.legalMoves = [];
        this.hintPath = null;
        this.aiQueue = [];
        this.undosUsed += 1;
        this.ctx.showToast('悔棋成功，已回退到上一步');
      }
    };

    if (this.ctx.store.profile.undoCards > 0) {
      this.ctx.store.profile.undoCards -= 1;
      this.ctx.store.save();
      doUndo();
    } else {
      this.ctx.adManager.showRewardedVideo(
        'SL_IN_GAME_UNDO',
        doUndo,
        () => {
          this.ctx.platform
            .shareInvite('这步下错了！来《蝴蝶棋》帮我点一下免费领悔棋卡～')
            .then(() => {
              this.ctx.audio.playUnlock();
              doUndo();
            });
        },
        '获取免费悔棋'
      );
    }
  }

  private handleHint(): void {
    this.ctx.audio.playTap();
    if (!this.isHumanTurn() || this.flight || this.settlement) return;

    const doHint = () => {
      const best = computeHint(this.state);
      if (best) {
        this.hintPath = best;
        this.selectedNode = best.from;
        this.legalMoves = getLegalMovesForPiece(this.state, best.from);
        if (this.puzzle) {
          this.ctx.showToast(this.puzzle.hintText);
        } else {
          this.ctx.showToast(
            best.capturedNodes.length >= 2
              ? `发现 ${best.capturedNodes.length} 连跳绝佳路线！`
              : '已为你标出金色最优落子路线'
          );
        }
      }
    };

    if (this.ctx.store.profile.hintCards > 0) {
      this.ctx.store.profile.hintCards -= 1;
      this.ctx.store.save();
      doHint();
    } else {
      this.ctx.adManager.showRewardedVideo(
        'SL_IN_GAME_HINT',
        doHint,
        () => {
          this.ctx.platform
            .shareInvite('这关蝴蝶棋怎么连跳？分享好友免费领 AI 提示！')
            .then(() => {
              this.ctx.audio.playUnlock();
              doHint();
            });
        },
        '获取 AI 走法提示'
      );
    }
  }

  onPointerDown(x: number, y: number): void {
    if (this.settlement) {
      for (let i = this.hits.length - 1; i >= 0; i--) {
        if (pointInRect(x, y, this.hits[i].rect)) {
          this.hits[i].onTap();
          return;
        }
      }
      return;
    }

    for (let i = this.hits.length - 1; i >= 0; i--) {
      if (pointInRect(x, y, this.hits[i].rect)) {
        this.hits[i].onTap();
        return;
      }
    }

    if (this.showEmoteMenu || this.showSkinQuickBar) {
      this.showEmoteMenu = false;
      this.showSkinQuickBar = false;
      return;
    }

    if (!this.isHumanTurn() || this.flight) return;

    const bx = x - this.boardOffsetX;
    const by = y - this.boardOffsetY;
    const node = hitTestNode(bx, by);
    if (node < 0) return;

    if (this.selectedNode >= 0) {
      const move = this.legalMoves.find((m) => m.to === node);
      if (move) {
        this.startAnimatedMove(move, true);
        return;
      }
    }

    if (this.state.board[node] === this.state.currentPlayer) {
      if (this.state.comboPiece !== null && node !== this.state.comboPiece) {
        this.ctx.showToast('连跳进行中，请继续操作当前高亮棋子！');
        return;
      }
      const moves = getLegalMovesForPiece(this.state, node);
      this.selectedNode = node;
      this.legalMoves = moves;
      this.pointerDownNode = node;
      this.pointerDownPos = { x: bx, y: by };
      this.ctx.audio.playSelect();
      this.ctx.platform.vibrateShort('light');
    }
  }

  onPointerMove(x: number, y: number): void {
    if (this.pointerDownNode < 0 || !this.isHumanTurn() || this.flight) return;
    const bx = x - this.boardOffsetX;
    const by = y - this.boardOffsetY;
    const dist = Math.hypot(bx - this.pointerDownPos.x, by - this.pointerDownPos.y);

    if (!this.drag && dist > 16 && this.legalMoves.length > 0) {
      this.drag = {
        fromNode: this.pointerDownNode,
        player: this.state.currentPlayer,
        boardX: bx,
        boardY: by,
        snapTargetNode: -1,
      };
    }

    if (this.drag) {
      this.drag.boardX = bx;
      this.drag.boardY = by;
      const hover = hitTestNode(bx, by, 58);
      const match = this.legalMoves.find((m) => m.to === hover);
      this.drag.snapTargetNode = match ? match.to : -1;
    }
  }

  onPointerUp(_x: number, _y: number): void {
    if (this.drag) {
      const target = this.drag.snapTargetNode;
      this.drag = null;
      this.pointerDownNode = -1;
      if (target >= 0) {
        const move = this.legalMoves.find((m) => m.to === target);
        if (move) {
          this.startAnimatedMove(move, true);
        }
      }
      return;
    }
    this.pointerDownNode = -1;
  }
}
