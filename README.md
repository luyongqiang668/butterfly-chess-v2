# 《蝴蝶棋 2.0》V1.0 冲关版（微信小游戏 + H5）

- **在线 H5 试玩（GitHub Pages）**：开启本仓库 Settings → Pages → Source 选择 `main` 分支 `/docs` 目录后访问 `https://luyongqiang668.github.io/butterfly-chess-v2/`
- **微信小游戏导入目录**：直接用微信开发者工具打开 [`dist/minigame/`](./dist/minigame/)（首包仅 601.6 KB，含 `game.js`、`game.json`、`project.config.json`、`app_config.json`、`game_systems_v1.json` 及 8 枚 2.5D/3D 棋子素材）
- **研发与美术规范**：[`DESIGN_AND_TECH_SPEC.md`](./DESIGN_AND_TECH_SPEC.md)

## 核心特性
- **V1.0 推广期零广告策略**：`ad_enabled = false`，内置 `AdManager` 四大广告槽位（`SL_SETTLEMENT_ROULETTE`、`SL_IN_GAME_HINT`、`SL_IN_GAME_UNDO`、`SL_BOSS_SKIP_OR_REVIVE`），支持 V2.0 一键热切、每日 15 次上限与无填充兜底零报错。
- **3 秒通关爽感闭环**：0.35s 绝杀慢动作顿帧聚光灯 → 双段重震与残存棋子爆金币 → 动态战绩红章 + 皮肤剪影 +12% 充能 + `[×2, ×3, ×5, ×3, ×2]` 指针倍率条 + 连胜火焰 → 400ms 无缝雨点落子切关。
- **30 关冲关曲线 & 6 大节点宝箱**：第 5/10/15/20/25/30 关节点宝箱、第 10 关 24h 卡皮巴拉试用、第 30 关永久解锁与毕业战绩海报、局内金橘彩蛋「宝」。
- **三层排行榜系统**：微信好友地图插旗榜（`wx.getFriendCloudStorage`）、地域省份战队榜、每周 30 人冲关小组赛。

## 本地开发与验证
```bash
npm install
npm run typecheck
npm run build
npx esbuild tests/rules.test.ts --bundle --platform=node --format=esm --outfile=tests/rules.test.mjs && node --test tests/rules.test.mjs
```
