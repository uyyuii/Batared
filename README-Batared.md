# Batared 2.2.5

## 2.2.5 变化（修复新版图片笔记页图片仍被固定灰底框住、按自身比例铺满屏宽）

### 原因

- 本应用固定使用桌面 UA，点进图片笔记后站点渲染的是新版桌面图片笔记页：
  `.image-note-detail-container.bg-gray`（`#fafafa` 灰底）→ `.image-swiper-container`
  → `.carousel-wrapper` → `.carousel-container` → `.carousel-item` → `.note-image-container`；
  并不是 2.2.4 里写的 `.image-gallery-container` 那套旧/移动版结构。
- 站点 CSS 对新版页写了 `.image-swiper-container[data-v-666382ee] .note-image-container
  {height:500PX!important}`，容器被定死在 500px 高；内部 `.long-size-image` 是
  `height:100%;width:auto`，竖图只能占中间一条，两侧就是灰底/白底留白。
- 2.2.4 的 `fitNoteMedia` 只遍历 `.image-gallery-container`，在新版页面里找不到任何节点，
  所以安装后界面完全没有变化。
- 另外 2.2.4 在 MediaFit 中新增的 `stateImageList(note)` 与前面收集画廊图片用的
  `stateImageList()` 重名，后声明的覆盖了前者；本版改名为 `noteImageList(note)`。

### 修复

| # | 位置 | 改动 |
|---|---|---|
| F1 | `batared_gallery.js` `fitSwiper` / `fitNoteMedia` | 新增新版 `.image-swiper-container` 分支：每条 `.note-image-container` 按自身比例（状态树同 URL > `data-idx`/顺序 > 图片真实分辨率 > 兜底）计算高度，宽 `100vw`、高 `100vw/比例`，覆盖站点 `500PX!important` |
| F2 | `batared_gallery.js` `ensureMediaFitStyle` | 新增 `.image-swiper-container .note-image-container[data-batared-fit="image"]` 等更高特异性 `!important` 规则，压过站点 `height:500PX!important`；强制 `.note-image-box img` 及 `.long-size-image/.wide-size-image/.full-screen-image` 宽高 100% + `object-fit:contain` 填满按比例算出的容器 |
| F3 | `batared_gallery.js` | 同步 `.carousel-item`、`.single-image-container`、`.carousel-wrapper`、`.carousel-container`、`.image-swiper-container` 高度为当前可见图片高度；滑动/加载后按 `touchend`、`transitionend`、`load` 与 500ms 轮询重算 |
| F4 | `batared_gallery.js` | 保留旧 `.image-gallery-container` 分支与视频分支，并新增不在两类容器里的 `.note-image-container` 兜底处理；重名函数改为 `noteImageList(note)`，画廊读取状态树的 `stateImageList()` 恢复 |
| F5 | 版本元数据 | `versionName 2.2.5`、`versionCode 237`；`SettingsActivity.DISPLAY_BUILD_NUMBER = 237` |


## 2.2.4 变化（修复笔记正文媒体比例仍偏小；按图片自身比例铺满屏宽）

### 原因

- 2.2.3 的 MediaFit 里，图片分支从来没有调用 `ensureMediaFitStyle()`：只有视频分支会注入
  `<style id="batared-media-fit-style">`，所以纯图片笔记即使给节点写了 `data-batared-fit`
  和 `--batared-fit-h`，也没有任何 CSS 规则消费它，容器仍沿用站点的固定比例。
- 站点本身给图片笔记的所有 slide 套用**首图**比例，且比例小于 3/4 时高度被钳在 `133.33vw`；
  竖图/长图放在 3:4 的容器里，`height:100%;width:auto` 只能居中显示一窄条，两侧露出纯色背景。
  全屏图模式下容器高度又是 `max(100vh - 58px, ...)`，上下留出纯色背景。
- 2.2.3 还统一用 `88vh` 作为高度上限，长图即使拿到自身比例也会被压窄；视频同理，竖视频容器
  被站点按 3:4 钳制后内部 poster 仍保留内联窄宽高。

### 修复

| # | 位置 | 改动 |
|---|---|---|
| F1 | `batared_gallery.js` `ensureMediaFitStyle` | 进入 `fitNoteMedia()` 第一件事就是确保样式注入（不再只在视频分支调用）；图片规则改为容器宽 `100vw`、高度取 `--batared-fit-h`，并强制内部 `.note-image-box img` 宽高 100% / `object-fit:contain`，填满按自身比例算出的容器 |
| F2 | `batared_gallery.js` MediaFit | 每个 `.note-image-container` 独立计算比例（状态树同 URL > `data-idx`/slide 顺序 > `<img>` 真实分辨率 > 兜底），高 = `100vw / 比例`，取消 `88vh` 上限；不再让整个图集共用首图比例 |
| F3 | `batared_gallery.js` | 轮播外框 `.onix-carousel-container` 高度同步到当前可见 slide 的图片高度（用 `getBoundingClientRect` 找居中 slide）；新增 `touchend/touchcancel/transitionend` 监听在滑动/过渡结束后重算，轮询间隔缩到 500ms |
| F4 | `batared_gallery.js` 视频 | `.stage-box > .media-container` 也按视频自身比例铺满屏宽（宽 `100vw`、高 `100vw/比例`），并强制内部 `video` / `.img-box` poster 宽高 100%，去掉原 88vh 限制 |
| F5 | 版本元数据 | `versionName 2.2.4`、`versionCode 236`；`SettingsActivity.DISPLAY_BUILD_NUMBER = 236` |


## 2.2.3 变化（修复笔记图片/视频全不显示；改为等比放大）

### 原因

- 2.2.2 的 `NOTE_MEDIA_CSS` 对 `.media-container` 等容器强制写 `height:auto!important; min-height:0!important; width:100vw!important`，覆盖了站点脚本写在容器上的内联宽高。
- 站点笔记详情的主媒体容器里，图片 / 视频 / 封面都是绝对定位（`.absolute-fill`、`.img-box`、`.note-image-box`）。容器被压成高度 0 后，又被 `.stage-box{overflow:hidden}` 裁掉，所以进入笔记正文时图片和视频整块都不显示。
- 站点当前详情页实际使用的是 `.stage-box > .media-container`（视频）与 `.image-gallery-container .note-image-container`（图片），`note-slider` 等旧类名已不存在。

### 修复

| # | 位置 | 改动 |
|---|---|---|
| M1 | `batared_boost.js` | 移除 `NOTE_MEDIA_CSS` 注入，`buildCss()` 恢复为只输出纯净阅读 / 隐藏顶栏样式，不再动站点媒体容器高度 |
| M2 | `batared_gallery.js` 新增 MediaFit | 按笔记首图 / 视频的**真实宽高比**，把容器尺寸等比适配到 `100vw × 88vh` 内：视频同时设置 `.media-container` 宽高；图片只设置 `.note-image-container` / `.onix-carousel-container` 高度（保持满宽 `100vw`）；竖图不再被 4:3 框压小，竖视频不再被 100vw 高度上限压小 |
| M3 | 安全约束 | 只对打了 `data-batared-fit` 的节点用 CSS 变量生效，未匹配前完全走站点原样式；容器始终是显式像素高度，子元素绝对定位不会塌陷；吸顶小窗（style 含 sticky）与全屏图片模式跳过不改；只在笔记详情执行，排除评论区 |
| M4 | 动态适配 | 监听 resize / orientationchange / 捕获阶段 load，并每秒低频兜底（适配 SPA 路由切换与图片懒加载后才知道真实比例）；日志输出 `Gallery: media-fit image/video ratio=... box=...` 供核对 |

- 版本号：`versionName 2.2.3`、`versionCode 235`（`SettingsActivity.DISPLAY_BUILD_NUMBER` 同步为 235）。

## 2.2.2 变化（笔记主媒体放大 + 评论区看图也走应用内画廊）

### 一、进入笔记时主图 / 视频显示更大

- 站点把笔记详情的主媒体放在约 4:3 的框里（`.media-container` 只给了 `min-height:75vw`、图片按 `contain` 居中），竖图 / 竖视频往往只占中间一小块。
- `batared_boost.js` 的 `buildCss()` 现在**恒定**附带 `NOTE_MEDIA_CSS`（不再依赖纯净阅读 / 隐藏顶栏开关，未开纯净阅读也生效）：
  - 主媒体容器（`.note-slider` / `.media-container`，限定在 `#noteContainer / .note-detail / .note-container` 内）改为 `width:100vw` 满屏宽、左右负边距处理父级内边距、高度跟随内容；
  - 图片 / 视频 `width:100%`、`height:auto`、`max-height:86vh`、`object-fit:contain`，竖图按原始比例铺满屏宽；
  - 轮播 `swiper-wrapper / swiper-slide` 高度改为 `auto`，避免被原固定高度框裁切；
  - 排除 `.arrow / .icon` 等控件图，评论图片与头像不受影响；视频容器保黑底。
- 沉浸浏览模式下原生会注入更完整的全屏样式（同优先级、后注入），行为不变。

### 二、评论区图片：返回手势只关图

- `batared_gallery.js` 新增评论区识别与收集：`commentContainerOf()` / `isCommentMedia()` / `collectCommentImages()`。
  - 点击评论配图（≥48px，排除头像、表情、贴纸、图标、二维码）时优先拦截，改为应用内画廊打开；同一条评论下的多张配图可左右滑。
  - 评论区分支放在沉浸浏览判断之前，避免旧查看器/旧返回逻辑把帖子退掉。
  - 返回手势仍统一走 `window.__bataredHandleBack()` → 画廊开着就只关画廊返回 `gallery`，笔记不动。
  - 日志新增 `Gallery: collect comment=N start=P`。

- 版本号：`versionName 2.2.2`、`versionCode 234`（`SettingsActivity.DISPLAY_BUILD_NUMBER` 同步为 234）。

## 2.2.1 变化（恢复图集内左右滑切图）

### 原因

- 2.2.0 的 `collectImages()` 只从 DOM 扫 `.note-slider-img` / `.note-slider img` 等节点。新版笔记详情页是虚拟轮播（只渲染当前这张、其余懒加载），扫下来往往只有点到的 1 张；`urls.length === 1` 时画廊不显示页码，左右滑自然没有反应——表现就是“能进图片、返回也能退，但不能在图片之间滑”。
- 另外滑动抬手后 WebView 可能补发一次 `click`，落在 overlay 上被当成“点按关闭”。

### 修复

| # | 位置 | 改动 |
|---|---|---|
| G1 | `collectImages` / 新增 `stateImageList` | 图片列表优先取 `window.__INITIAL_STATE__.note.noteDetailMap[笔记id].note.imageList`（按笔记 id 校验，不会串到别的笔记），字段兼容 `urlDefault / urlPre / url / originUrl / masterUrl / infoList`；状态树没有时才退回 DOM 扫描，DOM 里渲染出来的再补入去重 |
| G2 | `urlKey` / `urlPath` | 状态树与 DOM 地址归一化后匹配：去掉 `!nd_dft_wlteh_webp_3` 这类后缀、查询串，并忽略 CDN 域名差异（`sns-webpic` / `sns-img`），只比路径，保证点到的图能定位为起始页 |
| G3 | 触摸手势 | 方向锁定（横向才跟手，竖向不干扰）、慢滑 44px / 快甩 22px 阈值；滑动后 400ms 内忽略兜底 click，480ms 内全局吞掉后续 click，避免滑完被关 |
| G4 | 诊断日志 | `Gallery: collect state=N dom=M used=K (dom) start=P` 可在导出日志里核对图集数量来源 |
| G5 | CI | 产物名改为从 `app/build.gradle` 的 `versionName` 自动读取，发版不用再改 workflow |

- 版本号：`versionName 2.2.1`、`versionCode 233`（`SettingsActivity.DISPLAY_BUILD_NUMBER` 同步为 233）。

## 2.2.0 变化（看图返回 + 首页滚动流畅度 + CI 构建）

### 一、看笔记图片时，返回手势只退出图片

- 新增 `assets/batared_gallery.js`（`onPageFinished` 注入，`injectGalleryGuard`）：
  - 笔记详情页点击正文 / 图集图片，在捕获阶段拦截点击，改用应用内全屏画廊打开：
    黑底、`object-fit: contain`、左右滑切换、点击图片或右上角 × 关闭、顶部 `1 / N` 页码。
  - 看图时原生 `onBackPressed` 不再直接 `webView.goBack()`，而是先调用
    `window.__bataredHandleBack()`：画廊开着就只关画廊并返回 `gallery`，页面停在笔记；
    外壳脚本原有的查看器（沉浸浏览 / 全屏视频）走 `viewer` / `immersive` 分支保持原行为。
  - JS 侧已经没有查看器（页面刷新把上下文清了）时回落到普通返回。
- 修复 `setMediaViewerActive(false)` 在笔记详情页把原生底栏重新弹出来的问题（笔记页本应隐藏底栏）。
- 版本号：`versionName 2.2.0`、`versionCode 232`（`SettingsActivity.DISPLAY_BUILD_NUMBER` 同步为 232）。

### 二、首页滑动卡顿优化

| # | 位置 | 原来 | 现在 |
|---|---|---|---|
| J1 | 底栏自动隐藏（`injectBottomBarAutoHide`） | 每帧拿 delta 和固定阈值比（>10 隐藏 / <-6 显示），慢滑时手指一抖就来回切；每次切换都会改 `bottomBar` 的 GONE/VISIBLE，等于改 WebView 高度、整页重排 | 同方向位移先累积（下滑 40px 隐藏 / 上滑 28px 显示），带 320ms 冷却，切换次数大幅减少 |
| J2 | `showBottomBarAutomatically` | 每次回调都先发一次 `evaluateJavascript` 再判断要不要显示 | 底栏已经显示时直接返回，不再发 JS |
| J3 | `batared_boost.js` 的 900ms tick | `filterFeeds()` 每轮把所有卡片重新 `textContent` + 正则扫一遍（默认开启过滤广告就会一直跑）；`words()/authors()` 每轮重新 split；`buildCss()` 每轮重新拼串 | 卡片按签名（链接 / 标题 / 节点数 / class + 过滤配置）缓存，没变就跳过；关键词列表、CSS 字符串按配置缓存；页面在后台时 tick 直接跳过 |
| J4 | `batared_glass.css` | `section.note-item:has(.cover)` 与 `:not(:has(.cover))` 两条声明完全相同的 `:has()` 规则 | 合并成 `section.note-item`，去掉瀑布流长列表上的 `:has()` 样式匹配开销 |
| J5 | `shouldInterceptRequest` 粗筛 | 每个请求用逐字符 `containsIgnoreCase` 扫 7 个关键词 | 只做一次 `toLowerCase`，后续走 `String.contains`（内联 `indexOf`） |

### 三、GitHub Actions 构建

- 新增 `.github/workflows/build-apk.yml`：`push` 到 `main` / PR / 手动 `workflow_dispatch` 触发，
  安装 JDK 17 + Android SDK（platform 34、build-tools 34/35），构建
  `assembleStandardDebug` 与 `assembleStandardRelease`，上传两个 artifact。

## 2.1.9（历史版本）

> 设置页在「请作者喝杯咖啡」下面新增**项目支持**入口，点进去是一份支持名单：
> 第一行「项目赞助 · 精锐的豹勇士」，第二行「技术支持 · 吉姆」，左边各放一张圆形头像。

## 2.0.10 变化（项目支持名单）

### 入口

设置 → 通用卡片 → 项目支持（值：项目赞助 / 技术支持）→ 弹窗

### 弹窗结构

| 行 | 角色标签 | 名字 | 头像资源 |
|---|---|---|---|
| 1 | 项目赞助 | 精锐的豹勇士 | `drawable-nodpi/avatar_bao.webp` |
| 2 | 技术支持 | 吉姆 | `drawable-nodpi/avatar_jim.webp` |

- 头像：本地 1080×1080 原图按人脸居中裁切 → 圆形容器 256×256 → WebP q90（带 alpha），
  两个文件合计 34.1 KB，不联网、不缓存、不读相册。
- 行样式：底色取主题色 8% 透明度（暗色 16%），圆角 14dp，左 48dp 头像 + 右两行文字
  （角色 12sp 次要色 / 名字 16sp 加粗主要色），随主题色与深浅色模式自动变化。
- 弹窗宽度仍是屏宽 88%，标题「项目支持」19sp 加粗，底部「关闭」。

### 版本号说明

`versionName 2.0.10` 配 `versionCode 211`（跳过 210，把 210 留给并行的 2.1 动效分支，
避免两条线撞号）。

## 2.0.9 变化（点击有震动 + blob 失败自动重试）

> 实机日志确认：点球后卡在 `floating video src=blob:…` 这一支，`fetch(blob:)` 直接 reject，
> 而页面播放的是 MSE 流（m4s），此时原生嗅探还没抓到地址 → 整条链路一声不响。
> 这一版给「按下去」和「出结果」都加了**触感反馈**，blob 取不到时改为**原地重试嗅探**。

### 一、触感反馈（主诉求）

| 时刻 | 反馈 | 说明 |
|---|---|---|
| 手指按到下载球（ACTION_DOWN） | 短震 12 ms | 不等结果，先确认"这一下收到了" |
| 下载成功（原生 / blob / 分片合并） | 两下短震 `{0,16,70,16}` | 文件已落地 |
| 下载失败（HTTP 非 200 / 文件为空 / 合并失败） | 一下长震 42 ms | 和成功区分得开 |
| 取不到媒体地址 | 一下长震 | 配 Toast「没取到视频地址，播放几秒后再点一次」 |

- 新增 `Haptics.java`（`TAP` / `DONE` / `FAIL` 三种节奏，API 26 走 `VibrationEffect`，24/25 走老接口）。
- 补 `android.permission.VIBRATE`（普通权限，不弹授权框）。
- 设置 → 悬浮球设置 → **点击震动反馈**（默认开）；打开时自己先震一下当预览。

### 二、blob 取不到时不再静默（针对"有时候能下、有时候没反应"）

日志里失败的那些点击，后面都紧跟着一条 `capture video url=…m4s range=true` —— 说明地址是有的，只是**点的那一秒还没抓到**。

- 新增 `window.__bataredRetryCaptured(name, tries, tk)`：blob `fetch` reject 或 `beginBlobDownload` 被拒时，
  每 700 ms 问一次原生嗅探有没有地址，最多 8 次（约 5.6 s）。
- 第一次进重试时 Toast「正在解析视频，请稍候…」+ 一次短震，不再让用户对着屏幕猜。
- 用 `__bataredBlobSeq` 代次令牌：连点多次只保留最后一次重试，避免并发写同一份文件。
- 重试全部落空才提示「没取到视频地址，播放几秒后再点一次」（把原来那句「请再点一次」换成可执行的动作）。

### 三、诊断口径

点一次球，日志里应当出现：

- `floating ball click` → `captured video used age=…` → `native success` （嗅探命中）
- `floating ball click` → `waiting sniffed media name=…` → `captured video used` （重试命中，2.0.9 新增）
- `floating ball click` → `blocked name=…` （重试 8 次都没地址）

## 2.0.8 变化（下载无反馈 → 给出原因）

### 四个静默出口

| # | 位置 | 原来 | 用户感受 |
|---|---|---|---|
| S1 | 点球 → JS 里没有 `__bataredFloatingDownload` | 走 `downloadFloatingFallback()` 有 Toast | 有反馈 |
| S2 | `downloadCurrentVideo` 拿到 blob: | 转 `startBlobTransferFromPage` | — |
| S3 | `beginBlobDownload` 返回 false（上次会话没结束 / 页面 host 不是站内） | JS 直接 `return` | **完全没反应** |
| S4 | `fetch(blobUrl)` 失败或被 revoke | `cancelBlobDownload()` 后仅 http 场景提示 | **完全没反应** |

### 改法

- S3：`beginBlobDownload` 返回 false 时先试 `downloadCapturedNoteVideo()`（原生嗅探到的地址），
  还不行就调新桥接口 `onDownloadBlocked()` → Toast「保存被中断，请再点一次悬浮球」。
- S4：blob fetch 的 catch 分支同样先回退嗅探，再兜底提示。
- 新增 `@JavascriptInterface onDownloadBlocked(String)`：写日志
  `Download/blocked name=… page=…`，同时 Toast，日志里能直接看到是被哪个分支挡住的。
- 注入脚本改完做了 JS 语法校验（node --check，28.5 KB 全量脚本），避免一个引号毁掉整段注入。

### 诊断口径

点一次悬浮球，日志里必然出现其中之一：

- `Download/floating ball click` + `Video/video source=` → 取到了地址，走原生下载
- `Download/floating ball click` + `Download/blob queued` + `blocked name=` → blob 被拒（2.0.8 起有 Toast）
- `Download/floating ball click` + `Download/no media diag=…` → 页面里没找到视频/图片
- 连 `floating ball click` 都没有 → 点击没落到球上（沉浸浏览会隐藏球，或被遮罩挡住）

## 2.0.7 变化（迁移老用户的静音状态）

> 2.0.6 把按钮改成「跳过此版本」，但老版本留下的全局静音布尔还在——
> 从 ≤2.0.6 升上来仍然一次都不弹（实机日志：`prompt disabled, skip 2.0.7`）。
> 2.0.7 做一次性迁移，并把状态显示在设置页上。

### 问题复现（实机日志，1.6.21 (137)）

```
I/Update current=1.6.21 latest=2.0.6
I/Update prompt disabled, skip 2.0.6      ← 早在某个版本点过一次「不再提示」
I/Update current=1.6.21 latest=2.0.7
I/Update prompt disabled, skip 2.0.7      ← 连发两个新版也不弹
I/Update current=1.6.21 latest=2.0.8
I/Update prompt disabled, skip 2.0.8
```

`update_prompt_disabled_v1` 存在 `batared_prefs` 里，覆盖安装**不会清**，
所以只把按钮文案改了没用 —— 老用户升级上来依旧一片安静。

### 现在的行为

- **一次性迁移**：首次启动 2.0.7 时 `AppSettings.migrateLegacyUpdatePrompt()`：
  - 若 `update_prompt_disabled_v1` 为 `true` → 置 `false`，并写迁移标记 `update_prompt_migrated_v2`；
  - 日志 `migrated legacy prompt flag -> per-version skip`；
  - 不写跳过记录 → 下次自动检查照常弹（这正是老用户点「不再提示」时的本意）。
  - 迁移只跑一次，之后用户自己关的总开关不会再被清。
- **状态可见**：设置页版本行的标题跟着状态变
  - 正常：`当前版本`
  - 跳过了某版：`当前版本 · 跳过 2.0.8`
  - 已永久关闭：`当前版本 · 提示已关闭`
- **不再是死行**：关闭提示后整行仍可点，点击 Toast「更新提示已关闭，长按这一行可以重新开启」，
  不会出现「点了没反应」。
- **长按 = 更新提示管理**：弹列表，按当前状态给出
  「取消跳过 2.0.8」/「关闭更新提示」或「重新开启更新提示」，两个开关分开操作。

### 已知取舍

- 迁移会覆盖「真的想永久关闭」的老用户选择，升级后可能被提示一次；
  这是按「不再提示 = 跳过本次」的产品语义做的取舍，想关回去长按一次即可（设置里有说明）。
- 迁移只看布尔，不追查历史点的是哪一版（当时没有记录版本号）。

## 2.0.6 变化（更新提示改为按版本跳过）

### 之前的行为（2.0.5 及更早）

| 位置 | 行为 | 问题 |
|---|---|---|
| 弹窗按钮「不再提示」 | 写入 `update_prompt_disabled_v1 = true` | 一次点击**永久**关闭所有后续版本提示，包括用户真正想升级的那一版 |
| 设置页版本行 | 关闭后整行不可点、无箭头 | 用户只看见「不再提示」，不知道连手动检查也一起停了 |
| 恢复路径 | 只能长按版本行 | 没有任何提示告诉用户这回事 |

### 现在的行为（2.0.6）

- 弹窗按钮文案改为 **「跳过此版本」**，点击写入 `update_skipped_version_v1 = 2.0.6` 这样的版本号；
  Toast 明确写「已跳过 2.0.6，发布新版本时会再提示」。
- 自动检查命中跳过值时记日志 `version skipped by user, skip <ver>` 后返回，不弹窗。
- 下次发版时 `latestVersion` 变化，与记录值不再相等，**照常弹窗** —— 不需要用户做任何操作。
- 手动检查（设置 → 检查更新）**不受跳过影响**：用户主动点了就一定弹，想升级随时能升。
- 全局关闭仍然存在，但入口挪到 **设置 → 版本行长按**：
  - 未关闭 → 弹「关闭更新提示」确认框（说明会连检查一起停用，并提示「只是不想被打断就点跳过此版本」）；
  - 已关闭 → 原来的「重新开启更新提示」。

### 两个开关的分工

| 键 | 语义 | 谁写入 | 影响范围 |
|---|---|---|---|
| `update_skipped_version_v1` | 跳过某一个版本 | 更新弹窗「跳过此版本」 | 只静音该版本，更高版本照常提示 |
| `update_prompt_disabled_v1` | 永久关闭更新提示 | 设置页版本行长按 | 所有版本 + 手动检查 |

### 已知取舍

- 只记**最后一个**被跳过的版本（String 而非集合）：跳了 2.0.6、随后又跳 2.0.7，2.0.6 的记录被覆盖。
  这不影响正确性 —— 2.0.6 已低于 2.0.7，本来也不会再提示。
- 跳过记录不随安装新版清理，但比较逻辑用「等于最新版本号」，旧值不会误伤新版本。

## 2.0.5 变化

### 一、设置悬浮球适配主题色

| 之前 | 现在 |
|---|---|
| 固定白底 / 深灰底，灰色描边，深灰图标 | 实心主题色球，图标颜色自动取对比色 |
| 换主题色后球不变色 | 返回、切深色模式都会立即跟着换 |

- **配色**：浅色模式用主色，深色模式用 `primaryForDark()` 提亮，和下载球、通知球一致。
- **图标**：`ThemeColor.onPrimary()` —— 深色底白图标，琥珀这类浅色底自动转近黑，
  不会出现「浅球配白图标看不见」。
- **描边**：球内 1dp 描边，透明度按深浅模式给 46 / 72，浅色页面底图上能把边缘压出来。
- **生效时机**：`applySettingsBallTheme()` 挂进了 `applyBrandColorToViews()`，
  从设置页返回、切深色都会刷新（原来只有 `applyTheme()` 会调）。

### 二、自定义主题色

入口：设置 → 主题色 → 弹窗底部「**自定义颜色**」（显示当前色块与色号）。

- **预览**：56dp 圆形色块，跟着调色实时变。
- **三条滑杆**：R / G / B，轨道与滑块用对应通道的颜色（红 / 绿 / 蓝），右侧显示 0–255 数值。
- **色号输入**：`#RRGGBB`，接受带不带 `#`、大小写都行，最多 7 个字符。
- **双向同步**：拖滑杆会改色号，改色号会推滑杆；用 `syncing` 标记拦截回环，
  不会出现「改 A 触发 B 又改 A」的死循环。色号不合法（不是 6 位十六进制）就保持原值不动。
- **应用按钮**：底色实时等于当前颜色，文字色取对比色，点下去之前就知道最终长什么样。
- **应用后**：写入 `theme_color_v1` → `recreate()` 设置页 → 底栏、设置页、顶部 logo、
  卡片描边、悬浮球一起换；主题色那一行摘要显示「自定义」。

### 已知取舍

- 只有 RGB 滑杆，没有 HSV 色轮 —— 手调的精度靠色号输入兜底，拖滑杆定位 1~2 个色阶的误差
  在手机上肉眼很难分辨。
- 自定义色会覆盖预设，想回到某个预设点一下对应色块即可（不会被"自定义"锁住）。

## 2.0.2 变化（自查修复）

### Bug

| 编号 | 问题 | 修法 |
|---|---|---|
| B1 | 改「顶部 Logo」后返回不生效 | `onResume` 增加 `appliedLogoMode` 比对，变化即重注入 |
| B2 | 底栏高亮被 URL 抢走 / 返回跨栏 | 移植 1.6.22 帧表：只认栏目首屏，返回按历史归属判断，跨栏拦住并提示连按退出 |
| B3 | 回前台反复读剪贴板（Android 12+ 系统提示） | 先看 `ClipDescription` 再读；只读一次；焦点变化不重复 |
| B4 | 下载线程池不关闭 | `onDestroy` 关闭；Toast 在销毁后早退 |
| B5 | 媒体分段请求刷日志 | 同 URL 30s 内只记一条 |
| B6 | Manifest 里 122 / 1.6.6 陈旧 | 删除，交给 gradle |
| B7 | `allowBackup=true` 带回旧设置 | 改 `false` |
| B8 | `flush()` 不是真 flush、丢日志无感知 | 等未写盘条数归零；丢弃计数并写汇总 |

### 优化

- **O1** 注入 payload 缓存 + `data-batared-sig` 签名：每页 CSS 重写 3 次 → 1 次
- **O2** 请求拦截零分配粗筛：非媒体请求不再 `toLowerCase`
- **O3** `brand_sweep.js` 增量扫描（只扫新增节点/class 变化）
- **O4** `logo_tint.js` 只观察 header，CSS 变量值不变不写
- **O5** Logo 选项就地刷新，不再 `recreate()`
- **O6** 普通下载 3 路并行，blob 传输单独串行

`versionCode 202`、`versionName 2.0.2`，设置页显示 `2.0.2 (202)`。

## 2.0.1 变化（启动速度）

只动启动路径，界面与功能与 2.0 完全一致：

| 项 | 2.0（1.6.18 原样） | 2.0.1 |
|---|---|---|
| 日志 | 每条 `FileWriter` 开关 + `length()` stat，全在主线程 | 4096 条阻塞队列 + MIN_PRIORITY 守护线程批量写；版本头信息也挪后台 |
| 注入 asset | 每次注入在主线程读盘（4 个文件约 35 KB） | `onCreate` 起 `batared-assets` 线程预读进 HashMap，命中零 IO |
| 更新检查 | `onCreate` 第 4 行立刻发 HTTP，和首屏抢 DNS/TLS/带宽 | `onPageCommitVisible` 后触发，3.5s 兜底 |

`versionCode 201`、`versionName 2.0.1`，设置页显示 `2.0.1 (201)`。

## 2.0 变化

- 长按底栏的提示文案「我」→「主页」，共 5 处（底栏最后一项标题本来就是「主页」）：
  - 首次启动使用提示弹窗：`长按底栏的「主页」，即可进入设置页面。`
  - 首页顶部提示条：`使用提示：长按底栏的「主页」进入设置`
  - 设置页顶部说明：`以后长按底栏「主页」可再次进入设置`
  - 关闭下载悬浮球 Toast：`…可点击设置悬浮球或长按底栏「主页」进入设置`
  - 关闭设置悬浮球 Toast：`已关闭设置悬浮球\n长按底栏「主页」可再次进入设置`
- 版本号：`versionCode 200`、`versionName 2.0`，设置页显示 `2.0 (200)`。

## 1.6.18 变化

- 修复「官方 logo · 跟随主题色」只显示一块小椭圆色块的问题：
  - 1.6.17 用 `mask` 给位图整体上色，遮罩只管透明度，logo 里的白字与细节被同一颜色
    填平 → 实心色块；`--batared-logo-mask` 未写入时更是整块铺色。
  - 新增 `assets/batared_logo_tint.js`，两级方案：
    - **基线**：显示站点位图，`filter: hue-rotate() saturate() brightness()` 把品牌红
      映射到主题色——白字、透明区不受影响，图片任何来源都能用；
    - **精确**：`canvas` 逐像素把彩色像素替换成主题色（白字/透明区保留），
      成功则用 `--batared-logo-img`（data URL）替换显示；跨域污染时静默回落到基线。
  - 尺寸按位图原始比例、高度 32px，与「原色」模式对齐；`MutationObserver` + 主题色变化
    都会重算，换色即生效。

## 1.6.17 变化

- 设置 → 浏览设置新增「顶部 Logo」，三种模式（`top_logo_mode_v1`，0/1/2）：
  - **Batared 字标**（默认）：文字代替站点 logo，颜色跟随主题色；
  - **官方 logo · 跟随主题色**：显示官方图形，颜色映射到主题色（见 1.6.18 修复）；
  - **官方 logo · 原色**：`html.batared-logo-official` 下直接显示站点原始图片。
- 主题色预设 7 → 16 色，4×4 铺满弹窗：
  默认 / 珊瑚 / 蜜桃 / 琥珀 / 苔绿 / 松石 / 青碧 / 海蓝 / 天青 / 靛蓝 /
  紫罗兰 / 紫红 / 樱粉 / 玫瑰 / 砖红 / 石墨。
- 第一个预设改名「默认」（仍为 `#FF2442`，即未加主题色功能时的原状）；
  原「红薯红」与之同色，合并为一项。

## 1.6.16 变化

- 修复频道栏（推荐 / RED / 穿搭）选中后出现一整块长方形色块的问题：
  - 1.6.15 的扫描脚本把「伪元素是红色短条」的元素本身也打了 `data-batared-bar`，
    CSS 又给该元素铺了主题色底 → 选中项被整块主题色盖住。
  - 现在扫描结果分两类：`data-batared-bar="pseudo"`（只改 `::before/::after` 短条）
    与 `="self"`（元素本身是无文字、窄矮的纯色条才铺色）；带文字元素永不铺底色。
  - `.channel-container` 内 `--color-active-background` 置为 `transparent`，
    并强制 `.channel-content.active` 背景透明，选中态只剩底部 2px 短条。
- 短条颜色仍跟随主题色，深浅色一致。

## 1.6.15 变化

- 主题色预设「小红书红」改名「红薯红」（颜色不变）。
- 首页频道选中短条跟随主题色（渠道：`--primary` 变量 + 运行时扫描硬编码色）。
- 顶栏品牌位：隐藏 `img.header-logo`，用 `Batared` 字标代替（跟随主题色）。
- 笔记详情「关注」按钮：`.reds-button-new.outlined`（未关注态）边框与文字跟随主题色，
  已关注态保持站点灰色。


## 1.6.14 修复

- 首页瀑布流笔记卡片（`section.note-item`）原本只有投影、没有边框，主题色无处生效。
  现在加 1px `--batared-frame` 描边，封面与底栏之间的分隔线同色；无封面卡片同样处理。
- 深色模式下站点会挂 `html[dark]` / `.dark` / `.dark-mode` / `[data-theme=dark]`，
  特异性高于 `:root`，会压掉注入的深色主题变量（描边仍是默认红）。现在深色变量
  同时输出这些选择器，并由 JS 维护 `html.batared-dark` 兜底，深浅色切换即时生效。


## 主题色（1.6.13）

入口：设置 → 浏览设置 →「主题色」，7 个预设色块，点选即时生效。

- 存储：`SharedPreferences` 键 `theme_color_v1`（ARGB int），默认 `#FF2442`；
  取色统一走 `ThemeColor`，深色模式自动用 `primaryForDark()` 提亮。
- 原生部分：底栏选中图标/文字/胶囊（`softColor()`）、下载球、通知球、顶栏进度条、
  加载页文字与转圈、错误页重试按钮、协议弹窗、更新弹窗、下载管理页。
- 网页部分：`injectBrandSkin()` 在注入 `batared_glass.css` 之后追加一段变量覆盖
  （`:root` 与 `prefers-color-scheme: dark`），改 `--batared-primary`、
  `--batared-on-primary`、`--batared-soft`、`--batared-frame`。
- 卡片描边用 `--batared-frame`（浅色 26%、深色 36% 主色）：笔记卡片、用户卡片、
  通知卡片、评论卡片都跟着变色。
- 主界面在 `onResume` 比较 `appliedBrandColor`，变化时刷新原生部件并重新注入 CSS，
  不重载网页；设置页直接 `recreate()` 换色。


## 更新弹窗（1.6.12）

配置地址：`UpdateConfig.CONFIG_URL`
（https://gitee.com/xstxd/bataview-config/raw/master/update%20pop%20up.json）。

字段：`latestVer` / `notice`（兼容 `text`、`txet`）/ `downloadUrl`（兼容 `url`、`download`）。
远端文件是手改 JSON，解析器先按规范 JSON 取值，失配后按字段做宽松提取：
缺右引号、值里裸换行、末尾多逗号、下载地址没有 `https://` 都能正常读出。

触发时机：

- 启动时后台检查一次（协议未确认前不弹），有新版本即弹窗；
- 设置 →「当前版本」点击 = 同一次检查，无新版本提示「当前已是最新版本」。

弹窗内容：最新版本号、当前版本号、更新说明（可滚动、可选中复制），三个操作：

| 操作 | 行为 |
|---|---|
| 加入 QQ 群 | `mqqapi://card/show_pslcard` 打开群卡片，未装 QQ 时复制群号 |
| 不再提示 | 写入 `update_prompt_disabled_v1`，启动时不再自动弹；设置里该行变纯信息行，长按可恢复 |
| 用浏览器下载 | `ACTION_VIEW` 打开系统浏览器跳转 `downloadUrl`；无链接时按钮置灰 |


本项目严格以 Batared 1.7.19 (117) 源码为基线，只保留 Java WebView 实现，
不包含 Lite 模式、Compose、Kotlin、Coil、OkHttp 或原生数据层。

## 底栏设置（1.6.11）

设置 → 浏览设置 → 底栏设置：

- 首页、主页固定显示，不可删除；
- 直播、点点、消息三项可以逐项开关，并用 ↑ / ↓ 调整左右顺序；
- 配置即时保存到 `SharedPreferences`（键 `bottom_bar_config_v1`，
  格式 `LIVE:1,PUBLISH:0,MESSAGES:1`，顺序即显示顺序）；
- 关闭某项后底栏不再显示对应按钮，但该页面的其他入口（如消息通知、站内链接）照常可用；
- 从设置页返回主界面时按需重建底栏（`MainActivity.applyBottomBarConfig()`），
  不重启应用、不刷新网页；
- 对话框内提供「恢复默认」，恢复为 直播 · 点点 · 消息 全开。

## 悬浮球下载逻辑（1.6.10）

脚本：`app/src/main/assets/batared_download_guard.js`（`onPageFinished` 注入）。

点击悬浮球后按顺序尝试：

1. 笔记主视频：扫描文档、shadow root、同源 iframe 里的 `<video>`，排除评论区，
   取可见面积最大且正在播放的一个，有 http(s) 地址直接下载，`blob:` 走分块传输。
2. 原生嗅探兜底：DOM 取不到地址（MSE / hls.js / `srcObject` / shadow DOM）时，
   调用 `XhsNativeBridge.downloadCapturedNoteVideo()`，使用
   `shouldInterceptRequest` 捕获的真实媒体地址；有近期音频地址时自动 mux 合轨。
   该兜底只在笔记详情页、且捕获时间在 3 分钟内生效。
3. 笔记主图片：页面完全没有主视频元素时视为图文笔记，先取笔记主图；视频路径全部
   失败后再兜底取图。
4. 都取不到时提示「未找到可下载视频或图片」，并把 DOM 诊断信息写入应用日志
   （`Download/no media diag=...`）。

长按悬浮球仍是多图下载（`__bataredDownloadNoteImages`）。

## 本版 UI

- 保留网页自带顶栏，并将高度从 50px 缩短到 36px
- Batared 品牌标识同步缩短
- 顶栏、状态栏与笔记区域统一使用 canvas 主题色
- `header.mask-paper` 自身强制使用 canvas 色，并清除背景图与毛玻璃层
- 页面加载后再以内联 important 样式强制顶栏使用 canvas 变量
- 浅色主题的 canvas 默认值改为纯白 `#FFFFFF`
- 恢复网页原始小红书 Logo，不再替换成 Batared 文字
- 底栏改用直角矩形，不再使用圆角
- 对 `html/body/#global/#mfContainer/.feeds-page` 全部强制写入纯白背景
- 页面加载后通过内联 `important` 锁定背景，避免回落到 `#FAFAFA`
- 站内 `window.open` 链接改回主 WebView 打开，修复头像/昵称无法进入作者主页
- 捕获所有站内 `/user/profile/` 点击并统一交给主 WebView
- 监听网页 `dark/class/data-theme` 状态变化，实时切换深浅背景
- 清除消息页 `.xhs-im-page` 及其父容器的顶部重复留白
- 隐藏消息列表空标题栏 `.xhs-im-conv-list__title-bar`
- 会话列表顶部间距压缩至 6px
- 底栏原“发布”入口改为“点点”，进入 `/ai_chat`
- 点点页面改用新的对话图标，并适配原生底栏高度
- 进入笔记详情页时强制隐藏底栏，离开笔记后自动恢复
- 笔记页底栏使用瞬时隐藏，不播放收起动画
- 隐藏网页设置菜单中不适合 WebView 的四个入口
- 隐藏“键盘快捷键”入口
- 悬浮球下载严格限定笔记主媒体，排除评论区图片和视频
- 浅灰画布、白色内容卡片、18dp 圆角与轻阴影
- 大圆角搜索框
- 选中图标胶囊样式的五入口底栏（1.6.11 起中间三项可关闭、可排序）
- 笔记详情、用户页、通知和评论同步卡片化
- 下划隐藏底栏、顶栏保持固定

## 构建

需要 JDK 17 与 Android SDK 34：

```powershell
.\gradlew.bat :app:assembleCoexistRelease
```

输出：`app/build/outputs/apk/coexist/release/app-coexist-release.apk`

`coexist` flavor 包名为 `com.batared`，继续使用 Batared 长期签名。
