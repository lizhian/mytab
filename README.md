# Mytab

Mytab 是一个 Chromium 浏览器新标签页扩展，用来收纳、分组和重新打开当前浏览会话。它将打开的网页转换为可持久保存的标签，并通过浏览器收藏夹、JSON 备份或 S3 在不同设备间保留工作上下文。

## 主要功能

### 标签工作台

- 使用“空间 → 分组 → 标签”组织网页，支持创建、重命名、删除和搜索。
- 将当前窗口的浏览器标签拖入分组，或一键收纳所有未固定标签。
- 拖拽调整空间、分组和已保存标签的顺序，也可将分组移动到其他空间。
- 一键在后台打开整个分组，或编辑、删除单个标签。
- 按域名整理当前窗口的浏览器标签，同时保留固定标签和 Mytab 页面的位置。
- 记录近 30 天标签点击次数，可选按使用频率排序。

### GitHub 与 GitLab

- 查看 GitHub 关注仓库和自有仓库，支持搜索、排序、Star 趋势以及 Fork 同步状态。
- 在 Mytab 内自行维护不限数量的仓库类型，并可手动将关联最多的 32 个类型单向镜像到 GitHub Lists。
- 仓库类型支持完整 JSON 导入导出；导入会覆盖同名数据并保留本地独有数据。
- 添加多个 GitLab 实例，集中查看、搜索和排序可访问项目。
- GitHub 和 GitLab 数据使用 Personal Access Token 读取，并缓存在浏览器本地。

### 同步与备份

- 以浏览器收藏夹中的 `mytab` 目录作为工作台数据源。
- 支持完整工作台的 JSON 导入和导出。
- 可选配置 S3 兼容对象存储，手动或自动同步工作台快照、GitHub Star 历史与仓库类型。
- S3 支持“本地覆盖远端”、“远端覆盖本地”、工作台备份和独立仓库类型备份，历史备份保留 30 天。

## 安装

需要 Node.js 和 npm。

```bash
npm install
npm run build
```

构建完成后，在 Chrome 或其他 Chromium 浏览器中：

1. 打开扩展管理页（Chrome 为 `chrome://extensions`）。
2. 开启“开发者模式”。
3. 选择“加载已解压的扩展程序”，并加载项目下的 `dist` 目录。
4. 打开一个新标签页即可使用。

## 本地开发

```bash
npm run dev       # 启动 Vite 开发服务器
npm run test      # 运行测试
npm run lint      # 检查代码
npm run build     # 类型检查并生成 dist
npm run preview   # 预览构建结果
```

`npm run dev` 可预览界面，但收集浏览器标签、收藏夹同步和动态主机权限等能力需要在扩展环境中测试。

## 技术栈

- React 19 + TypeScript
- Vite 8 + Tailwind CSS 4 + daisyUI 5
- dnd kit
- Chrome Extensions Manifest V3

## 数据与权限

扩展使用 `tabs`、`bookmarks`、`storage` 和 `favicon` 权限完成标签收纳与收藏夹同步。GitHub、GitLab 和 S3 的网络访问权限仅在用户配置对应功能时动态申请。Token 与 S3 配置保存在浏览器本地存储中。

> 导入 JSON 或执行“远端覆盖本地”会替换当前工作台，操作前建议先导出备份。

## 友情链接

- [Linux.do](https://linux.do/)
