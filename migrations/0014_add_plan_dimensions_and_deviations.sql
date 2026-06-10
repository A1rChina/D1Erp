-- Migration number: 0014    2026-06-09T18:00:00.000Z
-- Add planning dimensions and deviations to production_plan table

ALTER TABLE production_plan ADD COLUMN plan_level TEXT NOT NULL DEFAULT 'day'; -- 'month', 'week', 'day'
ALTER TABLE production_plan ADD COLUMN parent_plan_code TEXT;                  -- parent plan code
ALTER TABLE production_plan ADD COLUMN year_month TEXT;                        -- YYYY-MM
ALTER TABLE production_plan ADD COLUMN year_week TEXT;                         -- YYYY-Wxx
ALTER TABLE production_plan ADD COLUMN deviation_reason TEXT;                  -- 偏差原因
ALTER TABLE production_plan ADD COLUMN adjustment_action TEXT;                -- 纠偏措施
ALTER TABLE production_plan ADD COLUMN adjusted_date TEXT;                     -- 调整后日期
ALTER TABLE production_plan ADD COLUMN closed_at TEXT;                         -- 偏差关闭时间

CREATE INDEX IF NOT EXISTS idx_pp_plan_level ON production_plan (plan_level);
CREATE INDEX IF NOT EXISTS idx_pp_parent_plan_code ON production_plan (parent_plan_code);
