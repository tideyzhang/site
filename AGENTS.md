# tideyzhang 个人网站 · 项目规范

本项目为 `tideyzhang` 个人静态网站，基于 **Astro 5 + Content Collections** 构建，视觉风格融合 **Astro Cactus** 的极简清单秩序与 **yihui.org** 的文人印刷质感（单栏留白、四角裁切线、细横线页眉、零卡片冗余）。

## 核心设计约定（维护与迭代须遵守）

1. **站点品牌**：统一使用 `tideyzhang`。
2. **双主题配色**：默认**白天纸墨浅色**（`#FAF9F6`），支持右上角一键切换**夜间深色**（`#1D2229`），状态持久化在 `localStorage`。
3. **「课堂大屏」与明暗模式彻底解耦**：
   - 点击「课堂大屏」（或按 `F` / `Esc`）**绝不改动当前浅色或深色主题**，仅隐藏页眉、裁切角标、上下期导航与页脚，并放大版宽与正文字号。
4. **「每日一首」原位渐进注问体系**：
   - 打开默认呈现**纯净全文**（无高亮、无下划线、无注释、无问题）；
   - **重点高亮（`H`）**：使用**记号笔暖荧光黄（浅色）/ 暖琥珀暗金（深色）**标出教师划定的重点句段（`line.highlights`），并在屏幕右侧呈现小黄线快速定位导航（支持悬停预览与点击跳转），可与注释/思考任意叠加；
   - **原位注释（`N`）**：使用**绛红（浅色）/ 暖金（深色）**虚线标注与左侧细竖线，直接展开在对应诗句下方；
   - **思考问题（`Q`）**：使用**石青靛蓝（浅色）/ 天青蓝（深色）**与注释严格分色；针对全篇的问题置于**标题下方、正文开头**（`globalQuestions`），针对句段的问题原位嵌在对应诗句下方（`line.question`）；
   - 英文诗按需通过 `bilingual` / `altTranslation` 在控制条提供「英文对照」与异译对照开关；长篇共读可按需使用 `isProse`、`introBlocks`、`stanzaHeadings`。

## 内容目录与可视化编辑

| 栏目 | 路径 | 格式 |
| :--- | :--- | :--- |
| 每日一首 | `src/content/poems/*.json` | JSON（新篇可与 `../班主任工作/每日一首/已分享诗单.md` 同步） |
| 历史文章 | `src/content/posts/*.md` | Markdown |
| 观看记录 | `src/content/media/*.json` | JSON（电影 / 纪录片 / 书 / 课程 / 剧集） |
| 教学动画 | `src/content/labs/*.json` + `public/labs/<slug>/` | JSON 索引 + 独立静态交互网页动画 |
| 项目作品 | `src/content/projects/*.json` | JSON |
| 首页与关于 | `src/content/site.json` | JSON（供 `index.astro` 与 `about.astro` 读取） |

- **本地可视化后台**：`admin/server.mjs` + `admin/index.html`（零依赖，仅监听 `127.0.0.1:4322`），可通过 `npm run admin` 或双击 `启动编辑后台.command` 启动，支持本地校验与一键发布到 GitHub。
- **云端 Pages CMS**：根目录 `.pages.yml`（启用 `settings.content.merge: true`），登录 `https://app.pagescms.org` 即可在任意浏览器在线编辑并直接提交回仓库。

## 常用命令

```bash
npm run admin    # 启动本地可视化编辑后台（http://127.0.0.1:4322）
npm run dev      # 本地预览（http://localhost:4321）
npm run build    # 构建静态站点至 dist/（校验全部 Zod Schema）
npm run preview  # 预览静态产物
```
