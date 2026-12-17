# 架构与接口契约

> 以「轻工 · 逐光跑」线上版为蓝本整理。字段名你可按后端语言改名，但**语义与校验位置**建议保持一致。

## 1. 页面结构（单页锚点）

| 区块 | 作用 | 关键交互 |
|---|---|---|
| 首页 `#home` | 活动名、目标进度条、日均/榜单入口、四条规则、像素激励画面 | 报名/提交/榜单三个按钮；扫码即用 |
| 报名 `#signup` | 学号/工号 + 政治面貌 | 输入学号即查名单库回填姓名/班级/身份；已报名显示已报 |
| 提交 `#submit` | 上传跑步截图 + 识别/申报里程 | 本地 OCR 自动回填，可手动改；提交后轮询/查询状态 |
| 榜单 `#rank` | 个人榜 Top10 + 年级班级榜 | 双 Tab；数量/里程实时刷新 |
| 照片 `#photos` | 自愿上传跑步照片 | 不影响里程；管理员后台接收查看 |
| 公告 | 规则、时间、目标 | 首次访问弹公告，已读标记写 localStorage |
| 个人设置 `#admin` | 普通用户查看本人记录；管理员入口 | 管理员账号+密码登录后台 |
| 后台（同页渲染） | 实时汇总、记录/照片审核、导出、规则开关、改密 | 未登录只显示登录表单 |

## 2. 公开接口（无需登录）

### GET `/api/public?_t=<timestamp>`
一次返回页面需要的全部公开数据，避免首屏 N 次请求。典型结构：

```json
{
  "settings": {
    "eventName": "轻工 · 逐光跑",
    "subtitle": "2026 学院阳光跑步活动",
    "organizer": "北京工商大学轻工科学与工程学院",
    "goalKm": 12500,
    "startDate": "2026-11-12",
    "endDate": "2026-12-31",
    "notice": "请先完成报名，再上传每次跑步的截图……",
    "identities": ["本科生", "研究生", "教职工"],
    "dailyKmLimit": 8,
    "recentDays": 3,
    "autoReview": true,
    "checkMap": true
  },
  "stats": {
    "signupCount": 268,
    "participantCount": 204,
    "approvedRuns": 659,
    "approvedKm": 3347.33,
    "pendingCount": 0,
    "rejectedCount": 2,
    "goalKm": 12500,
    "progress": 27
  },
  "leaderboard": [{ "name": "…", "className": "26生物专硕", "km": 57, "runs": 8 }],
  "classBoard": [{ "className": "26化妆品专硕", "km": 381.34, "participants": 20 }],
  "recent": [{ "name": "…", "className": "26化妆品专硕", "km": 8, "runDate": "2026-12-15" }],
  "rules": { "dateWindow": { "min": "2026-12-14", "max": "2026-12-16", "today": "2026-12-16", "days": 3 }, "dailyKmLimit": 8, "autoReview": true, "checkMap": true }
}
```

口径：
- `participantCount` = 至少 1 条审核通过记录的报名者数（不是报名数，也不含仅有拦截的人）。
- `approvedRuns` = 审核通过次数；`rejectedCount` = 驳回/拦截次数；`pendingCount` = 待人工数。
- `progress = Math.round(approvedKm / goalKm * 100)`。
- 榜单只返回展示字段（姓名/班级/里程/次数），不返回学号、截图、联系方式。

### 用户写接口
| 方法 路径 | 请求 | 说明 |
|---|---|---|
| GET `/api/student?studentId=` | 学号/工号 | 名单库查询：存在则回填姓名、班级、身份 |
| GET `/api/signup-info?studentId=` | 学号/工号 | 是否已报名 + 已报身份 |
| POST `/api/signup` | `{studentId, politicalStatus, identity?}` | 校验名单库与手机号/必填；同一学号只能报一次；返回报名结果 |
| POST `/api/record` | `{studentId, km, image/dataUrl, ocrText?, kmSource, runDate?}` | 传截图与申报里程；服务端压缩/存图、生成凭证号、自动审核或转待审；建议设 60s 超时 |
| GET `/api/record-status?id=` | 记录编号 | 返回 `pending / approved / rejected` 与理由 |
| GET `/api/my-stats?studentId=` | 学号 | 本人累计里程/有效次数/排名（只读本人） |
| POST `/api/photo` | `{studentId, image/dataUrl}` | 自愿跑步照片；不参与里程与榜单 |
| GET `/api/file/<filename>` | 文件名 | 读取凭证图/截图/照片；访问需经服务端校验/签名，禁止目录遍历 |

## 3. 管理接口（需管理员会话 Cookie，`/api/admin/*`）

| 接口 | 用途 |
|---|---|
| GET `/api/admin/status` | 是否已初始化、是否已登录、用户名 |
| POST `/api/admin/setup` | 仅首次：一次性初始化口令 + 用户名 + 密码（≥8 位）创建管理员 |
| POST `/api/admin/login` / `logout` | 登录/退出；防浏览器回填旧凭据可反复重绘登录区 |
| GET `/api/admin/data` | 汇总 stats + 报名全量 + 记录全量 + 照片列表 + 设置 |
| POST `/api/admin/review` | 人工改判：通过/驳回 + 理由 |
| POST `/api/admin/photo-review` | 照片接收/驳回 |
| POST `/api/admin/settings` | 改公告、截止时间、上限、身份枚举等 |
| POST `/api/admin/auto-review` | 开关自动审核（或按规则重算） |
| POST `/api/admin/password` | 修改管理员密码 |
| POST `/api/admin/delete-signup` / `delete-record` | 删除测试/异常数据（需记录操作日志） |
| GET `/api/admin/export?type=records\|signups` | 导出 CSV（Excel 友好编码） |
| GET `/api/admin/images` | 凭证/截图打包下载 |
| GET `/api/admin/backup` | 完整 JSON 备份（所有集合 + 设置） |

## 4. 数据集合与字段（建议）

- `settings`：单例，字段见 `/api/public.settings`，另含 `admin` 账号（密码只存哈希）与 `autoReview/checkMap`。
- `signups`：`studentId`(唯一)、`name`、`className`、`identity`（本科生/研究生/教职工）、`politicalStatus`(白名单)、`createdAt`。
- `records`：`id`、`studentId`、`name`、`className`、`km`（申报值）、`kmSource`(`ocr|manual`)、`runDate`、`createdAt`、`status`(`pending|approved|rejected`)、`reason`（通过/驳回理由）、`imageFile`、`certificateFile`、`certificateNo`（如 `QGXY-20261216-XXXX`）。
- `photos`：`id`、`studentId`、`imageFile`、`status`(`pending|accepted|rejected`)、`createdAt`。
- 文件存储：`/uploads/records|photos|...`，命名去路径穿越；导出/查看走接口鉴权。

> 名单库（学号→姓名/班级/身份）由主办方导入，仅用于回填和校验，不在公开接口暴露。

## 5. OCR 与自动审核

### 前端（本地 OCR）
1. 选择图片 → Canvas 压缩为 JPEG（最长边 ≈1400px，兼顾清晰度与体积/耗时）。
2. 加载 Tesseract.js（`tesseract.min.js` + `worker.min.js` + `core` + `eng` 模型，全部本地静态资源，避免 CDN 失效/断网不可用）。
3. `worker.recognize(dataUrl, {}, { text: true, blocks: true })`，从识别文本中用「数值 + 单位/上下文」规则挑出最像里程的 0–999 数值；找不到时留空让学生手填。
4. UI 区分 `source = 'ocr'` 与 `manual`；提交前学生可改，系统以填写值为准（并在记录里留 kmSource 供审核参考）。

### 服务端自动审核（确定性规则）
逐条判断并写入 `status + reason`：
- 名单库存在且已报名；
- 时间窗：`runDate` 在近 `recentDays` 天内（含当天）；
- 重复：同一学号每天只保留首次有效提交（重复本次不计次数、附说明）；
- 上限：`0 < km <= dailyKmLimit`；异常大值转人工/驳回；
- 凭证完整性：截图可读，`checkMap` 开启时检查是否含地图/轨迹要素（至少存在图片且识别文本有跑步详情字段）；
- 自动通过：满足全部规则 → `approved`，写唯一凭证号、计入 total；不满足 → `rejected` 说明原因，或 `pending` 等人工复核。

真实运行值（供理解量级）：首月 268 报名 / 204 参与 / 659 通过 / 2 拦截 / 0 待审，0 条人工改报名信息。

## 6. 统计与榜单口径

- 个人榜：按学号汇总 `approved` 记录的里程降序，取 Top 10；里程保留 2 位小数，显示名次、姓名、班级、总里程、有效次数。
- 班级榜：按 `className` 汇总所有 `approved` 里程降序，并显示参与人数（去重学号）；参与人数最多可单独标注。
- 首页进度：`approvedKm / goalKm`；像素画面队伍随参与人数做非线性映射（如以当前规模为 100% 的指数曲线），定时从公开接口刷新而非写死。
- 数据一致性：所有展示只由服务端聚合接口给出；前端不做“本地加总”。

## 7. 前端实现注意

- 一个 SPA 内用 `hash` 切视图（`#home #signup #submit #rank #photos #admin`），刷新可回退；隐藏视图时释放定时器。
- 首次公告用 `localStorage` 标记（如 `qgxy_announce_shown_at`），避免反复弹窗；同样可存已记住学号减少重复输入，但**不缓存完整明细**。
- 轮询记录状态时只带记录 id，不明文暴露他人信息。
- 移动端：`viewport` + 流式栅格，按钮 ≥44px，表单用 `inputmode="numeric"`，上传压缩前置。
- 扫码链接带 `sharecode`；分享二维码内容必须是完整链接（含参数）。
