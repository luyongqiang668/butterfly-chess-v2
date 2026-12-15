export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HitRegion {
  id: string;
  rect: Rect;
  onTap: () => void;
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  bg: string,
  borderColor = 'rgba(130, 95, 62, 0.16)',
  shadow = true
): void {
  ctx.save();
  if (shadow) {
    ctx.shadowColor = 'rgba(65, 38, 18, 0.12)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
  }
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  if (borderColor) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

export interface ButtonStyle {
  bgTop: string;
  bgBottom: string;
  lipColor: string;
  textColor: string;
  fontSize?: number;
  radius?: number;
  subText?: string;
  disabled?: boolean;
}

export function drawTactileButton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  style: ButtonStyle
): Rect {
  const r = style.radius ?? Math.min(24, h / 2);
  const lip = 5;

  ctx.save();
  if (style.disabled) ctx.globalAlpha = 0.55;

  // 3D bottom lip
  roundRectPath(ctx, x, y + lip, w, h, r);
  ctx.fillStyle = style.lipColor;
  ctx.fill();

  // Main button body gradient
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, style.bgTop);
  grad.addColorStop(1, style.bgBottom);
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle top glossy highlight
  roundRectPath(ctx, x + 4, y + 3, w - 8, h * 0.42, Math.max(6, r - 4));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fill();

  // Label
  ctx.fillStyle = style.textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fs = style.fontSize ?? 28;
  if (style.subText) {
    ctx.font = `700 ${fs}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    ctx.fillText(label, x + w / 2, y + h * 0.39);
    ctx.font = `500 ${Math.round(fs * 0.64)}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    ctx.globalAlpha = style.disabled ? 0.45 : 0.88;
    ctx.fillText(style.subText, x + w / 2, y + h * 0.72);
  } else {
    ctx.font = `700 ${fs}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  }
  ctx.restore();

  return { x, y, w, h: h + lip };
}

export function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  bg: string,
  textColor: string,
  fontSize = 20
): void {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.font = `700 ${fontSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

export function drawProgressBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  trackColor: string,
  fillTop: string,
  fillBottom: string
): void {
  const clamped = Math.max(0, Math.min(1, progress));
  ctx.save();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = trackColor;
  ctx.fill();

  if (clamped > 0.01) {
    const fw = Math.max(h, w * clamped);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, fillTop);
    grad.addColorStop(1, fillBottom);
    roundRectPath(ctx, x, y, fw, h, h / 2);
    ctx.fillStyle = grad;
    ctx.fill();
  }
  ctx.restore();
}

export function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  fill: string,
  stroke?: string
): void {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}
