# 部署到 WorkBuddy 云服务（及自建替代）

## 1. 在 WorkBuddy 发布（本项目实际路径）

1. 用 WorkBuddy 的云服务能力创建应用：静态页面 + 服务端 API + 云数据库 + 文件存储（对应技能 `cloud-service` / `workbuddy-html` 或 `sites`）。
2. 绑定数据集合（见 `architecture.md` §4），确认**数据库与文件存储是持久化的云资源**，不是浏览器/内存临时存储。
3. 第一次打开站点 → 进入管理员初始化（`/api/admin/setup`），用部署时下发的一次性初始化口令创建管理员账号；口令仅首次有效，创建后立即修改为强密码并妥善保管，不写进公开文档或 PPT。
4. 发布应用，得到形如 `https://<name>.app.workbuddy.host/` 的地址；**分享链接必须带 `?sharecode=...`**，否则可能出现「链接不完整」拦截页（实测网关会返回提示页，静态资源也可能 401/403）。
5. 把带 sharecode 的完整 URL 生成二维码张贴/投放；同一次浏览器首次打开后网关会种 Cookie，后续刷新不必再手工带参。

### 验证发布成功的信号
- 页面 HTML 正常返回，`Server: CloudStudio Gateway`（WorkBuddy 托管网关特征）。
- `/api/public` 返回 `settings/stats/leaderboard/classBoard/recent/rules`。
- 浏览器 LocalStorage 只有 UI 状态类键（登录态、已记学号、公告已读等），没有报名/成绩明细。
- 管理员账号登录后能看到汇总、导出 CSV、下载备份 JSON。

### 数据到底存哪（对外口径）
- 报名、成绩、审核记录、凭证编号、榜单、规则设置 → **服务端云数据库**（WorkBuddy 云服务托管，腾讯云基础设施；自建时即你选的 Postgres/MySQL/云数据库）。
- 截图、凭证图、活动照片 → **服务端文件存储**（经 `/api/file/*` 鉴权访问；自建时即对象存储/服务器磁盘）。
- 浏览器 localStorage：仅登录态、记住的学号/工号、公告已读、示例配置缓存，**不是数据主存储**。
- 备份：管理员 `/api/admin/backup` 导出完整 JSON + CSV，建议活动关键节点（每周/结束）下载留档。
- 如改用自建服务器，在 `architecture.md` 的存储口径处替换成你的数据库实例与对象存储域名，并保持同样的权限边界。

## 2. 自建替代（无 WorkBuddy 云服务时）

| 层 | 最小方案 | 说明 |
|---|---|---|
| 静态前端 | 任意 HTTPS 静态托管（对象存储/CDN） | 单页 HTML/CSS/JS；OCR wasm 与模型同域部署，避免跨域与 CDN 失效 |
| API | 云函数或 1 台轻量服务器（Node/Go/Python 均可） | 同一域 `/api/*`，用反向代理避免 CORS |
| 数据库 | Postgres / MySQL / Supabase 免费档等 | 唯一约束：`signups(studentId)`；记录建 `(studentId, runDate)` 索引 |
| 文件存储 | 对象存储（私有读，服务端签名 URL）或服务器目录 | 禁止把 uploads 目录直接公开列目录 |
| 管理员认证 | 服务端 session Cookie（HttpOnly/Secure/SameSite=Lax）+ bcrypt 等密码哈希 | 初始化口令一次性；登录页独立限速/锁定 |

部署后跑 `scripts/api_smoke.mjs --base https://<host>` 做基础冒烟；再用浏览器（或 `scripts/capture_site.mjs`）验证页面。

## 3. 上线检查顺序

1. `/api/public` 字段齐全，`stats` 数值合理（`participantCount <= signupCount`）。
2. 用一个测试学号走通：报名 → 上传截图 → OCR 回填 → 提交 → 通过 → 榜单变化。
3. 构造异常：重复提交、超 8 km、3 天前日期、无截图、错误学号，均应被拦截并给出理由。
4. 管理员导出 CSV / 打包图片 / 备份 JSON 均需登录；退出后接口返回未授权。
5. 手机扫码打开（含 sharecode），确认表单可完成、无横向滚动。
6. 清理测试记录/测试照片，避免测试数据混入正式统计。
