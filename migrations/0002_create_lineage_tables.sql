-- Migration number: 0002 	 2026-06-08T12:54:00.000Z

-- Production Plan (生产计划)
CREATE TABLE IF NOT EXISTS production_plan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_code TEXT NOT NULL UNIQUE,          -- 计划编码，如 PLN-20260608-01
    forecast_code TEXT NOT NULL,             -- 关联的Forecast需求编码
    execution_code TEXT NOT NULL,            -- 关联的执行订单编码 (源自: EOxx)
    plan_qty INTEGER NOT NULL,               -- 计划数量
    status TEXT NOT NULL DEFAULT '排产中',    -- 状态: 排产中, 已下发 等
    created_at TEXT DEFAULT CURRENT_TIMESTAMP -- 创建时间
);

-- 为 SQLite 生产计划表创建索引以提升查询性能
CREATE INDEX IF NOT EXISTS idx_pp_forecast ON production_plan (forecast_code);
CREATE INDEX IF NOT EXISTS idx_pp_execution ON production_plan (execution_code);

-- Shop-floor Production Execution (MES报工)
CREATE TABLE IF NOT EXISTS mes_reporting (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporting_code TEXT NOT NULL UNIQUE,     -- 报工编码，如 MES-20260608-01
    forecast_code TEXT NOT NULL,             -- 关联的Forecast需求编码
    plan_code TEXT NOT NULL,                 -- 关联的生产计划编码
    reported_qty INTEGER NOT NULL,           -- 报工数量
    status TEXT NOT NULL DEFAULT '已报工',    -- 状态: 已报工, 待审核 等
    created_at TEXT DEFAULT CURRENT_TIMESTAMP -- 创建时间
);

-- 为 SQLite MES报工表创建索引
CREATE INDEX IF NOT EXISTS idx_mes_forecast ON mes_reporting (forecast_code);
CREATE INDEX IF NOT EXISTS idx_mes_plan ON mes_reporting (plan_code);

-- Sales Outbound (WMS销售出库)
CREATE TABLE IF NOT EXISTS wms_outbound (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    outbound_code TEXT NOT NULL UNIQUE,      -- 出库单号，如 WMS-20260608-01
    forecast_code TEXT NOT NULL,             -- 关联的Forecast需求编码
    delivered_qty INTEGER NOT NULL,          -- 交付数量
    status TEXT NOT NULL DEFAULT '已交付',    -- 状态: 已交付, 待发货 等
    created_at TEXT DEFAULT CURRENT_TIMESTAMP -- 创建时间
);

-- 为 SQLite WMS出库表创建索引
CREATE INDEX IF NOT EXISTS idx_wms_forecast ON wms_outbound (forecast_code);
