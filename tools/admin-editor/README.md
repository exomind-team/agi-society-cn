# AGI 官网管理员文字编辑原型

一个可运行的服务端本地 Git 内容库原型，管理员界面不要求理解 Git。它验证“编辑文字 → 私有草稿 → 查看变化 → 确认正式版本 → 恢复历史”，不等同于已上线的官网 CMS。

## 直接启动

需要已有 Node.js 20+、Git。不需要安装 npm 包。

```sh
cd tools/admin-editor
node server/cli.mjs init-v7-fixture ./v7-editor-data
node server/cli.mjs serve ./v7-editor-data 8787
```

打开 http://127.0.0.1:8787 。选择“Obsidian指南 · 正文说明”，编辑的是先锋 v7 一段真实正文中的普通文字片段。服务端 Git 保留原文件完整内容，只替换已登记的文字片段；其余 YAML、链接、表格、callout、组件等保持原字节。原始文件来源与 commit、blob 在 fixtures/upstream/manifest.json。这个独立数据库不会覆盖真实官网仓库。

固定夹具先按原始字节校验 Git blob。若整份文件仅从 LF 转为 CRLF，则只在内存还原 LF，再要求精确命中固定 blob；映射和初始化使用同一份验证后的内容。混合换行、裸 CR、BOM、空白或正文改动仍拒绝初始化。不会改写夹具或修改 Git 配置，也不需要清除已有工作。

也可在另外的空目录初始化纯演示资料：

```sh
node server/cli.mjs init-demo ./local-editor-data
node server/cli.mjs serve ./local-editor-data 8787
```

不要把两种初始化命令指向同一目录。初始化拒绝覆盖已有或不完整的数据目录。服务端界面位于 `web/`。未保存文字在当前标签页按入口路径、页面及版本核对恢复；冲突时先下载本机副本，再载入最新版。浏览器禁用存储或关闭标签页后不能依靠此副本。

运行 `npm run build:demo` 生成 `admin-editor-demo.html`。[独立 GitHub Pages 演示站](https://arcj137442.github.io/agi-admin-editor-demo/) 只展示页面内存中的示例编辑、比较、预览、确认和历史恢复。刷新即重置，不连接服务端，也不提供审核角色。发布到[独立演示仓库](https://github.com/ARCJ137442/agi-admin-editor-demo)与本仓库 VitePress 官网的部署相互独立，详见[发布边界](docs/RELEASE-GATES.md)。

## 已实现

- 本地真实 Git 正式版本，草稿单独保存在 Git 外。
- 保存草稿不会改正式版本；确认正式版本不会自动上线或推送。
- 草稿版本与正式版本双重乐观并发检查；跨进程写入锁及 Git ref CAS。
- 旧草稿、旧确认弹窗、外部 writer 抢先更新时拒绝覆盖。
- 历史恢复生成新提交，不改写旧历史；保留私有草稿并标明它与正式版的关系。
- 文件/操作白名单、同源请求检查、只读服务选项、固定静态资源清单。
- v7 普通文字片段受保护编辑。不是任意 Markdown/Vue 的安全编辑器，也不能改所有页面。
- 独立 `account-server.mjs` 服务构造时必须显式传入允许的 `origin`；缺少时直接失败。此包内没有默认监听器或生产配置。

## 实际测试

```sh
node --test tests/*.test.mjs tests/*.test.cjs
```

当前 `npm test` 结果为 126/126 通过（Node 22.23.4），覆盖编辑器状态、审核、历史恢复、冲突保存、账号表单、内容策略和固定夹具。构建测试还会逐字节比较独立 HTML 与临时目录中的新构建。

受控 DOM 测试不替代真实浏览器验收；既有 Chrome 155 记录仍保留在本机证据目录。当前浏览器复核已覆盖静态演示存储隔离和放弃修改路径，IME、读屏、移动端触控及真实代理仍需单独验收。

## 上线前还缺什么

此服务仅监听本机 127.0.0.1，无生产登录、角色和会话系统。不要直接暴露到公网，也不能仅加一个反向代理就当作认证完成。

正式版本目前只代表“服务器内容版本确认”，没有运行 VitePress 构建、部署正式站或同步 GitHub。线上发布需要独立构建检查与原子切换；GitHub 同步需要私有草稿排除、分叉/冲突处置和经授权的凭据。图片上传、格式编辑、公开贡献及真实账号/角色审核留待下一阶段。

### 本机审核流程模拟

可用一份独立演示数据体验“保存草稿 → 提交审核 → 模拟审核员批准/退回 → 确认写入本地正式版本”的状态流：

```sh
node server/cli.mjs init-demo ./local-review-demo-data
node server/cli.mjs serve-review-demo ./local-review-demo-data 8788
```

打开 http://127.0.0.1:8788。数据目录必须是新目录，且不能与其他初始化目录共用。页面里的编辑者/审核者切换只是流程演示；服务没有登录、会话或真实权限，任何能访问本机端口的人都能调用审核操作。**不得放到内网/公网，也不能把模拟批准当成真实审核或审计。** 模拟草稿和正式版本持久保存在此演示目录，刷新不会重置；它们不会写入官网仓库或部署流程。

API、数据目录、恢复和故障边界见 server/API.md；发布前检查见 docs/RELEASE-GATES.md；与实际网站的边界见 docs/INTEGRATION-BOUNDARY.md。

## 放入现有先锋仓库

本目录可以整体作为 tools/admin-editor/ 新增，不改变现有站点构建或部署流程。独立 package.json 明确 CommonJS 浏览器逻辑测试边界，避免继承主仓库 type:module 导致测试加载错误；服务器仍用 .mjs。运行数据必须留在忽略目录或仓库外，不得推送私有草稿。这个原型默认不挂入公网导航，不自动启动服务。
