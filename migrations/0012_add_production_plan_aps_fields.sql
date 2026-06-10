-- Migration number: 0012    2026-06-09T17:15:00.000Z
-- Add APS scheduling fields to production_plan table

ALTER TABLE production_plan ADD COLUMN scheduled_date TEXT; -- 计划排产日期 (YYYY-MM-DD)
ALTER TABLE production_plan ADD COLUMN equipment_code TEXT; -- 计划使用设备编码
ALTER TABLE production_plan ADD COLUMN tooling_code TEXT;   -- 计划使用工装编码
ALTER TABLE production_plan ADD COLUMN estimated_duration_minutes REAL NOT NULL DEFAULT 0; -- 预计生产工时（计划数量 * 工装节拍）
ALTER TABLE production_plan ADD COLUMN remark TEXT; -- 备注
