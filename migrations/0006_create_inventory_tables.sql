-- Migration number: 0006    2026-06-08T09:00:00.000Z

-- ==========================================
-- 库存台账总表（按物料+类型+仓库汇聚当前库存）
-- ==========================================
CREATE TABLE IF NOT EXISTS inventory_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_code TEXT NOT NULL,
    material_name TEXT NOT NULL,
    material_type TEXT NOT NULL,              -- raw=原材料 wip=在制品 fg=成品 defect=不良品
    warehouse_location TEXT NOT NULL DEFAULT '默认仓',
    qty_on_hand REAL NOT NULL DEFAULT 0,      -- 当前库存数量
    unit TEXT NOT NULL DEFAULT '件',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(material_code, material_type, warehouse_location)
);

CREATE INDEX IF NOT EXISTS idx_inv_code ON inventory_ledger (material_code);
CREATE INDEX IF NOT EXISTS idx_inv_type ON inventory_ledger (material_type);

-- ==========================================
-- 库存流水明细（所有出入库变动的完整历史）
-- ==========================================
CREATE TABLE IF NOT EXISTS inventory_transaction (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trans_code TEXT NOT NULL UNIQUE,          -- 流水单号，如 TXN-20260608-001
    material_code TEXT NOT NULL,
    material_name TEXT NOT NULL,
    material_type TEXT NOT NULL,              -- raw/wip/fg/defect
    trans_type TEXT NOT NULL,                 -- inbound=入库 outbound=出库 adjust=调整
    qty REAL NOT NULL,                        -- 变动数量（正=入 负=出）
    qty_before REAL NOT NULL DEFAULT 0,       -- 变动前库存
    qty_after REAL NOT NULL DEFAULT 0,        -- 变动后库存
    ref_code TEXT,                            -- 关联来源单号
    warehouse_location TEXT DEFAULT '默认仓',
    operator TEXT,
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_txn_material ON inventory_transaction (material_code);
CREATE INDEX IF NOT EXISTS idx_txn_type ON inventory_transaction (material_type, trans_type);
CREATE INDEX IF NOT EXISTS idx_txn_date ON inventory_transaction (created_at);

-- ==========================================
-- 成品出入库记录
-- ==========================================
CREATE TABLE IF NOT EXISTS finished_goods_record (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_code TEXT NOT NULL UNIQUE,         -- 成品单号，如 FG-IN-20260608-001 / FG-OUT-...
    project_id INTEGER,                       -- 关联项目
    project_name TEXT,
    customer_name TEXT,
    material_code TEXT NOT NULL,              -- 成品物料编码
    material_name TEXT NOT NULL,              -- 成品名称
    trans_type TEXT NOT NULL,                 -- inbound=成品入库 outbound=发货出库
    qty INTEGER NOT NULL,
    operator TEXT,
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES project_master(id)
);

CREATE INDEX IF NOT EXISTS idx_fg_project ON finished_goods_record (project_id);
CREATE INDEX IF NOT EXISTS idx_fg_type ON finished_goods_record (trans_type);

-- ==========================================
-- 不良品登记表
-- ==========================================
CREATE TABLE IF NOT EXISTS defect_record (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    defect_code TEXT NOT NULL UNIQUE,         -- 不良品单号，如 DEF-20260608-001
    material_code TEXT NOT NULL,
    material_name TEXT NOT NULL,
    material_type TEXT NOT NULL,              -- raw=原材料不良 wip=在制品不良 fg=成品不良
    defect_qty INTEGER NOT NULL,              -- 不良数量
    defect_reason TEXT,                       -- 不良原因描述
    disposition TEXT NOT NULL DEFAULT '待处理', -- 处置: 待处理/返工/报废/让步接收
    ref_code TEXT,                            -- 关联执行单或批次号
    operator TEXT,
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_def_code ON defect_record (material_code);
CREATE INDEX IF NOT EXISTS idx_def_disposition ON defect_record (disposition);
CREATE INDEX IF NOT EXISTS idx_def_type ON defect_record (material_type);
