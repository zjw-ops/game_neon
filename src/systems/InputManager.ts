import Phaser from 'phaser';
import { MAX_LIGHT_PRESSES, type PlayerInput } from '@shared/protocol';
import { loadBindings, type Action, type Binding } from '@/config/controls.config';

type EdgeAction = 'jump' | 'heavy' | 'dodge';

const EDGE_ACTIONS: EdgeAction[] = ['jump', 'heavy', 'dodge'];

/** 输入缓冲时间（毫秒）：覆盖 HitStop 与短硬直期间按下的操作，避免吞键 */
export const INPUT_BUFFER_MS = 110;

/**
 * 键盘输入采集（MILESTONE 07 优化）。
 * - 移动 / 格挡为持续按住状态。
 * - jump / light / heavy / dodge 通过 keydown 事件记录时间戳并放入短时缓冲，
 *   在 HitStop 或两帧之间按下也不会丢失；过滤系统长按自动重复（event.repeat）。
 */
export class InputManager {
  private readonly keys: Record<Action, Phaser.Input.Keyboard.Key[]>;
  private readonly keyboard: Phaser.Input.Keyboard.KeyboardPlugin;
  private readonly edgeCodes = new Map<number, (EdgeAction | 'light')[]>();
  private readonly bufferUntil: Record<EdgeAction, number> = { jump: 0, heavy: 0, dodge: 0 };
  private readonly lightPressExpiries: number[] = [];
  private destroyed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    binding: Binding = loadBindings(),
  ) {
    const keyboard = scene.input.keyboard;
    if (!keyboard) throw new Error('键盘输入不可用');
    this.keyboard = keyboard;

    const map = {} as Record<Action, Phaser.Input.Keyboard.Key[]>;
    for (const action of ['left', 'right', 'jump', 'light', 'heavy', 'dodge', 'block'] as const) {
      map[action] = binding[action]
        .map((name) => keyboard.addKey(name, true, false) as Phaser.Input.Keyboard.Key | null)
        .filter((key): key is Phaser.Input.Keyboard.Key => key !== null);
    }
    this.keys = map;

    for (const action of [...EDGE_ACTIONS, 'light'] as const) {
      for (const key of this.keys[action]) {
        const list = this.edgeCodes.get(key.keyCode) ?? [];
        list.push(action);
        this.edgeCodes.set(key.keyCode, list);
      }
    }

    this.keyboard.on('keydown', this.onKeyDown);
    if (typeof window !== 'undefined') window.addEventListener('blur', this.onBlur);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.destroyed || event.repeat) return;
    const actions = this.edgeCodes.get(event.keyCode);
    if (!actions) return;
    const expiry = performance.now() + INPUT_BUFFER_MS;
    for (const action of actions) {
      if (action === 'light') {
        if (this.lightPressExpiries.length === MAX_LIGHT_PRESSES) this.lightPressExpiries.shift();
        this.lightPressExpiries.push(expiry);
      } else {
        this.bufferUntil[action] = expiry;
      }
    }
  };

  private onBlur = (): void => {
    this.clearBuffer();
  };

  clearBuffer(): void {
    for (const action of EDGE_ACTIONS) this.bufferUntil[action] = 0;
    this.lightPressExpiries.length = 0;
  }

  isDown(action: Action): boolean {
    return this.keys[action].some((key) => key.isDown);
  }

  private consumeEdge(action: EdgeAction): boolean {
    const now = performance.now();
    if (this.bufferUntil[action] >= now && this.bufferUntil[action] > 0) {
      this.bufferUntil[action] = 0;
      return true;
    }
    return false;
  }

  /** 每帧调用一次 */
  sample(): PlayerInput {
    const now = performance.now();
    const lightPresses = this.lightPressExpiries.filter((expiry) => expiry >= now).length;
    this.lightPressExpiries.length = 0;
    return {
      left: this.isDown('left'),
      right: this.isDown('right'),
      jump: this.consumeEdge('jump'),
      light: lightPresses > 0,
      lightPresses,
      heavy: this.consumeEdge('heavy'),
      dodge: this.consumeEdge('dodge'),
      block: this.isDown('block'),
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.keyboard.off('keydown', this.onKeyDown);
    if (typeof window !== 'undefined') window.removeEventListener('blur', this.onBlur);
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
  }
}
