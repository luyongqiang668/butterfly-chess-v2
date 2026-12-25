# 《蝴蝶棋 2.0》后端服务与运营管理后台部署指南

本后端基于 **Node.js 22 原生内置 SQLite (`node:sqlite`)** 实现，**零额外第三方运行时依赖**，开箱即用，同时承载：
1. **游戏云端数据 API**（微信/游客登录、存档云同步、对局战绩、PRD 5.1 埋点入库、省份/周榜聚合排行、好友约战房）。
2. **可视化运营管理后台 (`/admin`)**（经营概览与 7 日趋势/30 关漏斗图、玩家资产发奖/封禁/CSV 导出、房间与战绩监控、埋点日志流、V1.0/V2.0 广告热切与公告热更、操作审计日志）。
3. **H5 预览版静态托管 (`/`)**（自动连接同源后端 API 实时同步）。

---

## 一、本地一键启动（需 Node.js >= 22.5）

```bash
npm install
npm run build
npm run server
```

启动后即可在本地浏览器访问：
- **运营管理后台**：`http://localhost:3200/admin`
- **H5 游戏前台（已连通云端）**：`http://localhost:3200/`
- **健康检查**：`http://localhost:3200/api/health`

默认管理员账号（首次启动自动初始化，可通过环境变量覆盖）：
- 账号：`admin`
- 密码：`butterfly2026`

---

## 二、云服务器 Docker 一键部署（腾讯云 / 阿里云轻量服务器）

```bash
# 1. 克隆仓库并进入目录
git clone https://github.com/luyongqiang668/butterfly-chess-v2.git
cd butterfly-chess-v2

# 2. 修改管理员密码与会话密钥后启动（推荐写入 .env 文件）
export ADMIN_PASSWORD="请改成强密码"
export ADMIN_JWT_SECRET="请改成32位以上随机密钥"
docker compose up -d --build
```

SQLite 数据库文件会持久化保存在宿主机 `./server/data/butterfly_chess.sqlite`，容器重建数据不会丢失。

---

## 三、接入微信小游戏（线上正式环境）

1. **配置 HTTPS 域名**：在云服务器通过 Nginx / Caddy 为 `3200` 端口配置 HTTPS 证书（例如 `https://api.yourdomain.com`）。
2. **微信公众平台配置合法域名**：
   - 登录 [微信公众平台](https://mp.weixin.qq.com/) → **开发管理 → 开发设置 → 服务器域名**
   - 在 `request 合法域名` 中添加 `https://api.yourdomain.com`。
3. **填写前端后端地址**：
   - 编辑 `src/config/app_config.json`，将 `"api_base_url"` 设为 `"https://api.yourdomain.com"`。
   - 重新执行 `npm run build:minigame`，在微信开发者工具中上传即可启用真实云端同步与远程配置热更。
4. **开启真实微信 OpenID 登录**：
   - 在服务器环境变量中配置 `WECHAT_APPID` 和 `WECHAT_APPSECRET`，`/api/auth/login` 会自动调用微信 `jscode2session` 换取真实 `openid`。

---

## 四、核心 API 清单

### 游戏客户端 API（公开）
| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/health` | 服务健康状态、玩家数与对局总数 |
| `GET` | `/api/config` | 远程热更配置（V1.0/V2.0 `ad_enabled`、4 个广告位 ID、每日上限、维护开关与公告） |
| `POST` | `/api/auth/login` | 微信 `wx.login` / 游客登录，返回 `playerId` 与最新配置 |
| `PUT` | `/api/player/:id/sync` | 同步玩家完整存档（金币、段位、30 关冲关星级、12 关残局星级、皮肤、道具） |
| `POST` | `/api/matches` | 上报单局战绩（模式、关卡、胜负、星级、连跳数、金币） |
| `POST` | `/api/analytics/events` | 批量上报 PRD 5.1 埋点事件 |
| `GET` | `/api/leaderboard?type=province\|weekly\|top` | 获取真实聚合排行榜 |
| `POST` | `/api/rooms` & `/api/rooms/:code/join` | 创建/加入好友实时联机房（分配房主 Seat 1 / 好友 Seat 2） |
| `POST` | `/api/rooms/:code/start` & `/move` | 同步开局与服务端权威校验落子/连跳吃子 |
| `POST` | `/api/rooms/:code/emote` / `resign` / `rematch` | 局内实时表情同步、认输结算与双方一键再来一局 |
| `GET` | `/api/rooms/:code/stream` | SSE 实时事件推送流（Web <20ms 即时同步，小程序自动轮询降级） |

### 运营管理后台 API（需 `Authorization: Bearer <token>`）
| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/api/admin/login` | 管理员登录签发 HMAC Token |
| `GET` | `/api/admin/overview` | 核心经营 KPI、7 日趋势图、30 关通关漏斗、皮肤热度分布 |
| `GET` / `PATCH` | `/api/admin/players` / `/:id` | 玩家搜索、金币/道具发放、皮肤解锁、封禁/解封 |
| `GET` | `/api/admin/export/players.csv` | 导出玩家全量运营 CSV 报表 |
| `GET` | `/api/admin/matches` | 查询全服对局战绩流水 |
| `GET` / `DELETE` | `/api/admin/rooms` / `/:code` | 查看活跃约战房并支持强制关闭异常房间 |
| `GET` | `/api/admin/analytics` | 查看 PRD 5.1 实时埋点分布与明细流 |
| `GET` / `PUT` | `/api/admin/config` | 远程热切 V1.0 零广告 ↔ V2.0 广告变现、修改广告位 ID 与维护开关 |
| `GET` / `POST` / `DELETE` | `/api/admin/announcements` | 运营公告发布与下线 |
| `GET` | `/api/admin/audit-logs` | 管理员敏感操作审计日志 |
