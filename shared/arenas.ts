export const ARENAS = {
  core: '霓虹核心',
  abyss: '深渊观测站',
  orbit: '星环船坞',
  sunset: '暮色霓都',
} as const;

export type ArenaId = keyof typeof ARENAS;
const ids = Object.keys(ARENAS) as ArenaId[];

export function nextArena(id: ArenaId, direction = 1): ArenaId {
  return ids[(ids.indexOf(id) + direction + ids.length) % ids.length];
}

export function isArena(id: unknown): id is ArenaId {
  return typeof id === 'string' && Object.hasOwn(ARENAS, id);
}
