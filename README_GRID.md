# Cloudflare D1 多维表格工作台 (Grid Workspace) 说明文档

多维表格工作台集成了 `@glideapps/glide-data-grid` Canvas 高性能表格与 Cloudflare D1 数据库，并在不修改原有业务表结构的前提下，通过元数据表提供富文本、数字、状态、多选和关联字段等编辑与渲染能力。

---

## 1. 安装依赖

在项目根目录下执行以下命令安装 React 及 Glide Data Grid 核心依赖：

```bash
npm install
```

> 提示：如果使用 `npm install` 遇到 Peer Dependency 冲突，可添加 `--legacy-peer-deps` 参数：
> `npm install react@18.3.1 react-dom@18.3.1 @glideapps/glide-data-grid@6.0.3 @types/react@18.3.1 @types/react-dom@18.3.1 --legacy-peer-deps`

---

## 2. 执行数据库迁移 (Migration)

配置多维表格需要一张额外的元数据配置表 `grid_field_meta`。我们提供了两种初始化方式：

### 自动初始化 (推荐)
后端接口被调用时，会自动在当前的 D1 数据库中执行 `CREATE TABLE IF NOT EXISTS grid_field_meta (...)`。您不需要手动执行任何 SQL 即可开箱即用。

### 手动初始化
您也可以在 Cloudflare Dashboard 或者是通过 Wrangler 命令行在您的 D1 数据库上执行 `./migrations/grid_field_meta.sql`：

```bash
# 本地 D1 开发环境执行：
wrangler d1 execute <YOUR_LOCAL_DB_NAME> --file=./migrations/grid_field_meta.sql --local

# 线上 D1 生产环境执行：
wrangler d1 execute <YOUR_PRODUCTION_DB_NAME> --file=./migrations/grid_field_meta.sql --remote
```

---

## 3. 绑定 D1 数据库

在 Cloudflare Pages / Workers 部署时，需要将您的 D1 数据库绑定到环境变量。

### 本地开发绑定
在本地开发时，我们需要在项目根目录下配置 `wrangler.toml` 或通过环境变量启动。例如创建 `wrangler.toml`：

```toml
[[d1_databases]]
binding = "DB" # 默认绑定为 DB，UI中显示为 default
database_name = "your-local-db"
database_id = "your-d1-database-id"
```

### 线上部署绑定
在 **Cloudflare Dashboard > Workers & Pages > 您的 Pages 项目 > Settings > Functions > D1 database bindings** 中：
- 添加一个绑定，名称为 `DB`（对应 UI 中的 `default`）或 `DB_xxx`，选择您对应的 D1 数据库。

---

## 4. 启动本地开发

运行以下命令启动本地 Vite 开发服务器：

```bash
npm run dev
```

启动后，访问 `http://localhost:5173/`。选择对应的数据库，点击顶部的 **“多维表格工作台”** 按钮即可进入网格视图。

---

## 5. 部署到 Cloudflare Workers / Pages

D1 Manager 基于 SvelteKit 编译为 Cloudflare Pages 项目。部署命令为：

```bash
# 构建并部署到 Cloudflare Pages
npm run upload
```

此命令将调用：
`pnpm build && wrangler pages deploy --project-name d1-manager .svelte-kit/cloudflare`
请确保将 `--project-name` 修改为您在 Cloudflare Pages 上的实际项目名称。

---

## 6. 配置关联字段 (Relation)

关联字段允许在表格中显示另一个表的相关字段信息（如标签名），并在编辑时自动提供搜索下拉菜单，保存时往数据库写入实际的 ID/值。

### 示例配置步骤
假设您有以下两个表：
1. `projects`：项目表。含主键 `id` 和字段 `project_name`。
2. `products`：产品表。含字段 `project_id` 需要关联到 `projects.id` 并显示 `project_name`。

**配置指南：**
1. 进入多维表格工作台，选择 `products` 表。
2. 点击右侧抽屉面板的 **“属性配置”** 选项卡。
3. 在 “选择需设置字段” 中选择 `project_id`。
4. 将 “显示类型” 切换为 **“关系关联 (relation)”**。
5. 在下方出现的关联配置中：
   - **关联到表**：选择 `projects`。
   - **保存值对应字段 (Value)**：输入 `id`。
   - **呈现标签对应字段 (Label)**：输入 `project_name`。
6. 输入框失去焦点时将自动保存。此时，`products` 表的 `project_id` 列已成功变为关联列：
   - 单元格内将高亮蓝色字体，显示对应的 `project_name`。
   - 双击或在右侧抽屉编辑该字段时，将呈现 `projects` 表的下拉列表选项，供您选择。
   - 保存修改后，数据库 `products.project_id` 中保存的是对应的整数/文本 ID，而界面展示的则是项目名称。
