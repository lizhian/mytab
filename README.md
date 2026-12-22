# Mytab

Mytab 是一个 Chromium 浏览器新标签页工作台扩展，集**浏览器标签收纳**、**GitHub / GitLab 仓库看板**与**书签 / S3 跨设备同步**于一体，帮助你在不丢失上下文的前提下保持浏览器整洁。

## 核心功能

### 1. 标签工作台

- **三栏布局（空间 → 分组 → 已保存标签）**：支持创建、重命名、删除、搜索与拖拽排序，也支持跨空间移动分组。
- **实时标签收纳**：将当前窗口的浏览器标签直接拖入分组，或一键收纳所有未固定标签到按时间戳命名的新分组。
- **一键恢复与整理**：支持在后台一键打开整个分组，按域名自动整理当前窗口的浏览器标签（保留固定标签与 Mytab 页面位置）。
- **单页防重复**：同一浏览器窗口内打开新的 Mytab 标签页时，自动关闭该窗口内其余重复的 Mytab 页面。
- **使用频率统计**：记录近 30 天标签点击次数，支持按常用程度排序。

### 2. GitHub 与 GitLab 面板

- **GitHub 仓库视图**：集中查看 Starred 关注仓库与自有仓库，支持搜索、多维度排序（名称、Star 数、趋势、收藏时间、最近提交时间）及 Fork 同步状态。
- **Star 增长追踪**：刷新时采样，每个 UTC 小时保留最新 1 条近 24 小时 Star 快照，在列表中展示近 24 小时 Star 增量并支持按趋势排序。
- **本地仓库类型管理**：支持无限数量的自定义仓库类型，提供统一输入框搜索与快捷创建；支持手动将关联最多的 32 个类型单向镜像到 GitHub Lists，并提供 JSON 导入导出（覆盖同名、保留本地独有）。
- **多实例 GitLab 视图**：支持配置多个 GitLab 实例，统一浏览、搜索和排序可访问项目。
- **本地缓存与认证**：通过 Personal Access Token 读取数据并缓存在浏览器本地。

### 3. 同步与备份

- **浏览器收藏夹为数据源**：以浏览器收藏夹中的 `mytab` 目录作为工作台事实源，天然兼容浏览器自带书签同步。
- **JSON 备份**：支持完整工作台的 JSON 导入与导出。
- **S3 兼容对象存储同步**：可选配置 S3（如 Cloudflare R2、MinIO、AWS S3 等），支持基于时间戳版本的自动/手动同步，涵盖工作台快照、GitHub Star 历史与仓库类型；提供“本地覆盖远端”、“远端覆盖本地”、工作台备份和独立仓库类型备份（历史备份保留 30 天）。

### 4. 禅道 Bug 收件箱

在设置中填写禅道服务地址、账号、密码和产品 ID（如 `55,54`）。只填站点根地址时默认使用 `/zentao/`，其他安装目录请写全。保存并授权后，从侧栏进入禅道，点击 Bug 标题可打开禅道详情。

「指派给当前账号」开关默认开启。关闭后显示所选产品的全部未解决 Bug，每条列出指派人。开关状态保存在本地，侧栏角标和列表数量随筛选同步更新。

打开 Mytab 时会立即获取未解决数量，之后每分钟自动更新，无需打开禅道面板。自动刷新失败时不提示错误，保留本次打开以来最近一次成功的结果。尚未获取到数据或数量为零时不显示角标。

已在禅道 11.5 的 PATH_INFO 接口上验证。扩展只在本地保存登录所需的密码摘要，该摘要可用于登录，请妥善保护。建议使用 HTTPS，HTTP 仅用于可信内网。

## 安装使用

环境要求：Node.js 与 npm。

```bash
npm install
npm run build
```

构建完成后，在 Chrome / Edge / Brave 等 Chromium 浏览器中加载：

1. 打开扩展管理页（如 `chrome://extensions`）。
2. 开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择项目根目录下的 `dist` 文件夹。
4. 新建标签页即可开始使用。

## 本地开发

```bash
npm run dev       # 启动 Vite 开发服务器（仅界面预览）
npm run test      # 运行单元测试
npm run lint      # ESLint 代码检查
npm run build     # TypeScript 类型检查并构建 dist
npm run preview   # 预览构建产物
```

> `npm run dev` 仅用于预览页面样式；标签收集、收藏夹同步及动态主机权限等扩展能力需构建后加载到浏览器中验证。

## 项目结构

```text
├── public/                 # Manifest V3 配置与 background service worker
├── src/
│   ├── App.tsx             # 标签工作台主界面与统一设置页
│   ├── GithubView.tsx      # GitHub 仓库看板、Star 增量与类型管理
│   ├── GitlabView.tsx      # 多实例 GitLab 项目视图
│   └── lib/                # Chrome Tabs、书签持久化、S3 同步、点击统计与 Git API
├── tests/                  # 核心逻辑单元测试
├── CONTEXT.md              # 领域术语与行为约束
└── docs/adr/               # 架构决策记录（ADR）
```

## 技术栈

- React 19 + TypeScript
- Vite 8 + Tailwind CSS 4 + daisyUI 5
- dnd kit + lucide-react
- Chrome Extensions Manifest V3

## 数据与权限说明

- 基础权限仅申请 `tabs`、`bookmarks`、`storage`、`favicon`，用于标签收纳与收藏夹同步。
- GitHub、GitLab、禅道及 S3 对应的网络访问权限仅在配置相关功能时通过 `optional_host_permissions` 动态申请。
- Token 与 S3 密钥仅保存在本地浏览器存储中。
- 执行 JSON 导入或 S3“远端覆盖本地”会整体替换当前工作台，操作前建议先导出备份。

## 友情链接

- [Linux.do](https://linux.do/)

## License

[MITNC-1.0](LICENSE)
