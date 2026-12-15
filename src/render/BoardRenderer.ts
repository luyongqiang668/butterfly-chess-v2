import { SkinTheme } from '../config/themes';
import { GameState, MoveAction, MultiStepPath } from '../core/rules';
import {
  BOARD_BOX_HEIGHT,
  BOARD_BOX_WIDTH,
  CENTER_HUB_ID,
  HUB_SOCKET_RADIUS_RPX,
  LINES,
  NODES,
  OUTER_LINE_INDICES,
  Player,
  SOCKET_RADIUS_RPX,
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
  goldenEggNode?: number;
  sweptNodes?: Set<number>;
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

    if (p.finishingSpotlight) {
      this.drawFinishingSpotlight(ctx, p.finishingSpotlight);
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
    roundRectPath(ctx, 18, 6, BOARD_BOX_WIDTH - 36, BOARD_BOX_HEIGHT - 12, 44);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  /**
   * Handcrafted multi-bevel hardwood / lacquer / porcelain board platter.
   */
  private drawBoardPlatter(ctx: CanvasRenderingContext2D, theme: SkinTheme): void {
    const padX = 18;
    const padY = 6;
    const w = BOARD_BOX_WIDTH - padX * 2;
    const h = BOARD_BOX_HEIGHT - padY * 2;
    const pal = theme.palette;

    // Deep tabletop ambient drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(34, 18, 8, 0.30)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    roundRectPath(ctx, padX, padY, w, h, 44);
    ctx.fillStyle = pal.boardFrameOuter;
    ctx.fill();
    ctx.restore();

    // Outer milled frame with directional top-left sheen to bottom-right depth
    const frameGrad = ctx.createLinearGradient(padX, padY, padX + w, padY + h);
    frameGrad.addColorStop(0, pal.boardFrameOuter);
    frameGrad.addColorStop(0.5, pal.boardFrameOuter);
    frameGrad.addColorStop(1, theme.id === 'dessert' ? '#C98A99' : theme.id === 'guochao' ? '#8C6223' : '#7D542E');
    roundRectPath(ctx, padX, padY, w, h, 44);
    ctx.fillStyle = frameGrad;
    ctx.fill();

    // Subtle specular top-left rim bevel on outer frame
    ctx.save();
    roundRectPath(ctx, padX + 1.5, padY + 1.5, w - 3, h - 3, 43);
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.42)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Inner step bezel (inlaid lip)
    roundRectPath(ctx, padX + 9, padY + 9, w - 18, h - 18, 37);
    ctx.fillStyle = pal.boardFrameInner;
    ctx.fill();

    // Main recessed playfield slab
    const surfX = padX + 14;
    const surfY = padY + 14;
    const surfW = w - 28;
    const surfH = h - 28;
    const grad = ctx.createLinearGradient(surfX, surfY, surfX + surfW * 0.35, surfY + surfH);
    grad.addColorStop(0, pal.boardSurfaceTop);
    grad.addColorStop(1, pal.boardSurfaceBottom);
    roundRectPath(ctx, surfX, surfY, surfW, surfH, 33);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, surfX, surfY, surfW, surfH, 33);
    ctx.clip();

    // Subtle artisanal wood / ceramic grain
    ctx.strokeStyle = pal.woodGrainColor;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 26; i++) {
      const y = surfY + 14 + i * 31;
      ctx.beginPath();
      ctx.moveTo(surfX, y);
      ctx.bezierCurveTo(
        surfX + surfW * 0.32,
        y + ((i % 3) - 1) * 4,
        surfX + surfW * 0.68,
        y - ((i % 3) - 1) * 4,
        surfX + surfW,
        y
      );
      ctx.stroke();
    }

    // Soft studio radial illumination
    const radial = ctx.createRadialGradient(
      BOARD_BOX_WIDTH * 0.44,
      BOARD_BOX_HEIGHT * 0.36,
      30,
      BOARD_BOX_WIDTH / 2,
      BOARD_BOX_HEIGHT / 2,
      460
    );
    radial.addColorStop(0, 'rgba(255, 253, 245, 0.22)');
    radial.addColorStop(0.68, 'rgba(255, 253, 245, 0.0)');
    radial.addColorStop(1, 'rgba(32, 16, 6, 0.16)');
    ctx.fillStyle = radial;
    ctx.fillRect(surfX, surfY, surfW, surfH);

    // Strictly symmetrical hourglass butterfly inlay tint (exact straight outer edges!)
    ctx.save();
    ctx.fillStyle = theme.id === 'guochao' ? 'rgba(244, 196, 78, 0.065)' : 'rgba(120, 78, 38, 0.05)';
    ctx.beginPath();
    ctx.moveTo(NODES[0].x, NODES[0].y);
    ctx.lineTo(NODES[2].x, NODES[2].y);
    ctx.lineTo(NODES[9].x, NODES[9].y);
    ctx.lineTo(NODES[18].x, NODES[18].y);
    ctx.lineTo(NODES[16].x, NODES[16].y);
    ctx.lineTo(NODES[9].x, NODES[9].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    this.drawThemeCornerMotifs(ctx, theme, surfX, surfY, surfW, surfH);

    // Subtle inner rim shadow around recessed playfield
    ctx.strokeStyle = 'rgba(42, 22, 8, 0.18)';
    ctx.lineWidth = 4;
    roundRectPath(ctx, surfX + 1, surfY + 1, surfW - 2, surfH - 2, 32);
    ctx.stroke();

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
        ctx.ellipse(0, 0, 24, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawLeaf(x + 42, y + h * 0.5 - 22, -0.5);
      drawLeaf(x + 42, y + h * 0.5 + 22, 0.5);
      drawLeaf(x + w - 42, y + h * 0.5 - 22, 0.5);
      drawLeaf(x + w - 42, y + h * 0.5 + 22, -0.5);
    } else if (theme.id === 'dessert') {
      ctx.fillStyle = 'rgba(234, 122, 150, 0.14)';
      for (const side of [x + 42, x + w - 42]) {
        for (const dy of [-50, 0, 50]) {
          ctx.beginPath();
          ctx.arc(side, y + h * 0.5 + dy, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  /**
   * Draw all 9 strictly collinear tracks as single continuous CNC-carved recessed grooves
   * (zero bends, zero segment joint artifacts, 3-layer carved bevel + deep trench + inner shadow).
   */
  private drawGrooveTracks(ctx: CanvasRenderingContext2D, theme: SkinTheme): void {
    const pal = theme.palette;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Layer 1: Bottom-right sunlit beveled lip along each carved channel
    LINES.forEach((line, idx) => {
      const a = NODES[line[0]];
      const b = NODES[line[line.length - 1]];
      const isOuter = OUTER_LINE_INDICES.has(idx);
      ctx.beginPath();
      ctx.moveTo(a.x + 1.4, a.y + 2.4);
      ctx.lineTo(b.x + 1.4, b.y + 2.4);
      ctx.strokeStyle = pal.grooveHighlight;
      ctx.lineWidth = isOuter ? 13 : 9;
      ctx.stroke();
    });

    // Layer 2: Main recessed carved groove channel
    LINES.forEach((line, idx) => {
      const a = NODES[line[0]];
      const b = NODES[line[line.length - 1]];
      const isOuter = OUTER_LINE_INDICES.has(idx);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = isOuter ? pal.grooveOuter : pal.grooveInner;
      ctx.lineWidth = isOuter ? 10 : 6.8;
      ctx.stroke();
    });

    // Layer 3: Upper-left deep inner shadow core inside the groove trench
    LINES.forEach((line, idx) => {
      const a = NODES[line[0]];
      const b = NODES[line[line.length - 1]];
      const isOuter = OUTER_LINE_INDICES.has(idx);
      ctx.beginPath();
      ctx.moveTo(a.x - 0.8, a.y - 1.1);
      ctx.lineTo(b.x - 0.8, b.y - 1.1);
      ctx.strokeStyle = theme.id === 'dessert' ? 'rgba(138, 86, 98, 0.28)' : 'rgba(38, 18, 6, 0.34)';
      ctx.lineWidth = isOuter ? 4.4 : 2.8;
      ctx.stroke();
    });

    ctx.restore();
  }

  /**
   * Draw oversized CNC-carved concave circular sockets (86rpx diameter / 94rpx hub)
   * with authentic inverted top-left cavity shadow + bottom-right specular chamfer lip,
   * so pieces visibly nestle INSIDE the carved pits.
   */
  private drawRecessedSlots(ctx: CanvasRenderingContext2D, theme: SkinTheme, timeSec: number): void {
    const pal = theme.palette;
    const isLightCeramic = theme.id === 'dessert';
    const isDarkLacquer = theme.id === 'guochao';

    for (const n of NODES) {
      const isHub = n.id === CENTER_HUB_ID;
      const r = isHub ? HUB_SOCKET_RADIUS_RPX : SOCKET_RADIUS_RPX;

      ctx.save();

      // Hub subtle golden halo outside socket
      if (isHub) {
        const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.4);
        const glow = ctx.createRadialGradient(n.x, n.y, r - 6, n.x, n.y, r + 18);
        glow.addColorStop(0, pal.hubGlow);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = pulse;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // 1. Outer beveled rim: bright sunlit catch-light on bottom-right, subtle dark chamfer top-left
      const rimGrad = ctx.createLinearGradient(n.x - r, n.y - r, n.x + r, n.y + r);
      rimGrad.addColorStop(0, isLightCeramic ? 'rgba(165, 118, 128, 0.45)' : 'rgba(46, 22, 8, 0.48)');
      rimGrad.addColorStop(0.48, 'rgba(0, 0, 0, 0)');
      rimGrad.addColorStop(1, isDarkLacquer ? 'rgba(255, 222, 138, 0.55)' : 'rgba(255, 252, 244, 0.85)');
      ctx.beginPath();
      ctx.arc(n.x, n.y, r + 2.2, 0, Math.PI * 2);
      ctx.fillStyle = rimGrad;
      ctx.fill();

      // 2. Concave basin interior gradient (darker upper-left wall -> warmer reflected lower-right floor)
      const pitGrad = ctx.createLinearGradient(n.x - r, n.y - r, n.x + r, n.y + r);
      pitGrad.addColorStop(0, isDarkLacquer ? '#260605' : isLightCeramic ? '#D8B9BF' : '#9B6D3F');
      pitGrad.addColorStop(0.45, pal.slotRecessTop);
      pitGrad.addColorStop(1, pal.slotRecessBottom);
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fillStyle = pitGrad;
      ctx.fill();

      // 3. Clipped inner wall cast shadow (creates unmistakable 3D sunken depth!)
      ctx.save();
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.clip();

      // Thick dark inner shadow ring offset toward bottom-right so it darkens the top-left inner wall
      ctx.beginPath();
      ctx.arc(n.x + 5, n.y + 6, r + 1.5, 0, Math.PI * 2);
      ctx.lineWidth = 11;
      ctx.strokeStyle = isLightCeramic
        ? 'rgba(148, 98, 110, 0.42)'
        : isDarkLacquer
          ? 'rgba(12, 2, 1, 0.72)'
          : 'rgba(54, 28, 10, 0.46)';
      ctx.stroke();

      // Inner bright floor bounce on bottom-right wall
      ctx.beginPath();
      ctx.arc(n.x - 4, n.y - 5, r + 1, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = isDarkLacquer ? 'rgba(255, 214, 128, 0.16)' : 'rgba(255, 250, 240, 0.34)';
      ctx.stroke();

      // Subtle concentric milled seat ring inside empty pit
      ctx.beginPath();
      ctx.arc(n.x, n.y, r - 6, 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = isDarkLacquer ? 'rgba(240, 196, 92, 0.22)' : 'rgba(92, 56, 26, 0.16)';
      ctx.stroke();
      ctx.restore();

      // 4. Precision rim hairline
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.lineWidth = isHub ? 3.2 : 1.8;
      ctx.strokeStyle = isHub ? pal.hubRing : pal.slotRim;
      ctx.stroke();

      // 5. Center ornament inside empty socket
      if (isHub) {
        ctx.save();
        ctx.translate(n.x, n.y);
        ctx.rotate(timeSec * 0.12);
        ctx.fillStyle = pal.hubStar;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const rad = i % 2 === 0 ? 22 : 9;
          const ang = (i * Math.PI) / 8;
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(n.x, n.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = pal.hubRing;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = pal.slotRim;
        ctx.globalAlpha = 0.55;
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
    ctx.globalAlpha = 0.42;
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

    const pulse = 1 + 0.08 * Math.sin(timeSec * 6);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(start.x, start.y, 45 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFB703';
    ctx.lineWidth = 5;
    ctx.stroke();

    const end = NODES[hintPath.finalTo];
    ctx.beginPath();
    ctx.arc(end.x, end.y, 20 * pulse, 0, Math.PI * 2);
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
    const pulse = 0.88 + 0.14 * Math.sin(timeSec * 5.2);

    for (const m of legalMoves) {
      const toCoord = NODES[m.to];
      const isJump = m.captured !== undefined;
      const isSnapped = drag !== null && drag.snapTargetNode === m.to;
      const socketR = m.to === CENTER_HUB_ID ? HUB_SOCKET_RADIUS_RPX : SOCKET_RADIUS_RPX;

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
      const ringColor = isJump ? pal.jumpPath : pal.validDot;

      // Glowing ring nestled right inside the target socket!
      ctx.beginPath();
      ctx.arc(toCoord.x, toCoord.y, socketR - 5, 0, Math.PI * 2);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = isSnapped ? 6 : 4;
      ctx.globalAlpha = isSnapped ? 0.95 : 0.72 * pulse;
      ctx.stroke();

      // Inner beacon dot
      const dotR = isJump ? 15 : 12;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.arc(toCoord.x, toCoord.y, dotR * pulse, 0, Math.PI * 2);
      ctx.fillStyle = ringColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(toCoord.x, toCoord.y, dotR * 0.4, 0, Math.PI * 2);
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

    if (dropInPieces && dropInPieces.length > 0) {
      for (const dp of dropInPieces) {
        const localT = (dp.elapsedSec - dp.delaySec) / Math.max(0.01, dp.durationSec);
        if (localT < 0) continue;
        const clamped = Math.min(1, localT);
        const eased =
          clamped < 0.78
            ? Math.pow(clamped / 0.78, 2)
            : 1 - Math.sin(((clamped - 0.78) / 0.22) * Math.PI) * 0.08;
        const coord = NODES[dp.nodeId];
        const dropOffsetY = (1 - eased) * -220;
        const bounceScale = clamped > 0.78 && clamped < 0.96 ? 1.06 : 1.0;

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
          socketRadius: dp.nodeId === CENTER_HUB_ID ? HUB_SOCKET_RADIUS_RPX : SOCKET_RADIUS_RPX,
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
        scale: isSelected ? 1.14 : 1.0,
        isCaptureWarn: isCaptureTarget,
        isComboLocked,
        isGoldenEgg,
        socketRadius: n.id === CENTER_HUB_ID ? HUB_SOCKET_RADIUS_RPX : SOCKET_RADIUS_RPX,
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
    const scale = 1 + Math.sin(t * Math.PI) * (flight.isFinishingBlow ? 0.36 : flight.isJump ? 0.24 : 0.12);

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

  /**
   * Render a 3D piece either:
   * - SEATED INSIDE its recessed wooden socket (tight AO seam + upper-left socket-wall occlusion shadow + visible outer beveled wooden rim), OR
   * - LIFTED OUT of the socket when selected/dragging/jumping (floating soft shadow + golden/team selection halo).
   */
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
      socketRadius?: number;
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
      socketRadius = SOCKET_RADIUS_RPX,
    } = opts;
    const size = TOKEN_DIAMETER_RPX * scale;
    // Seated piece sinks subtly (+1.5px) into the carved basin; elevated piece lifts cleanly out (-13px)!
    const liftY = elevated ? -13 : 1.5;
    const drawY = y + liftY;
    const assetKey = player === 2 ? theme.topAssetKey : theme.bottomAssetKey;
    const ringColor = player === 2 ? theme.topRingColor : theme.bottomRingColor;

    ctx.save();

    // Golden Piece Easter Egg glowing aura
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
      // Lifted out of socket: soft offset drop shadow onto the board surface
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x + 4, y + 14, size * 0.43, size * 0.28, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(28, 14, 6, 0.32)';
      ctx.fill();
      ctx.restore();

      // Selection / Combo halo
      const pulse = 1 + 0.07 * Math.sin(timeSec * 6.5);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.54 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = isComboLocked ? '#FFB703' : ringColor;
      ctx.lineWidth = 5;
      ctx.globalAlpha = 0.88;
      ctx.stroke();
      ctx.restore();
    } else {
      // SEATED IN SOCKET: tight dark contact ambient occlusion snug inside the pit floor
      ctx.save();
      const ao = ctx.createRadialGradient(x + 1, y + 2, size * 0.34, x + 1, y + 2, size * 0.54);
      ao.addColorStop(0, 'rgba(24, 10, 2, 0.55)');
      ao.addColorStop(0.75, 'rgba(24, 10, 2, 0.38)');
      ao.addColorStop(1, 'rgba(24, 10, 2, 0)');
      ctx.fillStyle = ao;
      ctx.beginPath();
      ctx.arc(x + 1, y + 2, size * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw 3D sculpted piece sprite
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

    // SEATED OCCLUSION OVERLAY: socket upper-left wall casts a subtle crescent shadow onto the piece,
    // and socket lower-right wood lip catches warm rim light — locking the piece physically INTO the board!
    if (!elevated) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, socketRadius, 0, Math.PI * 2);
      ctx.clip();

      // Soft crescent shadow cast from top-left wooden cavity lip onto the seated piece edge
      ctx.beginPath();
      ctx.arc(x + 6, y + 7, socketRadius - 1, 0, Math.PI * 2);
      ctx.lineWidth = 10;
      ctx.strokeStyle =
        theme.id === 'dessert' ? 'rgba(130, 82, 96, 0.24)' : 'rgba(28, 12, 4, 0.30)';
      ctx.stroke();
      ctx.restore();

      // Subtle bottom-right specular rim on the socket edge outside the piece
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, socketRadius + 0.8, 0.15 * Math.PI, 0.78 * Math.PI);
      ctx.strokeStyle =
        theme.id === 'guochao' ? 'rgba(255, 224, 138, 0.45)' : 'rgba(255, 252, 245, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Golden rim & treasure tag for Golden Piece Easter Egg
    if (isGoldenEgg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, drawY, size * 0.49, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFD000';
      ctx.lineWidth = 4.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x - size * 0.34, drawY - size * 0.34, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      ctx.strokeStyle = '#FFF8D6';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 14px "PingFang SC", sans-serif';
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
