// Local development in-memory store fallback when Cloudflare D1 is not available

export let devDemands: any[] = [
	{
		id: 1,
		code: "DEM-2026W24-001",
		project: "Project-Alpha",
		customer: "华东大客户",
		materialName: "高配控制柜",
		materialCode: "PRD-CAB-001",
		quantity: 500,
		yearWeek: "2026-W24",
		manuallyClosed: false,
		pushes: [{ orderCode: "DEL-20260609-001", quantity: 150, createdAt: "2026-06-09" }],
	},
	{
		id: 2,
		code: "DEM-2026W24-002",
		project: "Project-Beta",
		customer: "华南大客户",
		materialName: "标准配电箱",
		materialCode: "PRD-BOX-002",
		quantity: 300,
		yearWeek: "2026-W24",
		manuallyClosed: false,
		pushes: [{ orderCode: "DEL-20260609-002", quantity: 100, createdAt: "2026-06-09" }],
	},
];

export let devMaterials: any[] = [];
export let devInbounds: any[] = [];
export let devProjects: any[] = [
	{
		id: 1,
		project_code: "P-ALPHA",
		project_name: "Project-Alpha",
		customer_name: "华东大客户",
		status: 1,
	},
	{
		id: 2,
		project_code: "P-BETA",
		project_name: "Project-Beta",
		customer_name: "华南大客户",
		status: 1,
	},
];

export let devProjectProducts: any[] = [
	{
		id: 1,
		project_id: 1,
		product_name: "高配控制柜",
		material_code: "PRD-CAB-001",
		unit_usage: 1.0,
		unit: "件",
	},
	{
		id: 2,
		project_id: 2,
		product_name: "标准配电箱",
		material_code: "PRD-BOX-002",
		unit_usage: 1.0,
		unit: "件",
	},
];

export let devSuppliers: any[] = [];
export let devRawMaterials: any[] = [
	{ id: 1, material_code: "RM-AL-001", material_name: "铝合金型材", unit: "米" },
	{ id: 2, material_code: "RM-CAB-001", material_name: "金属柜体板", unit: "件" },
	{ id: 3, material_code: "RM-COP-001", material_name: "排导铜带", unit: "米" },
];

export let devMaterialBom: any[] = [
	{
		id: 1,
		product_material_code: "PRD-CAB-001",
		material_id: 1,
		material_code: "RM-AL-001",
		material_name: "铝合金型材",
		usage_per_unit: 2.5,
		unit: "米",
	},
	{
		id: 2,
		product_material_code: "PRD-CAB-001",
		material_id: 2,
		material_code: "RM-CAB-001",
		material_name: "金属柜体板",
		usage_per_unit: 1.0,
		unit: "件",
	},
	{
		id: 3,
		product_material_code: "PRD-CAB-001",
		material_id: 3,
		material_code: "RM-COP-001",
		material_name: "排导铜带",
		usage_per_unit: 3.2,
		unit: "米",
	},

	{
		id: 4,
		product_material_code: "PRD-BOX-002",
		material_id: 1,
		material_code: "RM-AL-001",
		material_name: "铝合金型材",
		usage_per_unit: 1.5,
		unit: "米",
	},
	{
		id: 5,
		product_material_code: "PRD-BOX-002",
		material_id: 2,
		material_code: "RM-CAB-001",
		material_name: "金属柜体板",
		usage_per_unit: 0.5,
		unit: "件",
	},
	{
		id: 6,
		product_material_code: "PRD-BOX-002",
		material_id: 3,
		material_code: "RM-COP-001",
		material_name: "排导铜带",
		usage_per_unit: 1.0,
		unit: "米",
	},
];

export let devInventoryLedger: any[] = [
	{
		id: 1,
		material_code: "RM-AL-001",
		material_name: "铝合金型材",
		material_type: "raw",
		warehouse_location: "默认仓",
		qty_on_hand: 1000.0,
		unit: "米",
		updated_at: "2026-06-09 12:00:00",
	},
	{
		id: 2,
		material_code: "RM-CAB-001",
		material_name: "金属柜体板",
		material_type: "raw",
		warehouse_location: "默认仓",
		qty_on_hand: 350.0,
		unit: "件",
		updated_at: "2026-06-09 12:00:00",
	},
	{
		id: 3,
		material_code: "RM-COP-001",
		material_name: "排导铜带",
		material_type: "raw",
		warehouse_location: "默认仓",
		qty_on_hand: 50.0,
		unit: "米",
		updated_at: "2026-06-09 12:00:00",
	}, // COP copper tape is low stock! Used for testing shortages.
];

export let devInventoryTransactions: any[] = [];
export let devFinishedGoods: any[] = [];
export let devDefects: any[] = [];
export let devMesReporting: any[] = [];

export let devToolings: any[] = [
	{
		id: 1,
		tooling_code: "TL-CAB-01",
		tooling_name: "控制柜模具A",
		status: 1,
		life_limit: 10000,
		current_runs: 120,
		takt_minutes: 5.0,
		remark: "精密组装用",
		created_at: "2026-06-08 12:00:00",
		updated_at: "2026-06-08 12:00:00",
		products: [{ id: 1, product_name: "高配控制柜", material_code: "PRD-CAB-001" }],
	},
	{
		id: 2,
		tooling_code: "TL-BOX-02",
		tooling_name: "配电箱模具B",
		status: 1,
		life_limit: 20000,
		current_runs: 350,
		takt_minutes: 3.0,
		remark: "冲压一体模",
		created_at: "2026-06-08 12:00:00",
		updated_at: "2026-06-08 12:00:00",
		products: [{ id: 2, product_name: "标准配电箱", material_code: "PRD-BOX-002" }],
	},
];

export let devEquipments: any[] = [
	{
		id: 1,
		equipment_code: "EQ-001",
		equipment_name: "1号装配线",
		model: "ASY-A",
		capacity: "柜类组装",
		status: 1,
		remark: "主装配线",
		created_at: "2026-06-08",
		updated_at: "2026-06-08",
	},
	{
		id: 2,
		equipment_code: "EQ-002",
		equipment_name: "2号装配线",
		model: "ASY-B",
		capacity: "配电箱生产",
		status: 1,
		remark: "辅装配线",
		created_at: "2026-06-08",
		updated_at: "2026-06-08",
	},
	{
		id: 3,
		equipment_code: "EQ-003",
		equipment_name: "3号自动装配线",
		model: "ASY-AUTO",
		capacity: "通用生产",
		status: 1,
		remark: "高负荷全自动",
		created_at: "2026-06-08",
		updated_at: "2026-06-08",
	},
];

export let devToolingProductRelations: any[] = [
	{ id: 1, tooling_id: 1, product_id: 1, created_at: "2026-06-08" },
	{ id: 2, tooling_id: 2, product_id: 2, created_at: "2026-06-08" },
];

export let devProductionPlans: any[] = [
	// Month level plan
	{
		id: 100,
		plan_code: "PLN-M-202606-001",
		forecast_code: "DEM-2026W24-001",
		execution_code: "DEL-20260609-001",
		plan_qty: 500,
		status: "排产中",
		plan_level: "month",
		year_month: "2026-06",
		created_at: "2026-06-08 09:00:00",
		scheduled_date: "",
		equipment_code: "",
		tooling_code: "",
		estimated_duration_minutes: 0,
		remark: "6月高配控制柜大额月度计划",
	},
	// Week level plan
	{
		id: 200,
		plan_code: "PLN-W-2026W24-001",
		forecast_code: "DEM-2026W24-001",
		execution_code: "DEL-20260609-001",
		plan_qty: 150,
		status: "排产中",
		plan_level: "week",
		parent_plan_code: "PLN-M-202606-001",
		year_week: "2026-W24",
		created_at: "2026-06-08 09:30:00",
		scheduled_date: "",
		equipment_code: "",
		tooling_code: "",
		estimated_duration_minutes: 0,
		remark: "W24控制柜周计划",
	},
	// Day level plans (scheduled/dispatched)
	{
		id: 1,
		plan_code: "PLN-20260609-001",
		forecast_code: "DEM-2026W24-001",
		execution_code: "DEL-20260609-001",
		plan_qty: 50,
		status: "已下发",
		plan_level: "day",
		parent_plan_code: "PLN-W-2026W24-001",
		scheduled_date: "2026-06-09",
		equipment_code: "EQ-001",
		tooling_code: "TL-CAB-01",
		estimated_duration_minutes: 250.0,
		remark: "W24首日按排产下发",
		created_at: "2026-06-08 10:00:00",
	},
	{
		id: 2,
		plan_code: "PLN-20260608-001",
		forecast_code: "DEM-2026W24-001",
		execution_code: "DEL-20260609-001",
		plan_qty: 40,
		status: "排产中", // yesterday and still status='排产中' -> DELAYED!
		plan_level: "day",
		parent_plan_code: "PLN-W-2026W24-001",
		scheduled_date: "2026-06-08",
		equipment_code: "EQ-001",
		tooling_code: "TL-CAB-01",
		estimated_duration_minutes: 200.0,
		remark: "因昨日物料异常导致积压",
		created_at: "2026-06-07 10:00:00",
	},
	{
		id: 3,
		plan_code: "PLN-20260607-001",
		forecast_code: "DEM-2026W24-001",
		execution_code: "DEL-20260609-001",
		plan_qty: 60,
		status: "已完成", // Completed plan
		plan_level: "day",
		parent_plan_code: "PLN-W-2026W24-001",
		scheduled_date: "2026-06-07",
		equipment_code: "EQ-001",
		tooling_code: "TL-CAB-01",
		estimated_duration_minutes: 300.0,
		remark: "提前生产完成",
		created_at: "2026-06-06 10:00:00",
	},
];

export let devDeliveryRequirements: any[] = [
	{
		id: 1,
		delivery_code: "DEL-20260609-001",
		forecast_code: "DEM-2026W24-001",
		delivery_date: "2026-06-09",
		delivery_qty: 150,
		status: "排产中",
		remark: "华东急件",
		created_at: "2026-06-08 08:00:00",
	},
	{
		id: 2,
		delivery_code: "DEL-20260609-002",
		forecast_code: "DEM-2026W24-002",
		delivery_date: "2026-06-12",
		delivery_qty: 100,
		status: "待排产",
		remark: "周五前入库",
		created_at: "2026-06-08 08:05:00",
	},
];

export function updateDevDemands(nextDemands: any[]) {
	devDemands = nextDemands;
}

export function getMockLineage(demandCode: string) {
	const demand = devDemands.find((d) => d.code === demandCode);
	const orders = demand
		? demand.pushes.map((p: any) => ({
				execution_code: p.orderCode,
				push_qty: p.quantity,
				pushed_at: p.createdAt,
			}))
		: [];
	const plans = devProductionPlans.filter((p) => p.forecast_code === demandCode);
	return { orders, plans, mes: [], wms: [] };
}

export function getProfileForProduct(productCode: string) {
	return {
		code: "PROF-GEN-999",
		name: "通用生产型材",
	};
}

export function ensureEOMaterials(executionCode: string, productCode: string, qty: number) {
	const exists = devMaterials.some((m) => m.execution_code === executionCode);
	if (!exists) {
		devMaterials.push({
			id: Date.now() + Math.floor(Math.random() * 1000),
			execution_code: executionCode,
			material_code: "PROF-GEN-999",
			material_name: "通用生产型材",
			required_qty: qty,
			estimated_arrival: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), // default 2 days later
			status: "待催办",
			inbound_qty: 0,
		});
	}
}

export let devContainers: any[] = [
	{
		id: 1,
		container_code: "CON-PAL-001",
		container_name: "标准塑料托盘",
		container_type: "托盘",
		max_weight: 500.0,
		dimensions: "1200x1000x150",
		remark: "通用木质/塑料标准托盘",
	},
	{
		id: 2,
		container_code: "CON-BOX-002",
		container_name: "加厚瓦楞纸箱",
		container_type: "纸箱",
		max_weight: 20.0,
		dimensions: "600x400x400",
		remark: "用于小件成品分箱包装",
	},
	{
		id: 3,
		container_code: "CON-STE-003",
		container_name: "专用铁卡盛具",
		container_type: "铁卡",
		max_weight: 800.0,
		dimensions: "1500x1100x1000",
		remark: "定制重型金属盛具",
	},
	{
		id: 4,
		container_code: "CON-BIN-004",
		container_name: "普通周转箱",
		container_type: "周转箱",
		max_weight: 50.0,
		dimensions: "400x300x200",
		remark: "车间及短途轻量包装",
	},
];

export let devProductContainerStandards: any[] = [
	{
		id: 1,
		material_code: "PRD-CAB-001",
		material_name: "高配控制柜",
		container_code: "CON-STE-003",
		standard_qty: 10,
		remark: "高配控制柜单铁卡最大容纳10台",
	},
	{
		id: 2,
		material_code: "PRD-CAB-001",
		material_name: "高配控制柜",
		container_code: "CON-PAL-001",
		standard_qty: 4,
		remark: "木质/塑料托盘拼装打带最多4台",
	},
	{
		id: 3,
		material_code: "PRD-BOX-002",
		material_name: "标准配电箱",
		container_code: "CON-PAL-001",
		standard_qty: 24,
		remark: "配电箱码垛托盘最多24箱",
	},
	{
		id: 4,
		material_code: "PRD-BOX-002",
		material_name: "标准配电箱",
		container_code: "CON-BOX-002",
		standard_qty: 6,
		remark: "单瓦楞箱包装6件",
	},
];

export let devVehicleDispatches: any[] = [
	{
		id: 1,
		dispatch_code: "DSP-20260609-001",
		license_plate: "苏E·88888",
		driver_name: "张师傅",
		driver_phone: "13812345678",
		carrier: "顺丰供应链",
		load_weight: 5.0,
		shipping_date: "2026-06-09",
		status: "已签收",
		remark: "昨日发往华东大客户",
	},
	{
		id: 2,
		dispatch_code: "DSP-20260612-001",
		license_plate: "沪A·66666",
		driver_name: "李师傅",
		driver_phone: "13987654321",
		carrier: "德邦物流",
		load_weight: 10.0,
		shipping_date: "2026-06-12",
		status: "待发车",
		remark: "周五华南发运备用",
	},
];

export let devSalesOutboundOrders: any[] = [
	{
		id: 1,
		outbound_code: "OUT-20260609-001",
		dispatch_code: "DSP-20260609-001",
		delivery_code: "DEL-20260609-001",
		customer_name: "华东大客户",
		project_name: "Project-Alpha",
		material_code: "PRD-CAB-001",
		material_name: "高配控制柜",
		qty: 150,
		container_code: "CON-STE-003",
		container_qty: 15,
		status: "已签收",
		print_status: "已打印",
		outbound_date: "2026-06-09",
		operator: "admin",
		remark: "首批已签收回单",
	},
];

export function clearAllDevStore() {
	devDemands.length = 0;
	devMaterials.length = 0;
	devInbounds.length = 0;
	devProjects.length = 0;
	devProjectProducts.length = 0;
	devSuppliers.length = 0;
	devRawMaterials.length = 0;
	devMaterialBom.length = 0;
	devInventoryLedger.length = 0;
	devInventoryTransactions.length = 0;
	devFinishedGoods.length = 0;
	devDefects.length = 0;
	devMesReporting.length = 0;
	devToolings.length = 0;
	devEquipments.length = 0;
	devToolingProductRelations.length = 0;
	devProductionPlans.length = 0;
	devDeliveryRequirements.length = 0;
	devContainers.length = 0;
	devProductContainerStandards.length = 0;
	devVehicleDispatches.length = 0;
	devSalesOutboundOrders.length = 0;
}
