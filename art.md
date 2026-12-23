# NEON RUSH — Art Direction & Visual Design

**Document:** `art.md`\
**Version:** 1.0.0\
**Project:** NEON RUSH\
**Engine:** Phaser 3\
**Rendering:** 2D Side-scrolling\
**Art Direction:** Premium Sci-Fi Arcade

***

# 1. 美术设计目标

NEON RUSH 是一款以未来工业设施为背景的 2D 科幻街机动作游戏。

整体美术需要呈现出：

- 精致、现代的科幻视觉效果。
- 清晰的角色轮廓和场景结构。
- 克制但有冲击力的霓虹能量效果。
- 具有工业质感的未来科技环境。
- 流畅、锐利、具有重量感的动作表现。

游戏不采用传统像素游戏风格，也不采用夸张的卡通风格。

## 1.1 核心美术定位

**Premium 2D Sci-Fi Arcade**

关键词：

- Futuristic Industrial
- Stylized Digital Illustration
- Geometric Design
- Controlled Neon Lighting
- Clean Silhouette
- Dynamic Combat VFX
- High Contrast Composition

## 1.2 风格限制

禁止出现：

- 8-bit / 16-bit Pixel Art。
- 低分辨率像素化角色。
- Q版卡通人物。
- 过度复杂的机械堆叠。
- 大面积无意义霓虹描边。
- 满屏随机粒子。
- 过度模糊的光晕。
- 不同素材之间明显不一致的透视和光照。
- 过度写实的照片拼贴。

***

# 2. 色彩体系

所有游戏素材必须遵守统一色彩规范。

## 2.1 基础环境色

| 名称              | HEX     | 用途   |
| :-------------- | :------ | :--- |
| Space Black     | #10151E | 场景暗部 |
| Industrial Dark | #202B38 | 金属结构 |
| Steel Blue Gray | #39485A | 工业设备 |
| Deep Navy       | #111D30 | 背景   |
| Light Gray      | #AEBBCB | 中性细节 |

## 2.2 角色与能量色

| 名称           | HEX     | 用途        |
| :----------- | :------ | :-------- |
| Volt Cyan    | #00D9FF | VOLT 主色   |
| Volt Blue    | #168BFF | VOLT 辅助色  |
| Titan Purple | #965BFF | TITAN 主色  |
| Titan Violet | #7138D8 | TITAN 辅助色 |
| Energy White | #F4F7FF | 能量核心高亮    |

## 2.3 功能强调色

| 名称            | HEX     | 用途    |
| :------------ | :------ | :---- |
| Reward Gold   | #F5C451 | 奖励和晶块 |
| Danger Red    | #FF5D72 | 危险和伤害 |
| Success Green | #65E6A5 | 成功反馈  |

## 2.4 色彩使用原则

1. 环境整体偏暗，角色和交互物品更加明亮。
2. 蓝色主要用于 VOLT 和蓝色能源装置。
3. 紫色主要用于 TITAN 和相位装置。
4. 白色用于能量高亮和重要命中反馈。
5. 黄色用于奖励和晶块，不应大量出现在环境中。
6. 红色只用于危险、警告和伤害反馈。

禁止让环境色与角色主色产生严重冲突。

***

# 3. 游戏视角与地图设计

## 3.1 视角

游戏统一采用：

**2D Side-scrolling Side View（横版侧视角）**

角色在二维平面中移动，主要沿水平方向探索。

第一阶段允许跳跃，但地图整体保持相对平坦。

不采用复杂的多层平台跳跃结构。

## 3.2 地图设计原则

第一阶段地图：

- 以横向走廊和独立房间为主体。
- 保留少量跳跃障碍和地面间隙。
- 通过门、机关和通道连接不同区域。
- 允许隐藏晶块和探索支线。
- 避免大量上下交错的平台。
- 确保主要路线清晰易懂。

第二阶段地图：

- 使用独立的平坦竞技场。
- 不设置复杂的平台结构。
- 不使用影响战斗公平性的地形障碍。
- 两名角色拥有对称的出生区域。
- 保留足够的横向移动空间。

## 3.3 第一阶段区域设计

### ENTRY ZONE

视觉定位：未来工业设施入口。

场景元素：

- 金属走廊。
- 自动门。
- 墙面指示灯。
- 少量管道。
- 蓝色引导灯。

视觉要求：

- 环境简洁。
- 不堆积大量机械。
- 让玩家能够迅速理解场景结构。

### ENERGY LAB

视觉定位：未来能源实验室。

场景元素：

- 能源容器。
- 实验设备。
- 金属实验台。
- 蓝色能源管线。
- 发光晶体。

视觉要求：

- 蓝色为主要强调色。
- 实验设备具有明确的几何结构。
- 晶块必须从环境中明显区分出来。

### PHASE CHAMBER

视觉定位：相位实验室。

场景元素：

- 紫色能源装置。
- 几何环形结构。
- 空间实验设备。
- 悬浮能量物体。
- 相位机关。

视觉要求：

- 紫色作为主要强调色。
- 使用几何形状体现空间科技感。
- 避免过多不规则装饰。

### MECHANICAL VAULT

视觉定位：大型机械储存设施。

场景元素：

- 重型机械。
- 工业储存设备。
- 金属箱体。
- 机械门。
- 能源管线。

视觉要求：

- 环境更厚重。
- 使用深灰色和蓝灰色。
- 通过机械体积变化体现区域差异。

### CORE ROOM

视觉定位：中央能源核心。

场景元素：

- 大型中央能源核心。
- 环形机械结构。
- 能源传输管线。
- 高亮晶体。
- 大型工业设备。

视觉要求：

- 五个区域中视觉最突出。
- 能源核心必须成为主要视觉焦点。
- 使用蓝白色高亮表现能量。
- 避免背景细节遮挡角色。

***

# 4. 场景素材规范

地图采用模块化素材制作，不直接依赖一张完整背景图。

## 4.1 地面素材

必须制作：

- 普通金属地板。
- 工业网格地板。
- 能源地板。
- 地板边缘。
- 地面接缝。
- 地面装饰线条。

要求：

- 可以无缝拼接。
- 材质和光照保持统一。
- 不出现明显重复纹理。
- 不使用过于强烈的地面发光效果。

## 4.2 墙体素材

必须制作：

- 普通工业墙面。
- 墙面转角。
- 墙面连接结构。
- 自动门。
- 机械门。
- 墙面管道。
- 墙面能源灯。

要求：

- 模块化。
- 连接位置自然。
- 结构边缘清晰。
- 不同墙体素材可以组合使用。

## 4.3 场景装饰素材

包括：

- 实验台。
- 能源容器。
- 控制面板。
- 机械装置。
- 管道。
- 灯具。
- 警告标识。
- 储存箱。
- 能源核心。

所有装饰素材必须明确区分：

1. 纯装饰对象。
2. 可交互对象。
3. 具有碰撞的障碍物。

不要让纯装饰素材意外参与物理碰撞。

***

# 5. 角色美术设计

## 5.1 VOLT

角色定位：高速型剑士。

视觉特征：

- 轻型未来装甲。
- 流线型身体结构。
- 蓝青色能源剑。
- 明显的速度感。
- 相对纤细的轮廓。

主色：

- \#00D9FF
- \#168BFF
- \#F4F7FF

动作表现：

- 快速启动。
- 连贯的攻击动作。
- 较短的攻击前摇。
- 轻盈的闪避动作。
- 清晰的蓝色剑刃轨迹。

## 5.2 TITAN

角色定位：力量型剑士。

视觉特征：

- 重型未来装甲。
- 宽厚的身体轮廓。
- 紫色重型巨剑。
- 更厚重的机械结构。
- 强烈的力量感。

主色：

- \#965BFF
- \#7138D8
- \#F4F7FF

动作表现：

- 明显的攻击蓄力。
- 更大的剑刃动作。
- 较强的攻击冲击感。
- 更明显的受击反馈。
- 较厚重的紫色剑刃轨迹。

## 5.3 角色素材要求

每个角色至少需要：

- Idle。
- Run。
- Jump。
- Fall。
- Light Attack。
- Heavy Attack。
- Dodge。
- Guard。
- Hurt。
- Defeat。

角色动作必须保持：

- 统一比例。
- 统一身体结构。
- 统一武器尺寸。
- 统一光照方向。
- 统一轮廓特征。

角色动画不能通过简单旋转静态图片代替。

***

# 6. 武器设计

## VOLT Energy Blade

特点：

- 细长剑身。
- 蓝青色能源核心。
- 锐利的几何轮廓。
- 轻量化机械握柄。
- 明亮但克制的能量边缘。

攻击轨迹：

- 细长弧形。
- 速度快。
- 轨迹短暂。
- 使用蓝白色高亮。

## TITAN Heavy Energy Sword

特点：

- 宽大的剑身。
- 紫色能源核心。
- 厚重的机械结构。
- 更大的武器比例。
- 明显的重量感。

攻击轨迹：

- 宽大的弧形。
- 更强的视觉冲击。
- 较长的残留时间。
- 使用紫白色高亮。

武器必须与角色绑定，不设计战斗中拾取或切换武器的系统。

***

# 7. VFX 特效规范

整体特效方向：

**Premium Sci-Fi Energy VFX**

特效应具有明确的形状、运动方向和能量层次。

禁止使用大量随机粒子制造所谓的打击感。

## 7.1 Hit Spark

命中火花是战斗最重要的反馈之一。

视觉结构：

1. 中心高亮白色闪光。
2. 少量尖锐能量碎片。
3. 短暂的能量线条。
4. 快速消散的外围光效。

要求：

- 不能像传统烟花。
- 不能像廉价黄色爆炸。
- 不使用过多圆形光点。
- 不遮挡角色和战斗信息。
- 轻攻击与重攻击使用不同强度。

建议持续时间：

- 普通命中：100–160ms。
- 重攻击命中：150–220ms。
- 强烈碰撞：180–260ms。

## 7.2 Sword Trail

VOLT：

- 蓝青色。
- 细长。
- 锐利。
- 快速消散。

TITAN：

- 紫色。
- 宽厚。
- 更强的亮度变化。
- 更明显的拖尾。

## 7.3 Crystal Pickup

晶块收集效果：

1. 晶块短暂高亮。
2. 周围出现少量几何粒子。
3. 粒子向中心聚集。
4. 出现短暂的环形能量反馈。
5. 晶块消失并触发 UI 反馈。

颜色：

- 蓝色能源晶块。
- 紫色相位晶块。
- 黄色防护晶块。

## 7.4 Dash Effect

闪避效果：

- 角色短暂残影。
- 方向性光线。
- 少量向后散开的粒子。
- 快速淡出。

不应形成大面积遮挡。

## 7.5 Guard Effect

格挡效果：

- 几何形能量屏障。
- 接触位置出现白色高亮。
- 向外扩散的短暂冲击波。
- 使用角色对应的蓝色或紫色。

***

# 8. UI 美术设计

UI 定位：

**Minimal Futuristic Interface**

设计原则：

- 深色面板。
- 细线框。
- 几何分隔。
- 简洁无衬线字体。
- 克制的颜色强调。
- 清晰的数字和信息层级。

需要制作：

- 主菜单。
- 游戏模式选择。
- 玩家状态栏。
- 生命值显示。
- 晶块数量显示。
- 属性成长界面。
- 游戏暂停界面。
- 结算界面。
- 双人对战 HUD。

禁止：

- 所有按钮都发光。
- 大量装饰性边框。
- 过度复杂的背景图案。
- 难以阅读的科幻字体。
- 不必要的动态动画。

***

# 9. 地图技术规范

## 9.1 基础参数

| 项目      | 规格             |
| :------ | :------------- |
| 游戏引擎    | Phaser 3       |
| 地图编辑器   | Tiled          |
| 地图格式    | JSON           |
| 游戏视角    | 2D Side View   |
| 基础 Tile | 64 × 64 px     |
| 逻辑分辨率   | 1280 × 720     |
| 地图方向    | 横向             |
| 物理系统    | Arcade Physics |
| 摄像机     | 横向跟随           |
| 背景      | 多层视差滚动         |

以上参数属于首版建议值，可以根据实际素材密度调整。

## 9.2 地图图层

推荐图层：

```
Map
├── Background
├── Parallax
├── BackDecoration
├── Ground
├── Collision
├── Objects
├── Foreground
└── VFX
```

图层说明：

| Layer          | 作用      |
| :------------- | :------ |
| Background     | 远景背景    |
| Parallax       | 视差背景    |
| BackDecoration | 后方装饰    |
| Ground         | 地面和平台   |
| Collision      | 碰撞区域    |
| Objects        | 晶块、机关、门 |
| Foreground     | 前景遮挡    |
| VFX            | 动态视觉效果  |

## 9.3 视差背景

至少设计三层：

- Far Background：远处建筑和大型结构。
- Mid Background：中距离机械设备。
- Foreground：近距离装饰。

不同图层采用不同滚动速度，形成空间深度。

背景不能影响角色碰撞。

## 9.4 跳跃与地图结构

第一阶段允许跳跃。

但是地图不采用复杂平台跳跃设计。

允许：

- 跨越小型障碍。
- 跨越有限的地面间隙。
- 跳过低矮机械结构。
- 通过跳跃到达少量隐藏位置。

不建议：

- 大量连续高低平台。
- 高难度精确跳跃。
- 复杂的垂直迷宫。
- 将跳跃操作作为主要难度来源。

第二阶段竞技场不需要复杂跳跃地形。

***

# 10. AI 美术素材制作规范

AI 主要负责生成美术素材，而不是直接决定游戏地图逻辑。

推荐流程：

```
Art Direction
      |
      v
AI Asset Generation
      |
      v
Image Editing
      |
      v
Sprite Sheet / Texture Atlas
      |
      v
Tiled Map Assembly
      |
      v
Phaser Integration
      |
      v
Visual QA
```

## 10.1 AI 生成要求

所有 AI 提示词都必须包含：

- 统一的 NEON RUSH 美术风格。
- 明确的素材用途。
- 明确的视角。
- 明确的光照方向。
- 明确的颜色范围。
- 明确的背景要求。
- 明确的透明度要求（如需要）。
- 明确的素材尺寸或比例。

不要在一次生成中要求 AI 同时生成整张地图、角色和所有特效。

## 10.2 地图素材提示词模板

```
Create a premium 2D side-view sci-fi industrial
game environment asset for NEON RUSH.

Art direction:
Stylized high-quality digital illustration,
futuristic industrial architecture,
clean geometric construction,
controlled cyan energy lighting,
dark graphite and steel-blue materials.

Visual requirements:
Clear structural silhouette,
consistent perspective,
consistent light direction,
detailed but readable material surfaces,
clean edges,
professional game environment art.

Avoid:
Pixel art,
chibi style,
cartoon outlines,
photorealistic collage,
excessive neon glow,
random decorative details,
unnecessary text,
watermarks.

The asset must be suitable for a modular
2D side-scrolling game environment.
```

## 10.3 场景素材提示词

```
Create a modular futuristic industrial laboratory
environment asset for a premium 2D side-scrolling game.

The environment belongs to NEON RUSH.

Use dark metallic structures,
geometric industrial architecture,
cyan energy devices,
subtle emissive lighting,
clean stylized digital illustration.

Side-view composition.
Readable foreground and background separation.
Consistent scale and lighting.

Do not include characters.
Do not include UI.
Do not include text.
Do not use pixel art.
```

## 10.4 特效素材提示词

```
Create a premium sci-fi game VFX sprite sheet
for a futuristic energy sword impact.

Visual direction:
Sharp geometric energy fragments,
bright white impact core,
cyan and blue energy accents,
controlled glow,
high contrast,
fast directional motion.

The effect should look like a precise
energy collision rather than a cartoon explosion.

Requirements:
Transparent background,
consistent animation frames,
clear silhouette,
no text,
no watermark,
no background scene,
no pixel art.
```

***

# 11. 资源目录结构

推荐目录：

```
assets/
├── characters/
│   ├── volt/
│   │   ├── idle/
│   │   ├── run/
│   │   ├── jump/
│   │   ├── attack/
│   │   ├── dodge/
│   │   └── hurt/
│   │
│   └── titan/
│       ├── idle/
│       ├── run/
│       ├── jump/
│       ├── attack/
│       ├── dodge/
│       └── hurt/
│
├── weapons/
│   ├── volt_blade/
│   └── titan_sword/
│
├── environments/
│   ├── entry_zone/
│   ├── energy_lab/
│   ├── phase_chamber/
│   ├── mechanical_vault/
│   └── core_room/
│
├── tilesets/
│   ├── ground/
│   ├── walls/
│   ├── platforms/
│   └── industrial/
│
├── objects/
│   ├── crystals/
│   ├── machines/
│   ├── doors/
│   └── interactables/
│
├── vfx/
│   ├── hit_spark/
│   ├── sword_trail/
│   ├── crystal_pickup/
│   ├── dash/
│   └── guard/
│
├── backgrounds/
│   ├── far/
│   ├── middle/
│   └── foreground/
│
├── ui/
│   ├── hud/
│   ├── menu/
│   ├── icons/
│   └── panels/
│
└── audio/
```

***

# 12. 美术验收标准

所有素材进入正式项目之前，必须通过以下检查。

## 12.1 风格一致性

- 是否符合 Premium 2D Sci-Fi Arcade？
- 是否使用统一色彩体系？
- 是否具有统一光照方向？
- 是否符合横版侧视角？
- 是否存在明显的像素风或卡通风格混入？

## 12.2 地图质量

- 地板能够自然拼接。
- 墙体连接位置正确。
- 装饰物没有意外遮挡角色。
- 碰撞区域准确。
- 背景层次清晰。
- 地图路线容易辨认。
- 不存在无意义的装饰堆叠。

## 12.3 角色质量

- VOLT 和 TITAN 轮廓明显不同。
- 武器尺寸合理。
- 动作连续。
- 动画帧没有明显抖动。
- 攻击方向清晰。
- 角色在不同背景下都能辨认。

## 12.4 特效质量

- 特效形状清晰。
- 粒子运动方向明确。
- 不存在过度光污染。
- 不遮挡角色和 UI。
- 轻重攻击反馈有明显区别。
- 特效播放完成后及时清理。

***

# 13. 开发优先级

建议按以下顺序制作：

| 优先级 | 内容                      | 目的     |
| :-- | :---------------------- | :----- |
| P0  | 美术风格测试图                 | 确认整体风格 |
| P0  | 基础地板和墙体                 | 建立地图基础 |
| P0  | VOLT / TITAN 角色         | 确认角色视觉 |
| P1  | 第一阶段环境素材                | 搭建探索地图 |
| P1  | 基础 UI                   | 建立交互界面 |
| P1  | Hit Spark 和 Sword Trail | 建立战斗反馈 |
| P2  | 复杂场景装饰                  | 丰富环境   |
| P2  | 完整动画                    | 提升动作质量 |
| P2  | 动态光照与环境特效               | 提升整体表现 |

## 第一阶段验收目标

首先完成一个小型垂直切片（Vertical Slice）：

- 一个完整的实验室场景。
- 一套可拼接地板和墙壁。
- 一个 VOLT 角色。
- 一个晶块收集物。
- 一套基础 UI。
- 一套晶块收集特效。
- 一个可实际运行的 Phaser 场景。

只有这个场景达到预期质量，才开始批量制作其他区域。

***

# 14. 最终美术原则

NEON RUSH 的美术必须始终遵循以下原则：

1. **清晰优先于复杂。** 场景和角色必须容易辨认。
2. **统一优先于丰富。** 不允许不同素材各自使用完全不同的美术风格。
3. **克制优先于堆砌。** 霓虹和粒子只用于强调重要信息。
4. **动作优先于装饰。** 战斗特效不能影响玩家判断。
5. **可玩性优先于画面。** 美术素材必须服务于地图结构和游戏操作。

**最终目标：让 NEON RUSH 看起来像一款具有完整视觉体系的现代 2D 科幻街机游戏，而不是一堆独立 AI 图片拼接而成的小游戏。**
