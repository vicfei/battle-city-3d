# 坦克大战 3D（Battle City 3D）

> 1985 年 FC 经典的 3D 重制——在浏览器里进行在线组队坦克战。

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)
![Made with three.js](https://img.shields.io/badge/made%20with-three.js-white)

**🚧 状态：设计已定稿，M1（单机核心）开发中。进度见 [milestones](https://github.com/vicfei/battle-city-3d/milestones)。**

![游戏画面预览](docs/assets/preview-hero.png)

<sub>预览图由 [`preview/`](preview) 生成——设计阶段的渲染示意；随里程碑推进将被真实游戏截图替换。</sub>

基于 [three.js](https://threejs.org/) 重制南梦宫《坦克大战》（Battle City，1985）：守住基地老鹰、消灭 20 辆敌方坦克、捡道具——可以单人玩，也可以和朋友各自用笔记本电脑组队玩。整个游戏只有**一个轻量 Node 进程**、**零美术资源**——坦克、砖墙、音效全部由代码程序化生成。

## 特性

- 🎮 **忠实原版的玩法**——网格化坦克移动、按 1/4 格逐块碎裂的砖墙、钢墙、子弹对撞相消、火力升级
- 🌐 **在线组队**——一人建房得 4 位房间码，另一人输码加入，两台笔记本并肩守基地（服务器权威演算，不掉同步、不可作弊）
- 👤 **内置单人模式**——单人房间即是完整游戏；还可加一个 **Bot 队友**，一个人就能测试双人机制
- 🧊 **3D 表现，2D 灵魂**——玩法是纯 2D 俯视模拟（与原版一致），three.js 以低多边形 3D 呈现：爆炸、弹道拖尾、护盾特效
- 🎵 **芯片音乐，实时合成**——开场曲、关卡 BGM、开火/命中/爆炸音效全部由 WebAudio API 合成，仓库里没有一个音频文件
- 🪶 **轻量服务器**——约 60MB 内存，无数据库，运行时不需要 `node_modules`，最小的 VPS 都跑得动

![战斗特写](docs/assets/preview-closeup.png)

## 🤖 看 AI 打一局

两辆玩家坦克全部由内置 Bot AI 驾驶，完整协作打穿第 1 关——由真实模拟器录制、同一套渲染器回放。

![AI 协作通关演示](docs/assets/demo.gif)

演示本质上是一份紧凑的快照日志（`src/client/public/demo.json`，不到 0.5MB），由 `replay.html` 播放：本地 `npm start` 后打开 <http://localhost:8410/replay.html> 即可交互观看——点击暂停、`1`/`2` 调速、`R` 重放。同一套 Bot 驱动器（`src/shared/sim/bot.ts`）之后也会用于游戏内的 AI 队友位（#12）；演示可用 `npm run record-demo && npm run capture-demo` 一键重录。

## 快速开始

需要 Node.js ≥ 20。

```bash
git clone https://github.com/vicfei/battle-city-3d.git
cd battle-city-3d
npm install
npm run build   # 构建客户端（Vite）+ 服务端（esbuild）
npm start       # → http://localhost:8410
```

在任意现代浏览器打开 `http://<服务器IP>:8410`。

### 和朋友一起玩

1. 玩家 1 打开网站**创建房间**，得到一个 4 位房间码。
2. 玩家 2 在另一台笔记本上打开网站，**输入房间码加入**。
3. 任一玩家点**开始**，3 秒倒计时后开战。

一个人玩？建房直接开始，无需等待。也可以加一个 **Bot 队友**顶替 2P 位。断线有宽限：60 秒内凭房间码重连，坦克还在原地。

### 操作

两名玩家键位相同——各自用自己的键盘。

| 动作 | 按键 |
|------|------|
| 移动 | 方向键 / WASD |
| 开火 | 空格 / J |

## 文档

- 🇨🇳 [设计文档（简体中文）](docs/zh-CN/DESIGN.md)（本文档）
- 🇺🇸 [Design document (English)](docs/DESIGN.md) · [English README](README.md)

## 路线图

| 里程碑 | 范围 |
|--------|------|
| [M1 — 单机核心](https://github.com/vicfei/battle-city-3d/milestones) | 2D 模拟、three.js 渲染、敌人 AI、第 1 关、6 种道具、HUD、基础音效 |
| M2 — 在线组队 | 房间与大厅、15Hz 快照 + 插值、Bot 队友 |
| M3 — 打磨 | 客户端预测、断线重连、BGM 与完整音效、演出效果 |
| M4 — 发布 1.0 | 模拟层单元测试、部署套件（systemd）、发布打磨 |

开发采用 **issue 驱动**：每个工作单元都是一个[跟踪中的 issue](https://github.com/vicfei/battle-city-3d/issues)，代码通过关联 issue 的 PR 合入。

## 参与贡献

欢迎提 PR！

1. 挑一个开放 issue（或[新开一个](https://github.com/vicfei/battle-city-3d/issues/new)）。
2. 从 `main` 拉分支（`feat/…`、`fix/…`），改动聚焦在该 issue 上。
3. 提交引用 issue 的 PR（`Closes #N`）；有测试后 `npm test` 须全绿。

本仓库工作语言为英文（代码、提交、issue、PR），中文翻译放在 `docs/zh-CN/`。

## 法律声明

本项目为非商业性粉丝重制，出于学习与情怀目的制作。《坦克大战》（Battle City）是南梦宫（Namco）的商标；本项目与南梦宫无任何隶属或合作关系。本仓库中的全部代码与程序化资源均为原创。

## 许可证

[MIT](LICENSE)
