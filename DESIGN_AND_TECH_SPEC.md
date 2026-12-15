# 《蝴蝶棋 2.0》微信小游戏研发与美术落地规范

本文档与工程代码（`/home/antigravity/butterfly-chess/`）100% 同步，覆盖 750rpx 棋盘坐标矩阵、防误触触摸热区、美术切图规范、PRD 5.1 埋点表与微信开发者工具导入指南。

---

## 1. 750rpx 棋盘坐标矩阵与防误触规范

设计基准：宽 `750 rpx`，棋盘容器 `750 × 820 rpx`，棋子视觉直径 `76 rpx`（375px 手机屏幕下为 `38 px`），触摸热区半径 `48 rpx`（`96 × 96 rpx` = `48 × 48 px`，超过 PRD ≥ 44px 标准），并通过 Voronoi 最近点判定彻底杜绝咽喉区误触。

| 排位 | 区域 | 节点 ID | X 坐标 (rpx) | Y 坐标 (rpx) | 横向间距 (rpx) | 防误触说明 |
| --- | --- | --- | --- | --- | --- | --- |
| Row 0 | 上三角底边 | `0, 1, 2` | `89, 375, 661` | `66` | `286` | 外框主轮廓线（8.5 rpx 凹槽） |
| Row 1 | 上三角中排 | `3, 4, 5` | `175, 375, 575` | `184` | `200` | 平滑过渡翼宽 |
| Row 2 | **上咽喉区** | `6, 7, 8` | `261, 375, 489` | `300` | **`114` (+18.8%)** | 相对严格等比三角形（96 rpx）拓宽 18.8%，375px 屏下间距 57px，零粘连 |
| Row 3 | **中心枢纽** | `9` | `375` | `410` | — | 视觉权重 +30%（直径 64 rpx 罗盘星芒卡槽） |
| Row 4 | **下咽喉区** | `10, 11, 12` | `261, 375, 489` | `520` | **`114` (+18.8%)** | 与 Row 2 镜像防误触拓宽 |
| Row 5 | 下三角中排 | `13, 14, 15` | `175, 375, 575` | `636` | `200` | 平滑过渡翼宽 |
| Row 6 | 下三角底边 | `16, 17, 18` | `89, 375, 661` | `754` | `286` | 外框主轮廓线 |

---

## 2. 四套商业化主题切图与包体预算

所有棋子切图规格统一为 **`192 × 192 px`** 透明背景 RGBA（2× Retina 清晰度），内置 2.5D/3D 徽章底座与外圈防锯齿羽化。

| 主题 ID | 主题名称 | 上方攻方素材 | 下方守方素材 | 商业化解锁策略 | PNG 大小 | WebP 大小 |
| --- | --- | --- | --- | --- | --- | --- |
| `fruit` | 01 经典水果 | `fruit_top`（红草莓） | `fruit_bottom`（绿猕猴桃） | 默认免费 | 120.8 KB | 21.8 KB |
| `pet` | 02 萌宠潮玩 | `pet_top`（卡皮巴拉） | `pet_bottom`（呆萌小鳄鱼） | 3次激励视频 / 2位好友助力 / 600金币 / 7日签到 | 89.9 KB | 12.9 KB |
| `guochao` | 03 国潮福运 | `guochao_top`（柿柿如意） | `guochao_bottom`（步步高升） | ¥18 限时直购 / 1200金币 / 战令 Lv.5 | 128.1 KB | 23.1 KB |
| `dessert` | 04 夏日甜品 | `dessert_top`（草莓冰淇淋） | `dessert_bottom`（抹茶大福） | 战令 Lv.3 / 3次广告 / 800金币 | 104.7 KB | 17.6 KB |

- **合计资产体积**：8 枚棋子 WebP 共 **75.5 KB**，PNG 共 **443.4 KB**；完整微信小游戏首包（含 `game.js` + 配置 + 全部 8 枚 PNG）约 **~500 KB**，远低于微信 4 MB 首包上限。

---

## 3. PRD 5.1 数据埋点接口（`src/systems/Analytics.ts`）

| 事件 ID | 触发时机 | 上报字段 |
| --- | --- | --- |
| `game_start` | 棋盘初始化完成 | `mode`, `skin_id`, `puzzle_id` |
| `ad_show` | 触发激励视频（悔棋/提示/双倍结算/解锁皮肤） | `ad_scene`, `skin_id` |
| `combo_jump` | 局内发生 ≥ 2 次连跳吃子 | `combo_count`, `player`, `skin_id` |
| `skin_unlock` | 成功解锁新皮肤 | `skin_id`, `unlock_source` (`ad`/`invite`/`coins`/`purchase`/`pass`/`checkin`) |
| `game_end` | 对局结算完成 | `mode`, `result`, `turns`, `captures`, `max_combo`, `duration_sec`, `skin_id` |

---

## 4. 微信开发者工具导入与真机发布步骤

1. **构建双端产物**：
   ```bash
   cd /home/antigravity/butterfly-chess
   npm run build
   ```
2. **导入微信开发者工具**：
   - 打开「微信开发者工具」→ 选择 **小游戏** → 项目目录指向 `dist/minigame/`。
   - 测试阶段可直接使用 `project.config.json` 中内置的 `touristappid`（游客模式），提审前替换为正式小游戏 `AppID`。
3. **接入正式流量主与米大师支付**：
   - 在 `src/platform/WeChatAdapter.ts` 中将 `adunit-butterfly-chess-v2-demo` 替换为微信公众平台申请的激励视频 `adUnitId`。
   - 接入正式 IAP 时，将 `ShopScene.ts` 中的模拟直购替换为服务端下单 + `wx.requestMidasPayment`。
