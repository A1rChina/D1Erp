# D1 ERP 工作台

本项目是一个基于 SvelteKit、Cloudflare Pages 和 Cloudflare D1 的 ERP 风格运营工作台。项目最初来自 D1 数据库管理工具，现在的方向是把 Forecast 需求、生产计划、仓库、执行、主数据和数据库管理整合到一个业务驾驶舱里。

## 当前范围

- ERP 驾驶舱首页和模块导航。
- Forecast 需求池、客户订单、生产计划、周计划执行、生产报工、销售出库、收货日历、库存台账、不良跟踪和主数据页面。
- Cloudflare D1 数据库管理页面，包括数据库、表、记录、SQL 执行、导出和多维表格工作区。
- 面向业务表和网格元数据的 D1 migrations。
- 部分流程在 D1 绑定不可用时使用本地开发数据作为兜底。

## 技术栈

- SvelteKit 2 和 Svelte 5
- Vite
- Tailwind CSS 和 daisyUI
- Cloudflare Pages adapter
- Cloudflare D1 bindings
- Wrangler
- pnpm
- Vitest 和 Playwright

`package.json` 声明的包管理器是 `pnpm@10.10.0`。安装依赖、构建和部署时优先使用 pnpm。

## 目录结构

| 路径                               | 作用                                                    |
| ---------------------------------- | ------------------------------------------------------- |
| `src/routes/+page.svelte`          | ERP 驾驶舱首页。                                        |
| `src/routes/+layout.svelte`        | 顶部导航和模块菜单。                                    |
| `src/lib/erp/modules.ts`           | ERP 模块注册表，供导航和动态占位页共用。                |
| `src/routes/[module]`              | 尚未做专属页面的业务模块占位路由。                      |
| `src/routes/<module>/+page.svelte` | 已实现的业务模块页面。                                  |
| `src/routes/api/**/+server.ts`     | 业务接口和 D1 管理接口。                                |
| `src/routes/db/**`                 | D1 数据库管理和多维表格工作区。                         |
| `src/components`                   | 业务页面共用组件。                                      |
| `src/lib/grid`                     | 网格 schema、关系字段和 D1 同步逻辑。                   |
| `src/lib/plugin`                   | 原 D1 管理器插件面板，例如表浏览、CSV、查询和语义查询。 |
| `src/lib/server`                   | 服务端数据库、AI 和开发数据兜底逻辑。                   |
| `migrations`                       | Cloudflare D1 SQL 迁移文件。                            |
| `locales` 和 `project.inlang`      | 原项目保留的多语言资源。                                |
| `static`                           | SvelteKit 静态资源。                                    |
| `tests`                            | Playwright 测试。                                       |

## 业务路由

| 区域     | 模块            | 路由                    | 状态             |
| -------- | --------------- | ----------------------- | ---------------- |
| 驾驶舱   | 首页            | `/`                     | 已建             |
| 需求中心 | Forecast 需求池 | `/forecast-demand`      | 已建             |
| 需求中心 | 客户订单        | `/customer-orders`      | 已建             |
| 需求中心 | 生产计划        | `/production-plans`     | 已建             |
| 需求中心 | 周计划执行跟踪  | `/weekly-execution`     | 已建             |
| 主数据   | 项目资料        | `/project-master`       | 已建             |
| 主数据   | 供应商资料      | `/supplier-master`      | 已建             |
| 主数据   | 原材料资料      | `/material-master`      | 已建             |
| 主数据   | 工装管理        | `/tooling-management`   | 已建             |
| 主数据   | 设备管理        | `/equipment-management` | 已建             |
| 仓库中心 | 收货日历        | `/warehouse`            | 已建             |
| 仓库中心 | 库存台账        | `/inventory`            | 已建             |
| 执行中心 | 采购入库        | `/purchase-inbound`     | 占位             |
| 执行中心 | 销售出库        | `/sales-outbound`       | 已建，类型清理中 |
| 执行中心 | 生产报工        | `/production-reporting` | 已建             |
| 执行中心 | 设备停机        | `/equipment-downtime`   | 占位             |
| 执行中心 | 不良跟踪        | `/defect-tracking`      | 已建，类型清理中 |
| 数据中心 | 周报中心        | `/weekly-reports`       | 占位             |
| 数据中心 | KPI 分析        | `/kpi-analysis`         | 占位             |
| 数据中心 | 数据分析        | `/data-analysis`        | 占位             |

数据库管理路由单独保留：

| 路由                     | 作用               |
| ------------------------ | ------------------ |
| `/db/{database}`         | 数据库管理入口。   |
| `/db/{database}/{table}` | 表数据查看和编辑。 |
| `/db/{database}/grid`    | 多维表格工作区。   |

## API 范围

业务接口位于 `src/routes/api`：

- `/api/forecast-demand`
- `/api/forecast-demand/push`
- `/api/forecast-demand/close`
- `/api/forecast-demand/seed-lineage`
- `/api/customer-orders`
- `/api/customer-orders/inbound`
- `/api/production-plans`
- `/api/production-reporting`
- `/api/sales-outbound`
- `/api/inventory`
- `/api/project-master`
- `/api/supplier-master`
- `/api/material-master`
- `/api/tooling-management`
- `/api/equipment-management`
- `/api/delivery-requirements`
- `/api/lineage`
- `/api/grid/*`
- `/api/db/*`

D1 数据库管理接口仍是系统的一部分。ERP 页面和运营数据视图在开发、排错和数据核实时，都需要保留底层数据库访问能力。

## 数据库迁移

SQL 迁移文件位于 `migrations`。使用 Wrangler 执行：

```bash
pnpm wrangler d1 migrations list d1 --local
pnpm wrangler d1 migrations apply d1 --local
pnpm wrangler d1 migrations apply d1 --remote
```

主要表组：

- `forecast_demand`、`execution_order` 和相关 lineage 表，用于需求到执行的追踪。
- `project_master`、`supplier_master`、`material_master`、BOM、工装和设备表，用于主数据。
- `inventory_ledger` 和 `inventory_transaction`，用于原材料、在制品、成品和不良品库存。
- `production_plan` 和 MES 报工表，用于计划和执行。
- 交付需求和销售出库表，用于发货计划和出库执行。
- `grid_field_meta`，用于多维表格配置。

迁移文件一旦应用到真实 D1 数据库，就不要删除、重排或重编号。

## 本地开发

安装依赖：

```bash
pnpm install
```

启动开发服务器：

```bash
pnpm dev
```

检查、构建和测试：

```bash
pnpm check
pnpm build
pnpm test:unit
pnpm test
```

Cloudflare Pages 的构建产物会生成在 `.svelte-kit/cloudflare`。

## Cloudflare 配置

项目使用 `@sveltejs/adapter-cloudflare` 和 `wrangler.jsonc`。

D1 数据库通过 Cloudflare Pages 环境变量绑定，命名模式为 `DB_*`。原 D1 管理器能力支持多个 D1 绑定；ERP 业务流程默认存在一个主要运营数据库。

可选环境变量：

- `SHOW_INTERNAL_TABLES`：在数据库管理页面显示 SQLite/D1 内部表。
- `OPENAI_API_KEY`、`OPENAI_API_URL`、`OPENAI_MODEL`：用于语义 SQL 查询。
- `AI`、`CFAI_MODEL`：用于 Cloudflare AI Worker 语义查询。

## 部署

构建并部署到 Cloudflare Pages：

```bash
pnpm build
pnpm wrangler pages deploy --project-name d1-manager .svelte-kit/cloudflare
```

如果本地工作区有未提交改动，Wrangler 可能需要：

```bash
pnpm wrangler pages deploy --project-name d1-manager .svelte-kit/cloudflare --commit-dirty=true
```

只有在 Wrangler 返回部署完成，并且线上 Pages URL 返回 HTTP 200 后，才算部署完成。

## 本地清理

以下路径是本地生成物，可以在清理工作区时删除：

- `node_modules`
- `.svelte-kit`
- `.wrangler`
- `.husky/_`
- `build`
- `package`
- `project.inlang/cache`

这些路径已被 Git 忽略，可通过安装依赖、启动开发服务器、构建或准备 Husky 重新生成。

## 维护注意事项

- 新增或重命名业务模块时，同步维护 `src/lib/erp/modules.ts`、首页和专属模块路由。
- `migrations` 对真实数据库生效后按追加方式维护，不回改历史迁移。
- 本仓库优先使用 pnpm，不建议混用 npm lockfile。
- 当前销售出库和不良跟踪已经接入 ERP 导航，但还需要做 TypeScript 类型清理，才能通过完整检查。
- 旧截图和旧 D1 Manager 截图文档已删除；除非这些资产会被持续维护，否则 README 不再引用本地图片。
