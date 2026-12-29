import Phaser from 'phaser';
import { ART } from '@/config/art.config';

/**
 * 高性能程序化战斗特效池（art.md §7 / MILESTONE 07 帧率优化）。
 * 所有刀光、剑气、火花、冲击环统一绘制在两个常驻 Graphics 上，
 * 不在战斗中反复 new/destroy GameObject 或 ParticleEmitter。
 */

const ADD = Phaser.BlendModes.ADD;
const TAU = Math.PI * 2;

type EffectKind = 'slash' | 'wave' | 'shard' | 'ring' | 'flash' | 'streak';

interface Effect {
  kind: EffectKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  angle: number;
  spin: number;
  color: number;
  accent: number;
  facing: 1 | -1;
  heavy: boolean;
}

function rgbaPts(
  g: Phaser.GameObjects.Graphics,
  color: number,
  alpha: number,
  pts: number[],
): void {
  if (pts.length < 6 || alpha <= 0) return;
  const vecs: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < pts.length; i += 2) vecs.push(new Phaser.Math.Vector2(pts[i], pts[i + 1]));
  g.fillStyle(color, alpha);
  g.fillPoints(vecs, true);
}

/** 绘制月牙弧（带两端收尖的厚度分布） */
function crescent(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  thickness: number,
  start: number,
  end: number,
  facing: number,
  color: number,
  alpha: number,
  segments = 18,
): void {
  const pts: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = start + (end - start) * t;
    const half = (thickness * Math.pow(Math.sin(Math.PI * t), 0.75)) / 2;
    const r = radius + half;
    pts.push(x + Math.cos(a) * r * facing, y + Math.sin(a) * r);
  }
  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const a = start + (end - start) * t;
    const half = (thickness * Math.pow(Math.sin(Math.PI * t), 0.75)) / 2;
    const r = radius - half;
    pts.push(x + Math.cos(a) * r * facing, y + Math.sin(a) * r);
  }
  rgbaPts(g, color, alpha, pts);
}

export class BattleEffects {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly glowGfx: Phaser.GameObjects.Graphics;
  private readonly items: Effect[] = [];
  private readonly maxItems = 220;

  constructor(scene: Phaser.Scene, depth = 20) {
    this.gfx = scene.add.graphics().setDepth(depth).setBlendMode(ADD);
    this.glowGfx = scene.add.graphics().setDepth(depth - 1).setBlendMode(ADD);
  }

  private push(item: Effect): void {
    if (this.items.length >= this.maxItems) this.items.shift();
    this.items.push(item);
  }

  /** 挥剑刀光：VOLT 青色、TITAN 紫色；轻攻击三段角度不同，终结段更宽 */
  slash(x: number, y: number, facing: 1 | -1, color: number, accent: number, heavy: boolean, stage = 1): void {
    this.push({
      kind: 'slash',
      x,
      y,
      vx: 0,
      vy: 0,
      age: 0,
      life: heavy ? 0.24 : 0.16,
      size: heavy ? 112 : stage === 3 ? 96 : 80,
      angle: stage === 2 ? 0.35 : stage === 3 ? -0.2 : 0,
      spin: 0,
      color,
      accent,
      facing,
      heavy,
    });
  }

  /** 剑气波：重攻击激活时向前飞行（纯视觉表现，不参与判定） */
  wave(x: number, y: number, facing: 1 | -1, color: number, accent: number, heavy: boolean): void {
    this.push({
      kind: 'wave',
      x,
      y,
      vx: facing * (heavy ? 560 : 660),
      vy: 0,
      age: 0,
      life: heavy ? 0.42 : 0.28,
      size: heavy ? 1 : 0.68,
      angle: 0,
      spin: 0,
      color,
      accent,
      facing,
      heavy,
    });
  }

  /** 角色受击：几何碎片、闪光与冲击环。 */
  impact(x: number, y: number, heavy: boolean): void {
    const color = heavy ? ART.rewardGold : ART.energyWhite;
    const accent = ART.voltCyan;

    this.push({
      kind: 'flash', x, y, vx: 0, vy: 0, age: 0, life: heavy ? 0.14 : 0.09,
      size: heavy ? 52 : 34, angle: 0, spin: 0, color: ART.energyWhite, accent: color, facing: 1, heavy,
    });
    this.push({
      kind: 'ring', x, y, vx: 0, vy: 0, age: 0, life: heavy ? 0.32 : 0.22,
      size: heavy ? 92 : 64, angle: 0, spin: 0, color, accent, facing: 1, heavy,
    });

    const count = heavy ? 18 : 12;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (i % 3) * 0.21;
      const speed = (heavy ? 340 : 240) * (0.6 + ((i * 37) % 60) / 100);
      this.push({
        kind: 'shard',
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        age: 0,
        life: heavy ? 0.42 : 0.3,
        size: heavy ? 5.5 : 4,
        angle: a,
        spin: 9,
        color: i % 2 === 0 ? color : accent,
        accent: ART.energyWhite,
        facing: 1,
        heavy,
      });
    }
  }

  /** 格挡：盾面接触点的短闪光和少量向外飞散的火花。 */
  shieldImpact({ x, y, facing, color }: { x: number; y: number; facing: 1 | -1; color: number }): void {
    const accent = ART.energyWhite;
    this.push({
      kind: 'flash', x, y, vx: 0, vy: 0, age: 0, life: 0.065,
      size: 12, angle: 0, spin: 0, color: accent, accent: color, facing, heavy: false,
    });
    for (let index = 0; index < 5; index++) {
      const angle = -1.0 + index * 0.42;
      const speed = 105 + (index % 3) * 32;
      this.push({
        kind: 'shard', x, y, vx: Math.cos(angle) * speed * facing, vy: Math.sin(angle) * speed - 28,
        age: 0, life: 0.16 + (index % 2) * 0.06, size: 2.5, angle, spin: 7,
        color: index % 2 ? accent : color, accent, facing, heavy: false,
      });
    }
  }

  /** 闪避残影速度线 */
  afterimage(x: number, y: number, facing: 1 | -1, color: number): void {
    this.push({
      kind: 'streak', x, y, vx: 0, vy: 0, age: 0, life: 0.2,
      size: 60, angle: 0, spin: 0, color, accent: ART.energyWhite, facing, heavy: false,
    });
  }

  /** KO / 大招地面能量环 */
  burst(x: number, y: number, color: number, size = 150): void {
    this.push({
      kind: 'ring', x, y, vx: 0, vy: 0, age: 0, life: 0.55,
      size, angle: 0, spin: 0, color, accent: ART.energyWhite, facing: 1, heavy: true,
    });
  }

  update(dt: number): void {
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const e = items[i];
      e.age += dt;
      if (e.age >= e.life) {
        items[i] = items[items.length - 1];
        items.pop();
        continue;
      }
      if (e.kind === 'shard') {
        e.vy += 900 * dt;
        e.vx *= 1 - Math.min(1, 3.5 * dt);
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.angle += e.spin * dt;
    }
    this.draw();
  }

  private draw(): void {
    const g = this.gfx;
    const glow = this.glowGfx;
    g.clear();
    glow.clear();

    for (const e of this.items) {
      const t = e.age / e.life;
      const alpha = 1 - t;
      switch (e.kind) {
        case 'slash': {
          const sweep = e.heavy ? 1.2 : 1.0;
          const start = -1.45 * sweep + e.angle;
          const end = (e.heavy ? 1.05 : 0.85) * sweep + e.angle;
          const r = e.size * (1 + t * 0.12);
          glow.fillStyle(e.color, 0.14 * alpha);
          glow.fillCircle(e.x + e.facing * r * 0.45, e.y, r * 0.72);
          crescent(g, e.x, e.y, r + 2, (e.heavy ? 38 : 24) * (1 - t * 0.5), start, end, e.facing, e.color, 0.9 * alpha);
          crescent(g, e.x, e.y, r + 3, (e.heavy ? 13 : 8) * (1 - t * 0.4), start + 0.06, end - 0.06, e.facing, ART.energyWhite, 0.95 * alpha);
          // 方向性速度线
          for (let i = 0; i < 3; i++) {
            const a = start + (end - start) * (0.3 + i * 0.28);
            const r0 = r * 0.8;
            const r1 = r + 26 * alpha;
            g.lineStyle(2, e.accent, 0.7 * alpha);
            g.lineBetween(e.x + Math.cos(a) * r0 * e.facing, e.y + Math.sin(a) * r0, e.x + Math.cos(a) * r1 * e.facing, e.y + Math.sin(a) * r1);
          }
          break;
        }
        case 'wave': {
          const s = e.size * (1 + t * 0.25);
          const rad = 54 * s;
          crescent(g, e.x, e.y, rad + 2, 30 * s, -1.0, 1.0, e.facing, e.color, 0.8 * alpha);
          crescent(g, e.x, e.y, rad + 4, 10 * s, -0.95, 0.95, e.facing, ART.energyWhite, 0.95 * alpha);
          for (let i = -1; i <= 1; i++) {
            const yy = e.y + i * 16 * s;
            g.lineStyle(2, e.color, 0.5 * alpha);
            g.lineBetween(e.x - e.facing * 14, yy, e.x - e.facing * (52 + Math.abs(i) * 12), yy);
          }
          break;
        }
        case 'shard': {
          const s = e.size * alpha;
          if (s < 0.4) break;
          const c = Math.cos(e.angle) * s * 2.2;
          const sn = Math.sin(e.angle) * s * 2.2;
          rgbaPts(g, e.color, 0.95 * alpha, [
            e.x + c, e.y + sn,
            e.x - sn * 0.4, e.y + c * 0.4,
            e.x - c, e.y - sn,
            e.x + sn * 0.4, e.y - c * 0.4,
          ]);
          break;
        }
        case 'ring': {
          const r = e.size * (0.15 + 0.85 * (1 - Math.pow(1 - t, 3)));
          g.lineStyle(e.heavy ? 4 : 3, e.color, 0.85 * alpha);
          g.strokeCircle(e.x, e.y, r);
          g.lineStyle(1.5, e.accent, 0.7 * alpha);
          g.strokeCircle(e.x, e.y, r * 0.84);
          break;
        }
        case 'flash': {
          const r = e.size * (1 - t * 0.4);
          glow.fillStyle(e.accent, 0.35 * alpha);
          glow.fillCircle(e.x, e.y, r * 1.5);
          rgbaPts(g, e.color, 0.95 * alpha, [e.x, e.y - r, e.x + r * 0.32, e.y, e.x, e.y + r, e.x - r * 0.32, e.y]);
          rgbaPts(g, e.color, 0.9 * alpha, [e.x - r, e.y, e.x, e.y - r * 0.32, e.x + r, e.y, e.x, e.y + r * 0.32]);
          break;
        }
        case 'streak': {
          for (let i = 0; i < 4; i++) {
            const yy = e.y - 36 + i * 22;
            const len = e.size * alpha * (i % 2 === 0 ? 1 : 0.65);
            g.lineStyle(3, e.color, 0.6 * alpha);
            g.lineBetween(e.x, yy, e.x - e.facing * len, yy);
          }
          break;
        }
      }
    }
  }

  clear(): void {
    this.items.length = 0;
    this.gfx.clear();
    this.glowGfx.clear();
  }

  destroy(): void {
    this.gfx.destroy();
    this.glowGfx.destroy();
  }
}
