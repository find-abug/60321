# 60321

移动端优先的车站候车信息 H5：对标 12306 一类车站大屏，但强调 **最新（近实时刷新）**、**全天车次**、**检票/正晚点实时态**。

> 仅供学习 / 个人查询展示。请控制请求频率与用途；12306 无长期稳定的面向公众开放商业 API。

## 一键启动（Mock 全流程）

前置：Node.js ≥ 18

```bash
# 根目录
npm run install:all
npm run dev
```

- API：http://localhost:3001  
- H5：http://localhost:5173   （hash 路由，Vite 代理 `/api` → 后端）

分别启动：

```bash
npm run dev:api
npm run dev:h5
```

默认 `DATA_PROVIDER=mock`，选择「北京」等大站可看到 **05:10–23:40** 量级的全天车次（明显超过 8 小时窗口）。

## 架构说明

### 为什么前端不直连 12306？

- 浏览器会暴露跨域、鉴权、风控与 Cookie 细节
- 官方无稳定公众商业 API，直连易被封禁且难维护
- 本项目约定：**前端只请求自家 `/api`**；上游拉取、清洗、缓存、全天聚合全部在后端完成

### 如何保证「最新」？

| 策略 | 实现 |
|------|------|
| 短缓存 | `CACHE_TTL_SECONDS=30~60`（默认 45s） |
| 手动刷新 | 大屏页「刷新」按钮 → `refresh=1` 强制穿透缓存 |
| 自动刷新 | 页面在前台时每 **60 秒**静默拉一次 |
| 时间戳 | 响应必带 `updatedAt`，前端展示「更新于 HH:mm:ss」 |
| 状态近实时 | Mock/聚合层按当前时刻重算检票/停止检票等 |

### 如何保证「全天」？

- 后端一次返回该站选定日期 **00:00–23:59** 全部出发/到达车次
- 若真实上游分页：`RealProvider` 自动翻页聚合 → 去重（`trainCode + departDateTime`）→ 按时间排序
- 前端默认筛选项为 **全天**；另可筛「即将发出 / 上午 / 下午 / 晚间 / 车次类型」

### 上游故障容错

- `CacheProvider`：上游失败时返回最近成功缓存，`stale=true` + `staleReason`
- 前端提示「当前为缓存数据，更新于 xxx」
- 无数据文案区分：暂无大屏数据 / 上游不可用 / 车站名无法识别（附建议）

## 接口文档

### `GET /api/health`

返回后端与缓存新鲜度：`lastSuccessAt`、`cacheAgeSeconds`、命中统计等。

### `GET /api/stations`

按拼音首字母分组的**全国车站**列表（来自 12306 官方 `station_name.js`，当前约 3375 站）+ `hot` 热门站 + `total`。

更新车站数据：

```bash
# 下载官方文件到 backend/data-raw/station_name.js 后执行
npm run build:stations --prefix backend
```

### `GET /api/station/{stationName}/trains`

| 参数 | 说明 |
|------|------|
| `date` | `YYYY-MM-DD`，默认今天 |
| `direction` | `depart` \| `arrive`，默认出发 |
| `refresh` | `0` \| `1`，强制刷新缓存 |

响应要点：`updatedAt`、`total`、`data[]`（含候车室、检票口、`status` / `statusType`）、可选 `stale`。

### `GET /api/train/{trainCode}?date=YYYY-MM-DD`

车次基本信息 + 全程停站时刻表。

## Provider 切换

```bash
# backend/.env
DATA_PROVIDER=official   # 推荐：仅 12306 官方接口
# DATA_PROVIDER=mock     # 本地假数据
# DATA_PROVIDER=real     # 自定义 UPSTREAM_BASE_URL
CACHE_TTL_SECONDS=45
```

### official（默认）

- **全天车次**：12306 微信 `bigScreen/queryTrainByStation`（按站电报码 + 日期 `YYYY-MM-DD`）
- **候车室 / 状态**：来自大屏字段 `platform_no`、更新时刻与计划时刻差；检票/离站按当前时刻推算
- **车次详情**：12306 `travelServiceQrcodeTrainInfo`；空数据时回落 `search.12306.cn` + `kyfw` 经停查询

代码入口：`backend/src/providers/Official12306Provider.js`

## 前端页面

| 路径 | 说明 |
|------|------|
| `pages/home/HomePage` | 搜站、常用/热门、A–Z 索引 |
| `pages/train-info/TrainInfoPage` | 全天大屏表、筛选、60s 刷新 |
| `pages/train-detail/TrainDetailPage` | 车次信息 + 停站表 |

技术栈：uni-app + Vue3，编译 H5，**hash 路由**。

## 示例数据

- `examples/stations.sample.json`
- `examples/beijing-full-day-board.sample.json`（北京全天出发示例）
- `examples/train-G171.sample.json`

## 验收对照

- [x] 大站全天大量车次（早到晚，>8 小时）
- [x] 含已停止检票与未发出；可切换全天 / 即将发出
- [x] 刷新后 `updatedAt` 变化，状态可随时间变化
- [x] 前台每 60 秒自动刷新
- [x] 车次详情含停站表
- [x] 前端不请求 12306 域名（只打 `/api`）
- [x] 上游故障可回落缓存并提示
- [x] `npm run dev` 一键 Mock 跑通

## 合规提醒

本项目用于学习与个人查询展示。请勿高频爬取、勿用于商业售票或未授权分发；接入真实数据源时请确保具备合法授权并做好限流。
