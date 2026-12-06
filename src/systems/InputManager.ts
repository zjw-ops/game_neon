import Phaser from 'phaser';
import type { PlayerInput } from '@shared/protocol';
import { DEFAULT_BINDING, type Action, type Binding } from '@/config/controls.config';

/**
 * 键盘输入采集。
 * jump / light / heavy / dodge 输出「本帧按下」的边沿信号，
 * 与服务器端的消费逻辑一一对应。
 */
export class InputManager {
  private readonly keys: Record<Action, Phaser.Input.Keyboard.Key[]>;

  constructor(
    scene: Phaser.Scene,
    binding: Binding = DEFAULT_BINDING,
  ) {
    const keyboard = scene.input.keyboard;
    if (!keyboard) throw new Error('键盘输入不可用');

    const map = {} as Record<Action, Phaser.Input.Keyboard.Key[]>;
    for (const action of Object.keys(binding) as Action[]) {
      map[action] = binding[action]
        .map((name) => (keyboard.addKey(name, true, false) as Phaser.Input.Keyboard.Key | null))
        .filter((key): key is Phaser.Input.Keyboard.Key => key !== null);
    }
    this.keys = map;
  }

  private isDown(action: Action): boolean {
    return this.keys[action].some((key) => key.isDown);
  }

  private justDown(action: Action): boolean {
    let pressed = false;
    for (const key of this.keys[action]) {
      if (Phaser.Input.Keyboard.JustDown(key)) pressed = true;
    }
    return pressed;
  }

  /** 每帧调用一次（JustDown 会被消费） */
  sample(): PlayerInput {
    return {
      left: this.isDown('left'),
      right: this.isDown('right'),
      jump: this.justDown('jump'),
      light: this.justDown('light'),
      heavy: this.justDown('heavy'),
      dodge: this.justDown('dodge'),
      block: this.isDown('block'),
    };
  }
}
