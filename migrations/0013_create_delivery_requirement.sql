-- Migration number: 0013    2026-06-09T17:50:00.000Z
-- Create delivery_requirement table for daily or specific delivery planning

CREATE TABLE IF NOT EXISTS delivery_requirement (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    delivery_code TEXT NOT NULL UNIQUE,      -- 交付计划号，如 DEL-20260609-001
    forecast_code TEXT NOT NULL,             -- 关联的 Forecast 需求编码
    delivery_date TEXT NOT NULL,             -- 交付的具体日期 (YYYY-MM-DD)
    delivery_qty INTEGER NOT NULL,           -- 交付数量
    status TEXT NOT NULL DEFAULT '待排产',    -- 状态: 待排产, 排产中, 已交付
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_del_forecast ON delivery_requirement (forecast_code);
CREATE INDEX IF NOT EXISTS idx_del_date ON delivery_requirement (delivery_date);
CREATE INDEX IF NOT EXISTS idx_del_status ON delivery_requirement (status);
