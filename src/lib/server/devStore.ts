// Local development in-memory store fallback when Cloudflare D1 is not available

export let devDemands: any[] = [
	{
		id: 1,
		code: "Project-A-2026W23",
		project: "Project-A",
		customer: "华东客户",
		materialName: "集成控制柜",
		materialCode: "IC-CAB-028",
		quantity: 48,
		yearWeek: "2026-W23",
		pushes: [
			{
				orderCode: "Project-A-2026W23-EO01",
				quantity: 18,
				createdAt: new Date().toISOString().slice(0, 10)
			}
		],
		manuallyClosed: false
	},
	{
		id: 2,
		code: "Project-B-2026W23",
		project: "Project-B",
		customer: "华南客户",
		materialName: "标准电控箱",
		materialCode: "EC-BOX-001",
		quantity: 120,
		yearWeek: "2026-W23",
		pushes: [
			{
				orderCode: "Project-B-2026W23-EO01",
				quantity: 120,
				createdAt: new Date().toISOString().slice(0, 10)
			}
		],
		manuallyClosed: false
	},
	{
		id: 3,
		code: "PP-0168-2026W24",
		project: "PP-0168",
		customer: "西北客户",
		materialName: "微型控制箱",
		materialCode: "MC-BOX-002",
		quantity: 27,
		yearWeek: "2026-W24",
		pushes: [
			{
				orderCode: "PP-0168-2026W24-EO01",
				quantity: 12,
				createdAt: new Date().toISOString().slice(0, 10)
			},
			{
				orderCode: "PP-0168-2026W24-EO02",
				quantity: 15,
				createdAt: new Date().toISOString().slice(0, 10)
			}
		],
		manuallyClosed: false
	}
];

export function updateDevDemands(nextDemands: any[]) {
	devDemands = nextDemands;
}

export function getMockLineage(demandCode: string) {
	const demand = devDemands.find((d) => d.code === demandCode);
	if (!demand) {
		return { orders: [], plans: [], mes: [], wms: [] };
	}

	if (demandCode === "PP-0168-2026W24") {
		return {
			orders: [
				{
					id: 101,
					execution_code: "PP-0168-2026W24-EO02",
					forecast_code: "PP-0168-2026W24",
					push_qty: 15,
					status: 2, // 2: 生产中
					pushed_at: "2026-06-08 12:00:00",
					pushed_by: "system"
				},
				{
					id: 102,
					execution_code: "PP-0168-2026W24-EO01",
					forecast_code: "PP-0168-2026W24",
					push_qty: 12,
					status: 1, // 1: 已排产
					pushed_at: "2026-06-08 11:30:00",
					pushed_by: "system"
				}
			],
			plans: [
				{
					id: 201,
					plan_code: "PLN-20260608-02",
					forecast_code: "PP-0168-2026W24",
					execution_code: "PP-0168-2026W24-EO02",
					plan_qty: 15,
					status: "排产中",
					created_at: "2026-06-08 12:15:00"
				},
				{
					id: 202,
					plan_code: "PLN-20260608-01",
					forecast_code: "PP-0168-2026W24",
					execution_code: "PP-0168-2026W24-EO01",
					plan_qty: 12,
					status: "已下发",
					created_at: "2026-06-08 11:45:00"
				}
			],
			mes: [],
			wms: []
		};
	}

	// Dynamic mock generator for other demands
	const orders = demand.pushes.map((p: any, idx: number) => ({
		id: 1000 + idx,
		execution_code: p.orderCode,
		forecast_code: demandCode,
		push_qty: p.quantity,
		status: p.quantity > 50 ? 2 : 1, // 2: 生产中, 1: 已排产
		pushed_at: p.createdAt + " 10:00:00",
		pushed_by: "system"
	}));

	const plans = orders.map((o: any, idx: number) => {
		const suffix = o.execution_code.split("-EO")[1] || `0${idx + 1}`;
		return {
			id: 2000 + idx,
			plan_code: `PLN-20260608-${suffix}`,
			forecast_code: demandCode,
			execution_code: o.execution_code,
			plan_qty: o.push_qty,
			status: idx % 2 === 0 ? "已下发" : "排产中",
			created_at: o.pushed_at
		};
	});

	const mes: any[] = [];
	plans.forEach((p: any, idx: number) => {
		if (p.status === "已下发") {
			mes.push({
				id: 3000 + idx,
				reporting_code: `MES-20260608-${idx + 1}`,
				forecast_code: demandCode,
				plan_code: p.plan_code,
				reported_qty: Math.floor(p.plan_qty * 0.8),
				status: "已报工",
				created_at: p.created_at
			});
		}
	});

	const wms: any[] = [];
	if (mes.length > 0) {
		const totalReported = mes.reduce((sum, m) => sum + m.reported_qty, 0);
		wms.push({
			id: 4000,
			outbound_code: "WMS-20260608-01",
			forecast_code: demandCode,
			delivered_qty: totalReported,
			status: "已交付",
			created_at: new Date().toISOString().slice(0, 10) + " 11:30:00"
		});
	}

	return { orders, plans, mes, wms };
}

// --- EO Material & Inbound Dev Store Mock Data ---

export function getProfileForProduct(productCode: string) {
	if (productCode.startsWith("IC-CAB") || productCode.includes("IC-CAB-028")) {
		return {
			code: "PROF-AL-001",
			name: "标准铝合金型材"
		};
	} else if (productCode.startsWith("EC-BOX") || productCode.includes("EC-BOX-001")) {
		return {
			code: "PROF-AL-001", // Shared standard profile!
			name: "标准铝合金型材"
		};
	} else if (productCode.startsWith("MC-BOX") || productCode.includes("MC-BOX-002")) {
		return {
			code: "PROF-PL-003",
			name: "微型塑料型材"
		};
	} else {
		return {
			code: "PROF-GEN-999",
			name: "通用生产型材"
		};
	}
}

export let devMaterials: any[] = [
	// Project-A-2026W23-EO01 (18 qty) -> AL-001 profile
	{
		id: 501,
		execution_code: "Project-A-2026W23-EO01",
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		required_qty: 18,
		estimated_arrival: "2026-06-07",
		status: "已到货",
		inbound_qty: 18
	},
	// Project-B-2026W23-EO01 (120 qty) -> AL-001 profile
	{
		id: 502,
		execution_code: "Project-B-2026W23-EO01",
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		required_qty: 120,
		estimated_arrival: "2026-06-09",
		status: "在途",
		inbound_qty: 0
	},
	// PP-0168-2026W24-EO01 (12 qty) -> PL-003 profile
	{
		id: 503,
		execution_code: "PP-0168-2026W24-EO01",
		material_code: "PROF-PL-003",
		material_name: "微型塑料型材",
		required_qty: 12,
		estimated_arrival: "2026-06-08",
		status: "已到货",
		inbound_qty: 12
	},
	// PP-0168-2026W24-EO02 (15 qty) -> PL-003 profile
	{
		id: 504,
		execution_code: "PP-0168-2026W24-EO02",
		material_code: "PROF-PL-003",
		material_name: "微型塑料型材",
		required_qty: 15,
		estimated_arrival: "2026-06-11",
		status: "在途",
		inbound_qty: 0
	}
];

export let devInbounds: any[] = [
	{
		id: 601,
		inbound_code: "INB-20260608-01",
		execution_code: "PP-0168-2026W24-EO01",
		material_code: "PROF-PL-003",
		material_name: "微型塑料型材",
		inbound_qty: 12,
		operator: "system",
		created_at: "2026-06-08 10:30:00"
	},
	{
		id: 602,
		inbound_code: "INB-20260607-01",
		execution_code: "Project-A-2026W23-EO01",
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		inbound_qty: 18,
		operator: "system",
		created_at: "2026-06-07 09:15:00"
	}
];

// Helper to ensure an EO has its material requirements generated dynamically if missing
export function ensureEOMaterials(executionCode: string, productCode: string, qty: number) {
	const exists = devMaterials.some((m) => m.execution_code === executionCode);
	if (!exists) {
		const bomItems = devMaterialBom.filter(b => b.product_material_code === productCode);
		if (bomItems.length > 0) {
			for (const bomItem of bomItems) {
				const rawMat = devRawMaterials.find(rm => rm.id === bomItem.material_id);
				const profileCode = rawMat ? rawMat.material_code : "PROF-GEN-999";
				const profileName = rawMat ? rawMat.material_name : "通用生产型材";
				devMaterials.push({
					id: Date.now() + Math.floor(Math.random() * 1000),
					execution_code: executionCode,
					material_code: profileCode,
					material_name: profileName,
					required_qty: qty * bomItem.usage_per_unit,
					estimated_arrival: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), // default 2 days later
					status: "待催办",
					inbound_qty: 0
				});
			}
		} else {
			devMaterials.push({
				id: Date.now() + Math.floor(Math.random() * 1000),
				execution_code: executionCode,
				material_code: "PROF-GEN-999",
				material_name: "通用生产型材",
				required_qty: qty,
				estimated_arrival: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), // default 2 days later
				status: "待催办",
				inbound_qty: 0
			});
		}
	}
}

// --- Project Master Mock Data ---
export let devProjects: any[] = [
	{
		id: 1,
		project_code: "PRJ-2026-001",
		project_name: "Project-A",
		customer_name: "华东客户",
		status: 1,
		remark: "核心重点项目，生产稳定",
		created_at: "2026-06-01 09:00:00",
		updated_at: "2026-06-01 09:00:00"
	},
	{
		id: 2,
		project_code: "PRJ-2026-002",
		project_name: "Project-B",
		customer_name: "华南客户",
		status: 1,
		remark: "新承接大型项目，首批交付中",
		created_at: "2026-06-03 14:30:00",
		updated_at: "2026-06-03 14:30:00"
	},
	{
		id: 3,
		project_code: "PRJ-2026-003",
		project_name: "PP-0168",
		customer_name: "西北客户",
		status: 1,
		remark: "微型工件特种材质项目",
		created_at: "2026-06-05 10:15:00",
		updated_at: "2026-06-05 10:15:00"
	}
];

export let devProjectProducts: any[] = [
	{
		id: 101,
		project_id: 1,
		product_name: "集成控制柜",
		material_code: "IC-CAB-028",
		unit_usage: 1.0,
		unit: "套",
		remark: "单车标配一套控制柜"
	},
	{
		id: 102,
		project_id: 1,
		product_name: "高压连接线束",
		material_code: "IC-CAB-029",
		unit_usage: 2.0,
		unit: "束",
		remark: "单车需用两套连接线束"
	},
	{
		id: 103,
		project_id: 2,
		product_name: "标准电控箱",
		material_code: "EC-BOX-001",
		unit_usage: 1.0,
		unit: "件",
		remark: "高耐候防尘配电箱"
	},
	{
		id: 104,
		project_id: 3,
		product_name: "微型控制箱",
		material_code: "MC-BOX-002",
		unit_usage: 1.0,
		unit: "件",
		remark: "特殊塑料外壳微型控制箱"
	}
];

// =============================================
// --- Supplier Mock Data ---
// =============================================
export let devSuppliers: any[] = [
	{
		id: 1,
		supplier_code: "SUP-001",
		supplier_name: "华铝型材科技有限公司",
		contact: "张伟",
		phone: "138-0000-1001",
		address: "广东省佛山市",
		status: 1,
		remark: "铝合金型材主要供应商，合作5年",
		created_at: "2026-01-10 09:00:00",
		updated_at: "2026-01-10 09:00:00"
	},
	{
		id: 2,
		supplier_code: "SUP-002",
		supplier_name: "精诚塑料制品厂",
		contact: "李明",
		phone: "139-0000-2002",
		address: "浙江省宁波市",
		status: 1,
		remark: "微型塑料外壳供应商",
		created_at: "2026-02-15 10:30:00",
		updated_at: "2026-02-15 10:30:00"
	},
	{
		id: 3,
		supplier_code: "SUP-003",
		supplier_name: "联达电子元器件公司",
		contact: "王芳",
		phone: "136-0000-3003",
		address: "江苏省苏州市",
		status: 1,
		remark: "线束、连接器等电子元器件供应商",
		created_at: "2026-03-01 08:00:00",
		updated_at: "2026-03-01 08:00:00"
	},
	{
		id: 4,
		supplier_code: "SUP-004",
		supplier_name: "旧供应商（已停用）",
		contact: "陈五",
		phone: "137-0000-4004",
		address: "上海市",
		status: 2,
		remark: "已停止合作",
		created_at: "2025-06-01 08:00:00",
		updated_at: "2026-01-01 00:00:00"
	}
];

// =============================================
// --- Raw Material Master Mock Data ---
// =============================================
export let devRawMaterials: any[] = [
	{
		id: 1,
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		spec: "6063-T5 / 宽40mm",
		unit: "支",
		is_shared: 1,
		supplier_id: 1,
		supplier_name: "华铝型材科技有限公司",
		safety_stock: 50,
		status: 1,
		remark: "集成控制柜和电控箱共用型材",
		created_at: "2026-01-10 09:00:00",
		updated_at: "2026-01-10 09:00:00"
	},
	{
		id: 2,
		material_code: "PROF-PL-003",
		material_name: "微型塑料型材",
		spec: "ABS工程塑料 / 宽20mm",
		unit: "支",
		is_shared: 0,
		supplier_id: 2,
		supplier_name: "精诚塑料制品厂",
		safety_stock: 30,
		status: 1,
		remark: "专用于微型控制箱",
		created_at: "2026-02-15 10:30:00",
		updated_at: "2026-02-15 10:30:00"
	},
	{
		id: 3,
		material_code: "WIRE-HV-010",
		material_name: "高压连接线束",
		spec: "600V / 2.5mm² / 红黑双芯",
		unit: "束",
		is_shared: 0,
		supplier_id: 3,
		supplier_name: "联达电子元器件公司",
		safety_stock: 20,
		status: 1,
		remark: "专用于Project-A高压线束配套",
		created_at: "2026-03-01 08:00:00",
		updated_at: "2026-03-01 08:00:00"
	},
	{
		id: 4,
		material_code: "SCREW-M4-50",
		material_name: "M4×50不锈钢螺丝",
		spec: "SUS304 / M4×50",
		unit: "颗",
		is_shared: 1,
		supplier_id: 1,
		supplier_name: "华铝型材科技有限公司",
		safety_stock: 500,
		status: 1,
		remark: "各箱体组装通用紧固件",
		created_at: "2026-03-10 09:00:00",
		updated_at: "2026-03-10 09:00:00"
	}
];

// =============================================
// --- Material-Product BOM Mock Data ---
// =============================================
export let devMaterialBom: any[] = [
	// PROF-AL-001 共用 → Project-A 集成控制柜 + Project-B 标准电控箱
	{
		id: 1,
		material_id: 1,
		project_id: 1,
		product_name: "集成控制柜",
		product_material_code: "IC-CAB-028",
		usage_per_unit: 4.0,
		unit: "支",
		remark: "每台控制柜需用4支铝型材"
	},
	{
		id: 2,
		material_id: 1,
		project_id: 2,
		product_name: "标准电控箱",
		product_material_code: "EC-BOX-001",
		usage_per_unit: 3.0,
		unit: "支",
		remark: "每台电控箱需用3支铝型材"
	},
	// PROF-PL-003 专用 → PP-0168 微型控制箱
	{
		id: 3,
		material_id: 2,
		project_id: 3,
		product_name: "微型控制箱",
		product_material_code: "MC-BOX-002",
		usage_per_unit: 2.0,
		unit: "支",
		remark: "每台微型控制箱需用2支塑料型材"
	},
	// WIRE-HV-010 专用 → Project-A 高压线束
	{
		id: 4,
		material_id: 3,
		project_id: 1,
		product_name: "高压连接线束",
		product_material_code: "IC-CAB-029",
		usage_per_unit: 2.0,
		unit: "束",
		remark: "单车配套2束高压线束"
	},
	// SCREW-M4-50 共用 → 多项目
	{
		id: 5,
		material_id: 4,
		project_id: 1,
		product_name: "集成控制柜",
		product_material_code: "IC-CAB-028",
		usage_per_unit: 16,
		unit: "颗",
		remark: ""
	},
	{
		id: 6,
		material_id: 4,
		project_id: 2,
		product_name: "标准电控箱",
		product_material_code: "EC-BOX-001",
		usage_per_unit: 12,
		unit: "颗",
		remark: ""
	},
	{
		id: 7,
		material_id: 4,
		project_id: 3,
		product_name: "微型控制箱",
		product_material_code: "MC-BOX-002",
		usage_per_unit: 8,
		unit: "颗",
		remark: ""
	}
];

// =============================================
// --- Inventory Ledger Mock Data ---
// =============================================
export let devInventoryLedger: any[] = [
	// 原材料库存
	{
		id: 1,
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		material_type: "raw",
		warehouse_location: "原材料区-A01",
		qty_on_hand: 36,
		unit: "支",
		updated_at: "2026-06-07 09:15:00"
	},
	{
		id: 2,
		material_code: "PROF-PL-003",
		material_name: "微型塑料型材",
		material_type: "raw",
		warehouse_location: "原材料区-B02",
		qty_on_hand: 12,
		unit: "支",
		updated_at: "2026-06-08 10:30:00"
	},
	{
		id: 3,
		material_code: "WIRE-HV-010",
		material_name: "高压连接线束",
		material_type: "raw",
		warehouse_location: "原材料区-C03",
		qty_on_hand: 8,
		unit: "束",
		updated_at: "2026-06-06 14:00:00"
	},
	{
		id: 4,
		material_code: "SCREW-M4-50",
		material_name: "M4×50不锈钢螺丝",
		material_type: "raw",
		warehouse_location: "辅料区-D01",
		qty_on_hand: 820,
		unit: "颗",
		updated_at: "2026-06-05 08:30:00"
	},
	// 在制品（WIP）— 从执行订单衍生
	{
		id: 5,
		material_code: "IC-CAB-028",
		material_name: "集成控制柜（在制）",
		material_type: "wip",
		warehouse_location: "生产线-L01",
		qty_on_hand: 18,
		unit: "套",
		updated_at: "2026-06-08 08:00:00"
	},
	{
		id: 6,
		material_code: "EC-BOX-001",
		material_name: "标准电控箱（在制）",
		material_type: "wip",
		warehouse_location: "生产线-L02",
		qty_on_hand: 120,
		unit: "件",
		updated_at: "2026-06-08 08:00:00"
	},
	// 成品库存
	{
		id: 7,
		material_code: "IC-CAB-028",
		material_name: "集成控制柜",
		material_type: "fg",
		warehouse_location: "成品区-F01",
		qty_on_hand: 30,
		unit: "套",
		updated_at: "2026-06-07 17:30:00"
	},
	{
		id: 8,
		material_code: "MC-BOX-002",
		material_name: "微型控制箱",
		material_type: "fg",
		warehouse_location: "成品区-F02",
		qty_on_hand: 12,
		unit: "件",
		updated_at: "2026-06-08 09:00:00"
	},
	// 不良品
	{
		id: 9,
		material_code: "IC-CAB-028",
		material_name: "集成控制柜（不良）",
		material_type: "defect",
		warehouse_location: "隔离区-Q01",
		qty_on_hand: 3,
		unit: "套",
		updated_at: "2026-06-08 11:00:00"
	}
];

// =============================================
// --- Inventory Transactions Mock Data ---
// =============================================
export let devInventoryTransactions: any[] = [
	{
		id: 1,
		trans_code: "TXN-20260607-001",
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		material_type: "raw",
		trans_type: "inbound",
		qty: 18,
		qty_before: 18,
		qty_after: 36,
		ref_code: "INB-20260607-01",
		warehouse_location: "原材料区-A01",
		operator: "system",
		remark: "采购入库同步",
		created_at: "2026-06-07 09:15:00"
	},
	{
		id: 2,
		trans_code: "TXN-20260608-001",
		material_code: "PROF-PL-003",
		material_name: "微型塑料型材",
		material_type: "raw",
		trans_type: "inbound",
		qty: 12,
		qty_before: 0,
		qty_after: 12,
		ref_code: "INB-20260608-01",
		warehouse_location: "原材料区-B02",
		operator: "system",
		remark: "采购入库同步",
		created_at: "2026-06-08 10:30:00"
	},
	{
		id: 3,
		trans_code: "TXN-20260607-002",
		material_code: "IC-CAB-028",
		material_name: "集成控制柜",
		material_type: "fg",
		trans_type: "inbound",
		qty: 30,
		qty_before: 0,
		qty_after: 30,
		ref_code: "FG-IN-20260607-001",
		warehouse_location: "成品区-F01",
		operator: "张工",
		remark: "首批成品入库",
		created_at: "2026-06-07 17:30:00"
	}
];

// =============================================
// --- Finished Goods Records Mock Data ---
// =============================================
export let devFinishedGoods: any[] = [
	{
		id: 1,
		record_code: "FG-IN-20260607-001",
		project_id: 1,
		project_name: "Project-A",
		customer_name: "华东客户",
		material_code: "IC-CAB-028",
		material_name: "集成控制柜",
		trans_type: "inbound",
		qty: 30,
		operator: "张工",
		remark: "第一批成品完工入库",
		created_at: "2026-06-07 17:30:00"
	},
	{
		id: 2,
		record_code: "FG-IN-20260608-001",
		project_id: 3,
		project_name: "PP-0168",
		customer_name: "西北客户",
		material_code: "MC-BOX-002",
		material_name: "微型控制箱",
		trans_type: "inbound",
		qty: 12,
		operator: "李工",
		remark: "微型箱首批成品入库",
		created_at: "2026-06-08 09:00:00"
	}
];

// =============================================
// --- Defect Records Mock Data ---
// =============================================
export let devDefects: any[] = [
	{
		id: 1,
		defect_code: "DEF-20260606-001",
		material_code: "PROF-AL-001",
		material_name: "标准铝合金型材",
		material_type: "raw",
		defect_qty: 2,
		defect_reason: "来料表面划伤，不满足外观要求",
		disposition: "返工",
		ref_code: "INB-20260607-01",
		operator: "QC-王",
		remark: "",
		created_at: "2026-06-06 14:00:00",
		updated_at: "2026-06-07 09:00:00"
	},
	{
		id: 2,
		defect_code: "DEF-20260608-001",
		material_code: "IC-CAB-028",
		material_name: "集成控制柜",
		material_type: "fg",
		defect_qty: 3,
		defect_reason: "装配孔位偏差，功能测试不通过",
		disposition: "待处理",
		ref_code: "Project-A-2026W23-EO01",
		operator: "QC-李",
		remark: "待工程确认处理方案",
		created_at: "2026-06-08 11:00:00",
		updated_at: "2026-06-08 11:00:00"
	},
	{
		id: 3,
		defect_code: "DEF-20260605-001",
		material_code: "WIRE-HV-010",
		material_name: "高压连接线束",
		material_type: "raw",
		defect_qty: 4,
		defect_reason: "绝缘层破损，安规不合格",
		disposition: "报废",
		ref_code: "",
		operator: "QC-张",
		remark: "已做报废处理",
		created_at: "2026-06-05 10:00:00",
		updated_at: "2026-06-05 16:00:00"
	}
];

