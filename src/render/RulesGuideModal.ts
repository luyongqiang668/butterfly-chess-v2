import { SkinTheme } from '../config/themes';
import {
  drawCard,
  drawPill,
  drawTactileButton,
  HitRegion,
  pointInRect,
} from './UIPrimitives';

interface RuleItem {
  num: string;
  title: string;
  lines: string[];
}

const RULE_ITEMS: readonly RuleItem[] = [
  {
    num: '01',
    title: '完整开局',
    lines: ['19 点蝴蝶形棋盘，上下双方各 9 枚棋子，', '正中 1 个空位，下方我方执子先手。'],
  },
  {
    num: '02',
    title: '沿线走子',
    lines: ['点击或拖动己方棋子，沿棋盘凹槽直线', '移动 1 步到相邻空位。'],
  },
  {
    num: '03',
    title: '跳吃与连跳',
    lines: ['直线跳过紧邻敌子并落入后方空位即可吃子；', '若落点仍可跳吃，可一口气连续吃掉多子！'],
  },
  {
    num: '04',
    title: '冲关与胜负',
    lines: ['冲关模式按每关目标（吃子 / 限时 / 歼灭）', '达成即过关；吃光敌子或困毙对手也直接获胜！'],
  },
];

/**
 * Concise pure-text Rules Guide Modal (规则文案指导).
 * Replaces multi-stage forced tutorial levels with an instant, readable guide.
 */
export function renderRulesGuideModal(
  c: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  theme: SkinTheme,
  onClose: () => void
): HitRegion[] {
  const hits: HitRegion[] = [];
  const pal = theme.palette;

  c.save();
  c.fillStyle = 'rgba(20, 13, 8, 0.72)';
  c.fillRect(0, 0, viewW, viewH);

  const cw = 650;
  const ch = 820;
  const cx = (viewW - cw) / 2;
  const cy = Math.max(60, (viewH - ch) / 2);

  drawCard(c, cx, cy, cw, ch, 34, '#FFFBF4', 'rgba(217, 155, 38, 0.36)', true);

  // Header pill
  drawPill(c, viewW / 2 - 146, cy - 28, 292, 58, '蝴蝶棋 · 玩法规则', pal.accent, '#FFFFFF', 28);

  c.textAlign = 'center';
  c.fillStyle = pal.textSecondary;
  c.font = '600 21px "PingFang SC", sans-serif';
  c.fillText('10 秒看懂核心规则，马上开启完整版冲关！', viewW / 2, cy + 62);

  // 4 Rule cards
  let curY = cy + 92;
  const itemH = 132;
  const gap = 14;

  for (const item of RULE_ITEMS) {
    drawCard(c, cx + 32, curY, cw - 64, itemH, 22, 'rgba(130, 95, 62, 0.08)', 'rgba(130, 95, 62, 0.14)', false);

    // Number badge
    drawPill(c, cx + 48, curY + 18, 66, 36, item.num, pal.accent, '#FFFFFF', 20);

    c.textAlign = 'left';
    c.fillStyle = pal.textPrimary;
    c.font = '900 25px "PingFang SC", sans-serif';
    c.fillText(item.title, cx + 128, curY + 44);

    c.fillStyle = pal.textSecondary;
    c.font = '600 21px "PingFang SC", sans-serif';
    item.lines.forEach((line, idx) => {
      c.fillText(line, cx + 48, curY + 82 + idx * 30);
    });

    curY += itemH + gap;
  }

  // Primary dismiss button
  const btnRect = drawTactileButton(c, cx + 56, cy + ch - 102, cw - 112, 74, '我知道了，开始下棋', {
    bgTop: '#3DB87A',
    bgBottom: '#26945C',
    lipColor: '#196C42',
    textColor: '#FFFFFF',
    fontSize: 27,
    radius: 24,
  });

  // Backdrop click also dismisses safely
  hits.push({
    id: 'rules_backdrop',
    rect: { x: 0, y: 0, w: viewW, h: viewH },
    onTap: onClose,
  });
  // Card absorbs clicks inside card except the CTA button
  hits.push({
    id: 'rules_card_guard',
    rect: { x: cx, y: cy, w: cw, h: ch },
    onTap: () => {},
  });
  hits.push({
    id: 'rules_confirm',
    rect: btnRect,
    onTap: onClose,
  });

  c.restore();
  return hits;
}

export function handleRulesGuideTap(x: number, y: number, hits: HitRegion[]): boolean {
  for (let i = hits.length - 1; i >= 0; i--) {
    if (pointInRect(x, y, hits[i].rect)) {
      hits[i].onTap();
      return true;
    }
  }
  return false;
}
