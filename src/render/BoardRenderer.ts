import { SkinTheme } from '../config/themes';
import { GameState, MoveAction, MultiStepPath } from '../core/rules';
import {
  BOARD_BOX_HEIGHT,
  BOARD_BOX_WIDTH,
  CENTER_HUB_ID,
  EDGES,
  NODES,
  Player,
  TOKEN_DIAMETER_RPX,
} from '../core/topology';
import { AssetLoader } from '../systems/AssetLoader';
import { roundRectPath } from './UIPrimitives';

export interface PieceFlightAnim {
  player: Player;
  fromNode: number;
  toNode: number;
  isJump: boolean;
  progress: number; // 0..1
  isFinishingBlow?: boolean;
}

export interface DragState {
  fromNode: number;
  player: Player;
  boardX: number;
  boardY: number;
  snapTargetNode: number; // -1 if none
}

export interface ScatterPieceAnim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  player: Player;
  progress: number; // 0..1
}

export interface DropInPieceAnim {
  nodeId: number;
  player: Player;
  delaySec: number;
  durationSec: number;
  elapsedSec: number;
  clacked: boolean;
}

export interface BoardRenderParams {
  state: GameState;
  theme: SkinTheme;
  assets: AssetLoader;
  timeSec: number;
  offsetX: number;
  offsetY: number;
  selectedNode: number;
  legalMoves: MoveAction[];
  hintPath: MultiStepPath | null;
  flight: PieceFlightAnim | null;
  drag: DragState | null;
  showNodeIds?: boolean;
  goldenEggNode?: number; // PRD 3.1 Golden Piece Easter Egg
  sweptNodes?: Set<number>; // PRD 2.1 surviving pieces already exploded into coins
  finishingSpotlight?: { x: number; y: number; dimAlpha: number } | null;
  scatterPieces?: ScatterPieceAnim[];
  dropInPieces?: DropInPieceAnim[];
}

export class BoardRenderer {
  render(ctx: CanvasRenderingContext2D, p: BoardRenderParams): void {
    ctx.save();
    ctx.translate(p.offsetX, p.offsetY);

    this.drawBoardPlatter(ctx, p.theme);
    this.drawGrooveTracks(ctx, p.theme);
    this.drawRecessedSlots(ctx, p.theme, p.timeSec);
    this.drawLastMoveHighlight(ctx, p.state, p.theme);
    this.drawHintTrajectory(ctx, p.hintPath, p.timeSec);
    this.drawInteractiveHighlights(ctx, p.selectedNode, p.legalMoves, p.theme, p.timeSec, p.drag);
    this.drawPieces(ctx, p);

    // Phase 1 Hit-Stop Spotlight (PRD 2.1: 背景压暗 30%，聚光灯锁定绝杀棋子)
    if (p.finishingSpotlight) {
      this.drawFinishingSpotlight(ctx, p.finishingSpotlight);
      // Redraw flying finishing piece above dim overlay for crisp hero pop!
      if (p.flight) {
        this.drawFlyingPiece(ctx, p.flight, p.theme, p.assets, p.timeSec);
      }
    }

    ctx.restore();
  }

  private drawFinishingSpotlight(
    ctx: CanvasRenderingContext2D,
    spot: { x: number; y: number; dimAlpha: number }
  ): void {
    ctx.save();
    const grad = ctx.createRadialGradient(spot.x, spot.y, 44, spot.x, spot.y, 260);
    grad.addColorStop(0, 'rgba(255, 232, 160, 0.14)');
    grad.addColorStop(0.45, `rgba(12, 6, 2, ${spot.dimAlpha * 0.5})`);
    grad.addColorStop(1, `rgba(12, 6, 2, ${spot.dimAlpha})`);
    roundRectPath(ctx, 24, 8, BOARD_BOX_WIDTH - 48, BOARD_BOX_HEIGHT - 16, 44);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  private drawBoardPlatter(ctx: CanvasRenderingContext2D, theme: SkinTheme): void {
    const padX = 24;
    const padY = 8;
    const w = BOARD_BOX_WIDTH - padX * 2;
    const h = BOARD_BOX_HEIGHT - padY * 2;
    const pal = theme.palette;

    ctx.save();
    ctx.shadowColor = 'rgba(42, 22, 10, 0.24)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    roundRectPath(ctx, padX, padY, w, h, 44);
    ctx.fillStyle = pal.boardFrameOuter;
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, padX, padY, w, h, 44);
    ctx.fillStyle = pal.boardFrameOuter;
    ctx.fill();

    roundRectPath(ctx, padX + 8, padY + 8, w - 16, h - 16, 38);
    ctx.fillStyle = pal.boardFrameInner;
    ctx.fill();

    const surfX = padX + 13;
    const surfY = padY + 13;
    const surfW = w - 26;
    const surfH = h - 26;
    const grad = ctx.createLinearGradient(surfX, surfY, surfX, surfY + surfH);
    grad.addColorStop(0, pal.boardSurfaceTop);
    grad.addColorStop(1, pal.boardSurfaceBottom);
    roundRectPath(ctx, surfX, surfY, surfW, surfH, 34);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, surfX, surfY, surfW, surfH, 34);
    ctx.clip();

    ctx.strokeStyle = pal.woodGrainColor;
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const y = surfY + 18 + i * 33;
      ctx.beginPath();
      ctx.moveTo(surfX, y);
      ctx.bezierCurveTo(
        surfX + surfW * 0.33,
        y + ((i % 3) - 1) * 5,
        surfX + surfW * 0.66,
        y - ((i % 3) - 1) * 5,
        surfX + surfW,
        y
      );
      ctx.stroke();
    }

    const radial = ctx.createRadialGradient(
      BOARD_BOX_WIDTH / 2,
      BOARD_BOX_HEIGHT / 2,
      30,
      BOARD_BOX_WIDTH / 2,
      BOARD_BOX_HEIGHT / 2,
      440
    );
    radial.addColorStop(0, 'rgba(255, 252, 240, 0.16)');
    radial.addColorStop(1, 'rgba(30, 15, 5, 0.12)');
    ctx.fillStyle = radial;
    ctx.fillRect(surfX, surfY, surfW, surfH);

    ctx.save();
    ctx.fillStyle = theme.id === 'guochao' ? 'rgba(244, 196, 78, 0.055)' : 'rgba(130, 88, 48, 0.045)';
    ctx.beginPath();
    ctx.moveTo(NODES[0].x, NODES[0].y);
    ctx.lineTo(NODES[2].x, NODES[2].y);
    ctx.lineTo(NODES[8].x, NODES[8].y);
    ctx.lineTo(NODES[9].x, NODES[9].y);
    ctx.lineTo(NODES[12].x, NODES[12].y);
    ctx.lineTo(NODES[18].x, NODES[18].y);
    ctx.lineTo(NODES[16].x, NODES[16].y);
    ctx.lineTo(NODES[10].x, NODES[10].y);
    ctx.lineTo(NODES[9].x, NODES[9].y);
    ctx.lineTo(NODES[6].x, NODES[6].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    this.drawThemeCornerMotifs(ctx, theme, surfX, surfY, surfW, surfH);

    ctx.restore();
  }

  private drawThemeCornerMotifs(
    ctx: CanvasRenderingContext2D,
    theme: SkinTheme,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    ctx.save();
    if (theme.id === 'guochao') {
      ctx.strokeStyle = 'rgba(240, 196, 92, 0.55)';
      ctx.lineWidth = 3;
      const m = 18;
      const len = 34;
      const corners = [
        [x + m, y + m, 1, 1],
        [x + w - m, y + m, -1, 1],
        [x + m, y + h - m, 1, -1],
        [x + w - m, y + h - m, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * len);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + dx * len, cy);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx + dx * 8, cy + dy * (len - 10));
        ctx.lineTo(cx + dx * 8, cy + dy * 8);
        ctx.lineTo(cx + dx * (len - 10), cy + dy * 8);
        ctx.stroke();
      }
    } else if (theme.id === 'pet') {
      ctx.fillStyle = 'rgba(98, 146, 90, 0.16)';
      const drawLeaf = (lx: number, ly: number, rot: number) => {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawLeaf(x + 48, y + h * 0.5 - 22, -0.5);
      drawLeaf(x + 48, y + h * 0.5 + 22, 0.5);
      drawLeaf(x + w - 48, y + h * 0.5 - 22, 0.5);
      drawLeaf(x + w - 48, y + h * 0.5 + 22, -0.5);
    } else if (theme.id === 'dessert') {
      ctx.fillStyle = 'rgba(234, 122, 150, 0.14)';
      for (const side of [x + 48, x + w - 48]) {
        for (const dy of [-52, 0, 52]) {
          ctx.beginPath();
          ctx.arc(side, y + h * 0.5 + dy, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private drawGrooveTracks(ctx: CanvasRenderingContext2D, theme: SkinTheme): void {
    const pal = theme.palette;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const e of EDGES) {
      const a = NODES[e.a];
      const b = NODES[e.b];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 2);
      ctx.lineTo(b.x, b.y + 2);
      ctx.strokeStyle = pal.grooveHighlight;
      ctx.lineWidth = e.isOuter ? 11 : 7;
      ctx.stroke();
    }

    for (const e of EDGES) {
      const a = NODES[e.a];
      const b = NODES[e.b];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = e.isOuter ? pal.grooveOuter : pal.grooveInner;
      ctx.lineWidth = e.isOuter ? 8.5 : 5;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawRecessedSlots(ctx: CanvasRenderingContext2D, theme: SkinTheme, timeSec: number): void {
    const pal = theme.palette;
    for (const n of NODES) {
      const isHub = n.id === CENTER_HUB_ID;
      const r = isHub ? 32 : 22;

      ctx.save();
      if (isHub) {
        const pulse = 0.75 + 0.25 * Math.sin(timeSec * 2.6);
        const glow = ctx.createRadialGradient(n.x, n.y, 12, n.x, n.y, 50);
        glow.addColorStop(0, pal.hubGlow);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = pulse;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 50, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const grad = ctx.createLinearGradient(n.x - r, n.y - r, n.x + r, n.y + r);
      grad.addColorStop(0, pal.slotRecessTop);
      grad.addColorStop(1, pal.slotRecessBottom);
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.lineWidth = isHub ? 3.5 : 2;
      ctx.strokeStyle = isHub ? pal.hubRing : pal.slotRim;
      ctx.stroke();

      if (isHub) {
        ctx.save();
        ctx.translate(n.x, n.y);
        ctx.rotate(timeSec * 0.15);
        ctx.fillStyle = pal.hubStar;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const rad = i % 2 === 0 ? 18 : 7.5;
          const ang = (i * Math.PI) / 8;
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(n.x, n.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = pal.hubRing;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(n.x, n.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = pal.slotRim;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawLastMoveHighlight(ctx: CanvasRenderingContext2D, state: GameState, theme: SkinTheme): void {
    const lm = state.lastMove;
    if (!lm) return;
    const from = NODES[lm.from];
    const to = NODES[lm.to];
    ctx.save();
    ctx.strokeStyle = theme.palette.hubRing;
    ctx.globalAlpha = 0.38;
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawHintTrajectory(
    ctx: CanvasRenderingContext2D,
    hintPath: MultiStepPath | null,
    timeSec: number
  ): void {
    if (!hintPath || hintPath.steps.length === 0) return;

    ctx.save();
    ctx.strokeStyle = '#FFB703';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -timeSec * 48;

    ctx.beginPath();
    const start = NODES[hintPath.from];
    ctx.moveTo(start.x, start.y);
    for (const st of hintPath.steps) {
      const dst = NODES[st.to];
      ctx.lineTo(dst.x, dst.y);
    }
    ctx.stroke();

    const pulse = 1 + 0.09 * Math.sin(timeSec * 6);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(start.x, start.y, 44 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFB703';
    ctx.lineWidth = 5;
    ctx.stroke();

    const end = NODES[hintPath.finalTo];
    ctx.beginPath();
    ctx.arc(end.x, end.y, 18 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 183, 3, 0.35)';
    ctx.fill();
    ctx.restore();
  }

  private drawInteractiveHighlights(
    ctx: CanvasRenderingContext2D,
    selectedNode: number,
    legalMoves: MoveAction[],
    theme: SkinTheme,
    timeSec: number,
    drag: DragState | null
  ): void {
    if (selectedNode < 0 || legalMoves.length === 0) return;
    const pal = theme.palette;
    const fromCoord = NODES[selectedNode];
    const pulse = 0.88 + 0.16 * Math.sin(timeSec * 5.2);

    for (const m of legalMoves) {
      const toCoord = NODES[m.to];
      const isJump = m.captured !== undefined;
      const isSnapped = drag !== null && drag.snapTargetNode === m.to;

      if (isJump) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(fromCoord.x, fromCoord.y);
        ctx.lineTo(toCoord.x, toCoord.y);
        ctx.strokeStyle = pal.jumpPath;
        ctx.lineWidth = isSnapped ? 8 : 5.5;
        ctx.lineCap = 'round';
        ctx.setLineDash([12, 10]);
        ctx.lineDashOffset = -timeSec * 55;
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      const baseR = isJump ? 21 : 16;
      const ringColor = isJump ? pal.jumpPath : pal.validDot;

      ctx.beginPath();
      ctx.arc(toCoord.x, toCoord.y, (baseR + (isSnapped ? 14 : 9)) * pulse, 0, Math.PI * 2);
      ctx.fillStyle = ringColor;
      ctx.globalAlpha = isSnapped ? 0.36 : 0.22;
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(toCoord.x, toCoord.y, isSnapped ? baseR * 0.85 : baseR * 0.65, 0, Math.PI * 2);
      ctx.fillStyle = ringColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(toCoord.x, toCoord.y, baseR * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPieces(ctx: CanvasRenderingContext2D, p: BoardRenderParams): void {
    const {
      state,
      theme,
      assets,
      timeSec,
      selectedNode,
      legalMoves,
      flight,
      drag,
      goldenEggNode = -1,
      sweptNodes,
      scatterPieces,
      dropInPieces,
    } = p;

    // Phase 3a: Outgoing scatter animation
    if (scatterPieces && scatterPieces.length > 0) {
      for (const sp of scatterPieces) {
        const alpha = Math.max(0, 1 - sp.progress);
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawSingleToken(ctx, {
          x: sp.x + sp.vx * sp.progress,
          y: sp.y + sp.vy * sp.progress,
          player: sp.player,
          theme,
          assets,
          timeSec,
          elevated: true,
          scale: 1 - sp.progress * 0.25,
          isCaptureWarn: false,
          isComboLocked: false,
          isGoldenEgg: false,
        });
        ctx.restore();
      }
      return;
    }

    // Phase 3b: Incoming staggered rain-drop animation (400ms, 25ms stagger)
    if (dropInPieces && dropInPieces.length > 0) {
      for (const dp of dropInPieces) {
        const localT = (dp.elapsedSec - dp.delaySec) / Math.max(0.01, dp.durationSec);
        if (localT < 0) continue;
        const clamped = Math.min(1, localT);
        // Overshoot elastic drop bounce
        const eased = clamped < 0.78
          ? Math.pow(clamped / 0.78, 2)
          : 1 - Math.sin(((clamped - 0.78) / 0.22) * Math.PI) * 0.08;
        const coord = NODES[dp.nodeId];
        const dropOffsetY = (1 - eased) * -220;
        const bounceScale = clamped > 0.78 && clamped < 0.96 ? 1.08 : 1.0;

        ctx.save();
        ctx.globalAlpha = Math.min(1, localT * 3);
        this.drawSingleToken(ctx, {
          x: coord.x,
          y: coord.y + dropOffsetY,
          player: dp.player,
          theme,
          assets,
          timeSec,
          elevated: clamped < 0.78,
          scale: bounceScale,
          isCaptureWarn: false,
          isComboLocked: false,
          isGoldenEgg: dp.nodeId === goldenEggNode && dp.player === 2,
        });
        ctx.restore();
      }
      return;
    }

    const captureTargets = new Set<number>();
    for (const m of legalMoves) {
      if (m.captured !== undefined) captureTargets.add(m.captured);
    }

    for (const n of NODES) {
      const cell = state.board[n.id];
      if (cell === 0) continue;
      if (sweptNodes && sweptNodes.has(n.id)) continue;
      if (flight && (flight.fromNode === n.id || flight.toNode === n.id)) continue;
      if (drag && drag.fromNode === n.id) continue;

      const isSelected = n.id === selectedNode;
      const isCaptureTarget = captureTargets.has(n.id);
      const isComboLocked = state.comboPiece === n.id;
      const isGoldenEgg = n.id === goldenEggNode && cell === 2;

      this.drawSingleToken(ctx, {
        x: n.x,
        y: n.y,
        player: cell,
        theme,
        assets,
        timeSec,
        elevated: isSelected || isComboLocked,
        scale: isSelected ? 1.12 : 1.0,
        isCaptureWarn: isCaptureTarget,
        isComboLocked,
        isGoldenEgg,
      });

      if (p.showNodeIds) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.beginPath();
        ctx.arc(n.x + 28, n.y - 28, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF';
        ctx.font = '700 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(n.id), n.x + 28, n.y - 27);
        ctx.restore();
      }
    }

    if (flight && !p.finishingSpotlight) {
      this.drawFlyingPiece(ctx, flight, theme, assets, timeSec);
    }

    if (drag) {
      this.drawSingleToken(ctx, {
        x: drag.boardX,
        y: drag.boardY - 14,
        player: drag.player,
        theme,
        assets,
        timeSec,
        elevated: true,
        scale: 1.18,
        isCaptureWarn: false,
        isComboLocked: false,
        isGoldenEgg: false,
      });
    }
  }

  private drawFlyingPiece(
    ctx: CanvasRenderingContext2D,
    flight: PieceFlightAnim,
    theme: SkinTheme,
    assets: AssetLoader,
    timeSec: number
  ): void {
    const a = NODES[flight.fromNode];
    const b = NODES[flight.toNode];
    const t = Math.max(0, Math.min(1, flight.progress));
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const x = a.x + (b.x - a.x) * eased;
    const arcHeight = flight.isFinishingBlow ? 102 : flight.isJump ? 78 : 26;
    const y = a.y + (b.y - a.y) * eased - Math.sin(t * Math.PI) * arcHeight;
    const scale = 1 + Math.sin(t * Math.PI) * (flight.isFinishingBlow ? 0.36 : flight.isJump ? 0.24 : 0.1);

    this.drawSingleToken(ctx, {
      x,
      y,
      player: flight.player,
      theme,
      assets,
      timeSec,
      elevated: true,
      scale,
      isCaptureWarn: false,
      isComboLocked: Boolean(flight.isFinishingBlow),
      isGoldenEgg: false,
    });
  }

  private drawSingleToken(
    ctx: CanvasRenderingContext2D,
    opts: {
      x: number;
      y: number;
      player: Player;
      theme: SkinTheme;
      assets: AssetLoader;
      timeSec: number;
      elevated: boolean;
      scale: number;
      isCaptureWarn: boolean;
      isComboLocked: boolean;
      isGoldenEgg: boolean;
    }
  ): void {
    const {
      x,
      y,
      player,
      theme,
      assets,
      timeSec,
      elevated,
      scale,
      isCaptureWarn,
      isComboLocked,
      isGoldenEgg,
    } = opts;
    const size = TOKEN_DIAMETER_RPX * scale;
    const liftY = elevated ? -10 : 0;
    const drawY = y + liftY;
    const assetKey = player === 2 ? theme.topAssetKey : theme.bottomAssetKey;
    const ringColor = player === 2 ? theme.topRingColor : theme.bottomRingColor;

    ctx.save();

    // Golden Piece Easter Egg glowing aura (PRD 3.1: 金橘子/宝箱子)
    if (isGoldenEgg) {
      const pulse = 1 + 0.08 * Math.sin(timeSec * 5.8);
      ctx.save();
      const g = ctx.createRadialGradient(x, drawY, size * 0.3, x, drawY, size * 0.72 * pulse);
      g.addColorStop(0, 'rgba(255, 215, 64, 0.55)');
      g.addColorStop(1, 'rgba(255, 215, 64, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.72 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (elevated) {
      const pulse = 1 + 0.08 * Math.sin(timeSec * 6.5);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.54 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = isComboLocked ? '#FFB703' : ringColor;
      ctx.lineWidth = 5;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(
      x,
      y + (elevated ? 12 : 6),
      size * (elevated ? 0.44 : 0.46),
      size * (elevated ? 0.28 : 0.36),
      0,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = elevated ? 'rgba(35, 18, 8, 0.28)' : 'rgba(35, 18, 8, 0.34)';
    ctx.fill();
    ctx.restore();

    const img = assets.get(assetKey);
    if (img) {
      ctx.drawImage(img as unknown as CanvasImageSource, x - size / 2, drawY - size / 2, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = ringColor;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FFF8EC';
      ctx.stroke();
    }

    // Golden rim & treasure tag for Golden Piece Easter Egg
    if (isGoldenEgg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.49, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFD000';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Tiny golden treasure badge top-left
      ctx.beginPath();
      ctx.arc(x - size * 0.34, drawY - size * 0.34, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      ctx.strokeStyle = '#FFF8D6';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 15px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('宝', x - size * 0.34, drawY - size * 0.33);
      ctx.restore();
    }

    if (isCaptureWarn) {
      const warnPulse = 0.72 + 0.28 * Math.sin(timeSec * 8);
      ctx.save();
      ctx.globalAlpha = warnPulse;
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(230, 57, 70, 0.25)';
      ctx.fill();
      ctx.strokeStyle = theme.palette.captureWarn;
      ctx.lineWidth = 4.5;
      ctx.stroke();

      const cr = size * 0.18;
      ctx.beginPath();
      ctx.moveTo(x - cr, drawY - cr);
      ctx.lineTo(x + cr, drawY + cr);
      ctx.moveTo(x + cr, drawY - cr);
      ctx.lineTo(x - cr, drawY + cr);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
}
