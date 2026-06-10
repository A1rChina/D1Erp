# D1 Manager

D1 Manager is a web UI and API for Cloudflare D1, a serverless SQL database. It provides a user-friendly interface for managing databases, tables, and records, as well as an API for performing operations programmatically. D1 Manager simplifies database management, enabling users to focus on their data.

[![semantic-query-demo](./images/semantic-query-demo.gif)](https://storage.jacoblin.cool/semantic-query-demo.mp4)

## Features

- [x] Multiple D1 Databases
- [x] List all tables in a database
- [x] Show table schema
- [x] Run SQL queries
- [x] Run Semantic Queries (OpenAI API or Cloudflare AI Worker)
- [x] Edit table data through UI
- [x] I18n support (English, Chinese, Spanish, Japanese) [add more](./locales/) ([Online Editor](https://fink.inlang.com/github.com/JacobLinCool/d1-manager))
- [x] API support (see [routes/api](./src/routes/api/) for details)
- [x] Full-Linkage Document Lineage Trace (需求池全链路单据追溯，纵向下查与穿透查看)

## ERP Page Architecture

The application homepage is planned as an operations cockpit. The first step builds a consistent page frame and route entry for each business module; detailed business data, forms, and workflows can be added module by module later.

```text
驾驶舱

需求中心
├─ Forecast需求池
├─ 客户订单
├─ 生产计划
├─ 周计划执行跟踪

基础资料
├─ 项目资料

资源中心
├─ 型材管理
├─ 工装管理
├─ 设备管理

执行中心
├─ 采购入库
├─ 销售出库
├─ 生产报工
├─ 设备停机
├─ 不良跟踪

异常中心
├─ 异常登记
├─ 异常处理
├─ 异常关闭

数据中心
├─ 周报中心
├─ KPI分析
├─ 数据分析
```

| Center     | Page           | Route                     |
| ---------- | -------------- | ------------------------- |
| 驾驶舱     | 首页           | `/`                       |
| 需求中心   | Forecast需求池 | `/forecast-demand`        |
| 需求中心   | 客户订单       | `/customer-orders`        |
| 需求中心   | 生产计划       | `/production-plans`       |
| 需求中心   | 周计划执行跟踪 | `/weekly-execution`       |
| 基础资料   | 项目资料       | `/project-master`         |
| 资源中心   | 型材管理       | `/profile-management`     |
| 资源中心   | 工装管理       | `/tooling-management`     |
| 资源中心   | 设备管理       | `/equipment-management`   |
| 执行中心   | 采购入库       | `/purchase-inbound`       |
| 执行中心   | 销售出库       | `/sales-outbound`         |
| 执行中心   | 生产报工       | `/production-reporting`   |
| 执行中心   | 设备停机       | `/equipment-downtime`     |
| 执行中心   | 不良跟踪       | `/defect-tracking`        |
| 异常中心   | 异常登记       | `/exception-registration` |
| 异常中心   | 异常处理       | `/exception-handling`     |
| 异常中心   | 异常关闭       | `/exception-closure`      |
| 数据中心   | 周报中心       | `/weekly-reports`         |
| 数据中心   | KPI分析        | `/kpi-analysis`           |
| 数据中心   | 数据分析       | `/data-analysis`          |
| 数据库管理 | D1 表管理      | `/db/{database}`          |
| 数据库管理 | 多维表格       | `/db/{database}/grid`     |

## Setup

1. Fork this repo
2. Setup a **Cloudflare Pages** with the forked repo
    - Select the **SveltKit** framework preset.
    - Build command: `npm run build`
    - Build output directory: `.svelte-kit/cloudflare`
3. Use **Cloudflare Access** to protect the your site
    - The default access rules only restrict access to preview pages, so make sure to add other urls you want protected.
4. **Bind databases** to `DB_*` environment variables

![bind-d1](./images/bind-d1.png)

> Note: You can bind multiple databases to the manager. In theis example, `DB` will be `default` in the UI, and `DB_test` will be `test`.

### Environment Variables

Some plugins (e.g. Semantic Query) require additional environment variables to be set.

![set-env-var](./images/set-env-var.png)

Also, there are some configuration options that can be set through environment variables.

- `SHOW_INTERNAL_TABLES`: Show internal tables (`splite_*` and `d1_*`) in the UI.

#### Semantic Query

You can use OpenAI API or Cloudflare AI Worker to run Semantic Query.

OpenAI API:

- `OPENAI_API_KEY`: OpenAI API key for Semantic Query.
- `OPENAI_API_URL`: You may use this with Cloudflare AI Gateway to proxy requests to OpenAI API.
- `OPENAI_MODEL`: OpenAI API model for Semantic Query. Default to `gpt-4.1-mini`.

Cloudflare AI Worker:

- `AI`: Bind a Cloudflare AI Worker to this variable.
- `CFAI_MODEL`: Cloudflare AI Worker model for Semantic Query. Default to `@cf/mistral/mistral-7b-instruct-v0.1`.

## 数据库表结构与迁移 (Database Schema & Migrations)

本项目使用 Cloudflare D1 作为 SQL 数据库（基于 SQLite）。

### 数据库迁移命令 (Setup & Migration Commands)

查看本地迁移状态：
```bash
npx wrangler d1 migrations list d1 --local
```

应用数据库迁移到本地开发数据库：
```bash
npx wrangler d1 migrations apply d1 --local
```

应用数据库迁移到线上远程数据库：
```bash
npx wrangler d1 migrations apply d1 --remote
```

### 数据表结构说明 (Table Schemas)

#### 1. `forecast_demand` (Forecast 需求池主表)
存储预测需求的表。
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT) - 自增主键。
- `demand_code` (TEXT UNIQUE NOT NULL) - 需求编码（如：`Project-A-2026W24`）。
- `project_name` (TEXT NOT NULL) - 项目名称（如：`Project-A`）。
- `customer_name` (TEXT NOT NULL) - 客户名称（如：`华东客户`）。
- `material_code` (TEXT NOT NULL) - 物料编码（如：`IC-CAB-028`）。
- `material_name` (TEXT NOT NULL) - 物料名称（如：`集成控制柜`）。
- `demand_year_week` (TEXT NOT NULL) - 需求年周（格式：`2026-W24`）。
- `estimated_qty` (INTEGER NOT NULL DEFAULT 0) - 预估总量。
- `pushed_qty` (INTEGER NOT NULL DEFAULT 0) - 已下推数量。
- `status` (INTEGER NOT NULL DEFAULT 1) - 状态：1-未下推, 2-部分下推, 3-自动结案, 4-手动结案。
- `created_at` / `updated_at` (TEXT) - 创建和更新时间。
- `create_by` (TEXT) - 创建人。

#### 2. `execution_order` (执行订单子表)
记录下推执行订单的子表。
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT) - 自增主键。
- `execution_code` (TEXT UNIQUE NOT NULL) - 执行订单号（如：`Project-A-2026W23-EO01`）。
- `forecast_demand_id` (INTEGER NOT NULL) - 关联的 Forecast 主表 ID（物理外键，支持级联删除 `ON DELETE CASCADE`）。
- `forecast_code` (TEXT NOT NULL) - 关联的 Forecast 需求编码（冗余字段）。
- `push_qty` (INTEGER NOT NULL) - 本次下推执行数量。
- `status` (INTEGER NOT NULL DEFAULT 1) - 执行单状态：1-已生成, 2-交期确认...
- `pushed_at` (TEXT) - 下推时间。
- `pushed_by` (TEXT) - 操作人。

#### 3. `production_plan` (生产计划表)
记录下推生成的生产计划。
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT) - 自增主键。
- `plan_code` (TEXT UNIQUE NOT NULL) - 计划编码（如：`PLN-20260608-01`）。
- `forecast_code` (TEXT NOT NULL) - 关联的 Forecast 需求编码。
- `execution_code` (TEXT NOT NULL) - 关联的执行订单编码。
- `plan_qty` (INTEGER NOT NULL) - 计划数量。
- `status` (TEXT NOT NULL) - 状态（如：`排产中`, `已下发`）。
- `created_at` (TEXT) - 创建时间。

#### 4. `mes_reporting` (车间生产执行报工表)
车间执行进度报工记录。
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT) - 自增主键。
- `reporting_code` (TEXT UNIQUE NOT NULL) - 报工编码（如：`MES-20260608-01`）。
- `forecast_code` (TEXT NOT NULL) - 关联的 Forecast 需求编码。
- `plan_code` (TEXT NOT NULL) - 关联的生产计划编码。
- `reported_qty` (INTEGER NOT NULL) - 实际报工数量。
- `status` (TEXT NOT NULL) - 状态（如：`已报工`）。
- `created_at` (TEXT) - 创建时间。

#### 5. `wms_outbound` (销售出库表)
成品销售出库记录。
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT) - 自增主键。
- `outbound_code` (TEXT UNIQUE NOT NULL) - 出库单号（如：`WMS-20260608-01`）。
- `forecast_code` (TEXT NOT NULL) - 关联的 Forecast 需求编码。
- `delivered_qty` (INTEGER NOT NULL) - 交付数量。
- `status` (TEXT NOT NULL) - 状态（如：`已交付`）。
- `created_at` (TEXT) - 创建时间。

#### 6. `grid_field_meta`
系统内部用于存储多维表格设置的配置表。

## Screenshots


![tables](./images/tables.png)

![run-query](./images/run-query.png)

![table-browser](./images/table-browser.png)

![add-record](./images/add-record.png)

![semantic-query](./images/semantic-query.png)

> Semantic Query uses OpenAI GPT-4.1 Mini to translate natural language queries into SQL.
