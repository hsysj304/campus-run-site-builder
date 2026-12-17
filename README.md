# campus-run-site-builder

一个面向校园活动（跑步打卡 / 晨读打卡 / 劳动卫生 / 志愿时长等）的 **Agent Skill**：把「报名 → 截图 OCR 识别 → 规则自动审核 → 榜单/凭证 → 管理员后台」这套真实上线过的轻量网站方案，连同部署存储口径、截图取证脚本和汇报方法一起打包，供 AI 助手在新项目中直接复用。

> 来源：北京工商大学轻工科学与工程学院「轻工 · 逐光跑」2026 学院阳光跑步活动（上线 35 天：268 人报名、204 人参与、659 次有效提交、3347.33 km，0 条人工核对报名信息）。

## 这个 Skill 能做什么

- 帮你**从零搭一个活动网站**：单页 H5、扫码即用、无需下载 App/小程序。
- 给出经过实战的**规则默认值**：每人每天 8 km 上限、只受理近 3 天、同一学号每天只计首次、照片自愿上传不影响里程。
- 明确**数据存在哪、谁能看、怎么导出**：服务端云数据库 + 文件存储；浏览器只存登录态/公告已读/记住的学号；完整明细需管理员登录后台。
- 附带**OCR + 自动审核**的前后端实现建议（Tesseract.js 本地识别 + 确定性规则引擎，允许人工修正并留痕）。
- 附带**截图取证脚本**：零依赖 Node 22 + Edge/Chrome CDP，自动跳过公告弹窗、避开粘性导航，按元素 2x 截图，适合做汇报/存档。
- 附带**公共接口冒烟脚本**和活动配置样例。

## 安装

Agent Skills 是带 `SKILL.md` 的文件夹，把本仓库放进助手的 skills 目录即可：

```bash
# WorkBuddy 用户级技能
git clone https://github.com/<your-name>/campus-run-site-builder.git ~/.workbuddy/skills/campus-run-site-builder

# 或 CodeBuddy / Claude Code 等支持 Agent Skills 的环境
git clone https://github.com/<your-name>/campus-run-site-builder.git ~/.claude/skills/campus-run-site-builder
```

也可以直接下载本仓库的 zip 解压到上述目录；或上传到支持 skills 的平台（如 WorkBuddy 技能管理）中使用。

依赖：
- Node.js 22+（仅 `scripts/` 用到，内置 WebSocket/fetch，无需 npm install）
- 截图脚本需要本机有 Microsoft Edge 或 Google Chrome
- 网站部署依赖平台的云服务（数据库 + 文件存储）或你自己的服务器

## 目录结构

```text
campus-run-site-builder/
├── SKILL.md                         # 技能入口：触发条件、流程、验收清单、数据存储口径
├── README.md                        # GitHub 展示与安装说明
├── LICENSE                          # MIT
├── references/
│   ├── architecture.md              # 页面/集合/接口契约/OCR 与自动审核/统计口径
│   ├── deployment-workbuddy.md      # 发布到 WorkBuddy 云服务与自建替代方案
│   ├── data-capture.md              # CDP 截图真实网页的方法与踩坑
│   ├── reporting-and-deck.md        # 把网站做成汇报材料（可选）
│   └── pitfalls.md                  # 数据口径、隐私、OCR、工具链踩坑清单
├── scripts/
│   ├── capture_site.mjs             # Edge/Chrome CDP 元素截图（Node 22，零依赖）
│   └── api_smoke.mjs                # /api/public 结构冒烟与摘要
└── assets/
    └── event-config.example.json    # 活动配置与规则默认值样例
```

## 快速使用

安装后，直接用自然语言向助手描述需求即可触发本技能，例如：

> 帮我院做一个跑步活动网站：学生填学号自动带出姓名班级报名，上传跑步截图自动识别里程，自动审核（每天最多 8 公里、近 3 天有效、同一学号每天只算一次），有个人榜和班级榜，管理员能导出数据。再帮我把网页实拍做成汇报 PPT。

也可以直接运行仓库里的脚本：

```bash
# 1) 接口冒烟：检查公开 API 结构、统计口径与榜单排序
node scripts/api_smoke.mjs \
  --base "https://qgxy-run.app.workbuddy.host" \
  --sharecode "<sharecode>" \
  --out ./public-snapshot.json

# 2) 真实网页元素级截图（自动跳过公告、隐藏悬浮按钮、2x 清晰）
node scripts/capture_site.mjs \
  --url "https://qgxy-run.app.workbuddy.host/?sharecode=<sharecode>" \
  --out ./shots --dpr 2 --width 1440 --height 900 \
  --selectors "#home,#signup,#submit,#rank,#photos" \
  --hide "#help-button" \
  --storage '{"qgxy_announce_shown_at":"1"}'
```

## 核心设计要点

| 主题 | 结论 |
|---|---|
| 形态 | 一个 HTTPS 单页 + 二维码；不下载 App/小程序，手机电脑自适应 |
| 报名 | 只填学号（工号）+ 政治面貌；姓名/班级/身份从名单库自动带出 |
| 识图 | 浏览器端 Tesseract.js 本地 OCR（模型同域托管，不依赖外网 CDN）；识别不准可手改，以填写值为准 |
| 审核 | 确定性规则：每日上限、近 N 天时间窗、同学号每天只计首次、重复拦截、地图完整检查，每条附理由 |
| 激励 | 个人榜 + 班级榜；像素画面红军战士人数按参与人数非线性映射；前一日里程第一任「先锋旗手」 |
| 数据存储 | 业务数据 → **服务端云数据库**；截图/凭证/照片 → **服务端文件存储**；浏览器仅存登录态/公告已读等 UI 状态 |
| 权限 | 公开接口只给榜单展示字段；完整明细、照片、CSV/JSON 导出需管理员登录后台 |
| 隐私 | 最简字段；照片自愿；外发材料凭证卡用脱敏演示样张，不展示真实学号 |

## 验收口径速查

- `signupCount` 报名数、`participantCount` 至少 1 条通过记录的参与人数（**两者不等**）。
- 所有展示数字标注同一个快照时间（如「截至 12 月 16 日 13 时」）。
- 每日 8 km 上限、近 3 天、同学号每天一次、2 次拦截等真实结果必须可复核。

更多细节见 [SKILL.md](./SKILL.md) 与 `references/`。

## 安全与合规

- 请勿在代码/文档/PPT 中硬编码管理员密码或初始化口令；首次部署后立即改密。
- 不要在公开仓库或演示材料中提交真实学生学号、姓名、截图原图；样例与截图请脱敏。
- 若活动涉及评优、学分等利害关系，请提前明确规则并公示，数据导出与删除操作留日志。

## License

[MIT](./LICENSE) © 2026 吕继磊 / 轻工 · 逐光跑
