-- Migration number: 0003 	 2026-06-08T13:26:00.000Z

-- 执行订单型材需求/催料明细表
CREATE TABLE IF NOT EXISTS execution_order_material (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    execution_code TEXT NOT NULL,            -- 关联的执行订单号
    material_code TEXT NOT NULL,             -- 型材编码
    material_name TEXT NOT NULL,             -- 型材名称
    required_qty INTEGER NOT NULL,           -- 需求数量 (1:1 配比)
    estimated_arrival TEXT,                  -- 预计到货时间 (YYYY-MM-DD)
    status TEXT NOT NULL DEFAULT '待催办',    -- 催料状态: 待催办, 采购中, 在途, 已到货
    inbound_qty INTEGER NOT NULL DEFAULT 0,  -- 已入库数量
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 为 SQLite 物料需求表创建索引
CREATE INDEX IF NOT EXISTS idx_eom_execution ON execution_order_material (execution_code);

-- 采购入库表 (WMS)
CREATE TABLE IF NOT EXISTS purchase_inbound (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inbound_code TEXT NOT NULL UNIQUE,       -- 入库单号，如 INB-20260608-01
    execution_code TEXT NOT NULL,            -- 关联的执行订单号
    material_code TEXT NOT NULL,             -- 物料编码
    material_name TEXT NOT NULL,             -- 物料名称
    inbound_qty INTEGER NOT NULL,            -- 本次入库数量
    operator TEXT,                           -- 经办人
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 为 SQLite 采购入库表创建索引
CREATE INDEX IF NOT EXISTS idx_pi_execution ON purchase_inbound (execution_code);
