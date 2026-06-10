-- Migration number: 0005    2026-06-08T09:00:00.000Z

-- ==========================================
-- 供应商主表
-- ==========================================
CREATE TABLE IF NOT EXISTS supplier (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_code TEXT NOT NULL UNIQUE,   -- 供应商编码，如 SUP-001
    supplier_name TEXT NOT NULL,          -- 供应商名称
    contact TEXT,                         -- 联系人
    phone TEXT,                           -- 联系电话
    address TEXT,                         -- 地址/所在地
    status INTEGER NOT NULL DEFAULT 1,    -- 1:活跃 2:停用
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sup_status ON supplier (status);
CREATE INDEX IF NOT EXISTS idx_sup_name ON supplier (supplier_name);

-- ==========================================
-- 原材料档案主表
-- ==========================================
CREATE TABLE IF NOT EXISTS raw_material (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_code TEXT NOT NULL UNIQUE,   -- 物料编码，如 RM-AL-001
    material_name TEXT NOT NULL,          -- 原材料名称
    spec TEXT,                            -- 规格型号
    unit TEXT NOT NULL DEFAULT '件',      -- 计量单位
    is_shared INTEGER NOT NULL DEFAULT 0, -- 是否共用料: 0=专用 1=共用
    supplier_id INTEGER,                  -- 主供应商ID
    safety_stock REAL NOT NULL DEFAULT 0, -- 安全库存警戒线
    status INTEGER NOT NULL DEFAULT 1,    -- 1:启用 2:停用
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supplier_id) REFERENCES supplier(id)
);

CREATE INDEX IF NOT EXISTS idx_rm_code ON raw_material (material_code);
CREATE INDEX IF NOT EXISTS idx_rm_shared ON raw_material (is_shared);
CREATE INDEX IF NOT EXISTS idx_rm_supplier ON raw_material (supplier_id);

-- ==========================================
-- 产品-原材料 BOM 关联表
-- （原材料可关联多个项目/产品，支持共用料场景）
-- ==========================================
CREATE TABLE IF NOT EXISTS material_product_bom (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_id INTEGER NOT NULL,           -- 原材料ID
    project_id INTEGER NOT NULL,            -- 关联项目ID (project_master)
    product_name TEXT NOT NULL,             -- 产品名称
    usage_per_unit REAL NOT NULL DEFAULT 1, -- 单台/辆用量
    unit TEXT NOT NULL DEFAULT '件',
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (material_id) REFERENCES raw_material(id) ON DELETE CASCADE,
    FOREIGN KEY (project_id) REFERENCES project_master(id)
);

CREATE INDEX IF NOT EXISTS idx_bom_material ON material_product_bom (material_id);
CREATE INDEX IF NOT EXISTS idx_bom_project ON material_product_bom (project_id);
