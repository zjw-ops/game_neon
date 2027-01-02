import Phaser from 'phaser';
import { ART, ART_CSS } from '@/config/art.config';
import FighterRig from '@/art/FighterRig';
import { MONO_FONT, drawChamferPanel, textStyle } from '@/ui/UiTheme';
import { audio } from '@/systems/AudioManager';
import { openKeySettings } from '@/ui/KeySettings';

const MENU = [
  { title: 'NEON CLASH', type: '局域网对战', icon: ['1000001', '1100011', '0110110', '0011100', '0011100', '1100011', '1000001'],
    hint: '快速匹配、创建房间或输入房间码，展开 1V1 剑术对决。', target: 'ConnectScene', data: { mode: 'CLASH' } },
  { title: 'CRYSTAL HUNT', type: '单人探索', icon: ['0011100', '0111110', '1101011', '1101011', '0111110', '0011100', '0001000'],
    hint: '探索五个区域，解开机关并收集晶块，即时选择本局强化。', target: 'ExploreProfileScene' },
  { title: 'FULL MATCH', type: '局域网完整赛', icon: ['1110111', '1010101', '1110111', '0010100', '0011100', '0001000', '0011100'],
    hint: '双方分别探索和整备，再进行 1V1 对战与综合结算。', target: 'ConnectScene', data: { mode: 'FULL' } },
  { title: 'TRAINING ROOM', type: '离线训练', icon: ['0011100', '0100010', '1001001', '1011101', '1001001', '0100010', '0011100'],
    hint: '练习连击、格挡与闪避，查看伤害和输入反馈。', target: 'TrainingScene', data: { fighter: 'VOLT' } },
  { title: 'ART SLICE', type: '实验室试玩', icon: ['0011100', '0001000', '0001000', '0010100', '0100010', '0111110', '1111111'],
    hint: '进入能源实验室，试玩场景并查看晶块与剑技特效。', target: 'ArtSliceScene' },
  { title: 'SETTINGS', type: '键位设置', icon: ['0011100', '0100010', '1101011', '1000001', '1101011', '0100010', '0011100'],
    hint: '自定义探索和对战键位。', target: null },
] as const;

const TITLE_GLYPHS: Record<string, string[]> = {
  N: ['10001', '11001', '11001', '10101', '10011', '10011', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  O: ['01110', '11011', '10001', '10001', '10001', '11011', '01110'],
  R: ['11110', '10011', '10001', '11110', '10100', '10010', '10001'],
  U: ['10001', '10001', '10001', '10001', '10001', '11011', '01110'],
  S: ['01111', '11000', '10000', '01110', '00001', '00011', '11110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
};

const FIGHTER_STAGE = [
  { fighter: 'VOLT', x: 728, color: ART.voltCyan, label: '高速型剑士' },
  { fighter: 'TITAN', x: 1004, color: ART.titanPurple, label: '力量型剑士' },
] as const;

function drawPixels(g: Phaser.GameObjects.Graphics, rows: readonly string[], x: number, y: number, size: number): void {
  rows.forEach((row, iy) => {
    Array.from(row).forEach((bit, ix) => {
      if (bit === '1') g.fillRect(x + ix * size, y + iy * size, size, size);
    });
  });
}

export default class MainMenuScene extends Phaser.Scene {
  private cursor = 0;
  private redrawRows: Array<(active: boolean) => void> = [];
  private hint!: Phaser.GameObjects.Text;
  private soundLabel!: Phaser.GameObjects.Text;
  private rigs: FighterRig[] = [];
  private reduceMotion = false;

  constructor() {
    super('MainMenuScene');
  }

  create(): void {
    // 邀请链接：?room=CODE&mode=... 直接进入房间入口，点击主按钮即可加入
    const params = new URLSearchParams(location.search);
    const invite = params.get('room');
    if (invite) {
      const server = params.get('server');
      const mode = params.get('mode') === 'FULL' ? 'FULL' : 'CLASH';
      try {
        history.replaceState(null, '', `${location.pathname}${server ? `?server=${encodeURIComponent(server)}` : ''}`);
      } catch {
        // 某些内嵌浏览器禁止修改地址，不影响加入流程。
      }
      this.scene.start('ConnectScene', { mode, invite });
      return;
    }

    this.cursor = 0;
    this.redrawRows = [];
    this.reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.buildShell();
    this.buildShowcase();

    MENU.forEach((item, index) => this.buildRow(item, index));
    this.hint = this.add.text(48, 587, '', {
      ...textStyle(14, ART_CSS.lightGray),
      wordWrap: { width: 422 },
    });

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown-UP', () => this.move(-1));
    keyboard?.on('keydown-DOWN', () => this.move(1));
    keyboard?.on('keydown-W', () => this.move(-1));
    keyboard?.on('keydown-S', () => this.move(1));
    keyboard?.on('keydown-ENTER', (event: KeyboardEvent) => {
      if (!event.repeat) this.confirm();
    });
    keyboard?.on('keydown-M', (event: KeyboardEvent) => {
      if (!event.repeat) this.toggleSound();
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.rigs.forEach((rig) => rig.destroy());
      this.rigs = [];
    });
    this.refreshSelection();
    this.poseFighters(0, 0);
  }

  private buildShell(): void {
    const g = this.add.graphics();
    g.fillStyle(0x0b111a);
    g.fillRect(0, 0, 1280, 58);
    g.fillRect(0, 656, 1280, 64);
    g.fillStyle(ART.steelBlueGray, 0.75);
    g.fillRect(48, 57, 1184, 1);
    g.fillRect(48, 656, 1184, 1);
    g.fillStyle(ART.voltCyan);
    drawPixels(g, ['000111', '001110', '011100', '111000', '110110', '001100'], 48, 19, 4);
    this.add.text(88, 30, '科幻街机动作游戏', textStyle(14, ART_CSS.lightGray)).setOrigin(0, 0.5);

    let x = 48;
    for (const char of 'NEON RUSH') {
      if (char === ' ') {
        x += 24;
        continue;
      }
      g.fillStyle(x < 256 ? ART.energyWhite : ART.voltCyan);
      drawPixels(g, TITLE_GLYPHS[char], x, 98, 8);
      x += 48;
    }

    this.add.text(48, 195, '选择模式', textStyle(16, ART_CSS.lightGray, true)).setOrigin(0, 0.5);
    g.fillStyle(ART.steelBlueGray, 0.75);
    g.fillRect(132, 195, 338, 1);

    const keyboardHints = [['↑ / ↓', '选择'], ['ENTER', '确认']] as const;
    keyboardHints.forEach(([key, label], index) => {
      const hintX = 48 + index * 124;
      drawChamferPanel(g, hintX, 672, 62, 28, { cut: 3, fill: ART.industrialDark, alpha: 1 });
      this.add.text(hintX + 31, 686, key, { ...textStyle(13), fontFamily: MONO_FONT }).setOrigin(0.5);
      this.add.text(hintX + 73, 686, label, textStyle(13, ART_CSS.lightGray)).setOrigin(0, 0.5);
    });

    this.soundLabel = this.add.text(1232, 686, '', textStyle(14, ART_CSS.lightGray))
      .setOrigin(1, 0.5).setInteractive({ useHandCursor: true })
      .on('pointerover', () => this.soundLabel.setColor(ART_CSS.voltCyan))
      .on('pointerout', () => this.soundLabel.setColor(ART_CSS.lightGray))
      .on('pointerdown', () => this.toggleSound());
    this.refreshSoundLabel();
  }

  private buildRow(item: typeof MENU[number], index: number): void {
    const x = 48;
    const y = 218 + index * 58;
    const w = 422;
    const h = 50;
    const g = this.add.graphics();
    const title = this.add.text(x + 54, y + h / 2, item.title, textStyle(21, ART_CSS.energyWhite, true)).setOrigin(0, 0.5);
    const type = this.add.text(x + w - 42, y + h / 2, item.type, textStyle(13, ART_CSS.lightGray)).setOrigin(1, 0.5);

    this.redrawRows.push((active) => {
      g.clear();
      drawChamferPanel(g, x, y, w, h, {
        cut: 12, fill: active ? 0x172f40 : 0x131e2b, alpha: 1,
        accent: active ? ART.voltCyan : undefined, borderAlpha: active ? 1 : 0.68,
      });
      g.fillStyle(active ? ART.voltCyan : 0x8aa3bc);
      drawPixels(g, item.icon, x + 19, y + 18, 2);
      if (active) drawPixels(g, ['100', '110', '111', '110', '100'], x + w - 24, y + 20, 2);
      title.setColor(active ? ART_CSS.energyWhite : '#DAE4EF');
      type.setColor(active ? '#9AEFFF' : ART_CSS.lightGray);
    });

    this.add.rectangle(x, y, w, h, 0xffffff, 0).setOrigin(0).setInteractive({ useHandCursor: true })
      .on('pointerover', () => this.select(index))
      .on('pointerdown', () => {
        this.select(index);
        this.confirm();
      });
  }

  private buildShowcase(): void {
    const x = 510;
    const y = 76;
    const w = 722;
    const h = 550;
    const frame = this.add.graphics();
    drawChamferPanel(frame, x, y, w, h, { cut: 18, fill: 0x0c1420, alpha: 1 });

    const artworkX = x + 12;
    const artworkY = y + 44;
    const texture = this.textures.get('arena-core');
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const zoom = 0.8;
    const cropWidth = 872;
    const cropX = (texture.getSourceImage().width - cropWidth) / 2;
    this.add.image(artworkX - cropX * zoom, artworkY, 'arena-core').setOrigin(0).setScale(zoom)
      .setCrop(cropX, 0, cropWidth, 620);
    this.add.rectangle(artworkX, artworkY, cropWidth * zoom, 496, 0x0a1423, 0.36).setOrigin(0);

    const glass = this.add.graphics();
    glass.fillGradientStyle(0x0a1423, 0x0a1423, 0x0a1423, 0x0a1423, 0, 0, 0.95, 0.95);
    glass.fillRect(artworkX, 478, cropWidth * zoom, 138);
    glass.fillStyle(ART.steelBlueGray);
    glass.fillRect(artworkX, artworkY, cropWidth * zoom, 1);
    glass.fillRect(artworkX, 563, cropWidth * zoom, 1);
    glass.fillRect(artworkX, 613, cropWidth * zoom, 1);

    this.add.text(artworkX + 4, y + 22, '中央能源核心', textStyle(15, ART_CSS.lightGray, true)).setOrigin(0, 0.5);
    this.add.text(x + w - 16, y + 22, 'CORE ROOM', {
      ...textStyle(12, ART_CSS.lightGray), fontFamily: MONO_FONT, letterSpacing: 2,
    }).setOrigin(1, 0.5);

    this.rigs = FIGHTER_STAGE.map(({ fighter, x: fighterX, color, label }) => {
      glass.fillStyle(color);
      glass.fillRect(fighterX - 22, 563, 44, 2);
      glass.fillRect(fighterX - 3, 577, 6, 6);
      this.add.text(fighterX - 13, 595, fighter, textStyle(19, ART_CSS.energyWhite, true)).setOrigin(1, 0.5);
      this.add.text(fighterX + 13, 595, label, textStyle(14, ART_CSS.lightGray)).setOrigin(0, 0.5);
      return new FighterRig(this, fighter, fighterX, 562, 12);
    });
  }

  override update(time: number, delta: number): void {
    if (!this.reduceMotion) this.poseFighters(time, delta);
  }

  private poseFighters(time: number, delta: number): void {
    this.rigs.forEach((rig, index) => {
      const { fighter, x } = FIGHTER_STAGE[index];
      rig.update(time, delta, {
        fighter, x, y: 562, vx: 0, vy: 0, grounded: true, facing: index === 0 ? 1 : -1,
        state: 'IDLE', stateTime: time / 1000, attack: null, attackSpeed: 1, invulnerable: false, scale: 2.05,
      });
    });
  }

  private move(delta: number): void {
    this.select(Phaser.Math.Wrap(this.cursor + delta, 0, MENU.length));
  }

  private select(index: number): void {
    if (index === this.cursor) return;
    this.cursor = index;
    audio.uiMove();
    this.refreshSelection();
  }

  private refreshSelection(): void {
    this.redrawRows.forEach((draw, index) => draw(index === this.cursor));
    this.hint.setText(MENU[this.cursor].hint);
  }

  private confirm(): void {
    audio.unlock();
    audio.uiSelect();
    const item = MENU[this.cursor];
    if (item.target) this.scene.start(item.target, 'data' in item ? item.data : undefined);
    else openKeySettings(this);
  }

  private toggleSound(): void {
    audio.unlock();
    audio.toggleMute();
    this.refreshSoundLabel();
  }

  private refreshSoundLabel(): void {
    this.soundLabel.setText(audio.isMuted ? 'M   音效关闭' : 'M   音效开启');
  }
}
