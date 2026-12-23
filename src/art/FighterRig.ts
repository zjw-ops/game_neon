import Phaser from 'phaser';
import { FIGHTER_STATS, type FighterKind } from '@shared/balance';
import type { AttackSnapshot, CombatState } from '@shared/protocol';
import { ART } from '@/config/art.config';

type Point = [number, number];
type Plate = Point[];

export interface RigFrame {
  fighter: FighterKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  state: CombatState;
  stateTime: number;
  attack: AttackSnapshot | null;
  attackSpeed: number;
  /** 本地演示可覆盖当前攻击阶段时长，单位为秒。 */
  attackPhaseDuration?: number;
  invulnerable: boolean;
  alpha?: number;
  scale?: number;
}

const SHELL = {
  VOLT: { scale: 1, thigh: 25, shin: 24, arm: 20, fore: 19, hip: -46, shoulders: 20, blade: 85,
    ink: 0x111b29, dark: 0x2c435b, mid: 0x627f99, face: 0xc4d7e5, rim: 0xe9faff, signal: ART.voltCyan, energy: ART.voltBlue },
  TITAN: { scale: 1.06, thigh: 28, shin: 25, arm: 24, fore: 22, hip: -49, shoulders: 30, blade: 109,
    ink: 0x181626, dark: 0x413954, mid: 0x716986, face: 0xada8c0, rim: 0xeae2fa, signal: 0xc0a1ff, energy: ART.titanPurple },
};

type Shell = Record<keyof typeof SHELL.VOLT, number>;
type Node = Phaser.GameObjects.Container;
interface Leg { upper: Node; lower: Node; boot: Node }
interface Arm { upper: Node; lower: Node; hand: Node }
interface Pose {
  x: number; y: number; lean: number; head: number;
  fx: number; fy: number; bx: number; by: number; toe: number;
  upper: number; lower: number; sword: number; rear: number; rearLower: number;
}
interface BladeSample { base: Point; tip: Point; time: number }

const clamp = Phaser.Math.Clamp;
const lerp = Phaser.Math.Linear;
const smooth = (t: number) => t * t * (3 - 2 * t);
const out = (t: number) => 1 - (1 - t) ** 3;
const progress = (time: number, duration: number) => clamp(time / duration, 0, 1);
const TAU = Math.PI * 2;

function fill(g: Phaser.GameObjects.Graphics, color: number, points: Plate): void {
  g.fillStyle(color);
  g.beginPath();
  g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  g.closePath();
  g.fillPath();
}

function panel(g: Phaser.GameObjects.Graphics, c: Shell, outline: Plate, facet: Plate, shadow: Plate): void {
  fill(g, c.dark, outline);
  fill(g, c.face, facet);
  fill(g, c.mid, shadow);
  g.lineStyle(1.2, c.ink);
  g.beginPath();
  g.moveTo(...outline[0]);
  for (let i = 1; i < outline.length; i++) g.lineTo(...outline[i]);
  g.closePath();
  g.strokePath();
}

function line(g: Phaser.GameObjects.Graphics, color: number, width: number, a: Point, b: Point): void {
  g.lineStyle(width, color);
  g.lineBetween(...a, ...b);
}

function joint(g: Phaser.GameObjects.Graphics, c: Shell, radius: number): void {
  g.fillStyle(c.ink);
  g.fillCircle(0, 0, radius);
  g.fillStyle(c.mid);
  g.fillCircle(0, 0, radius * 0.64);
  g.fillStyle(c.dark);
  g.fillCircle(0, 0, radius * 0.36);
}

function mix(a: Pose, b: Pose, k: number): Pose {
  const p = { ...a };
  for (const key of Object.keys(p) as (keyof Pose)[]) p[key] = lerp(a[key], b[key], k);
  return p;
}

function rotate(x: number, y: number, angle: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c - y * s, x * s + y * c];
}

/** 脚底锚点与战斗状态由场景提供；装甲和动画不参与物理计算。 */
export default class FighterRig {
  readonly root: Node;
  private body!: Node;
  private torso!: Node;
  private helmet!: Node;
  private frontLeg!: Leg;
  private rearLeg!: Leg;
  private frontArm!: Arm;
  private rearArm!: Arm;
  private weapon!: Node;
  private bladeGlow!: Phaser.GameObjects.Graphics;
  private shadow!: Phaser.GameObjects.Graphics;
  private readonly trail: Phaser.GameObjects.Graphics;
  private readonly guard: Phaser.GameObjects.Graphics;
  private stride = 0;
  private gait = 0;
  private landing = 0;
  private defeatedAt: number | null = null;
  private previousGrounded?: boolean;
  private facing: 1 | -1 = 1;
  private anchor: Point = [0, 0];
  private samples: BladeSample[] = [];

  constructor(private readonly scene: Phaser.Scene, private fighter: FighterKind, x: number, y: number, depth = 10) {
    this.root = scene.add.container(x, y).setDepth(depth);
    this.trail = scene.add.graphics().setDepth(depth - 1).setBlendMode(Phaser.BlendModes.ADD);
    this.guard = scene.add.graphics().setDepth(depth + 2).setBlendMode(Phaser.BlendModes.ADD);
    this.build();
  }

  get currentFighter(): FighterKind { return this.fighter; }
  private get heavy(): boolean { return this.fighter === 'TITAN'; }
  private get shell(): Shell { return SHELL[this.fighter]; }

  setFighter(fighter: FighterKind): void {
    if (fighter === this.fighter) return;
    this.fighter = fighter;
    this.samples.length = 0;
    this.build();
  }

  setDepth(depth: number): void {
    this.root.setDepth(depth);
    this.trail.setDepth(depth - 1);
    this.guard.setDepth(depth + 2);
  }

  destroy(): void {
    this.trail.destroy();
    this.guard.destroy();
    this.root.destroy(true);
  }

  private part(parent: Node, draw: (g: Phaser.GameObjects.Graphics) => void): Node {
    const node = this.scene.add.container();
    const graphic = this.scene.add.graphics();
    draw(graphic);
    node.add(graphic);
    parent.add(node);
    return node;
  }

  private build(): void {
    this.root.removeAll(true);
    this.shadow = this.scene.add.graphics();
    this.shadow.fillStyle(0x03050b, 0.28).fillEllipse(0, 1, this.heavy ? 71 : 59, 13);
    this.shadow.fillStyle(0x03050b, 0.43).fillEllipse(0, 0, this.heavy ? 55 : 44, 7);
    this.body = this.scene.add.container();
    this.root.add([this.shadow, this.body]);
    this.rearLeg = this.buildLeg(true);
    this.rearArm = this.buildArm(true);
    this.frontLeg = this.buildLeg(false);
    this.torso = this.part(this.body, (g) => this.drawTorso(g));
    this.helmet = this.part(this.torso, (g) => this.drawHelmet(g)).setPosition(this.heavy ? 4 : 3, this.heavy ? -40 : -37);
    this.frontArm = this.buildArm(false);
    this.weapon = this.part(this.frontArm.hand, (g) => this.drawWeapon(g));
    this.frontArm.hand.sendToBack(this.weapon);
    this.bladeGlow = this.scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.bladeGlow.fillStyle(this.shell.energy, 0.13).fillEllipse(this.shell.blade * 0.53, 0, this.shell.blade, this.heavy ? 25 : 15);
    this.weapon.addAt(this.bladeGlow, 0);
    this.place(this.stand(0));
  }

  private drawTorso(g: Phaser.GameObjects.Graphics): void {
    const c = this.shell;
    if (this.heavy) {
      fill(g, c.ink, [[-20,-37],[-28,-34],[-28,-12],[-17,-10],[-15,5],[12,5],[15,-11],[23,-22],[21,-34],[12,-43],[-11,-43]]);
      panel(g,c,[[-24,-34],[-13,-39],[-13,-16],[-24,-14]], [[-24,-34],[-13,-39],[-13,-32],[-24,-27]], [[-24,-27],[-13,-32],[-13,-17],[-20,-19]]);
      panel(g,c,[[-17,-34],[-10,-42],[11,-42],[21,-34],[23,-25],[14,-15],[-10,-14],[-18,-22]], [[-17,-34],[-10,-42],[11,-42],[21,-34],[16,-29],[-7,-29]], [[-7,-29],[16,-29],[21,-34],[23,-25],[14,-15],[7,-18]]);
      fill(g,c.ink,[[-8,-28],[8,-30],[17,-26],[10,-20],[-3,-20]]);
      line(g,c.signal,2.2,[-3,-25],[11,-26]);
      line(g,c.rim,1,[-11,-39],[9,-40]);
      panel(g,c,[[-17,-10],[17,-10],[18,3],[9,9],[-12,8],[-18,3]], [[-17,-10],[17,-10],[11,-5],[-13,-5]], [[-13,-5],[11,-5],[9,7],[-12,7]]);
    } else {
      fill(g,c.ink,[[-14,-34],[-5,-39],[9,-38],[16,-30],[16,-20],[9,-10],[9,3],[-10,5],[-14,-11],[-19,-18],[-22,-30]]);
      panel(g,c,[[-21,-29],[-12,-35],[-11,-16],[-18,-13]], [[-21,-29],[-12,-35],[-13,-29],[-19,-23]], [[-19,-23],[-13,-29],[-11,-16],[-18,-13]]);
      panel(g,c,[[-13,-30],[-5,-38],[9,-37],[16,-28],[13,-19],[5,-14],[-8,-17]], [[-13,-30],[-5,-38],[9,-37],[15,-29],[3,-25],[-7,-25]], [[-7,-25],[3,-25],[15,-29],[13,-19],[5,-14],[-4,-18]]);
      line(g,c.signal,2,[-8,-21],[3,-19]);
      line(g,c.signal,2,[3,-19],[11,-23]);
      line(g,c.rim,1,[-5,-35],[8,-35]);
      panel(g,c,[[-11,-7],[10,-8],[12,0],[5,6],[-9,5],[-13,1]], [[-11,-7],[10,-8],[7,-4],[-9,-2]], [[-9,-2],[7,-4],[5,4],[-8,4]]);
    }
    line(g,c.mid,1.4,[-7,-12],[7,-12]);
  }

  private drawHelmet(g: Phaser.GameObjects.Graphics): void {
    const c = this.shell;
    if (this.heavy) {
      panel(g,c,[[-16,-2],[-18,-15],[-13,-22],[-4,-25],[10,-24],[17,-18],[18,-8],[13,-1],[1,2]], [[-18,-15],[-13,-22],[-4,-25],[10,-24],[17,-18],[11,-16],[-8,-17]], [[-8,-17],[11,-16],[18,-8],[13,-1],[1,2],[-8,-3]]);
      fill(g,c.ink,[[-5,-16],[16,-16],[18,-9],[9,-6],[-2,-8]]);
      fill(g,c.signal,[[-3,-14],[16,-14],[15,-11],[9,-9],[-1,-10]]);
      line(g,c.rim,1,[2,-13],[14,-13]);
      fill(g,c.dark,[[-16,-19],[-20,-29],[-11,-25],[-8,-20]]);
      line(g,c.face,1.5,[-19,-27],[-12,-23]);
      line(g,c.dark,2,[6,-5],[12,-5]);
    } else {
      panel(g,c,[[-13,-5],[-16,-16],[-12,-22],[-17,-27],[-5,-26],[6,-24],[13,-20],[17,-14],[12,-8],[8,-2],[-1,1]], [[-15,-25],[-5,-26],[6,-24],[13,-20],[15,-16],[1,-17],[-9,-16]], [[-9,-16],[1,-17],[16,-15],[12,-8],[8,-2],[-1,1],[-7,-5]]);
      fill(g,c.ink,[[-8,-15],[1,-17],[17,-16],[14,-10],[2,-9],[-5,-11]]);
      fill(g,c.signal,[[-5,-14],[2,-15],[16,-15],[13,-12],[2,-11],[-3,-12]]);
      line(g,c.rim,1,[3,-14],[14,-14]);
      line(g,c.rim,1,[-7,-24],[5,-22]);
    }
  }

  private buildLeg(rear: boolean): Leg {
    const c = this.shell;
    const t = c.thigh;
    const s = c.shin;
    const w = this.heavy ? 10 : 7;
    const toe = this.heavy ? 19 : 16;
    const upper = this.part(this.body, (g) => {
      joint(g,c,w - 1);
      panel(g,c,[[-w,0],[w-2,-2],[w+1,5],[w-2,t-5],[1,t],[-w+2,t-5]], [[-w,0],[w-2,-2],[w+1,5],[0,t-7],[-w+2,t-5]], [[w+1,5],[w-2,t-5],[1,t],[-w+2,t-5],[0,t-7]]);
      if (!rear) line(g,c.rim,1,[-w+2,2],[w-3,0]);
    });
    const lower = this.part(upper, (g) => {
      joint(g,c,w - 1);
      panel(g,c,[[-w+1,0],[2,-3],[w+2,3],[w,s-7],[3,s+1],[-w+2,s-2]], [[-w+1,0],[2,-3],[w+2,3],[2,s-8],[-w+2,s-3]], [[w+2,3],[w,s-7],[3,s+1],[-w+2,s-2],[2,s-8]]);
      if (!rear) line(g,c.signal,this.heavy ? 2.4 : 1.7,[2,4],[1,s-10]);
    }).setPosition(0,t);
    const boot = this.part(lower, (g) => {
      fill(g,c.ink,[[-w,-1],[4,-4],[10,0],[toe,1],[toe+1,6],[-w,6]]);
      fill(g,c.mid,[[-w+1,0],[4,-3],[10,1],[toe,2],[toe-1,4],[-w+1,4]]);
      fill(g,c.face,[[3,-2],[8,0],[toe-1,2],[11,3],[5,1]]);
    }).setPosition(0,s);
    if (rear) upper.setAlpha(0.88);
    return { upper, lower, boot };
  }

  private buildArm(rear: boolean): Arm {
    const c = this.shell;
    const a = c.arm;
    const f = c.fore;
    const w = this.heavy ? 12 : 8;
    const upper = this.part(this.body, (g) => {
      joint(g,c,w-2);
      fill(g,c.ink,[[-w+3,1],[w-3,0],[5,a],[0,a+3],[-5,a]]);
      const top = this.heavy ? -11 : -6;
      panel(g,c,[[-w,-2],[-w+4,top],[w-1,top-1],[w+5,0],[w+3,9],[2,14],[-w+1,10]], [[-w,-2],[-w+4,top],[w-1,top-1],[w+5,0],[2,5],[-w+1,4]], [[-w+1,4],[2,5],[w+5,0],[w+3,9],[2,14],[-w+1,10]]);
      if (!rear) {
        line(g,c.rim,1,[-w+5,top+2],[w-2,top+1]);
        line(g,c.signal,this.heavy ? 2.4 : 1.7,[2,8],[w+1,5]);
      }
    });
    const lower = this.part(upper, (g) => {
      joint(g,c,this.heavy ? 6 : 4.5);
      const k = this.heavy ? 8 : 5.5;
      panel(g,c,[[-k,4],[k-2,1],[k+2,6],[k-1,f-3],[-k+1,f-2]], [[-k,4],[k-2,1],[k+2,6],[0,f-5],[-k+1,f-2]], [[k+2,6],[k-1,f-3],[-k+1,f-2],[0,f-5]]);
      if (!rear && this.heavy) line(g,c.signal,1.8,[3,5],[2,f-6]);
    }).setPosition(0,a);
    const hand = this.part(lower, (g) => {
      fill(g,c.ink,[[-6,-4],[4,-4],[6,0],[4,5],[-4,5],[-6,2]]);
      fill(g,c.mid,[[-4,-2],[3,-2],[4,0],[2,2],[-4,2]]);
    }).setPosition(0,f);
    if (rear) upper.setAlpha(0.82);
    return { upper, lower, hand };
  }

  private drawWeapon(g: Phaser.GameObjects.Graphics): void {
    const c = this.shell;
    g.fillStyle(c.ink).fillRoundedRect(-15,-3,26,6,2);
    g.fillStyle(c.mid).fillRect(-13,-2,6,4);
    if (this.heavy) {
      fill(g,c.ink,[[4,-12],[15,-12],[21,-8],[91,-11],[109,1],[94,10],[20,11],[13,14],[5,10]]);
      fill(g,c.mid,[[16,-8],[90,-9],[101,-2],[91,2],[19,3]]);
      fill(g,c.dark,[[18,3],[91,2],[104,-1],[108,1],[93,9],[18,10]]);
      fill(g,c.signal,[[20,7],[92,6],[109,1],[94,10],[21,11]]);
      line(g,c.rim,1.5,[27,-6],[88,-7]);
      fill(g,c.face,[[4,-11],[13,-11],[17,-5],[14,9],[9,12],[4,8]]);
      line(g,c.energy,2,[10,-7],[13,0]);
    } else {
      fill(g,c.dark,[[4,-7],[12,-7],[17,-3],[68,-4],[85,-1],[70,4],[17,5],[9,8],[4,5]]);
      fill(g,c.energy,[[14,-2],[66,-3],[85,-1],[68,3],[14,4]]);
      fill(g,c.signal,[[15,-1],[85,-1],[67,2],[15,3]]);
      line(g,c.rim,1.4,[18,0],[75,-1]);
      fill(g,c.face,[[4,-6],[10,-6],[15,-2],[12,4],[8,7],[4,4]]);
    }
  }

  private stand(time: number): Pose {
    const breath = Math.sin(time * (this.heavy ? 0.0025 : 0.0034));
    return { x: this.heavy ? -2 : 0, y: this.shell.hip + breath * 0.9, lean: this.heavy ? 0.10 : 0.13,
      head: breath * 0.025, fx: this.heavy ? 15 : 10, fy: -6, bx: this.heavy ? -20 : -16, by: -6, toe: 0,
      upper: this.heavy ? -0.67 : -0.50, lower: this.heavy ? -1.28 : -1.12, sword: this.heavy ? 0.24 : 0.36,
      rear: this.heavy ? -0.08 : 0.35, rearLower: this.heavy ? -1.13 : -0.60 };
  }

  private locomotion(time: number, dt: number, f: RigFrame): Pose {
    const idle = this.stand(time);
    const running = f.grounded && (f.state === 'IDLE' || f.state === 'MOVE');
    const goal = running ? clamp((Math.abs(f.vx) - 12) / (this.heavy ? 158 : 200), 0, 1) : 0;
    if (goal > 0 && this.gait < 0.02) this.stride = this.heavy ? 0.14 : 0.23;
    this.gait = lerp(this.gait, goal, 1 - Math.exp(-dt * (goal > this.gait ? 17 : 21)));
    const strideLength = this.heavy ? 108 : 97;
    if (goal > 0) this.stride = (this.stride + Math.abs(f.vx) * dt / strideLength) % 1;
    if (f.grounded && this.previousGrounded === false) this.landing = clamp(0.45 + Math.max(0,f.vy) / 580,0,1);
    this.previousGrounded = f.grounded;
    if (!f.grounded) {
      this.landing = 0;
      const falling = smooth(clamp((f.vy + 240) / 620, 0, 1));
      return mix({ ...idle, x: 3, y: idle.y + 2, lean: 0.26, head: -0.16, fx: 20, fy: -24,
        bx: -21, by: -15, toe: 0.23, upper: -0.96, lower: -1.94, sword: -0.45, rear: 0.65, rearLower: -0.24 },
      { ...idle, y: idle.y - 1, lean: 0.04, head: 0.11, fx: 13, fy: -9, bx: -12, by: -7, toe: 0.22,
        upper: -0.80, lower: -1.16, sword: 0.50, rear: 0.98, rearLower: 0.28 }, falling);
    }
    const step = (phase: number): Point => {
      const p = (phase + 1) % 1;
      const stance = 0.57;
      const length = strideLength * stance;
      if (p < stance) return [lerp(length / 2, -length / 2, p / stance), -6];
      const t = (p - stance) / (1 - stance);
      return [lerp(-length / 2,length / 2,smooth(t)), -6 - Math.sin(t * Math.PI) * (this.heavy ? 12 : 18)];
    };
    const reverse = f.vx * f.facing < 0 ? -1 : 1;
    const [fx,fy] = step(this.stride);
    const [bx,by] = step(this.stride + 0.5);
    const wave = Math.sin(TAU * this.stride);
    const run: Pose = { ...idle, x: 4 * reverse, y: idle.y + 3 + 2.4 * Math.cos(this.stride * TAU * 2),
      lean: (this.heavy ? 0.24 : 0.36) * reverse, head: -0.08 * reverse, fx: fx * reverse, fy, bx: bx * reverse, by,
      upper: -0.58 - wave * 0.35, lower: -1.18 - wave * 0.32, sword: (this.heavy ? 0.22 : 0.39) + 0.07 * wave,
      rear: 0.18 + 0.75 * wave, rearLower: -0.68 + 0.59 * wave };
    const pose = mix(idle,run,this.gait);
    pose.y += this.landing * (this.heavy ? 9 : 6);
    pose.lean += this.landing * 0.15;
    this.landing *= Math.exp(-dt * (this.heavy ? 12 : 17));
    return pose;
  }

  private action(time: number, f: RigFrame, base: Pose): Pose {
    const h = this.shell.hip;
    const heavy = this.heavy;
    switch (f.state) {
      case 'DEAD': {
        const t = progress(Math.max(f.stateTime, (time - (this.defeatedAt ?? time)) / 1000), heavy ? 0.41 : 0.32);
        const stagger = { ...base, x:-8, y:h+8, lean:-0.55, head:0.23, fx:13, bx:-23, upper:0.3, lower:0.5, sword:0.95 };
        const fallen = { ...base, x:-2, y:-12, lean:-1.48, head:-0.11, fx:37, fy:-6,bx:26,by:-6,
          upper:-1.12,lower:-1.60,sword:0.03,rear:-0.70,rearLower:-1.04 };
        return t < 0.28 ? mix(base,stagger,out(t / 0.28)) : mix(stagger,fallen,smooth((t - 0.28) / 0.72));
      }
      case 'HIT': {
        const t = Math.max(0,f.stateTime);
        const k = 1 - smooth(progress(t,heavy ? 0.26 : 0.21));
        return mix(base,{ ...base, x:-11,y:h+7,lean:-0.43,head:-0.18,upper:0.48,lower:-0.16,sword:0.92,
          rear:-1.03,rearLower:-1.67 },k);
      }
      case 'BLOCK':
        return mix(base,{ ...base,x:-6,y:h+6,lean:-0.08,head:0.08,fx:16,bx:-22,upper:-1.19,lower:-2.37,
          sword:-1.23,rear:-0.80,rearLower:-1.92 },out(progress(f.stateTime + 0.02,0.11)));
      case 'DODGE': {
        const t = progress(f.stateTime, FIGHTER_STATS[f.fighter].dodgeDuration);
        const dir = f.vx * f.facing < 0 ? -1 : 1;
        const tuck = { ...base,x:8*dir,y:h+16,lean:0.66*dir,head:-0.36*dir,fx:23,fy:-7,bx:-22,by:-14,
          upper:0.46,lower:-0.51,sword:-3.40,rear:-0.43,rearLower:-1.36 };
        const roll = { ...tuck,x:5*dir,y:h+20,lean:0.84*dir,fx:11,fy:-11,bx:-27,by:-7,sword:-3.53 };
        if (t < 0.24) return mix(base,tuck,out(t / 0.24));
        if (t < 0.62) return mix(tuck,roll,smooth((t - 0.24) / 0.38));
        return mix(roll,base,smooth((t - 0.62) / 0.38));
      }
      default: break;
    }
    if (!f.attack) return base;
    const { kind, phase, stage } = f.attack;
    const strong = kind === 'HEAVY';
    const cfg = strong ? FIGHTER_STATS[f.fighter].heavy : FIGHTER_STATS[f.fighter].light;
    const duration = f.attackPhaseDuration ?? (phase === 'WINDUP' ? cfg.windup : phase === 'ACTIVE' ? cfg.active : cfg.recovery) / (f.attackSpeed > 0 ? f.attackSpeed : 1);
    const t = progress(f.stateTime, Math.max(0.01,duration));
    const lunge = heavy ? 11 : 14;
    let wind: Pose;
    let contact: Pose;
    let follow: Pose;
    if (strong) {
      const start = heavy ? -2.61 : -2.20;
      wind = { ...base,x:heavy ? -13 : -9,y:h+7,lean:-0.28,head:0.14,upper:-3.34,lower:-4.09,sword:start,
        rear:-1.13,rearLower:-2.40 };
      contact = { ...base,x:lunge,y:h+5,lean:0.56,head:-0.22,upper:-1.35,lower:-1.59,sword:-0.17,
        rear:-1.35,rearLower:-1.62 };
      follow = { ...contact,x:lunge+2,y:h+(heavy?13:9),lean:0.68,upper:-1.20,lower:-1.22,sword:heavy ? 0.35 : 0.47 };
    } else if (stage === 2) {
      wind = { ...base,x:4,y:h+8,lean:0.32,head:-0.11,upper:-0.42,lower:-0.81,sword:1.44,rear:0.61,rearLower:-0.36 };
      contact = { ...base,x:lunge-3,y:h+2,lean:0.33,head:-0.12,upper:-1.25,lower:-1.58,sword:0.08,rear:0.82,rearLower:0.04 };
      follow = { ...contact,x:5,y:h,lean:0.10,upper:-1.62,lower:-1.89,sword:-1.15 };
    } else if (stage === 3) {
      wind = { ...base,x:-9,y:h+4,lean:-0.20,head:0.14,upper:-2.61,lower:-3.48,sword:-2.05,rear:0.08,rearLower:-1.57 };
      contact = { ...base,x:lunge,y:h+4,lean:0.49,head:-0.16,upper:-1.57,lower:-1.60,sword:-0.14,rear:0.88,rearLower:-0.10 };
      follow = { ...contact,x:lunge+1,y:h+9,lean:0.60,upper:-1.18,lower:-1.32,sword:heavy ? 0.35 : 0.50 };
    } else {
      wind = { ...base,x:-6,y:h+3,lean:-0.12,head:0.08,upper:-0.79,lower:-2.64,sword:-1.79,rear:0.48,rearLower:-0.41 };
      contact = { ...base,x:lunge-1,y:h+3,lean:0.36,head:-0.12,upper:-1.60,lower:-1.65,sword:-0.13,rear:0.75,rearLower:0.03 };
      follow = { ...contact,x:lunge-2,y:h+6,lean:0.43,upper:-1.21,lower:-1.34,sword:heavy ? 0.38 : 0.52 };
    }
    // 以等价角度走最短路径，避免蓄力后手肘反转一整圈。
    for (const key of ['upper','lower','rear','rearLower'] as const) {
      wind[key] = base[key] + Phaser.Math.Angle.Wrap(wind[key] - base[key]);
      contact[key] = wind[key] + Phaser.Math.Angle.Wrap(contact[key] - wind[key]);
      follow[key] = contact[key] + Phaser.Math.Angle.Wrap(follow[key] - contact[key]);
    }
    if (phase === 'WINDUP') {
      const p = mix(base,wind,out(t));
      if (strong) p.sword += Math.sin(time * 0.038) * t * 0.017;
      return p;
    }
    if (phase === 'ACTIVE') {
      const impact = strong ? (heavy ? 0.48 : 0.39) : 0.32;
      return t < impact ? mix(wind,contact,out(t / impact)) : mix(contact,follow,out((t - impact) / (1 - impact)));
    }
    const reset = { ...base };
    for (const key of ['upper','lower','rear','rearLower'] as const) reset[key] = follow[key] + Phaser.Math.Angle.Wrap(base[key] - follow[key]);
    return mix(follow,reset,smooth(t));
  }

  private plant(leg: Leg, x: number, y: number, tx: number, ty: number, toe: number): void {
    const c = this.shell;
    const dx = tx - x;
    const dy = ty - y;
    const d = clamp(Math.hypot(dx,dy),Math.abs(c.thigh-c.shin)+0.05,c.thigh+c.shin-0.05);
    const target = Math.atan2(-dx,dy);
    const hip = Math.acos(clamp((c.thigh ** 2 + d ** 2 - c.shin ** 2) / (2 * c.thigh * d),-1,1));
    const knee = Math.acos(clamp((c.thigh ** 2 + c.shin ** 2 - d ** 2) / (2 * c.thigh * c.shin),-1,1));
    leg.upper.setPosition(x,y).setRotation(target - hip);
    leg.lower.setRotation(Math.PI - knee);
    leg.boot.setRotation(toe - leg.upper.rotation - leg.lower.rotation);
  }

  private place(p: Pose): Point {
    this.torso.setPosition(p.x,p.y).setRotation(p.lean);
    this.helmet.setRotation(p.head - p.lean * 0.68);
    this.plant(this.rearLeg,p.x-5,p.y,p.bx,p.by,p.toe);
    this.plant(this.frontLeg,p.x+4,p.y,p.fx,p.fy,p.toe);
    const c = this.shell;
    const mount = (arm: Arm, side: number, upper: number, lower: number): Point => {
      const [sx,sy] = rotate(c.shoulders * side,this.heavy ? -33 : -31,p.lean);
      arm.upper.setPosition(p.x+sx,p.y+sy).setRotation(upper);
      arm.lower.setRotation(lower - upper);
      const [ex,ey] = rotate(0,c.arm,upper);
      const [wx,wy] = rotate(0,c.fore,lower);
      return [p.x+sx+ex+wx,p.y+sy+ey+wy];
    };
    const hand = mount(this.frontArm,0.56,p.upper,p.lower);
    mount(this.rearArm,-0.57,p.rear,p.rearLower);
    this.weapon.rotation = p.sword - p.lower;
    return hand;
  }

  update(time: number, dtMs: number, f: RigFrame): void {
    this.setFighter(f.fighter);
    if (f.facing !== this.facing || Math.hypot(f.x-this.root.x,f.y-this.root.y) > 120) this.samples.length = 0;
    this.facing = f.facing;
    const scale = (f.scale ?? 1) * this.shell.scale;
    this.root.setPosition(f.x,f.y).setScale(f.facing*scale,scale);
    const dt = clamp(dtMs,0,50) / 1000;
    this.defeatedAt = f.state === 'DEAD' ? this.defeatedAt ?? time : null;
    const pose = this.action(time,f,this.locomotion(time,dt,f));
    if (f.grounded) {
      // 跨步超出腿长时先压低重心，而不是让支撑脚被拉离地面。
      const reach = this.shell.thigh + this.shell.shin - 0.25;
      const limit = (x: number, y: number, hipX: number) => y - Math.sqrt(Math.max(0, reach ** 2 - (x - hipX) ** 2));
      if (pose.fy >= -6) pose.y = Math.max(pose.y, limit(pose.fx,pose.fy,pose.x+4));
      if (pose.by >= -6) pose.y = Math.max(pose.y, limit(pose.bx,pose.by,pose.x-5));
    }
    const hand = this.place(pose);
    const opacity = f.alpha ?? 1;
    this.body.setAlpha(opacity * (f.state === 'DEAD' ? 0.8 : f.invulnerable ? 0.74 + 0.16 * Math.sin(time * 0.045) : 1));
    this.shadow.setAlpha(f.grounded ? opacity : 0).setX(pose.x * 0.35);
    this.bladeGlow.setAlpha(f.attack?.kind === 'HEAVY' && f.attack.phase === 'WINDUP' ? 0.8 + 0.2 * Math.sin(time * 0.027) : f.attack?.phase === 'ACTIVE' ? 1 : 0.28);
    const bladePoint = (distance: number): Point => {
      const [dx,dy] = rotate(distance,0,pose.sword);
      return [f.x+(hand[0]+dx)*f.facing*scale,f.y+(hand[1]+dy)*scale];
    };
    this.anchor = bladePoint(0);
    this.updateTrail(time,f,bladePoint(this.heavy?19:14),bladePoint(this.shell.blade));
    this.updateGuard(time,f,scale);
  }

  private updateTrail(time: number, f: RigFrame, base: Point, tip: Point): void {
    const duration = this.heavy ? 132 : 94;
    if (f.attack?.phase === 'WINDUP') {
      this.samples.length = 0;
      this.samples.push({ base,tip,time });
    } else if (f.attack?.phase === 'ACTIVE') {
      const last = this.samples.at(-1);
      if (!last || Math.hypot(tip[0]-last.tip[0],tip[1]-last.tip[1]) > 2) this.samples.push({ base,tip,time });
    }
    while (this.samples[0] && time - this.samples[0].time > duration) this.samples.shift();
    const g = this.trail;
    g.clear();
    for (let i=1; i<this.samples.length; i++) {
      const a = this.samples[i-1];
      const b = this.samples[i];
      const alpha = 1 - (time-b.time)/duration;
      g.fillStyle(this.shell.signal,alpha * (this.heavy ? 0.42 : 0.32));
      g.beginPath().moveTo(...a.base).lineTo(...a.tip).lineTo(...b.tip).lineTo(...b.base).closePath().fillPath();
      g.lineStyle(this.heavy ? 2.2 : 1.5,this.shell.rim,alpha * 0.72).lineBetween(...a.tip,...b.tip);
    }
  }

  private updateGuard(time: number, f: RigFrame, scale: number): void {
    const g = this.guard;
    g.clear();
    if (f.state !== 'BLOCK' || !f.grounded) return;
    const x = f.x + f.facing * 32 * scale;
    const y = f.y - 62 * scale;
    const size = (this.heavy ? 38 : 33) * scale;
    const intensity = 0.54 + 0.15 * Math.sin(time * 0.02);
    g.lineStyle(2 * scale,this.shell.signal,intensity);
    g.beginPath().moveTo(x-f.facing*11*scale,y-size).lineTo(x+f.facing*10*scale,y-size*0.67)
      .lineTo(x+f.facing*15*scale,y+size*0.13).lineTo(x+f.facing*7*scale,y+size*0.73)
      .lineTo(x-f.facing*11*scale,y+size).strokePath();
  }

  bladeAnchor(): { x: number; y: number; facing: 1 | -1 } {
    return { x: this.anchor[0], y: this.anchor[1], facing: this.facing };
  }
}
