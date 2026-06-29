-- Migration number: 0016    2026-06-11T10:30:00.000Z
-- Create container, packaging standards, vehicle dispatch, and sales outbound tables

-- 1. 盛具档案表
CREATE TABLE IF NOT EXISTS container_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    container_code TEXT NOT NULL UNIQUE,       -- 盛具编码 (如 CON-PAL-001)
    container_name TEXT NOT NULL,              -- 盛具名称
    container_type TEXT NOT NULL,              -- 盛具类型 (托盘, 纸箱, 铁卡, 周转箱)
    max_weight REAL NOT NULL DEFAULT 0,        -- 最大载重 (kg)
    dimensions TEXT,                           -- 规格尺寸 (长x宽x高)
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_container_code ON container_master (container_code);
CREATE INDEX IF NOT EXISTS idx_container_type ON container_master (container_type);

-- 2. 成品-盛具标准装箱表
CREATE TABLE IF NOT EXISTS product_container_standard (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_code TEXT NOT NULL,               -- 成品物料编码
    material_name TEXT NOT NULL,               -- 成品名称
    container_code TEXT NOT NULL,              -- 盛具编码
    standard_qty INTEGER NOT NULL DEFAULT 1,   -- 标准装箱数
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(material_code, container_code),
    FOREIGN KEY (container_code) REFERENCES container_master(container_code) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pcs_material ON product_container_standard (material_code);
CREATE INDEX IF NOT EXISTS idx_pcs_container ON product_container_standard (container_code);

-- 3. 车辆与运输安排表
CREATE TABLE IF NOT EXISTS vehicle_dispatch (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dispatch_code TEXT NOT NULL UNIQUE,         -- 派车单号 (如 DSP-20260611-001)
    license_plate TEXT NOT NULL,                -- 车牌号 (如 苏E·88888)
    driver_name TEXT NOT NULL,                  -- 司机姓名
    driver_phone TEXT,                          -- 司机电话
    carrier TEXT,                               -- 承运商
    load_weight REAL DEFAULT 0,                 -- 载重吨位
    shipping_date TEXT NOT NULL,                -- 预计发货日期 (YYYY-MM-DD)
    status TEXT NOT NULL DEFAULT '待发车',       -- 状态: 待发车, 在途, 已签收, 已取消
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vd_code ON vehicle_dispatch (dispatch_code);
CREATE INDEX IF NOT EXISTS idx_vd_plate ON vehicle_dispatch (license_plate);
CREATE INDEX IF NOT EXISTS idx_vd_status ON vehicle_dispatch (status);
CREATE INDEX IF NOT EXISTS idx_vd_date ON vehicle_dispatch (shipping_date);

-- 4. 销售出库单表
CREATE TABLE IF NOT EXISTS sales_outbound_order (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    outbound_code TEXT NOT NULL UNIQUE,         -- 出库单号 (如 OUT-20260611-001)
    dispatch_code TEXT,                         -- 关联派车单号 (可为空)
    delivery_code TEXT NOT NULL,                -- 关联交付计划号
    customer_name TEXT NOT NULL,                -- 客户名称
    project_name TEXT NOT NULL,                 -- 项目名称
    material_code TEXT NOT NULL,                -- 成品物料编码
    material_name TEXT NOT NULL,                -- 成品名称
    qty INTEGER NOT NULL,                       -- 出库发货数量
    container_code TEXT NOT NULL,               -- 盛具编码
    container_qty INTEGER NOT NULL,             -- 盛具数量 (箱数/托数)
    status TEXT NOT NULL DEFAULT '待发货',       -- 状态: 待发货, 已发货, 运输中, 已签收
    print_status TEXT NOT NULL DEFAULT '未打印',  -- 打印状态: 未打印, 已打印
    outbound_date TEXT,                         -- 实际出库发货日期 (YYYY-MM-DD)
    operator TEXT,                              -- 经办人
    remark TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (dispatch_code) REFERENCES vehicle_dispatch(dispatch_code) ON DELETE SET NULL,
    FOREIGN KEY (container_code) REFERENCES container_master(container_code)
);

CREATE INDEX IF NOT EXISTS idx_soo_code ON sales_outbound_order (outbound_code);
CREATE INDEX IF NOT EXISTS idx_soo_dispatch ON sales_outbound_order (dispatch_code);
CREATE INDEX IF NOT EXISTS idx_soo_delivery ON sales_outbound_order (delivery_code);
CREATE INDEX IF NOT EXISTS idx_soo_status ON sales_outbound_order (status);

-- ==========================================
-- 插入初始化种子数据
-- ==========================================

-- 盛具初始化
INSERT OR IGNORE INTO container_master (container_code, container_name, container_type, max_weight, dimensions, remark) VALUES
('CON-PAL-001', '标准塑料托盘', '托盘', 500, '1200x1000x150', '通用木质/塑料标准托盘'),
('CON-BOX-002', '加厚瓦楞纸箱', '纸箱', 20, '600x400x400', '用于小件成品分箱包装'),
('CON-STE-003', '专用铁卡盛具', '铁卡', 800, '1500x1100x1000', '定制重型金属盛具'),
('CON-BIN-004', '普通周转箱', '周转箱', 50, '400x300x200', '车间及短途轻量包装');

-- 盛具装箱标准初始化
INSERT OR IGNORE INTO product_container_standard (material_code, material_name, container_code, standard_qty, remark) VALUES
('PRD-CAB-001', '高配控制柜', 'CON-STE-003', 10, '高配控制柜单铁卡最大容纳10台'),
('PRD-CAB-001', '高配控制柜', 'CON-PAL-001', 4, '木质/塑料托盘拼装打带最多4台'),
('PRD-BOX-002', '标准配电箱', 'CON-PAL-001', 24, '配电箱码垛托盘最多24箱'),
('PRD-BOX-002', '标准配电箱', 'CON-BOX-002', 6, '单瓦楞箱包装6件');

-- 车辆安排初始化
INSERT OR IGNORE INTO vehicle_dispatch (dispatch_code, license_plate, driver_name, driver_phone, carrier, load_weight, shipping_date, status, remark) VALUES
('DSP-20260609-001', '苏E·88888', '张师傅', '13812345678', '顺丰供应链', 5.0, '2026-06-09', '已签收', '昨日发往华东大客户'),
('DSP-20260612-001', '沪A·66666', '李师傅', '13987654321', '德邦物流', 10.0, '2026-06-12', '待发车', '周五华南发运备用');

-- 销售出库单初始化
INSERT OR IGNORE INTO sales_outbound_order (outbound_code, dispatch_code, delivery_code, customer_name, project_name, material_code, material_name, qty, container_code, container_qty, status, print_status, outbound_date, operator, remark) VALUES
('OUT-20260609-001', 'DSP-20260609-001', 'DEL-20260609-001', '华东大客户', 'Project-Alpha', 'PRD-CAB-001', '高配控制柜', 150, 'CON-STE-003', 15, '已签收', '已打印', '2026-06-09', 'admin', '首批已签收回单');
