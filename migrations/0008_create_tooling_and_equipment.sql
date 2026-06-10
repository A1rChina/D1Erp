-- Migration number: 0008    2026-06-09T03:00:00.000Z
-- Create tooling and equipment tables

-- 工装主表
CREATE TABLE IF NOT EXISTS tooling (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tooling_code TEXT NOT NULL UNIQUE,     -- 工装编码，如 TL-C390-01
    tooling_name TEXT NOT NULL,            -- 工装名称
    status INTEGER NOT NULL DEFAULT 1,      -- 状态: 1-启用, 2-停用
    life_limit INTEGER NOT NULL DEFAULT 0,  -- 设计寿命/次数
    current_runs INTEGER NOT NULL DEFAULT 0, -- 已使用次数
    remark TEXT,                            -- 备注
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tl_code ON tooling (tooling_code);
CREATE INDEX IF NOT EXISTS idx_tl_status ON tooling (status);

-- 工装-产品关联关系表 (多对多)
CREATE TABLE IF NOT EXISTS tooling_product_relation (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tooling_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,           -- 对应 project_product(id)
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tooling_id) REFERENCES tooling(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES project_product(id) ON DELETE CASCADE,
    UNIQUE(tooling_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_tpr_tooling ON tooling_product_relation (tooling_id);
CREATE INDEX IF NOT EXISTS idx_tpr_product ON tooling_product_relation (product_id);

-- 设备主表
CREATE TABLE IF NOT EXISTS equipment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    equipment_code TEXT NOT NULL UNIQUE,   -- 设备编码，如 EQ-001
    equipment_name TEXT NOT NULL,          -- 设备名称
    model TEXT,                            -- 规格型号
    capacity TEXT,                         -- 产能/加工能力说明
    status INTEGER NOT NULL DEFAULT 1,     -- 状态: 1-正常, 2-检修中, 3-停机
    remark TEXT,                           -- 备注
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_eq_code ON equipment (equipment_code);
CREATE INDEX IF NOT EXISTS idx_eq_status ON equipment (status);
