-- Migration number: 0001 	 2026-06-08T03:25:13.836Z

-- Forecast需求主表
CREATE TABLE IF NOT EXISTS forecast_demand (
    id INTEGER PRIMARY KEY AUTOINCREMENT, -- 自增主键
    demand_code TEXT NOT NULL UNIQUE,     -- 需求编码，如 Project-A-2026W24
    project_name TEXT NOT NULL,           -- 项目名称，如 Project-A
    customer_name TEXT NOT NULL,          -- 客户名称，如 华东客户
    material_code TEXT NOT NULL,          -- 物料编码，如 IC-CAB-028
    material_name TEXT NOT NULL,          -- 物料名称，如 集成控制柜
    demand_year_week TEXT NOT NULL,       -- 需求年周, 格式: 2026-W24
    
    estimated_qty INTEGER NOT NULL DEFAULT 0, -- 预估总量
    pushed_qty INTEGER NOT NULL DEFAULT 0,    -- 已下推数量
    status INTEGER NOT NULL DEFAULT 1,        -- 状态: 1-未下推, 2-部分下推, 3-自动结案, 4-手动结案
    
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, -- 创建时间
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP, -- 更新时间
    create_by TEXT                             -- 创建人
);

-- 为 SQLite 主表创建索引以提升查询性能
CREATE INDEX IF NOT EXISTS idx_fd_project_customer ON forecast_demand (project_name, customer_name);
CREATE INDEX IF NOT EXISTS idx_fd_material ON forecast_demand (material_code);

-- 执行订单子表
CREATE TABLE IF NOT EXISTS execution_order (
    id INTEGER PRIMARY KEY AUTOINCREMENT,   -- 自增主键
    execution_code TEXT NOT NULL UNIQUE,    -- 执行订单号，如 Project-A-2026W23-EO01
    forecast_demand_id INTEGER NOT NULL,    -- 关联的Forecast主表ID
    forecast_code TEXT NOT NULL,            -- 关联的Forecast需求编码(冗余)
    
    push_qty INTEGER NOT NULL,              -- 本次下推执行数量
    status INTEGER NOT NULL DEFAULT 1,      -- 执行单状态: 1-已生成, 2-交期确认...
    
    pushed_at TEXT DEFAULT CURRENT_TIMESTAMP, -- 下推时间
    pushed_by TEXT,                           -- 操作人
    
    -- 建立物理外键约束，保证主子表数据一致性
    FOREIGN KEY (forecast_demand_id) REFERENCES forecast_demand(id) ON DELETE CASCADE
);

-- 为 SQLite 子表创建索引
CREATE INDEX IF NOT EXISTS idx_eo_forecast_id ON execution_order (forecast_demand_id);
