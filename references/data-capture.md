# 用 Edge / Chrome CDP 截真实网页（零依赖）

目标：为汇报/存档截**真实页面**，避免整页缩太扁、留白太多、被粘性导航挡字、被公告弹窗遮住。

原理：Node.js 22 自带 `WebSocket` 与 `fetch`，启动 Edge/Chrome 无头模式并开 `--remote-debugging-port`，连 DevTools 协议（CDP）执行 `Page.captureScreenshot`；无需 Playwright/Puppeteer。

## 一键脚本

```bash
node scripts/capture_site.mjs \
  --url "https://qgxy-run.app.workbuddy.host/?sharecode=XXXX" \
  --out ./shots \
  --dpr 2 \
  --width 1440 --height 900 \
  --selectors "#home,#signup,#submit,#rank,#photos" \
  --hide "#help-button" \
  --storage '{"qgxy_announce_shown_at":"1"}'
```

- `--selectors` 里的每个元素会被滚动到可见区、按**元素边界**裁剪截图（`clip:{x,y,w,h}`），不会带入整页多余留白。
- `--dpr 2` 输出 2x 清晰图，插入 16:9 版面后文字仍可读。
- `--storage` 在首次导航后写入 localStorage 再 reload：用来跳过「首次公告弹窗」（如 `qgxy_announce_shown_at`）。
- `--hide` 隐藏悬浮按钮（如 `#help-button`），避免挡住右下内容。
- 不加 `--selectors` 时截整页可视区域。

## 关键踩坑（来自实战）

| 坑 | 处理 |
|---|---|
| 公告弹窗挡住整页 | 首次导航后写 localStorage 标记 → `Page.reload()` → 等待界面稳定再截 |
| 粘性顶栏挡住元素顶部 | 先 `scrollTo(0, elTop - 140)` 再测 `getBoundingClientRect()` 并加上 `scrollY`，clip 用页面坐标 + `captureBeyondViewport: true` |
| 悬浮求助按钮（`#help-button`）挡右下 | 注入 CSS 隐藏，或截图前 `style.visibility='hidden'` |
| 一张整页截图太长太扁（1:2 甚至更长） | 改为**元素级截图**（每张卡片/每个功能区单独截），统一成 16:9 或卡片原比例 |
| 直接 `curl` 拿静态资源 403 | 分享页有 `sharecode` + 网关 Cookie；用真实浏览器打开带参链接后再截 |
| 无头实例冲突/残留 | 每次用独立 `--user-data-dir`（临时目录），结束时 `ws.close(); edge.kill()` |
| 视口太宽/太窄导致图片变形 | 设定固定 viewport（如 1440×900）与 DPR，元素裁剪后再按原始比例放版面 |
| 截图缓存/旧页面 | 若同一路径反复重截，换输出目录或文件名；使用固定页面的本地副本校验 |

## 最小 CDP 流程（脚本内部）

1. spawn Edge：`--headless=new --disable-gpu --hide-scrollbars --remote-debugging-port=<port> --user-data-dir=<tmp> --window-size=W,H about:blank`
2. 等 ~2.2s，GET `http://127.0.0.1:<port>/json`，取 `type === 'page'` 的 `webSocketDebuggerUrl`
3. `Page.enable` + `Runtime.enable` + `Emulation.setDeviceMetricsOverride({width,height,deviceScaleFactor:dpr})`
4. `Page.navigate({url})` → 等待加载（3–4s）
5. 需要时执行 `localStorage.setItem(...)` → `Page.reload()` → 再等 3s
6. 对每个 selector：`evaluate(scrollTo + rect)` → `Page.captureScreenshot({format:'png', captureBeyondViewport:true, clip:{x,y,width,height,scale:1}})`
7. 写 PNG，关闭 WebSocket，kill Edge

## 版式使用建议

- 每页 1 张主截图 + 最多 4 张辅图；主图宽度 ≥ 版心的 45%，否则屏幕上的界面文字会看不清。
- 截图外统一加圆角白卡 + 细边 + 柔和阴影，图注写「▲ 网页实拍：功能区 + 数据时间」。
- 数据类截图必须标注快照时间（如「截至 12 月 16 日 13 时」），并与汇报数字同一口径。
