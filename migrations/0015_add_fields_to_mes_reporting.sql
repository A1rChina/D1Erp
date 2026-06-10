-- Migration number: 0015    2026-06-10T08:50:00.000Z
-- Add defect_qty, operator, and remark columns to mes_reporting table

ALTER TABLE mes_reporting ADD COLUMN defect_qty INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mes_reporting ADD COLUMN operator TEXT;
ALTER TABLE mes_reporting ADD COLUMN remark TEXT;
