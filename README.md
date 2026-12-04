# AGI Society CN

中国通用人工智能协会（AGI Society CN）官方网站。基于 **VitePress + Nólëbase** 构建的学术知识库。

🔗 在线访问：<https://exomind-team.github.io/agi-society-cn/>

---

## Obsidian 所见即所得编辑（推荐）

本项目的 `content/` 目录就是一个 **Obsidian Vault**。你用 Obsidian 编辑内容时看到的效果，就是网站上最终呈现的效果。

### 前提

- 安装了 [Node.js](https://nodejs.org/)（≥22）
- 安装了 [Obsidian](https://obsidian.md/)

### 开始编辑

```bash
# 1. 克隆仓库
git clone https://github.com/exomind-team/agi-society-cn.git
cd agi-society-cn

# 2. 安装依赖（仅需一次）
npm install

# 3. 启动本地预览服务器
npm run dev
```

### 编辑流程

```
┌─────────────────────────────────────────────┐
│                                              │
│   用 Obsidian 打开 content/ 目录              │
│         │                                    │
│         编辑、新建 .md 文件                   │
│         │                                    │
│   在浏览器 http://localhost:5173/agi-society-cn/ 预览 │
│         │                                    │
│         提交 Pull Request                     │
│                                              │
└─────────────────────────────────────────────┘
```

1. 打开 Obsidian → "打开其他 Vault" → 选择 `content/` 目录
2. 像写笔记一样编辑 Markdown，Obsidian 所见即所得
3. 浏览器访问 `http://localhost:5173/agi-society-cn/` 实时预览最终效果
4. 满意后提交 Pull Request

> 编辑已有文件内容网站会即时刷新。**新增文件后侧边栏 2 秒内自动更新**，无需重启。

### 内容结构

```
content/
├── index.md           # 首页
├── about/             # 协会简介、研究团队
├── research/          # 学术研究（NARS 理论、GTI、NAC）
├── conference/        # 学术会议（2016-2026 年会 + 组会）
├── wiki/               # 思想书库等维基内容
├── projects/          # 项目介绍
├── contact/           # 联系我们
└── public/             # 发布到站点根路径的公共资源
```

每个目录对应网站导航栏的一个板块。新增页面放到对应目录即可自动出现在侧边栏中。

### 页面元数据（Frontmatter）

页面顶部 `---` 之间的内容决定了它在网站上的显示方式：

```yaml
---
title: 页面标题           # 同时作为侧边栏显示名
date: 2024-07-13         # 日期（会议页面需要，用于排序）
order: 1                 # 手动排序（数字越小越靠前）
comments: true           # 开启评论区
---
```

> 详细的 frontmatter 规范请参阅 [CLAUDE.md](./CLAUDE.md) 第 2 章。

---

## 本地构建与预览

```bash
npm install          # 安装依赖（仅需一次）
npm run dev          # 启动开发服务器 → http://localhost:5173/agi-society-cn/
npm run build        # 构建生产版本 → dist/
npm run check:content-links  # 检查 Obsidian wikilink 与构建资源
npm run nars:catalog # 从结构化资料生成 NARS 索引和各实现页的基础资料
npm run publish:tencent --confirm=tencent-main # 明确批准后，手动触发 main 的腾讯云生产发布
npm run serve        # 预览构建产物
```

会议与 NARS 资料维护还提供辅助命令：`npm run nars:catalog` 会根据 `data/nars-implementations.json` 更新索引和各实现页；B 站审计脚本需要通过 web-access/CDP 提供目标页，再运行 `node scripts/audit-bilibili-conference.mjs --target=<CDP target id> --write`。脚本只生成候选报告，正式更新会议页面前仍需人工核对。

普通 `dev`/`main` 推送只用于 GitHub Pages 测试和 Gitea 源码镜像同步；腾讯云正式镜像必须在 `main` 干净且已推送后，人工执行 `npm run publish:tencent --confirm=tencent-main`，并在 GitHub Actions 的 `publish_tencent` 选项中确认。

---

## 贡献方式

| 方式 | 适用人群 | 说明 |
|------|---------|------|
| **Obsidian 编辑** | 所有人 | 打开 `content/` Vault 即可编辑，无需编程 |
| **GitHub PR** | 熟悉 Git | Fork → 修改 .md → 提交 PR |
| **GitHub Issue** | 所有人 | 提交建议或问题 |

详细指南见 [CONTRIBUTING.md](./CONTRIBUTING.md)。

---

## 技术栈

| 层面 | 技术 |
|------|------|
| 构建引擎 | VitePress |
| Markdown 增强 | Nólëbase Integrations（Wikilink、Callout、页面属性） |
| 样式 | CSS 自定义（学术极简风格） |
| 部署 | GitHub Pages + 自建服务器 |

---

## 开发参考

- [CLAUDE.md](./CLAUDE.md) — Agent 开发规范（13 章）
- [CONTRIBUTING.md](./CONTRIBUTING.md) — 贡献指南
- [官网后续维护计划](./docs/website-maintenance-plan.md) — 教师友好编辑流程、新闻动态采集与发布边界
- [NARS 项目与资料维护策略](./docs/nars-catalog-policy.md) — NARS 条目收录范围与查重
- [内容与代码维护细则](./docs/development-maintenance.md) — Wikilink、补丁、渲染排障与内容恢复
- [Nólëbase 文档](https://nolebase.ayaka.io/)
- [VitePress 文档](https://vitepress.dev/)

## 许可证

内容采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 许可。代码采用 MIT 许可。


## 正式站与独立预览

`npm run build` 默认生成正式站，不打包预览徽章和本地讨论工具。显式设置 `VITEPRESS_PREVIEW=true` 才生成带标识的预览；该模式不打包正式 Giscus 组件，编辑链接可用 `VITEPRESS_EDIT_BRANCH` 指向对应开发分支。两种模式都在构建结束时校验实际产物。`/community` 在正式站只保留旧入口说明，讨论演示在独立预览里保存和导出本机草稿，不提供账号或发布。

人物从 `/wiki/people/` 按组进入独页；分组以 `content/about/team.md` 原始名录为依据，独页沿用 `data/people-profiles.json`、`data/people-identities.json` 和原有署名、议程反链。旧三个人物入口及锚点保留作引用，不再单独出现在导航、站内搜索或知识地图。

默认主题在 [vars.css](./.vitepress/theme/styles/vars.css) 维护：组件按纸面、正文、强调、来源等 `--site-*` 角色取色和字体，VitePress 的变量在同处映射。明暗模式继续由 VitePress 管理；新增视觉主题时只替换这些角色，不复制内容或导航。当前没有第二套主题或切换控件。

构建完整离线 HTML：先执行 `VITEPRESS_PREVIEW=true VITEPRESS_BASE=/ npm run build`，再运行 `node scripts/offline/build.mjs`，结果位于 `delivery/offline/AGI-Wiki-完整离线预览.html`。Windows 可先在 PowerShell 设置 `$env:VITEPRESS_PREVIEW="true"; $env:VITEPRESS_BASE="/"` 后执行构建。外部视频和论文需联网；原始转写不进搜索和目录，但持有文件者可直接读取，不属于私密访问控制。

对当前构建，运行 `npm run check:content-links` 和 `node --test tests/site-mode-gate.test.mjs tests/site-design.test.mjs`；须用与构建相同的 `VITEPRESS_BASE`，非默认输出可设置 `TEST_DIST`。本地静态预览可用 `npx vite preview --host 127.0.0.1 --port 4197`（根路径）并运行 `node tests/site-design.spec.mjs`；测试默认用 Edge，也接受 `CHROMIUM_PATH`。早期 `home-layout`、`home-news-retention` 等历史保留审计锁定当时的源码和构建产物，请在相应历史版本运行，不能替代当前站点的行为回归。

详见 [社区演示规格](docs/specs/community-demo.md) 与 [人物关系规格](docs/specs/wiki-relations.md)。

分块交付可运行 `python scripts/offline/package.py delivery/offline/AGI-Wiki-完整离线预览.html delivery/parts`。每块不超过 5,000,000 字节；生成的清单与 PowerShell/Python 合并脚本校验逐块与总 SHA256，保留原分块，不修改系统执行策略。

### 单文件离线预发行版

先锋分支可通过修改 `release/offline-preview.json` 触发全站离线打包。预发行版同时提供独立 HTML 与 ZIP；可直接下载 HTML 后用浏览器打开，或解压 ZIP 阅读，两者正文文件完全相同，不再需要聊天分块合并（不是 GitHub 在线托管预览）；附源码 commit 与 SHA256。社区仅本地演示，未索引原料仍可访问，不是私密资料。发布边界、手动入口限制与验收见[离线预发行规范](docs/specs/offline-prerelease.md)。
