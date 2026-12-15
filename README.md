# tideyzhang · 个人网站

基于 **Astro 5 + Content Collections** 构建的极简多栏目个人静态网站，设计融合了 Astro Cactus 的极简清单秩序与 yihui.org 的文人印刷质感。

## 可视化编辑后台（双轨方案）

1. **本地专用中文可视化后台（推荐，支持全栏目与逐句原位注/问编辑）**：
   - **一键启动**：在 Finder 中直接双击项目根目录的 `启动编辑后台.command`，或在终端运行 `npm run admin`；
   - **访问地址**：自动打开 `http://127.0.0.1:4322`（仅监听本机回环地址，零外部依赖）；
   - **核心能力**：可视化增删改「每日一首（含篇前导读、全篇思考、逐句绛红注释与石青思考问题、一键整首粘贴）」「历史文章（Markdown 实时预览）」「观看记录」「项目作品」以及「首页与关于页文案」，支持 `⌘+S` 保存、本地构建校验与**一键发布到 GitHub**。
2. **云端免部署编辑（Pages CMS，手机 / 教室电脑 / 任意浏览器可用）**：
   - 仓库根目录已配置 `.pages.yml`；
   - 打开 `https://app.pagescms.org`，使用 GitHub 账号登录并选择 `tideyzhang/site` 仓库，即可直接在线完整编辑「每日一首（含全文、导读背景与逐句注问）」、文章、观看记录、项目及首页/关于文案，保存后自动提交到 GitHub 并触发 EdgeOne Pages 重新部署。

## 栏目与内容维护（纯文本文件，适合后台与 AI 协同维护）

| 栏目 | 路径 | 数据格式 | 说明 |
| :--- | :--- | :--- | :--- |
| **每日一首** | `src/content/poems/*.json` | JSON | 默认纯净全文，支持篇前导读、原位注释（绛红/暖金）、原位与全篇思考问题（石青/天青）、课堂大屏（保持当前明暗主题，仅隐藏无关元素并放大字号） |
| **历史文章** | `src/content/posts/*.md` | Markdown | 教学随笔与长文归档 |
| **观看记录** | `src/content/media/*.json` | JSON | 电影、纪录片、书、课程、剧集记录，支持分类筛选 |
| **项目** | `src/content/projects/*.json` | JSON | 个人与教学项目清单 |
| **首页与关于** | `src/content/site.json` | JSON | 首页简介、卷首语与「关于」页面正文段落 |

## 本地运行与构建

```bash
npm run admin    # 启动本地可视化编辑后台（http://127.0.0.1:4322）
npm run dev      # 本地预览站点（默认 http://localhost:4321）
npm run build    # 生成纯静态站点到 dist/
npm run preview  # 预览 dist/ 静态构建产物
```

## 「每日一首」课堂快捷键

- `H`：显隐重点高亮（白天记号笔暖荧光黄 / 夜间柔和暖琥珀）与右侧小黄线快速定位导航
- `N`：原位显隐注释（绛红 / 暖金）
- `Q`：原位显隐思考问题（石青靛蓝 / 天青；全篇问题在开头，句段问题在对应诗句下方）
- `F` / `Esc`：进入或退出「课堂大屏」（不改动当前浅色/深色配色，仅隐藏导航与无关装饰并放大字号）

## 线上部署（GitHub + 腾讯云 EdgeOne Pages）

- **源码仓库**：`https://github.com/tideyzhang/site`（默认分支 `main`）
- **构建命令**：`npm run build`
- **输出目录**：`dist`
- **Node.js 版本**：`20` 或 `22`（已在 `.nvmrc` 与 `package.json` 声明）
- **自动更新**：每次向 `main` 分支 `git push` 后，EdgeOne Pages 自动重新构建并发布。
