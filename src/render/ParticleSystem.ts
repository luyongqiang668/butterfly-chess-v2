interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'star' | 'petal';
  rotation: number;
  vRot: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  strokeColor: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface FlyingCoin {
  fromX: number;
  fromY: number;
  ctrlX: number;
  ctrlY: number;
  toX: number;
  toY: number;
  life: number;
  maxLife: number;
  label?: string;
}

export class ParticleSystem {
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private texts: FloatingText[] = [];
  private coins: FlyingCoin[] = [];

  spawnCaptureBurst(
    x: number,
    y: number,
    colors: string[],
    comboCount: number,
    shape: 'circle' | 'star' | 'petal' = 'circle',
    enhancedVfx = false
  ): void {
    const count = Math.min(18 + comboCount * 8 + (enhancedVfx ? 14 : 0), 56);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 110 + Math.random() * (220 + comboCount * 35 + (enhancedVfx ? 80 : 0));
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        radius: 5 + Math.random() * (enhancedVfx ? 10 : 8),
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.38,
        shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }

    this.shockwaves.push({
      x,
      y,
      radius: 14,
      maxRadius: 68 + comboCount * 16 + (enhancedVfx ? 24 : 0),
      color: colors[0] ?? '#FF7043',
      life: 0,
      maxLife: 0.36,
    });

    if (comboCount >= 2) {
      const titles: Record<number, string> = {
        2: '双连跳 ×2!',
        3: '三连暴击 ×3!',
        4: '四连绝杀 ×4!',
        5: '神级五连 ×5!',
        6: '棋圣六连 ×6!',
      };
      const label = titles[comboCount] ?? `超神连跳 ×${comboCount}!`;
      this.texts.push({
        x,
        y: y - 34,
        text: label,
        color: comboCount >= 3 ? '#FFE066' : '#FFFFFF',
        strokeColor: comboCount >= 3 ? '#B83227' : '#D95D39',
        life: 0,
        maxLife: 1.05,
        scale: comboCount >= 3 ? 1.18 : 1.0,
      });
    }
  }

  /**
   * PRD 2.1 Finishing Blow full-screen theme explosion.
   */
  spawnFullScreenCelebration(
    cx: number,
    cy: number,
    colors: string[],
    shape: 'circle' | 'star' | 'petal' = 'star'
  ): void {
    for (let i = 0; i < 64; i++) {
      const angle = (Math.PI * 2 * i) / 64 + (Math.random() - 0.5) * 0.3;
      const speed = 180 + Math.random() * 440;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        radius: 6 + Math.random() * 10,
        color: colors[i % colors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.7 + Math.random() * 0.55,
        shape: i % 3 === 0 ? 'star' : shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
      });
    }
    this.shockwaves.push({
      x: cx,
      y: cy,
      radius: 20,
      maxRadius: 290,
      color: '#FFD166',
      life: 0,
      maxLife: 0.5,
    });
  }

  /**
   * PRD 2.1 Bonus Sweep: surviving piece explodes into gold coin flying to top coin bar.
   */
  spawnCoinFly(fromX: number, fromY: number, toX: number, toY: number, label = '+15'): void {
    const ctrlX = (fromX + toX) / 2 + (fromX < toX ? -90 : 90);
    const ctrlY = Math.min(fromY, toY) - 80;
    this.coins.push({
      fromX,
      fromY,
      ctrlX,
      ctrlY,
      toX,
      toY,
      life: 0,
      maxLife: 0.46,
      label,
    });
    // Mini gold burst at origin
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10;
      this.particles.push({
        x: fromX,
        y: fromY,
        vx: Math.cos(a) * (90 + Math.random() * 80),
        vy: Math.sin(a) * (90 + Math.random() * 80) - 30,
        radius: 4 + Math.random() * 4,
        color: i % 2 === 0 ? '#FFD166' : '#FFF3B0',
        alpha: 1,
        life: 0,
        maxLife: 0.35,
        shape: 'star',
        rotation: 0,
        vRot: 8,
      });
    }
    this.texts.push({
      x: fromX,
      y: fromY - 22,
      text: label,
      color: '#FFE066',
      strokeColor: '#8A4F00',
      life: 0,
      maxLife: 0.65,
      scale: 0.78,
    });
  }

  spawnFloatingNotice(x: number, y: number, text: string, color = '#FFF8E7', strokeColor = '#5C3419'): void {
    this.texts.push({
      x,
      y,
      text,
      color,
      strokeColor,
      life: 0,
      maxLife: 0.95,
      scale: 0.92,
    });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.vx *= 0.96;
      p.rotation += p.vRot * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = s.life / s.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      s.radius = 14 + (s.maxRadius - 14) * eased;
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.coins.splice(i, 1);
      }
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        this.texts.splice(i, 1);
        continue;
      }
      ft.y -= 48 * dt;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shockwaves) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.78;
      ctx.lineWidth = 6 * alpha + 1;
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'petal') {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 1.4, p.radius * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? p.radius * 1.2 : p.radius * 0.5;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Flying Bonus Sweep Gold Coins
    for (const coin of this.coins) {
      const t = Math.min(1, coin.life / coin.maxLife);
      const u = 1 - t;
      const x = u * u * coin.fromX + 2 * u * t * coin.ctrlX + t * t * coin.toX;
      const y = u * u * coin.fromY + 2 * u * t * coin.ctrlY + t * t * coin.toY;
      const sc = 1 + Math.sin(t * Math.PI) * 0.35;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sc, sc);
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#F7B731';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FFF5C2';
      ctx.stroke();
      ctx.fillStyle = '#8C4E00';
      ctx.font = '900 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('¥', 0, 1);
      ctx.restore();
    }

    for (const ft of this.texts) {
      const t = ft.life / ft.maxLife;
      const pop = t < 0.16 ? 0.6 + (t / 0.16) * 0.55 : t < 0.28 ? 1.15 - ((t - 0.16) / 0.12) * 0.15 : 1.0;
      const alpha = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(ft.x, ft.y);
      ctx.scale(pop * ft.scale, pop * ft.scale);
      ctx.font = '900 36px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ft.strokeColor;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
  }

  clear(): void {
    this.particles = [];
    this.shockwaves = [];
    this.texts = [];
    this.coins = [];
  }
}
