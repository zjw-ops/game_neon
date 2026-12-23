import type Phaser from 'phaser';
import type { AttackSnapshot } from '@shared/protocol';
import FighterRig, { type RigFrame } from '@/art/FighterRig';
import { spawnSlash, spawnSwordWave } from '@/art/SliceFx';

export interface VoltMotion {
  vx: number;
  vy: number;
  onGround: boolean;
  facing: 1 | -1;
}

// 保留切片原有阶段分界和特效时点（毫秒）；重斩剑气在前摇结束前释放。
const TIMING = {
  LIGHT: { windupEnd: 79.2, activeEnd: 211.2, duration: 330, fxAt: 80 },
  HEAVY: { windupEnd: 194.4, activeEnd: 367.2, duration: 540, fxAt: 170 },
} as const;

interface SliceAttack {
  kind: AttackSnapshot['kind'];
  startedAt: number;
  fxSpawned: boolean;
}

/** 将切片的运动和本地斩击时序转换为共享骨架帧。输入锁仍由场景控制。 */
export default class VoltRig {
  readonly root: Phaser.GameObjects.Container;
  private readonly rig: FighterRig;
  private currentAttack: SliceAttack | null = null;

  constructor(private readonly scene: Phaser.Scene, x: number, y: number) {
    this.rig = new FighterRig(scene, 'VOLT', x, y);
    this.root = this.rig.root;
  }

  attack(heavy: boolean): void {
    this.currentAttack = {
      kind: heavy ? 'HEAVY' : 'LIGHT',
      startedAt: this.scene.time.now,
      fxSpawned: false,
    };
  }

  update(time: number, delta: number, { vx, vy, onGround, facing }: VoltMotion): void {
    const { x, y } = this.root;
    const frame: RigFrame = {
      fighter: 'VOLT',
      x,
      y,
      vx,
      vy,
      facing,
      grounded: onGround,
      state: !onGround ? 'JUMP' : Math.abs(vx) > 30 ? 'MOVE' : 'IDLE',
      stateTime: 0,
      attack: null,
      attackSpeed: 1,
      invulnerable: false,
    };

    const attack = this.currentAttack;
    if (attack) {
      const { kind } = attack;
      const { windupEnd, activeEnd, duration, fxAt } = TIMING[kind];
      const elapsed = this.scene.time.now - attack.startedAt;
      const heavy = kind === 'HEAVY';

      if (!attack.fxSpawned && elapsed >= fxAt) {
        attack.fxSpawned = true;
        spawnSlash(this.scene, x + facing * 16, y - 66, facing, heavy);
        if (heavy) spawnSwordWave(this.scene, x + facing * 44, y - 66, facing);
      }

      if (elapsed < duration) {
        const [phase, start, end]: [AttackSnapshot['phase'], number, number] =
          elapsed < windupEnd ? ['WINDUP', 0, windupEnd]
            : elapsed < activeEnd ? ['ACTIVE', windupEnd, activeEnd]
              : ['RECOVERY', activeEnd, duration];
        frame.state = kind;
        frame.attack = { kind, stage: heavy ? 0 : 1, phase };
        frame.stateTime = (elapsed - start) / 1000;
        frame.attackPhaseDuration = (end - start) / 1000;
      } else {
        this.currentAttack = null;
      }
    }

    this.rig.update(time, delta, frame);
  }

  destroy(): void {
    this.currentAttack = null;
    this.rig.destroy();
  }
}
