-- Migration number: 0004    2026-06-08T06:50:00.000Z

-- 项目资料主表（客户 + 项目）
CREATE TABLE IF NOT EXISTS project_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_code TEXT NOT NULL UNIQUE,   -- 项目编码，唯一标识
    project_name TEXT NOT NULL,          -- 项目名称
    customer_name TEXT NOT NULL,         -- 客户名称
    status INTEGER NOT NULL DEFAULT 1,   -- 1: 活跃, 2: 已归档
    remark TEXT,                         -- 备注
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pm_customer ON project_master (customer_name);
CREATE INDEX IF NOT EXISTS idx_pm_status ON project_master (status);

-- 项目产品表（一项目多产品）
CREATE TABLE IF NOT EXISTS project_product (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,         -- 关联项目主表
    product_name TEXT NOT NULL,          -- 产品名称（型号/规格）
    material_code TEXT NOT NULL,         -- 产品物料编码
    unit_usage REAL NOT NULL DEFAULT 1,  -- 单车用量（每辆车使用量）
    unit TEXT NOT NULL DEFAULT '件',     -- 单位
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES project_master(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pp_project_id ON project_product (project_id);
CREATE INDEX IF NOT EXISTS idx_pp_material_code ON project_product (material_code);
