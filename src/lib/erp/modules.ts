export type ErpSectionKey = "demand" | "master" | "warehouse" | "execution" | "exception" | "data";

export type ErpModule = {
	title: string;
	slug: string;
	section: ErpSectionKey;
	description: string;
	icon: string;
	status: "已建" | "框架已建" | "待接入";
};

export type ErpSection = {
	key: ErpSectionKey;
	title: string;
	description: string;
	icon: string;
	modules: ErpModule[];
};

export const erpSections: ErpSection[] = [
	{
		key: "demand",
		title: "需求中心",
		description: "承接预测、订单和计划，形成可执行的需求来源。",
		icon: "mdi:clipboard-list-outline",
		modules: [
			{
				title: "Forecast需求池",
				slug: "forecast-demand",
				section: "demand",
				description: "管理预测需求、客户项目、物料和需求下推。",
				icon: "mdi:database-clock-outline",
				status: "框架已建",
			},
			{
				title: "客户订单",
				slug: "customer-orders",
				section: "demand",
				description: "沉淀客户订单、交期、数量和订单状态。",
				icon: "mdi:file-document-edit-outline",
				status: "框架已建",
			},
			{
				title: "生产计划",
				slug: "production-plans",
				section: "demand",
				description: "组织月度、周度和日维度的生产计划入口。",
				icon: "mdi:calendar-check-outline",
				status: "框架已建",
			},
			{
				title: "周计划执行跟踪",
				slug: "weekly-execution",
				section: "demand",
				description: "跟踪周计划达成、延期和偏差闭环。",
				icon: "mdi:calendar-week-outline",
				status: "框架已建",
			},
		],
	},
	{
		key: "master",
		title: "基础资料",
		description: "维护项目等基础档案，为业务流程提供主数据。",
		icon: "mdi:folder-cog-outline",
		modules: [
			{
				title: "项目资料",
				slug: "project-master",
				section: "master",
				description: "维护项目、客户、产品范围和交付信息。",
				icon: "mdi:briefcase-outline",
				status: "框架已建",
			},
			{
				title: "供应商档案",
				slug: "supplier-master",
				section: "master",
				description: "维护供应商信息、联系方式和供货关系。",
				icon: "mdi:truck-outline",
				status: "框架已建",
			},
			{
				title: "原材料档案",
				slug: "material-master",
				section: "master",
				description: "管理物料编码、共用标识和产品BOM关联。",
				icon: "mdi:layers-triple-outline",
				status: "框架已建",
			},
			{
				title: "工装管理",
				slug: "tooling-management",
				section: "master",
				description: "管理工装清单、状态、寿命和占用关系。",
				icon: "mdi:tools",
				status: "框架已建",
			},
			{
				title: "设备管理",
				slug: "equipment-management",
				section: "master",
				description: "维护设备台账、能力、状态和可用性。",
				icon: "mdi:robot-industrial-outline",
				status: "框架已建",
			},
		],
	},
	{
		key: "warehouse",
		title: "仓库中心",
		description: "管理物料到货、仓储接收和库存台账。",
		icon: "mdi:warehouse",
		modules: [
			{
				title: "收货日历",
				slug: "warehouse",
				section: "warehouse",
				description: "按日期浏览物料到货计划，进行入库接收操作。",
				icon: "mdi:calendar-check",
				status: "框架已建",
			},
			{
				title: "库存台账",
				slug: "inventory",
				section: "warehouse",
				description: "查看原材料、在制品、成品、不良品库存，进行出入库操作。",
				icon: "mdi:warehouse",
				status: "框架已建",
			},
		],
	},
	{
		key: "execution",
		title: "执行中心",
		description: "承接仓储、采购、销售、生产和质量执行数据。",
		icon: "mdi:play-box-multiple-outline",
		modules: [
			{
				title: "采购入库",
				slug: "purchase-inbound",
				section: "execution",
				description: "跟踪采购到货、入库数量和供应风险。",
				icon: "mdi:truck-delivery-outline",
				status: "框架已建",
			},
			{
				title: "销售出库",
				slug: "sales-outbound",
				section: "execution",
				description: "跟踪销售出库、发货批次和交付状态。",
				icon: "mdi:package-variant-closed",
				status: "框架已建",
			},
			{
				title: "生产报工",
				slug: "production-reporting",
				section: "execution",
				description: "承接生产报工、完工数量和工序进度。",
				icon: "mdi:account-hard-hat-outline",
				status: "已建",
			},
			{
				title: "设备停机",
				slug: "equipment-downtime",
				section: "execution",
				description: "记录停机原因、时长、责任和影响范围。",
				icon: "mdi:timer-alert-outline",
				status: "框架已建",
			},
			{
				title: "不良跟踪",
				slug: "defect-tracking",
				section: "execution",
				description: "跟踪质量不良、处置结果和复发风险。",
				icon: "mdi:clipboard-alert-outline",
				status: "框架已建",
			},
		],
	},
	{
		key: "exception",
		title: "异常中心",
		description: "统一登记、处理和关闭业务异常。",
		icon: "mdi:alert-decagram-outline",
		modules: [
			{
				title: "异常登记",
				slug: "exception-registration",
				section: "exception",
				description: "登记需求、物料、设备、质量和交付异常。",
				icon: "mdi:alert-plus-outline",
				status: "框架已建",
			},
			{
				title: "异常处理",
				slug: "exception-handling",
				section: "exception",
				description: "跟踪责任人、处理措施和处理进度。",
				icon: "mdi:progress-wrench",
				status: "框架已建",
			},
			{
				title: "异常关闭",
				slug: "exception-closure",
				section: "exception",
				description: "复核处理结果，沉淀异常关闭记录。",
				icon: "mdi:check-decagram-outline",
				status: "框架已建",
			},
		],
	},
	{
		key: "data",
		title: "数据中心",
		description: "提供周报、KPI 和数据分析入口。",
		icon: "mdi:chart-box-outline",
		modules: [
			{
				title: "周报中心",
				slug: "weekly-reports",
				section: "data",
				description: "汇总周度计划、执行、异常和交付情况。",
				icon: "mdi:file-chart-outline",
				status: "框架已建",
			},
			{
				title: "KPI分析",
				slug: "kpi-analysis",
				section: "data",
				description: "分析交付、库存、效率、质量和异常指标。",
				icon: "mdi:chart-line",
				status: "框架已建",
			},
			{
				title: "数据分析",
				slug: "data-analysis",
				section: "data",
				description: "面向多源数据的查询、分析和专题看板。",
				icon: "mdi:database-search-outline",
				status: "框架已建",
			},
		],
	},
];

export const erpModules = erpSections.flatMap((section) => section.modules);

export function findErpModule(slug: string) {
	return erpModules.find((module) => module.slug === slug);
}

export function findErpSection(key: ErpSectionKey) {
	return erpSections.find((section) => section.key === key);
}
