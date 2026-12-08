# tideyzhang · 个人网站

基于 **Astro 5 + Content Collections** 构建的极简多栏目个人静态网站，设计融合了 Astro Cactus 的极简清单秩序与 yihui.org 的文人印刷质感。

## 栏目与内容维护（纯文本文件，适合 AI 直接协同维护）

| 栏目 | 路径 | 数据格式 | 说明 |
| :--- | :--- | :--- | :--- |
| **每日一首** | `src/content/poems/*.json` | JSON | 默认纯净全文，支持原位注释（绛红/暖金）、原位与全篇思考问题（石青/天青）、课堂大屏（保持当前明暗主题，仅隐藏无关元素并放大字号） |
| **历史文章** | `src/content/posts/*.md` | Markdown | 教学随笔与长文归档 |
| **观看记录** | `src/content/media/*.json` | JSON | 电影、纪录片、书、课程、剧集记录，支持分类筛选 |
| **项目** | `src/content/projects/*.json` | JSON | 个人与教学项目清单 |

## 本地运行与构建

```bash
npm run dev      # 本地预览（默认 http://localhost:4321）
npm run build    # 生成纯静态站点到 dist/
npm run preview  # 预览 dist/ 静态构建产物
```

## 「每日一首」课堂快捷键

- `N`：原位显隐注释（绛红 / 暖金）
- `Q`：原位显隐思考问题（石青靛蓝 / 天青；全篇问题在开头，句段问题在对应诗句下方）
- `F` / `Esc`：进入或退出「课堂大屏」（不改动当前浅色/深色配色，仅隐藏导航与无关装饰并放大字号）

## 线上部署（GitHub + 腾讯云 EdgeOne Pages）

- **源码仓库**：`https://github.com/tideyzhang/site`（默认分支 `main`）
- **构建命令**：`npm run build`
- **输出目录**：`dist`
- **Node.js 版本**：`20` 或 `22`（已在 `.nvmrc` 与 `package.json` 声明）
- **自动更新**：每次向 `main` 分支 `git push` 后，EdgeOne Pages 自动重新构建并发布。
