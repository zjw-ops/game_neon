/**
 * 键位配置。
 * 每台设备只操作「自己」的角色，因此一份完整键位表即可；
 * 支持后续做键位自定义（SETTINGS）。
 */

export type Action = 'left' | 'right' | 'jump' | 'light' | 'heavy' | 'dodge' | 'block';

export type Binding = Record<Action, string[]>;

/** 默认方案：左手 WASD 移动 + 右手攻击（也可用方向键） */
export const DEFAULT_BINDING: Binding = {
  left: ['A', 'LEFT'],
  right: ['D', 'RIGHT'],
  jump: ['W', 'UP', 'SPACE'],
  light: ['F', 'ONE'],
  heavy: ['G', 'TWO'],
  dodge: ['S', 'DOWN'],
  block: ['R', 'THREE'],
};

export const ACTION_LABEL: Record<Action, string> = {
  left: '左移',
  right: '右移',
  jump: '跳跃',
  light: '轻攻击',
  heavy: '重攻击',
  dodge: '闪避',
  block: '格挡',
};
