import type Phaser from 'phaser';
import { ARENAS, nextArena } from '@shared/arenas';
import { network } from '@/systems/NetworkManager';
import { textStyle } from './UiTheme';

export function createRoomArenaPicker(scene: Phaser.Scene): void {
  const panel = scene.add.container(42, 22);
  const bg = scene.add.rectangle(0, 0, 264, 42, 0x102338).setOrigin(0).setStrokeStyle(1, 0x365a76);
  const label = scene.add.text(132, 21, '', textStyle(15, '#e6f8ff', true)).setOrigin(0.5);
  panel.add([bg, label]);
  const arrows = [-1, 1].map((direction) => {
    const arrow = scene.add.text(direction < 0 ? 21 : 243, 21, direction < 0 ? '◀' : '▶', {
      ...textStyle(16, '#79ebff'), padding: { x: 11, y: 10 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    arrow.on('pointerover', () => arrow.setColor('#ffffff'));
    arrow.on('pointerout', () => arrow.setColor('#79ebff'));
    arrow.on('pointerdown', () => {
      const room = network.latest;
      if (room?.hostId === network.playerId && room.phase === 'LOBBY') {
        network.sendArena(nextArena(room.arena, direction));
      }
    });
    panel.add(arrow);
    return arrow;
  });
  const refresh = () => {
    const room = network.latest;
    panel.setVisible(!!room);
    if (!room) return;
    const host = room.hostId === network.playerId && room.phase === 'LOBBY';
    label.setText(`${host ? '地图' : '房主选图'} · ${ARENAS[room.arena]}`);
    arrows.forEach((arrow) => arrow.setVisible(host));
  };
  refresh();
  network.on('snapshot', refresh);
  scene.events.once('shutdown', () => network.off('snapshot', refresh));
}
