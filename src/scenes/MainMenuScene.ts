import Phaser from 'phaser';
import { FIGHTER_STATS, type FighterKind } from '@shared/balance';
import type { AttackPhase, AttackSnapshot, CombatState } from '@shared/protocol';
import { ART } from '@/config/art.config';
import FighterRig from '@/art/FighterRig';
import type { RigFrame } from '@/art/FighterRig';
import { BattleEffects } from '@/art/BattleEffects';
import { buildModularTextures, preloadIndustrialAssets } from '@/art/IndustrialTiles';
import { MONO_FONT, drawChamferPanel, textStyle } from '@/ui/UiTheme';
import { audio } from '@/systems/AudioManager';
import { openKeySettings } from '@/ui/KeySettings';

interface MenuItem {
  label: string;
  hint: string;
  tag: string;
  action: (scene: Phaser.Scene) => void;
}

const ITEMS: MenuItem[] = [
  { label: 'NEON CLASH', tag: 'LAN PVP', hint: '局域网 1V1 剑术对战 · 自动匹配、创建房间或输入房间码', action: (s) => s.scene.start('ConnectScene', { mode: 'CLASH' }) },
  { label: 'CRYSTAL HUNT', tag: 'EXPLORE', hint: '单人探索解谜 · 五大区域 · 拾取晶块即时选择本局强化', action: (s) => s.scene.start('ExploreProfileScene') },
  { label: 'FULL MATCH', tag: 'FULL MATCH', hint: '完整比赛 · 探索即时选强化 → 整备 → 1V1 决战 → 综合结算', action: (s) => s.scene.start('ConnectScene', { mode: 'FULL' }) },
  { label: 'TRAINING ROOM', tag: '离线训练', hint: '单人训练房 · 测试键位、练习连击与测量伤害', action: (s) => s.scene.start('TrainingScene', { fighter: 'VOLT' }) },
  { label: 'ART SLICE', tag: 'ART LAB', hint: '美术垂直切片 · ENERGY LAB 实验室场景与特效验收', action: (s) => s.scene.start('ArtSliceScene') },
  { label: 'SETTINGS', tag: '键位', hint: '自定义探索与对战键位', action: openKeySettings },
];

interface DemoState {
  state: CombatState;
  stateTime: number;
  attack: AttackSnapshot | null;
  grounded: boolean;
  vx: number;
  vy: number;
  invulnerable: boolean;
}

/**
 * 主菜单（art.md §8 Minimal Futuristic + §14 构图参考）。
 * 左侧为极简功能导航，右侧为代码骨骼角色在金属高台上的实时对战展示台。
 */
export default class MainMenuScene extends Phaser.Scene {
  private labels: Phaser.GameObjects.Text[] = [];
  private tagTexts: Phaser.GameObjects.Text[] = [];
  private indexTexts: Phaser.GameObjects.Text[] = [];
  private cardBgs: Phaser.GameObjects.Graphics[] = [];
  private cursor = 0;
  private hintText!: Phaser.GameObjects.Text;

  private rigs: { volt: FighterRig; titan: FighterRig } | null = null;
  private fx: BattleEffects | null = null;
  private haloGfx!: Phaser.GameObjects.Graphics;
  private lastDemoPhase = ['', ''];

  constructor() {
    super('MainMenuScene');
  }

  preload(): void {
    preloadIndustrialAssets(this);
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

    buildModularTextures(this);
    this.labels = [];
    this.tagTexts = [];
    this.indexTexts = [];
    this.cardBgs = [];
    this.cursor = 0;
    this.rigs = null;
    this.fx = null;
    this.lastDemoPhase = ['', ''];

    this.cameras.main.setBackgroundColor(ART.spaceBlack);
    this.buildBackground();
    this.buildShowcaseStage();

    // 左侧标题区
    this.add.text(76, 92, 'LAN  2-PLAYER  ARCADE   /   EXPLORE · EVOLVE · FIGHT', {
      ...textStyle(11.5, '#65C9E8'),
      letterSpacing: 2.5,
    });

    this.add
      .text(72, 146, 'NEON RUSH', { ...textStyle(74, '#F4F7FF', true), letterSpacing: 6 })
      .setOrigin(0, 0.5);

    const titleRule = this.add.graphics();
    titleRule.fillStyle(ART.voltCyan, 1);
    titleRule.fillRect(76, 196, 64, 3);
    titleRule.fillStyle(ART.steelBlueGray, 0.7);
    titleRule.fillRect(148, 197, 440, 1);

    // 功能菜单卡片（切角、细框、无发光滥用）
    const listX = 72;
    const startY = 252;
    const cardW = 504;
    const cardH = 48;
    const step = 55;

    ITEMS.forEach((item, i) => {
      const y = startY + i * step;
      const root = this.add.container(listX, y);
      const bg = this.add.graphics();
      const drawBg = (active: boolean) => {
        bg.clear();
        drawChamferPanel(bg, 0, -cardH / 2, cardW, cardH, {
          cut: 10,
          accent: active ? ART.voltCyan : undefined,
          fill: active ? ART.deepNavy : ART.spaceBlack,
          alpha: active ? 0.98 : 0.78,
          borderAlpha: active ? 0.95 : 0.5,
        });
      };
      drawBg(i === this.cursor);
      bg.setData('drawBg', drawBg);

      const idx = this.add.text(18, 0, `0${i + 1}`, textStyle(13, '#6E839A', true)).setFontFamily(MONO_FONT).setOrigin(0, 0.5);
      const label = this.add.text(58, 0, item.label, textStyle(22, '#C6D2DF', true)).setOrigin(0, 0.5);
      const tag = this.add.text(cardW - 22, 0, item.tag, { ...textStyle(11, '#7E93AB'), letterSpacing: 2 }).setOrigin(1, 0.5);

      root.add([bg, idx, label, tag]);

      // 透明点击热区（支持鼠标）
      const hitRect = this.add
        .rectangle(0, 0, cardW, cardH, 0xffffff, 0)
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true });
      hitRect.on('pointerover', () => {
        if (this.cursor !== i) {
          this.cursor = i;
          audio.uiMove();
          this.renderCursor();
        }
      });
      hitRect.on('pointerdown', () => {
        audio.unlock();
        this.cursor = i;
        this.confirm();
      });
      root.add(hitRect);

      this.cardBgs.push(bg);
      this.labels.push(label);
      this.tagTexts.push(tag);
      this.indexTexts.push(idx);
    });

    // 菜单下方说明面板
    const descPanel = this.add.container(72, 592);
    const descBg = this.add.graphics();
    drawChamferPanel(descBg, 0, -24, cardW, 48, { cut: 10, accent: ART.voltCyan, alpha: 0.86 });
    this.hintText = this.add.text(20, 0, '', textStyle(13.5, '#C6D2DF')).setOrigin(0, 0.5);
    descPanel.add([descBg, this.hintText]);

    this.add
      .text(76, 678, '↑ ↓ 选择      ENTER 进入      M 音效开关      局域网自动连接', {
        ...textStyle(11.5, '#6E839A'),
        letterSpacing: 1,
      });

    const keyboard = this.input.keyboard;
    keyboard?.on('keydown-UP', (e: KeyboardEvent) => {
      e.preventDefault();
      this.moveCursor(-1);
    });
    keyboard?.on('keydown-DOWN', (e: KeyboardEvent) => {
      e.preventDefault();
      this.moveCursor(1);
    });
    keyboard?.on('keydown-W', () => this.moveCursor(-1));
    keyboard?.on('keydown-S', () => this.moveCursor(1));
    keyboard?.on('keydown-ENTER', (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.repeat) return;
      audio.unlock();
      this.confirm();
    });
    keyboard?.on('keydown-M', () => {
      audio.unlock();
      audio.toggleMute();
    });
    keyboard?.once('keydown', () => audio.unlock());
    this.input.once('pointerdown', () => audio.unlock());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.rigs?.volt.destroy();
      this.rigs?.titan.destroy();
      this.fx?.destroy();
    });

    this.renderCursor();
  }

  private buildBackground(): void {
    const { width, height } = this.scale;
    const g = this.add.graphics();
    g.fillGradientStyle(0x0e1723, 0x0b121c, 0x101d2e, 0x0b121c, 1);
    g.fillRect(0, 0, width, height);

    // 右侧舞台大背板：工业暗色面板与几何分隔线，把菜单与角色舞台区分开
    g.fillStyle(0x0d1622, 0.8);
    g.fillRect(632, 0, width - 632, height);
    g.fillStyle(ART.voltBlue, 0.32);
    g.fillRect(632, 72, 1, 556);

    // 细几何网格（低透明度，不抢主体）
    g.lineStyle(1, ART.deepNavy, 0.65);
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height);
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y);

    // 顶部与底部细横梁
    g.fillStyle(0x162230, 1);
    g.fillRect(0, 0, width, 34);
    g.fillRect(0, height - 20, width, 20);
    g.fillStyle(ART.voltCyan, 0.55);
    g.fillRect(76, 32, 160, 2);
  }

  private buildShowcaseStage(): void {
    const stageX = 948;
    const floorY = 556;
    const cy = floorY - 156;

    // 背景反应炉装饰环（左青右紫呼应两名角色）
    const halo = this.add.graphics();
    halo.fillStyle(ART.voltBlue, 0.07);
    halo.fillCircle(stageX, cy, 220);
    halo.lineStyle(14, 0x1d2b3c, 1);
    halo.strokeCircle(stageX, cy, 196);
    halo.lineStyle(2, ART.voltCyan, 0.45);
    halo.arc(stageX, cy, 190, Math.PI * 0.6, Math.PI * 1.42, false);
    halo.strokePath();
    halo.lineStyle(2, ART.titanPurple, 0.45);
    halo.arc(stageX, cy, 190, -Math.PI * 0.42, Math.PI * 0.4, false);
    halo.strokePath();
    halo.lineStyle(1, ART.steelBlueGray, 0.6);
    halo.strokeCircle(stageX, cy, 166);

    // 舞台金属高台（复用模块金属地板纹理）
    if (this.textures.exists('mod_floor')) {
      this.add.tileSprite(stageX - 256, floorY, 512, 96, 'mod_floor').setOrigin(0, 0);
    }
    const stageG = this.add.graphics();
    stageG.fillStyle(0x0a1018, 1);
    stageG.fillRect(stageX - 276, floorY + 96, 552, 30);
    stageG.fillStyle(0x1d2b3c, 1);
    stageG.fillRect(stageX - 266, floorY - 8, 532, 8);
    stageG.fillStyle(0x6d849c, 0.6);
    stageG.fillRect(stageX - 256, floorY, 512, 2);
    // 两侧立柱灯槽
    for (const [px, color] of [[stageX - 256, ART.voltCyan], [stageX + 256, ART.titanPurple]] as const) {
      stageG.fillStyle(0x162230, 1);
      stageG.fillRect(px - 10, floorY - 300, 20, 300);
      stageG.fillStyle(color, 0.7);
      stageG.fillRect(px - 2, floorY - 284, 4, 260);
    }

    this.haloGfx = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);

    this.rigs = {
      volt: new FighterRig(this, 'VOLT', stageX - 118, floorY, 12),
      titan: new FighterRig(this, 'TITAN', stageX + 118, floorY, 12),
    };
    this.fx = new BattleEffects(this, 16);
  }

  override update(time: number, delta: number): void {
    const s = time / 1000;
    // 背景慢速旋转刻度环
    if (this.haloGfx) {
      this.haloGfx.clear();
      const cx = 948;
      const cy = 400;
      this.haloGfx.lineStyle(1.5, ART.steelBlueGray, 0.45);
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 6; i++) {
        const a = s * 0.18 + (i / 6) * Math.PI * 2;
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * 148, cy + Math.sin(a) * 148));
      }
      this.haloGfx.strokePoints(pts, true);
    }

    if (!this.rigs || !this.fx) return;
    const voltDemo = this.demoPose(s, 'VOLT', 0);
    const titanDemo = this.demoPose(s, 'TITAN', 2.4);

    this.rigs.volt.update(time, delta, this.rigFrame('VOLT', 830, 556, 1, voltDemo));
    this.rigs.titan.update(time, delta, this.rigFrame('TITAN', 1066, 556, -1, titanDemo));

    this.triggerDemoFx(0, 830, voltDemo, ART.voltCyan, 1);
    this.triggerDemoFx(1, 1066, titanDemo, ART.titanPurple, -1);

    this.fx.update(Math.min(delta, 50) / 1000);
  }

  private rigFrame(fighter: FighterKind, x: number, y: number, facing: 1 | -1, d: DemoState): RigFrame {
    return {
      fighter,
      x,
      y,
      vx: d.vx,
      vy: d.vy,
      facing,
      grounded: d.grounded,
      state: d.state,
      stateTime: d.stateTime,
      attack: d.attack,
      attackSpeed: 1,
      invulnerable: d.invulnerable,
      scale: 1.22,
    };
  }

  private demoPose(timeSec: number, fighter: FighterKind, offset: number): DemoState {
    const cycle = Math.floor((timeSec + offset) / 3.2);
    const local = timeSec + offset - cycle * 3.2;
    const variant = cycle % 4;
    const cfg = FIGHTER_STATS[fighter];

    if (variant === 0 && local > 0.8 && local < 2.4) {
      return this.attackWindow(local - 0.8, 'LIGHT', 1, cfg.light.windup, cfg.light.active, cfg.light.recovery);
    }
    if (variant === 1 && local > 0.9 && local < 2.7) {
      return this.attackWindow(local - 0.9, 'HEAVY', 0, cfg.heavy.windup, cfg.heavy.active, cfg.heavy.recovery);
    }
    if (variant === 2 && local > 1.0 && local < 2.5) {
      const dodgeTime = local - 1.0;
      if (dodgeTime < cfg.dodgeDuration) {
        const speed = cfg.dodgeSpeed * (1 - (dodgeTime / cfg.dodgeDuration) ** 3);
        return { state: 'DODGE', stateTime: dodgeTime, attack: null, grounded: true, vx: fighter === 'VOLT' ? -speed : speed, vy: 0, invulnerable: true };
      }
      return { state: 'BLOCK', stateTime: local - 1.5, attack: null, grounded: true, vx: 0, vy: 0, invulnerable: false };
    }
    if (variant === 3 && local > 1.0 && local < 2.8) {
      return this.attackWindow(local - 1.0, 'LIGHT', 3, cfg.light.windup, cfg.light.active, cfg.light.recovery);
    }
    return { state: 'IDLE', stateTime: local, attack: null, grounded: true, vx: 0, vy: 0, invulnerable: false };
  }

  private attackWindow(elapsed: number, kind: 'LIGHT' | 'HEAVY', stage: number, windup: number, active: number, recovery: number): DemoState {
    let phase: AttackPhase = 'WINDUP';
    let stateTime = elapsed;
    if (elapsed < windup) {
      phase = 'WINDUP';
      stateTime = elapsed;
    } else if (elapsed < windup + active) {
      phase = 'ACTIVE';
      stateTime = elapsed - windup;
    } else {
      phase = 'RECOVERY';
      stateTime = elapsed - windup - active;
    }
    if (stateTime > (phase === 'RECOVERY' ? recovery : 99)) {
      return { state: 'IDLE', stateTime, attack: null, grounded: true, vx: 0, vy: 0, invulnerable: false };
    }
    return {
      state: kind,
      stateTime,
      attack: { kind, stage, phase },
      grounded: true,
      vx: 0,
      vy: 0,
      invulnerable: false,
    };
  }

  private triggerDemoFx(slot: number, x: number, d: DemoState, color: number, facing: 1 | -1): void {
    if (!this.fx || !d.attack) {
      this.lastDemoPhase[slot] = '';
      return;
    }
    const key = `${d.attack.kind}:${d.attack.stage}:${d.attack.phase}`;
    const prev = this.lastDemoPhase[slot];
    this.lastDemoPhase[slot] = key;
    if (d.attack.phase === 'ACTIVE' && prev !== key) {
      const heavy = d.attack.kind === 'HEAVY';
      this.fx.slash(x, 490, facing, color, ART.energyWhite, heavy, d.attack.stage);
    }
  }

  private moveCursor(delta: number): void {
    this.cursor = Phaser.Math.Wrap(this.cursor + delta, 0, ITEMS.length);
    audio.uiMove();
    this.renderCursor();
  }

  private renderCursor(): void {
    this.labels.forEach((label, i) => {
      const active = i === this.cursor;
      label.setColor(active ? '#F4F7FF' : '#AEBBCB');
      this.indexTexts[i].setColor(active ? '#00D9FF' : '#6E839A');
      this.tagTexts[i].setColor(active ? '#00D9FF' : '#7E93AB');
      const bg = this.cardBgs[i];
      const drawBg = bg.getData('drawBg') as ((v: boolean) => void) | undefined;
      drawBg?.(active);
    });
    this.hintText.setText(ITEMS[this.cursor].hint);
  }

  private confirm(): void {
    audio.uiSelect();
    ITEMS[this.cursor].action(this);
  }
}
