import Phaser from 'phaser';

export type Action = 'left' | 'right' | 'jump' | 'light' | 'heavy' | 'dodge' | 'block';
export type ControlAction = Action | 'interact' | 'skip';
export type Binding = Record<Action, string[]>;
export type ControlBinding = Record<ControlAction, string[]>;

export const DEFAULT_BINDING: ControlBinding = {
  left: ['A', 'LEFT'],
  right: ['D', 'RIGHT'],
  jump: ['W', 'UP', 'SPACE'],
  light: ['F', 'ONE'],
  heavy: ['G', 'TWO'],
  dodge: ['S', 'DOWN'],
  block: ['R', 'THREE'],
  interact: ['E'],
  skip: ['TAB'],
};

export const ACTION_LABEL: Record<ControlAction, string> = {
  left: '左移',
  right: '右移',
  jump: '跳跃',
  light: '轻攻击',
  heavy: '重攻击',
  dodge: '闪避',
  block: '格挡',
  interact: '交互',
  skip: '跳过区域',
};

export const CONTROL_ACTIONS = Object.keys(DEFAULT_BINDING) as ControlAction[];

const STORAGE_KEY = 'neon-rush.key-bindings';
const NUMBER_KEYS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
const KEY_LABELS: Record<string, string> = { LEFT: '←', RIGHT: '→', UP: '↑', DOWN: '↓', SPACE: '空格', TAB: 'Tab' };
const KEY_CODES: Record<string, number> = Phaser.Input.Keyboard.KeyCodes;
const supportedKeys = [
  ...'ABCDEFGHIJKLNOPQRSTUVWXYZ',
  ...NUMBER_KEYS,
  ...Object.keys(KEY_LABELS),
];
const keysByCode = new Map(supportedKeys.map((key) => [KEY_CODES[key], key]));

export function bindingKey(event: KeyboardEvent): string | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
  return keysByCode.get(event.keyCode);
}

export function keyLabel(key: string): string {
  const digit = NUMBER_KEYS.indexOf(key);
  return digit < 0 ? KEY_LABELS[key] ?? key : String(digit);
}

export function loadBindings(): ControlBinding {
  try {
    const stored: Partial<ControlBinding> | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (stored) {
      const used = new Set<string>();
      const valid = CONTROL_ACTIONS.every((action) => {
        const keys = stored[action];
        return Array.isArray(keys) && keys.length === DEFAULT_BINDING[action].length && keys.every((key) => {
          if (!supportedKeys.includes(key) || used.has(key)) return false;
          used.add(key);
          return true;
        });
      });
      if (valid) return stored as ControlBinding;
    }
  } catch {
    // 无法访问浏览器存储时，仍可用默认键位游玩。
  }
  return structuredClone(DEFAULT_BINDING);
}

export function saveBindings(binding: ControlBinding): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(binding));
}
