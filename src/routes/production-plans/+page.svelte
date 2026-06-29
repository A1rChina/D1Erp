<script lang="ts">
	import { browser } from "$app/environment";
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";
	import DeliveryPlanForm from "../../components/DeliveryPlanForm.svelte";

	type Plan = {
		id: number;
		plan_code: string;
		forecast_code: string;
		execution_code: string;
		plan_qty: number;
		scheduled_date: string;
		equipment_code: string;
		equipment_name?: string;
		tooling_code: string;
		tooling_name?: string;
		estimated_duration_minutes: number;
		remark: string | null;
		status: "排产中" | "已下发" | "生产中" | "已完成";
		created_at: string;
		material_code?: string;
		material_name?: string;
		plan_level?: string | null;
		parent_plan_code?: string | null;
		year_month?: string | null;
		year_week?: string | null;
		deviation_reason?: string | null;
		adjustment_action?: string | null;
		adjusted_date?: string | null;
		closed_at?: string | null;
		reported_qty?: number;
		defect_qty?: number;
	};

	type ForecastDemand = {
		id: number;
		code: string;
		project: string;
		customer: string;
		materialName: string;
		materialCode: string;
		quantity: number;
		yearWeek: string;
		pushes: any[];
		manuallyClosed: boolean;
	};

	type Equipment = {
		id: number;
		equipment_code: string;
		equipment_name: string;
		status: number; // 1-正常
		capacity: string | null;
	};

	type Tooling = {
		id: number;
		tooling_code: string;
		tooling_name: string;
		status: number; // 1-启用
		takt_minutes: number;
		products?: any[];
	};

	type DeliveryRequirement = {
		id: number;
		delivery_code: string;
		forecast_code: string;
		delivery_date: string;
		delivery_qty: number;
		status: "待排产" | "排产中" | "已交付";
		remark: string | null;
		created_at: string;
		material_name?: string;
		material_code?: string;
		project_name?: string;
	};

	// State variables
	let activeTab = "simulator"; // "simulator" | "gantt" | "deliveries" | "ledger"
	let plans: Plan[] = [];
	let demands: ForecastDemand[] = [];
	let equipments: Equipment[] = [];
	let toolings: Tooling[] = [];
	let deliveryRequirements: DeliveryRequirement[] = [];
	
	let search = "";
	let searchDelivery = "";
	let statusFilterDelivery = "all"; // "all" | "待排产" | "排产中" | "已交付"
	let selectedForecastCodeForPlan = "";
	let message = "";
	let isError = false;

	// Form input states (Tab 1: APS Simulator)
	let selectedDeliveryCode = "";
	let selectedEquipmentCode = "";
	let selectedToolingCode = "";
	let scheduledDate = new Date().toISOString().slice(0, 10);
	let planQty = 10;
	let remark = "";
	
	
	// Auto schedule states
	let autoScheduleModalOpen = false;
	let autoScheduleProposals: any[] = [];
	let autoScheduleWarning = "";
	let autoScheduleToolingCode = "";
	let autoScheduleTakt = 0;

	// Gantt Chart states
	let ganttStartDateStr = new Date().toISOString().slice(0, 10);
	let showPlanModal = false;
	let modalPlan: Plan | null = null;
	let modalCloseDeviation = false;

	// Live APS simulation states
	let isSimulating = false;
	let simBOMs: any[] = [];
	let simInventory = { wip: 0, fg: 0 };
	let simMachineLoad = { occupied_minutes: 0, daily_limit_minutes: 1260 };
	let simDeliveryCheck = {
		leadTimeStatus: "none",
		leadTimeMsg: "",
		daysRequired: 1,
		suggestion: ""
	};
	let simKitStatus = "";
	let simCompletenessRate = 100;
	let simMaxProducibleQty = 0;

	// Coverage Analysis state
	let isAnalyzingCoverage = false;
	let coverageData = {
		coveredUntilDate: "无交付计划",
		firstShortageDate: "",
		firstShortageItem: "",
		total_deliveries: 0,
		delivered_count: 0,
		fg_satisfied_count: 0,
		prod_satisfied_count: 0,
		shortage_count: 0,
		fg_satisfaction_rate: 0,
		overall_satisfaction_rate: 0,
		steps: [] as any[]
	};

	// Dropdown and recommended bindings
	let recommendedTooling: Tooling | null = null;
	
	$: selectedDeliveryReq = deliveryRequirements.find((r) => r.delivery_code === selectedDeliveryCode);

	// When selected delivery changes, auto-fill quantities and suggest/select recommended tooling
	$: if (selectedDeliveryReq) {
		planQty = selectedDeliveryReq.delivery_qty;
		scheduledDate = selectedDeliveryReq.delivery_date;
		if (selectedDeliveryReq.material_code) {
			detectRecommendedTooling(selectedDeliveryReq.material_code);
		}
	}

	// Trigger simulation in real-time on parameter changes
	$: if (selectedDeliveryReq && planQty > 0 && scheduledDate && selectedEquipmentCode && selectedToolingCode) {
		triggerSimulation(
			selectedDeliveryReq.material_code || "",
			planQty,
			scheduledDate,
			selectedEquipmentCode,
			selectedToolingCode,
			selectedDeliveryCode
		);
	}

	$: if (!selectedDeliveryCode || planQty <= 0 || !scheduledDate || !selectedEquipmentCode || !selectedToolingCode) {
		simBOMs = [];
		simDeliveryCheck = {
			leadTimeStatus: "none",
			leadTimeMsg: "",
			daysRequired: 1,
			suggestion: ""
		};
		simKitStatus = "";
		simCompletenessRate = 100;
		simMaxProducibleQty = 0;
	}

	// Gantt Dates calculation
	$: ganttDates = Array.from({ length: 7 }, (_, i) => {
		const d = new Date(ganttStartDateStr);
		d.setDate(d.getDate() + i);
		return d.toISOString().slice(0, 10);
	});

	const weekdayNames = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

	onMount(() => {
		loadAllMetadata();
	});

	async function loadAllMetadata() {
		try {
			// 1. Fetch demands
			const demandsRes = await fetch("/api/forecast-demand");
			if (demandsRes.ok) {
				const allDemands = (await demandsRes.json()) as any;
				demands = allDemands.filter((d: ForecastDemand) => !d.manuallyClosed);
			}

			if (demands.length > 0 && !selectedForecastCodeForPlan) {
				selectedForecastCodeForPlan = demands[0].code;
			}

			// 2. Fetch equipments
			const eqRes = await fetch("/api/equipment-management");
			if (eqRes.ok) {
				const eqJson = (await eqRes.json()) as any;
				if (eqJson.success) {
					equipments = eqJson.data.filter((e: Equipment) => e.status === 1);
				}
			}

			// 3. Fetch toolings
			const toolingRes = await fetch("/api/tooling-management");
			if (toolingRes.ok) {
				const tJson = (await toolingRes.json()) as any;
				if (tJson.success) {
					toolings = tJson.data.toolings.filter((t: Tooling) => t.status === 1);
				}
			}

			// 4. Fetch delivery requirements
			await loadDeliveryRequirements();

			// 5. Fetch plans ledger
			await loadPlansLedger();

			// 6. Fetch coverage analysis
			await runCoverageAnalysis();
		} catch (err: any) {
			showToast("加载主数据失败: " + err.message, true);
		}
	}

	async function loadDeliveryRequirements() {
		try {
			const res = await fetch("/api/delivery-requirements");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					deliveryRequirements = json.data;
				}
			}
		} catch (err) {
			console.error("加载交付需求列表失败", err);
		}
	}

	async function loadPlansLedger() {
		try {
			const res = await fetch("/api/production-plans?plan_level=day");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					plans = json.data;
				}
			}
		} catch (err: any) {
			console.error("加载排产台账失败", err);
		}
	}

	async function runCoverageAnalysis() {
		isAnalyzingCoverage = true;
		try {
			const res = await fetch("/api/production-plans?action=coverage-analysis");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					coverageData = json.data;
				}
			}
		} catch (err) {
			console.error("物料齐套交付满足期分析出错", err);
		} finally {
			isAnalyzingCoverage = false;
		}
	}

	function detectRecommendedTooling(materialCode: string) {
		recommendedTooling = null;
		// Scan toolings to see which one is linked to this material code
		for (const t of toolings) {
			if (t.products && Array.isArray(t.products)) {
				const isLinked = t.products.some(p => p.material_code === materialCode);
				if (isLinked) {
					recommendedTooling = t;
					selectedToolingCode = t.tooling_code;
					break;
				}
			}
		}
		// If no recommended tooling, select the first active tooling
		if (!recommendedTooling && toolings.length > 0) {
			selectedToolingCode = toolings[0].tooling_code;
		}
	}

	async function triggerSimulation(materialCode: string, qty: number, date: string, eqCode: string, tCode: string, delCode: string) {
		isSimulating = true;
		try {
			const res = await fetch(
				`/api/production-plans?action=simulate&material_code=${encodeURIComponent(
					materialCode
				)}&quantity=${qty}&scheduled_date=${encodeURIComponent(date)}&equipment_code=${encodeURIComponent(
					eqCode
				)}&tooling_code=${encodeURIComponent(tCode)}&delivery_code=${encodeURIComponent(delCode)}`
			);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					simBOMs = json.data.rawMaterials || [];
					simInventory = json.data.inventory || { wip: 0, fg: 0 };
					simMachineLoad = json.data.machineLoad || { occupied_minutes: 0, daily_limit_minutes: 1260 };
					simDeliveryCheck = json.data.deliveryCheck || {
						leadTimeStatus: "none",
						leadTimeMsg: "",
						daysRequired: 1,
						suggestion: ""
					};
					simKitStatus = json.data.kitStatus || "";
					simCompletenessRate = json.data.completenessRate !== undefined ? json.data.completenessRate : 100;
					simMaxProducibleQty = json.data.maxProducibleQty || 0;
				}
			}
		} catch (err) {
			console.error("排产模拟计算出错", err);
		} finally {
			isSimulating = false;
		}
	}

	async function fetchAutoScheduleProposal() {
		if (!selectedDeliveryReq || planQty <= 0) {
			showToast("请先选择交付需求并输入计划数量", true);
			return;
		}

		const coverageStatus = getDeliveryCoverageStatus(selectedDeliveryCode);
		if (coverageStatus === "材料不足缺料") {
			showToast("❌ 无法排产：所选交付需求材料不足！请先催料并等待材料齐套后再行排产。", true);
			return;
		}
		if (coverageStatus === "成品现货满足") {
			showToast("✅ 无需排产：成品库存已满足该需求，无需重复安排生产。", true);
			return;
		}
		try {
			const res = await fetch(
				`/api/production-plans?action=auto-schedule&material_code=${encodeURIComponent(
					selectedDeliveryReq.material_code || ""
				)}&quantity=${planQty}&delivery_date=${encodeURIComponent(
					selectedDeliveryReq.delivery_date
				)}&delivery_code=${encodeURIComponent(selectedDeliveryCode)}`
			);
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) {
					autoScheduleProposals = json.data.proposals;
					autoScheduleWarning = json.data.warning;
					autoScheduleToolingCode = json.data.toolingCode;
					autoScheduleTakt = json.data.takt;
					autoScheduleModalOpen = true;
				} else {
					showToast(json.error || "获取排产建议失败", true);
				}
			}
		} catch (err: any) {
			showToast("获取排产建议失败: " + err.message, true);
		}
	}

	async function executeAutoScheduleBatch() {
		if (!selectedDeliveryReq) return;
		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "create_batch_plans",
					forecast_code: selectedDeliveryReq.forecast_code,
					execution_code: selectedDeliveryReq.delivery_code,
					proposals: autoScheduleProposals
				})
			});
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) {
					showToast(`成功智能拆分生成了 ${json.count} 张 APS 排产单！`, false);
					autoScheduleModalOpen = false;
					
					// Reset form
					selectedDeliveryCode = "";
					remark = "";
					simBOMs = [];
					
					await loadAllMetadata();
					activeTab = "ledger";
				} else {
					showToast(json.error || "批量排产失败", true);
				}
			}
		} catch (err: any) {
			showToast("批量排产失败: " + err.message, true);
		}
	}

	async function savePlan(dispatchImmediately = false) {
		if (!selectedDeliveryCode || !selectedEquipmentCode || !selectedToolingCode || planQty <= 0 || !scheduledDate) {
			showToast("请填写完整 APS 排产参数，且计划数量必须大于0", true);
			return;
		}

		const coverageStatus = getDeliveryCoverageStatus(selectedDeliveryCode);
		if (coverageStatus === "材料不足缺料") {
			showToast("无法排产：所选交付需求材料不足，请先催料并等待材料齐套后再行排产。", true);
			return;
		}
		if (coverageStatus === "成品现货满足") {
			showToast("无需排产：成品库存已满足该需求，无需重复安排生产。", true);
			return;
		}

		if (simDeliveryCheck.leadTimeStatus === "error") {
			if (!confirm("当前排产日期晚于要求交付日期，会导致交期延误。确定要继续保存吗？")) {
				return;
			}
		}

		// Calculate estimated duration
		const tooling = toolings.find((t) => t.tooling_code === selectedToolingCode);
		const takt = tooling ? tooling.takt_minutes : 0;
		const estimatedDuration = planQty * takt;

		const body: any = {
			action: "create_plan",
			plan_level: "day",
			plan_qty: planQty,
			remark: remark
		};

		if (!selectedDeliveryReq) return;
		body.forecast_code = selectedDeliveryReq.forecast_code;
		body.execution_code = selectedDeliveryReq.delivery_code;
		body.scheduled_date = scheduledDate;
		body.equipment_code = selectedEquipmentCode;
		body.tooling_code = selectedToolingCode;
		body.estimated_duration_minutes = estimatedDuration;

		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body)
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`APS 排产单 ${json.data.plan_code} 创建成功！`, false);
					
					if (dispatchImmediately) {
						await dispatchPlan(json.data.plan_code);
					}

					// Reset form
					selectedDeliveryCode = "";
					remark = "";
					simBOMs = [];
					simDeliveryCheck = {
						leadTimeStatus: "none",
						leadTimeMsg: "",
						daysRequired: 1,
						suggestion: ""
					};
					simKitStatus = "";
					simCompletenessRate = 100;
					simMaxProducibleQty = 0;

					// Refresh lists
					await loadAllMetadata();
					activeTab = "ledger";
				} else {
					showToast(json.error || "创建排产计划失败", true);
				}
			}
		} catch (err: any) {
			showToast("保存排产计划失败: " + err.message, true);
		}
	}

	async function dispatchPlan(planCode: string) {
		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "dispatch_plan",
					plan_code: planCode
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`计划 ${planCode} 已成功下发车间。`, false);
					await loadAllMetadata();
				}
			}
		} catch (err: any) {
			showToast("下发计划失败: " + err.message, true);
		}
	}

	async function completePlan(planCode: string) {
		if (!confirm(`您确定要对计划「${planCode}」进行完工报工吗？\n该操作将自动：\n1. 扣减BOM对应的原材料库存并记录流水\n2. 增加成品库位对应的库存并记录出入库明细`)) {
			return;
		}

		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "complete_plan",
					plan_code: planCode,
					operator: "system"
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`计划 ${planCode} 完工入库成功，库存及BOM已同步扣减！`, false);
					await loadAllMetadata();
				} else {
					showToast(json.error || "完工报工失败", true);
				}
			}
		} catch (err: any) {
			showToast("完工报工失败: " + err.message, true);
		}
	}

	async function deletePlan(planCode: string) {
		if (!confirm(`您确定要删除计划「${planCode}」吗？`)) {
			return;
		}

		try {
			const res = await fetch("/api/production-plans", {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ plan_code: planCode })
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`排产计划 ${planCode} 已被删除，机台负荷已释放。`, false);
					await loadAllMetadata();
				} else {
					showToast(json.error || "删除排产计划失败", true);
				}
			}
		} catch (err: any) {
			showToast("删除计划失败: " + err.message, true);
		}
	}

	async function deleteDeliveryReq(deliveryCode: string) {
		if (!confirm(`您确定要删除交付需求「${deliveryCode}」吗？`)) {
			return;
		}
		try {
			const res = await fetch("/api/delivery-requirements", {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ delivery_code: deliveryCode })
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("该交付需求已成功删除。", false);
					await loadAllMetadata();
				} else {
					showToast(json.error || "删除失败", true);
				}
			}
		} catch (err: any) {
			showToast("删除请求失败: " + err.message, true);
		}
	}

	function showToast(msg: string, isErr = false) {
		message = msg;
		isError = isErr;
		setTimeout(() => {
			message = "";
		}, 4000);
	}

	// Gantt Navigation Controls
	function navigateGantt(days: number) {
		const d = new Date(ganttStartDateStr);
		d.setDate(d.getDate() + days);
		ganttStartDateStr = d.toISOString().slice(0, 10);
	}

	function jumpToToday() {
		ganttStartDateStr = new Date().toISOString().slice(0, 10);
	}

	function getPlansForCell(eqCode: string, dateStr: string) {
		return plans.filter(p => p.equipment_code === eqCode && p.scheduled_date === dateStr);
	}

	function getCellLoad(eqCode: string, dateStr: string) {
		const cellPlans = getPlansForCell(eqCode, dateStr);
		return cellPlans.reduce((sum, p) => sum + (p.estimated_duration_minutes || 0), 0);
	}

	function getMachineWeeklyLoad(eqCode: string) {
		let totalMinutes = 0;
		for (const dStr of ganttDates) {
			totalMinutes += getCellLoad(eqCode, dStr);
		}
		const maxLoad = 7 * 1260; // 7 days * 21 hours/day
		return (totalMinutes / maxLoad) * 100;
	}

	function formatGanttHeader(dateStr: string) {
		const d = new Date(dateStr);
		const mm = String(d.getMonth() + 1).padStart(2, "0");
		const dd = String(d.getDate()).padStart(2, "0");
		const wk = weekdayNames[d.getDay()];
		return {
			label: `${mm}-${dd}`,
			weekday: wk,
			isToday: dateStr === new Date().toISOString().slice(0, 10)
		};
	}

	function openPlanModal(plan: Plan) {
		modalPlan = { ...plan }; // Clone to avoid direct mutation
		modalCloseDeviation = !!plan.closed_at;
		showPlanModal = true;
	}

	function closePlanModal() {
		showPlanModal = false;
		modalPlan = null;
		modalCloseDeviation = false;
	}

	async function updatePlanFromModal() {
		if (!modalPlan) return;
		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "register_deviation",
					plan_code: modalPlan.plan_code,
					deviation_reason: modalPlan.deviation_reason,
					adjustment_action: modalPlan.adjustment_action,
					adjusted_date: modalPlan.scheduled_date, // Reschedule date
					close_deviation: modalCloseDeviation
				})
			});
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) {
					showToast(`计划 ${modalPlan.plan_code} 修改并保存成功！`, false);
					await loadAllMetadata();
					closePlanModal();
				} else {
					showToast(json.error || "修改计划失败", true);
				}
			}
		} catch (err: any) {
			showToast("操作失败: " + err.message, true);
		}
	}

	// Computations for filters and statistics
	$: filteredPlans = plans.filter((p) => {
		const matchSearch = !search.trim() || 
			[p.plan_code, p.forecast_code, p.execution_code || '', p.equipment_code || '', p.tooling_code || '', p.status, p.material_code || '', p.material_name || '', p.year_month || '', p.year_week || '']
				.join(" ")
				.toLowerCase()
				.includes(search.trim().toLowerCase());
		
		return matchSearch;
	});

	$: filteredDeliveryReqs = deliveryRequirements.filter((dr) => {
		const matchSearch = !searchDelivery.trim() || 
			[dr.delivery_code, dr.forecast_code, dr.material_code || '', dr.material_name || '', dr.remark || '']
				.join(" ")
				.toLowerCase()
				.includes(searchDelivery.trim().toLowerCase());
		
		const matchStatus = statusFilterDelivery === "all" || dr.status === statusFilterDelivery;
		return matchSearch && matchStatus;
	});

	$: totalQtyPlanned = plans.reduce((sum, p) => sum + p.plan_qty, 0);
	$: totalDurationPlanned = plans.reduce((sum, p) => sum + p.estimated_duration_minutes, 0);
	$: activePlansCount = plans.filter((p) => p.status !== "已完成").length;
	$: completedPlansCount = plans.filter((p) => p.status === "已完成").length;

	function formatDuration(minutes: number) {
		if (!minutes) return "0分钟";
		const hrs = Math.floor(minutes / 60);
		const mins = Math.round(minutes % 60);
		if (hrs > 0) {
			return `${hrs}小时${mins > 0 ? mins + "分钟" : ""}`;
		}
		return `${mins}分钟`;
	}

	function getISOWeekString(dateStr: string): string {
		if (!dateStr) return "";
		const date = new Date(dateStr);
		if (Number.isNaN(date.getTime())) return "";
		const target = new Date(date.valueOf());
		const dayNr = (date.getDay() + 6) % 7;
		target.setDate(target.getDate() - dayNr + 3);
		const firstThursday = target.valueOf();
		target.setMonth(0, 1);
		if (target.getDay() !== 4) {
			target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7));
		}
		const weekNum = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
		const year = new Date(firstThursday).getFullYear();
		return `${year}-W${String(weekNum).padStart(2, "0")}`;
	}

	function getPlanExecutionProgress(plan: Plan) {
		if (plan.plan_level === 'day') {
			return {
				completed: plan.reported_qty || 0,
				total: plan.plan_qty,
				percent: plan.plan_qty > 0 ? Math.min(100, Math.round(((plan.reported_qty || 0) / plan.plan_qty) * 100)) : 0
			};
		}
		
		if (plan.plan_level === 'week') {
			// Find all day plans belonging to this week plan
			const childDayPlans = plans.filter(p => p.plan_level === 'day' && p.parent_plan_code === plan.plan_code);
			const completed = childDayPlans.reduce((sum, p) => sum + (p.reported_qty || 0), 0);
			return {
				completed,
				total: plan.plan_qty,
				percent: plan.plan_qty > 0 ? Math.min(100, Math.round((completed / plan.plan_qty) * 100)) : 0
			};
		}
		
		if (plan.plan_level === 'month') {
			// Find all week plans belonging to this month plan, then all day plans belonging to those week plans
			const childWeekPlans = plans.filter(p => p.plan_level === 'week' && p.parent_plan_code === plan.plan_code);
			const weekCodes = childWeekPlans.map(w => w.plan_code);
			const childDayPlans = plans.filter(p => p.plan_level === 'day' && (p.parent_plan_code === plan.plan_code || (p.parent_plan_code && weekCodes.includes(p.parent_plan_code))));
			const completed = childDayPlans.reduce((sum, p) => sum + (p.reported_qty || 0), 0);
			return {
				completed,
				total: plan.plan_qty,
				percent: plan.plan_qty > 0 ? Math.min(100, Math.round((completed / plan.plan_qty) * 100)) : 0
			};
		}
		
		return { completed: 0, total: plan.plan_qty, percent: 0 };
	}

	function getDeliveryCoverageStatus(deliveryCode: string) {
		const step = coverageData.steps?.find(s => s.delivery_code === deliveryCode);
		return step ? step.status : "未分析";
	}

	function getDeliveryShortagesStr(deliveryCode: string) {
		const step = coverageData.steps?.find(s => s.delivery_code === deliveryCode);
		if (step && step.status === "材料不足缺料" && step.shortages) {
			return step.shortages.map((s: any) => `${s.material_name} 缺 ${s.short.toFixed(1)}`).join(", ");
		}
		return "";
	}
</script>

<svelte:head>
	<title>生产计划与 APS | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Toast Message -->
	{#if message}
		<div class="toast toast-top toast-center z-50">
			<div class="alert shadow-lg {isError ? 'alert-error' : 'alert-success'}">
				<Icon icon={isError ? 'mdi:alert-circle-outline' : 'mdi:check-circle-outline'} class="text-xl" />
				<span>{message}</span>
			</div>
		</div>
	{/if}

	<!-- Header Section -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				
				<h1 class="mt-2 text-3xl font-black tracking-normal">APS 生产排产</h1>
				<p class="text-base-content/65 mt-1 text-sm">
					从 Forecast 下推交付需求生成一张生产排产单，周负荷和日负荷只是同一批排产单的不同视图。
				</p>
			</div>

			<!-- Tab buttons -->
			<div class="tabs tabs-boxed self-start lg:self-auto">
				<button
					class="tab {activeTab === 'simulator' ? 'tab-active' : ''}"
					on:click={() => (activeTab = "simulator")}
				>
					<Icon icon="mdi:calculator" class="mr-1.5 text-lg" />
					生产排产录入
				</button>
				<button
					class="tab {activeTab === 'gantt' ? 'tab-active' : ''}"
					on:click={() => (activeTab = "gantt")}
				>
					<Icon icon="mdi:chart-gantt" class="mr-1.5 text-lg" />
					周/日负荷视图
				</button>
				<button
					class="tab {activeTab === 'deliveries' ? 'tab-active' : ''}"
					on:click={() => (activeTab = "deliveries")}
				>
					<Icon icon="mdi:truck-delivery-outline" class="mr-1.5 text-lg" />
					交付需求池 ({deliveryRequirements.length})
				</button>
				<button
					class="tab {activeTab === 'ledger' ? 'tab-active' : ''}"
					on:click={() => (activeTab = "ledger")}
				>
					<Icon icon="mdi:format-list-bulleted" class="mr-1.5 text-lg" />
					排产单台账 ({filteredPlans.length})
				</button>
			</div>
		</div>
	</section>

	<!-- Main Workspace -->
	<main class="mx-auto max-w-[1600px] px-6 py-6 space-y-6">
		
		<!-- Top statistics summary -->
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:calendar-multiselect" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">累计排产数量</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalQtyPlanned}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:clock-fast" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">预计总工时</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{formatDuration(totalDurationPlanned)}</div>
				</div>
			</div>
			<div class="stats border-warning/20 bg-warning/5 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:timer-sand" class="text-2xl" />
					</div>
					<div class="stat-title text-warning/80 text-xs font-bold">执行中/待完成</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{activePlansCount} 个计划</div>
				</div>
			</div>
			<div class="stats border-success/20 bg-success/5 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:check-all" class="text-2xl" />
					</div>
					<div class="stat-title text-success/80 text-xs font-bold">已完工报工</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{completedPlansCount} 个计划</div>
				</div>
			</div>
		</section>

		{#if activeTab === "simulator"}
			<!-- ========================================== -->
			<!-- TAB 1: APS SCHEDULER & SIMULATOR           -->
			<!-- ========================================== -->
			


			<!-- Simulator Workspace Grid -->
			<div class="grid grid-cols-1 xl:grid-cols-[1.2fr_0.8fr] gap-6">
				
				<!-- Left Column: Form -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-6">
						<h2 class="card-title text-lg font-black flex items-center gap-2 pb-2 border-b border-base-100">
							<Icon icon="mdi:calendar-clock" class="text-primary text-xl" />
							APS 生产排产单录入
						</h2>

						<form on:submit|preventDefault={() => savePlan(false)} class="space-y-4 mt-4">
							
							<div class="alert bg-primary/5 border border-primary/20 text-primary text-xs p-3 shadow-sm rounded-lg">
								<Icon icon="mdi:calendar-sync" class="text-lg shrink-0" />
								<span>Forecast 下推承接月度数量；这里直接录入一张可跨周汇总、按日负荷展示的 APS 生产排产单。</span>
							</div>
							<!-- Demand Source Selection -->
								<div class="form-control w-full">
									<!-- svelte-ignore a11y-label-has-associated-control -->
									<label class="label"><span class="label-text font-bold">1. 选择待排产交付需求 *</span></label>
									<select class="select select-bordered w-full font-bold" bind:value={selectedDeliveryCode}>
										<option value="" disabled selected>-- 请选择具体特定交付需求（待排产/排产中） --</option>
										{#each deliveryRequirements as dr}
											{#if dr.status !== '已交付'}
												{@const coverageStatus = getDeliveryCoverageStatus(dr.delivery_code)}
												{@const shortages = getDeliveryShortagesStr(dr.delivery_code)}
												<option value={dr.delivery_code} disabled={coverageStatus === '材料不足缺料' || coverageStatus === '成品现货满足'}>
													[{dr.delivery_date}] {dr.delivery_code} - {dr.material_name} (交付量:{dr.delivery_qty}件)
													{#if coverageStatus === '材料不足缺料'}
														- ❌ 无法排产: 材料不足 (缺: {shortages})
													{:else if coverageStatus === '成品现货满足'}
														- ✅ 无需排产: 成品已备货
													{:else if coverageStatus === '材料齐套可排产'}
														- 🟢 材料齐套 (可排产)
													{:else}
														- ({coverageStatus})
													{/if}
												</option>
											{/if}
										{/each}
									</select>
									{#if selectedDeliveryReq}
										<div class="mt-2 text-xs bg-base-200/50 p-2.5 rounded border border-base-300 flex items-center justify-between">
											<span>成品物料: <strong class="text-primary">{selectedDeliveryReq.material_code} ({selectedDeliveryReq.material_name})</strong></span>
											<span>交付计划号: <strong>{selectedDeliveryReq.delivery_code}</strong></span>
										</div>
									{/if}
								</div>

								<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
									<!-- Equipment Selection -->
									<div class="form-control">
										<!-- svelte-ignore a11y-label-has-associated-control -->
										<label class="label"><span class="label-text font-bold">2. 生产机台设备 *</span></label>
										<select class="select select-bordered w-full" bind:value={selectedEquipmentCode}>
											<option value="" disabled selected>-- 选择运行设备 --</option>
											{#each equipments as eq}
												<option value={eq.equipment_code}>{eq.equipment_name} ({eq.equipment_code})</option>
											{/each}
										</select>
									</div>

									<!-- Tooling Selection -->
									<div class="form-control">
										<!-- svelte-ignore a11y-label-has-associated-control -->
										<label class="label"><span class="label-text font-bold">3. 生产工装与节拍 *</span></label>
										<select class="select select-bordered w-full" bind:value={selectedToolingCode}>
											<option value="" disabled selected>-- 选择生产工装 --</option>
											{#each toolings as tl}
												{@const isRec = recommendedTooling?.tooling_code === tl.tooling_code}
												<option value={tl.tooling_code}>
													{tl.tooling_name} (节拍: {tl.takt_minutes} 分钟/件) {isRec ? '★ 推荐' : ''}
												</option>
											{/each}
										</select>
									</div>
								</div>

								<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
									<!-- Scheduled Date -->
									<div class="form-control">
										<!-- svelte-ignore a11y-label-has-associated-control -->
										<label class="label"><span class="label-text font-bold">4. 计划生产日期 *</span></label>
										<input type="date" class="input input-bordered w-full" bind:value={scheduledDate} />
									</div>

									<!-- Plan Qty -->
									<div class="form-control">
										<!-- svelte-ignore a11y-label-has-associated-control -->
										<label class="label"><span class="label-text font-bold">5. 计划排产数量 *</span></label>
										<input type="number" class="input input-bordered w-full" bind:value={planQty} min="1" />
									</div>
								</div>

								<!-- APS交期与负载核算提示 -->
								{#if selectedDeliveryCode}
									<div class="space-y-3 p-4 bg-base-200/50 rounded-lg border border-base-300">
										<h4 class="font-bold text-xs text-base-content/70 flex items-center gap-1">
											<Icon icon="mdi:security-check" class="text-primary text-sm" />
											APS 交期与负载实时校验
										</h4>
										
										<!-- Lead-time Status Alert -->
										{#if simDeliveryCheck.leadTimeStatus !== 'none'}
											<div class="alert text-xs p-3 shadow-sm rounded-lg {
												simDeliveryCheck.leadTimeStatus === 'error' ? 'alert-error' : 
												simDeliveryCheck.leadTimeStatus === 'warning' ? 'alert-warning' : 
												'alert-success'
											}">
												<Icon icon={
													simDeliveryCheck.leadTimeStatus === 'error' ? 'mdi:alert-octagon' : 
													simDeliveryCheck.leadTimeStatus === 'warning' ? 'mdi:alert-circle' : 
													'mdi:check-circle'
												} class="text-lg shrink-0" />
												<span>{simDeliveryCheck.leadTimeMsg}</span>
											</div>
										{/if}

										<!-- Multi-day load alert/suggestion -->
										{#if simDeliveryCheck.daysRequired > 1}
											<div class="alert alert-warning text-xs p-3 shadow-sm rounded-lg">
												<Icon icon="mdi:calendar-clock" class="text-lg shrink-0" />
												<div class="flex-1">
													<span class="font-semibold block text-amber-800">⚠️ 工时超出单机单日上限 (21小时 / 1260分钟)</span>
													<span class="mt-0.5 block opacity-95">{simDeliveryCheck.suggestion}</span>
												</div>
											</div>
										{:else if simDeliveryCheck.suggestion}
											<div class="alert bg-success/10 border border-success/20 text-success text-xs p-3 shadow-sm rounded-lg">
												<Icon icon="mdi:check-circle-outline" class="text-lg shrink-0 text-success" />
												<span>{simDeliveryCheck.suggestion}</span>
											</div>
										{/if}
									</div>
								{/if}

							<!-- Remark -->
							<div class="form-control">
								<!-- svelte-ignore a11y-label-has-associated-control -->
								<label class="label"><span class="label-text font-bold">6. 排产备注</span></label>
								<input type="text" class="input input-bordered w-full" placeholder="输入排产调整备注说明（如特殊工艺或订单优先级等）" bind:value={remark} />
							</div>

							<!-- Action Buttons -->
							<div class="flex flex-wrap gap-2 pt-4 border-t border-base-100">

									<button class="btn btn-primary flex-1 min-w-[120px]" type="submit" disabled={!selectedDeliveryCode}>
										<Icon icon="mdi:calendar-plus" class="text-lg" />
										生成草案
									</button>
									<button class="btn btn-outline btn-primary flex-1 min-w-[120px]" type="button" on:click={() => savePlan(true)} disabled={!selectedDeliveryCode}>
										<Icon icon="mdi:send-clock-outline" class="text-lg" />
										排产并下发
									</button>
									<button 
										class="btn btn-secondary flex-1 min-w-[120px] text-white font-bold" 
										type="button" 
										on:click={fetchAutoScheduleProposal}
										disabled={!selectedDeliveryCode}
									>
										<Icon icon="mdi:lightning-bolt" class="text-lg" />
										智能排产建议
									</button>
							</div>
						</form>
					</div>
				</section>
				
				<!-- Right Column: APS Simulation Panel -->
				<section class="space-y-6">
					
					<!-- 1. BOM Raw Materials Check -->
					<div class="card border-base-300 bg-base-100 border shadow-sm">
						<div class="card-body p-5">
							<h3 class="font-black text-sm text-base-content/80 flex items-center justify-between border-b border-base-100 pb-2">
								<span class="flex items-center gap-1.5">
									<Icon icon="mdi:layers-triple-outline" class="text-primary text-lg" />
									BOM 原材料齐套核算模拟
								</span>
								{#if isSimulating}
									<span class="loading loading-spinner loading-xs text-primary"></span>
								{/if}
							</h3>
							
							{#if selectedDeliveryCode}
								<!-- Completeness status card -->
								<div class="mt-3 p-3 bg-base-200/50 rounded-lg border border-base-300 flex items-center justify-between gap-3 text-xs">
									<div class="flex flex-col gap-1">
										<div class="font-bold text-base-content/60">物料齐套判定</div>
										<div class="flex items-center gap-1 font-black text-sm">
											<span class="badge {
												simKitStatus === '完全齐套' ? 'badge-success text-success-content' :
												simKitStatus.startsWith('部分齐套') ? 'badge-warning text-warning-content' :
												'badge-error text-error-content'
											} font-bold">{simKitStatus || '核算中...'}</span>
										</div>
									</div>
									<div class="text-right">
										<div class="font-bold text-base-content/60">当前可用最大可产数</div>
										<div class="text-lg font-black text-primary">{simMaxProducibleQty} <span class="text-xs font-normal text-base-content/60">件</span></div>
									</div>
								</div>
								
								<!-- Progress Bar of Completeness Rate -->
								<div class="mt-2 space-y-1">
									<div class="flex justify-between items-center text-[10px] opacity-75 font-bold">
										<span>齐套率:</span>
										<span class="{simCompletenessRate === 100 ? 'text-success' : simCompletenessRate > 0 ? 'text-warning' : 'text-error'}">{simCompletenessRate}%</span>
									</div>
									<progress class="progress {simCompletenessRate === 100 ? 'progress-success' : simCompletenessRate > 0 ? 'progress-warning' : 'progress-error'} w-full" value={simCompletenessRate} max="100"></progress>
								</div>
							{/if}
							
							<div class="overflow-x-auto mt-3 max-h-56">
								<table class="table table-sm table-pin-rows">
									<thead>
										<tr class="text-xs">
											<th>原料编码</th>
											<th>原料名称</th>
											<th>单台用量</th>
											<th class="text-right">计划需用</th>
											<th class="text-right">可用库存</th>
											<th>分配已占</th>
											<th>齐套状态</th>
										</tr>
									</thead>
									<tbody>
										{#each simBOMs as bom}
											<tr class="text-xs">
												<td class="font-mono text-[11px] font-bold text-base-content/70">{bom.material_code}</td>
												<td class="font-bold">{bom.material_name}</td>
												<td>{bom.usage_per_unit} {bom.unit}</td>
												<td class="text-right font-bold">{bom.required.toFixed(1)}</td>
												<td class="text-right text-success font-semibold">{bom.available.toFixed(1)}</td>
												<td class="text-right text-base-content/40">{bom.allocated?.toFixed(1) || '0.0'}</td>
												<td>
													{#if bom.short > 0}
														<span class="badge badge-error badge-sm">缺 {bom.short.toFixed(1)}</span>
													{:else}
														<span class="badge badge-success badge-sm">充足</span>
													{/if}
												</td>
											</tr>
										{/each}
										{#if simBOMs.length === 0}
											<tr>
												<td colspan="7" class="text-center text-xs text-base-content/50 py-6">
													请在左侧选择待排产需求或 Forecast 需求，系统将自动基于成品 BOM 结构运行原料缺料齐套比对。
												</td>
											</tr>
										{/if}
									</tbody>
								</table>
							</div>
						</div>
					</div>

					<!-- 2. Machine Capacity load -->
					<div class="card border-base-300 bg-base-100 border shadow-sm">
						<div class="card-body p-5">
							<h3 class="font-black text-sm text-base-content/80 flex items-center gap-1.5 border-b border-base-100 pb-2">
								<Icon icon="mdi:clock-alert-outline" class="text-primary text-lg" />
								机台当日产能负荷（日限21小时/1260分钟）
							</h3>
							
							{#if selectedEquipmentCode}
								{@const tooling = toolings.find(t => t.tooling_code === selectedToolingCode)}
								{@const currentTakt = tooling ? tooling.takt_minutes : 0}
								{@const newPlanDuration = planQty * currentTakt}
								{@const totalOccupied = simMachineLoad.occupied_minutes + newPlanDuration}
								{@const capacityRate = (totalOccupied / simMachineLoad.daily_limit_minutes) * 100}

								<div class="space-y-3 mt-3">
									<div class="flex justify-between items-center text-xs">
										<span class="font-bold">设备编号: {selectedEquipmentCode}</span>
										<span class="badge {capacityRate > 100 ? 'badge-error' : capacityRate > 80 ? 'badge-warning' : 'badge-success'} font-bold">
											负荷率: {capacityRate.toFixed(1)}%
										</span>
									</div>

									<progress 
										class="progress w-full {capacityRate > 100 ? 'progress-error' : capacityRate > 80 ? 'progress-warning' : 'progress-success'}" 
										value={totalOccupied} 
										max={simMachineLoad.daily_limit_minutes}>
									</progress>

									<div class="grid grid-cols-3 gap-2 text-center text-[10px] text-base-content/70 mt-2">
										<div class="bg-base-200/50 p-1.5 rounded">
											<div>已有占用</div>
											<div class="font-bold text-xs mt-0.5">{formatDuration(simMachineLoad.occupied_minutes)}</div>
										</div>
										<div class="bg-primary/10 p-1.5 rounded border border-primary/20 text-primary">
											<div>本次预估</div>
											<div class="font-bold text-xs mt-0.5">{formatDuration(newPlanDuration)}</div>
										</div>
										<div class="bg-base-200/50 p-1.5 rounded">
											<div>可用负荷</div>
											<div class="font-bold text-xs mt-0.5">{formatDuration(Math.max(0, simMachineLoad.daily_limit_minutes - totalOccupied))}</div>
										</div>
									</div>

									{#if capacityRate > 100}
										<div class="alert alert-error text-[11px] p-2 mt-2 shadow-sm rounded">
											<Icon icon="mdi:alert-circle" class="text-base shrink-0" />
											<span>⚠️ 设备负荷超过每日 21 小时限制，可能会导致生产延期！</span>
										</div>
									{/if}
								</div>
							{:else}
								<p class="text-xs text-base-content/50 py-6 text-center">
									请在左侧选择设备以显示产能负荷度量。
								</p>
							{/if}
						</div>
					</div>

					<!-- 3. WIP and Finished goods -->
					<div class="card border-base-300 bg-base-100 border shadow-sm">
						<div class="card-body p-5">
							<h3 class="font-black text-sm text-base-content/80 flex items-center gap-1.5 border-b border-base-100 pb-2">
								<Icon icon="mdi:package-variant" class="text-primary text-lg" />
								成品与在制品抵扣参考
							</h3>
							
							{#if selectedDeliveryCode}
								<div class="grid grid-cols-2 gap-3 mt-3">
									<div class="border border-base-300 rounded p-3 text-center bg-base-200/30">
										<div class="text-[10px] text-base-content/60 font-semibold">当前在制品库存 (WIP)</div>
										<div class="text-xl font-black mt-1 text-secondary">{simInventory.wip} <span class="text-xs font-normal">件</span></div>
									</div>
									<div class="border border-base-300 rounded p-3 text-center bg-base-200/30">
										<div class="text-[10px] text-base-content/60 font-semibold">当前成品库存 (FG)</div>
										<div class="text-xl font-black mt-1 text-success">{simInventory.fg} <span class="text-xs font-normal">件</span></div>
									</div>
								</div>
								
								{#if simInventory.wip > 0 || simInventory.fg > 0}
									{@const totalAvail = simInventory.wip + simInventory.fg}
									<div class="alert alert-info text-[11px] p-2.5 mt-3 shadow-sm rounded">
										<Icon icon="mdi:information" class="text-base shrink-0" />
										<span>该物料成品和在制品合计有 <strong>{totalAvail}</strong> 件，您可在排产时酌情减少排产数量以消耗已有库存。</span>
									</div>
								{/if}
							{:else}
								<p class="text-xs text-base-content/50 py-6 text-center">
									选择交付需求以查看成品和在制品当前库存量。
								</p>
							{/if}
						</div>
					</div>
				</section>
			</div>

		{:else if activeTab === "gantt"}
			<!-- ========================================== -->
			<!-- TAB 2: APS GANTT CHART                     -->
			<!-- ========================================== -->
			<div class="card border-base-300 bg-base-100 border shadow-sm">
				<div class="card-body p-6">
					
					<!-- Gantt Toolbar controls -->
					<div class="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between pb-4 border-b border-base-100">
						<div class="flex flex-wrap items-center gap-1">
							<button class="btn btn-outline btn-sm" on:click={() => navigateGantt(-7)} title="前一周">
								<Icon icon="mdi:chevron-double-left" />
								前一周
							</button>
							<button class="btn btn-outline btn-sm" on:click={() => navigateGantt(-1)} title="前一天">
								<Icon icon="mdi:chevron-left" />
								前一天
							</button>
							<button class="btn btn-primary btn-sm font-bold" on:click={jumpToToday}>
								今天
							</button>
							<button class="btn btn-outline btn-sm" on:click={() => navigateGantt(1)} title="后一天">
								后一天
								<Icon icon="mdi:chevron-right" />
							</button>
							<button class="btn btn-outline btn-sm" on:click={() => navigateGantt(7)} title="后一周">
								后一周
								<Icon icon="mdi:chevron-double-right" />
							</button>
						</div>

						<div class="flex items-center gap-2">
							<span class="text-xs text-base-content/60 font-semibold">选择视窗起点:</span>
							<input type="date" class="input input-sm input-bordered w-40" bind:value={ganttStartDateStr} />
							<button class="btn btn-ghost btn-sm text-primary" on:click={loadPlansLedger} title="刷新数据">
								<Icon icon="mdi:refresh" class="text-lg" />
							</button>
						</div>
					</div>

					<!-- Gantt Grid Container -->
					<div class="overflow-x-auto mt-6 border border-base-200 rounded-lg">
						<table class="table table-pin-cols table-pin-rows w-full border-collapse">
							<thead>
								<tr class="bg-base-200/50">
									<!-- Sticky top-left corner equipment column header -->
									<th class="w-64 min-w-[240px] text-xs font-bold bg-base-300/60 sticky left-0 z-20 border-r border-base-300">
										机台设备名称 / 周负载率
									</th>
									{#each ganttDates as dStr}
										{@const header = formatGanttHeader(dStr)}
										<th class="text-center p-3 border-r border-base-200 min-w-[180px] {header.isToday ? 'bg-primary/10 text-primary' : ''}">
											<div class="flex flex-col items-center">
												<span class="text-xs font-semibold opacity-70">{header.weekday}</span>
												<span class="text-sm font-extrabold mt-0.5">{header.label}</span>
												{#if header.isToday}
													<span class="badge badge-primary badge-xs mt-1 scale-90 font-bold">今天</span>
												{/if}
											</div>
										</th>
									{/each}
								</tr>
							</thead>
							<tbody>
								{#each equipments as eq}
									{@const weeklyLoad = getMachineWeeklyLoad(eq.equipment_code)}
									<tr class="hover:bg-base-200/20">
										<!-- Sticky left equipment header -->
										<td class="w-64 min-w-[240px] font-semibold bg-base-100 border-r border-base-300 sticky left-0 z-10 shadow-sm">
											<div class="flex flex-col gap-1 p-1">
												<div class="flex items-center gap-1.5">
													<span class="inline-block w-2.5 h-2.5 rounded-full bg-success"></span>
													<span class="text-xs font-bold text-base-content" title={eq.equipment_name}>{eq.equipment_name}</span>
												</div>
												<div class="text-[10px] text-base-content/50 font-mono">{eq.equipment_code}</div>
												
												<!-- Weekly Load Rate Bar -->
												<div class="mt-2 space-y-1">
													<div class="flex justify-between items-center text-[9px] opacity-75">
														<span>本周预估负荷:</span>
														<span class="font-bold {weeklyLoad > 100 ? 'text-error' : weeklyLoad > 80 ? 'text-warning' : 'text-success'}">
															{weeklyLoad.toFixed(1)}%
														</span>
													</div>
													<progress 
														class="progress progress-xs {weeklyLoad > 100 ? 'progress-error' : weeklyLoad > 80 ? 'progress-warning' : 'progress-success'}" 
														value={weeklyLoad} 
														max="100">
													</progress>
												</div>
											</div>
										</td>

										<!-- Date grid cells -->
										{#each ganttDates as dStr}
											{@const cellPlans = getPlansForCell(eq.equipment_code, dStr)}
											{@const cellLoad = getCellLoad(eq.equipment_code, dStr)}
											{@const cellLimit = 1260}
											{@const loadRate = (cellLoad / cellLimit) * 100}
											<td class="p-3 border-r border-base-200 align-top min-w-[180px] bg-base-100/30">
												
												<!-- Cell Load Summary header -->
												{#if cellLoad > 0}
													<div class="flex items-center justify-between mb-2 pb-1 border-b border-base-200/50 text-[10px]">
														<span class="font-semibold flex items-center gap-0.5 {cellLoad > cellLimit ? 'text-error font-bold' : 'text-base-content/60'}">
															{#if cellLoad > cellLimit}
																<Icon icon="mdi:alert" class="text-error" /> 超负荷
															{:else}
																<Icon icon="mdi:clock-outline" /> 负荷
															{/if}
															{formatDuration(cellLoad)}
														</span>
														<span class="font-bold {cellLoad > cellLimit ? 'text-error' : 'text-base-content/70'}">
															{loadRate.toFixed(0)}%
														</span>
													</div>
													<progress 
														class="progress progress-xs mb-3 {cellLoad > cellLimit ? 'progress-error' : cellLoad > 900 ? 'progress-warning' : 'progress-success'}" 
														value={cellLoad} 
														max={cellLimit}>
													</progress>
												{/if}

												<!-- Plan cards stack -->
												<div class="space-y-2">
													{#each cellPlans as p}
														<!-- svelte-ignore a11y-click-events-have-key-events -->
														<!-- svelte-ignore a11y-no-static-element-interactions -->
														<div 
															class="p-2 border border-base-300 rounded-lg shadow-sm cursor-pointer hover:shadow-md transition-all scale-95 hover:scale-100 flex flex-col gap-1 {
																p.status === '已完成' ? 'border-l-4 border-l-success bg-success/5 text-success-content' :
																p.status === '已下发' ? 'border-l-4 border-l-primary bg-primary/5 text-primary-content' :
																p.status === '生产中' ? 'border-l-4 border-l-info bg-info/5 text-info-content' :
																'border-l-4 border-l-amber-500 bg-amber-500/5 text-amber-800 dark:text-amber-200'
															}"
															on:click={() => openPlanModal(p)}
															title="点击查看并操作"
														>
															<div class="flex items-center justify-between text-[9px] font-mono opacity-75">
																<span class="font-bold">{p.plan_code}</span>
																<span class="badge badge-xs {
																	p.status === '已完成' ? 'badge-success' :
																	p.status === '已下发' ? 'badge-primary' :
																	p.status === '生产中' ? 'badge-info text-white' :
																	'badge-warning'
																} scale-90">{p.status}</span>
															</div>
															<div class="font-bold text-xs truncate max-w-[150px]" title={p.material_name}>{p.material_name}</div>
															<div class="flex items-center justify-between text-[10px] mt-1">
																<span class="font-black">{p.plan_qty} <span class="text-[8px] font-normal opacity-70">件</span></span>
																<span class="opacity-75">{formatDuration(p.estimated_duration_minutes)}</span>
															</div>
														</div>
													{/each}
												</div>

												{#if cellPlans.length === 0}
													<div class="text-[10px] text-base-content/30 text-center py-6">
														- 空闲 -
													</div>
												{/if}
											</td>
										{/each}
									</tr>
								{/each}
								{#if equipments.length === 0}
									<tr>
										<td colspan="8" class="text-center text-xs text-base-content/50 py-12">
											暂无已启用的机台设备。
										</td>
									</tr>
								{/if}
							</tbody>
						</table>
					</div>

				</div>
			</div>

		{:else if activeTab === "deliveries"}
			<!-- ========================================== -->
			<!-- TAB 3: DELIVERY REQUIREMENTS MANAGEMENT    -->
			<!-- ========================================== -->
			
			<div class="grid grid-cols-1 xl:grid-cols-[0.8fr_1.2fr] gap-6">
				
				<!-- Left Column: Entry Form -->
				<section class="card border-base-300 bg-base-100 border shadow-sm self-start">
					<div class="card-body p-6">
						<h2 class="card-title text-lg font-black flex items-center gap-2 pb-3 border-b border-base-100 mb-4">
							<Icon icon="mdi:truck-delivery" class="text-primary text-xl" />
							录入交付计划
						</h2>

						<DeliveryPlanForm
							{demands}
							bind:selectedForecastCode={selectedForecastCodeForPlan}
							on:success={async (e) => {
								showToast(e.detail.message, false);
								await loadAllMetadata();
							}}
						/>
					</div>
				</section>

				<!-- Right Column: Delivery Requirements List -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-6">
						<div class="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between pb-4 border-b border-base-100">
							<div class="join w-full max-w-md">
								<label class="input input-bordered join-item flex flex-1 items-center gap-2">
									<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
									<input
										class="grow text-sm"
										type="search"
										placeholder="搜索交付号、成品编码、成品名称等"
										bind:value={searchDelivery}
									/>
								</label>
							</div>

							<div class="flex flex-wrap items-center gap-2">
								<select class="select select-sm select-bordered" bind:value={statusFilterDelivery}>
									<option value="all">所有状态</option>
									<option value="待排产">待排产</option>
									<option value="排产中">排产中</option>
									<option value="已交付">已交付</option>
								</select>
								<button class="btn btn-ghost btn-sm text-primary" on:click={loadDeliveryRequirements} title="刷新">
									<Icon icon="mdi:refresh" class="text-lg" />
								</button>
							</div>
						</div>

						<!-- Table list of delivery requirements -->
						<div class="overflow-x-auto mt-4 max-h-[600px] overflow-y-auto">
							<table class="table table-md table-zebra">
								<thead>
									<tr class="text-xs bg-base-200/50">
										<th>交付需求号</th>
										<th>交付日期</th>
										<th>成品物料</th>
										<th class="text-right">交付数量</th>
										<th>状态</th>
										<th>备注说明</th>
										<th class="text-center">操作</th>
									</tr>
								</thead>
								<tbody>
									{#each filteredDeliveryReqs as dr}
										<tr class="hover text-xs">
											<td class="font-mono font-bold text-secondary">{dr.delivery_code}</td>
											<td>
												<span class="font-bold flex items-center gap-1">
													<Icon icon="mdi:calendar-clock" class="text-base-content/50" />
													{dr.delivery_date}
												</span>
											</td>
											<td>
												<div class="flex flex-col">
													<span class="font-bold">{dr.material_name || '未知成品'}</span>
													<span class="text-[10px] text-base-content/50 font-mono mt-0.5">{dr.material_code}</span>
												</div>
											</td>
											<td class="text-right font-black text-sm">{dr.delivery_qty} <span class="text-[10px] font-normal text-base-content/60">件</span></td>
											<td>
												{#if dr.status === "待排产"}
													<span class="badge badge-neutral badge-sm font-bold">待排产</span>
												{:else if dr.status === "排产中"}
													<span class="badge badge-primary badge-sm font-bold">排产中</span>
												{:else if dr.status === "已交付"}
													<span class="badge badge-success badge-sm font-bold">已交付</span>
												{/if}
											</td>
											<td class="text-base-content/75 max-w-[150px] truncate" title={dr.remark || ''}>{dr.remark || '-'}</td>
											<td class="text-center">
												{#if dr.status === '待排产'}
													<button class="btn btn-xs btn-outline btn-error font-bold" on:click={() => deleteDeliveryReq(dr.delivery_code)}>
														删除
													</button>
												{:else}
													<span class="text-xs text-base-content/40 font-semibold">-</span>
												{/if}
											</td>
										</tr>
									{/each}
									{#if filteredDeliveryReqs.length === 0}
										<tr>
											<td colspan="7" class="text-center text-xs text-base-content/50 py-12">
												暂无符合条件的交付需求记录。
											</td>
										</tr>
									{/if}
								</tbody>
							</table>
						</div>
					</div>
				</section>
			</div>

		{:else if activeTab === "ledger"}
			<!-- ========================================== -->
			<!-- TAB 4: PLANS LEDGER                        -->
			<!-- ========================================== -->
			
			<div class="card border-base-300 bg-base-100 border shadow-sm">
				<div class="card-body p-6">
					
					<!-- Search and filters -->
					<div class="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between pb-4 border-b border-base-100">
						<div class="join w-full max-w-xl">
							<label class="input input-bordered join-item flex flex-1 items-center gap-2">
								<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
								<input
									class="grow text-sm"
									type="search"
									placeholder="查找计划号、需求号、成品编码、运行机台、节拍、状态等"
									bind:value={search}
								/>
							</label>
							{#if search}
								<button class="btn btn-outline join-item" type="button" on:click={() => (search = "")} title="清除">
									<Icon icon="mdi:close" class="text-lg" />
								</button>
							{/if}
						</div>

						<div class="flex flex-wrap items-center gap-2">
							<span class="text-xs text-base-content/60">当前 {filteredPlans.length} 张 APS 排产单</span>
							<button class="btn btn-ghost btn-sm text-primary" on:click={loadPlansLedger} title="刷新">
								<Icon icon="mdi:refresh" class="text-lg" />
							</button>
						</div>
					</div>

					<!-- Table ledger -->
					<div class="overflow-x-auto mt-4">
						<table class="table table-md table-zebra">
							<thead>
								<tr class="text-xs bg-base-200/50">
									<th>排产单号</th>
									<th>排产日期</th>
									<th>成品物料</th>
									<th>运行机台</th>
									<th>使用工装</th>
									<th class="text-right">计划数量</th>
									<th>预计用时</th>
									<th>状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody>
								{#each filteredPlans as p}
									{@const progress = getPlanExecutionProgress(p)}
									<tr class="hover text-xs">
										<td>
											<div class="flex flex-col">
												<span class="font-mono font-bold text-primary">{p.plan_code}</span>
												<span class="badge badge-accent badge-xs font-bold mt-0.5 scale-90 origin-left">APS排产</span>
											</div>
										</td>
										<td>
											{#if p.plan_level === 'month'}
												<span class="font-bold text-success flex items-center gap-1">
													<Icon icon="mdi:calendar-month" />
													{p.year_month}
												</span>
											{:else if p.plan_level === 'week'}
												<span class="font-bold text-secondary flex items-center gap-1">
													<Icon icon="mdi:calendar-week" />
													{p.year_week}
												</span>
											{:else}
												<span class="font-bold flex items-center gap-1">
													<Icon icon="mdi:calendar" class="text-base-content/50" />
													{p.scheduled_date}
												</span>
											{/if}
										</td>
										<td>
											<div class="flex flex-col">
												<span class="font-bold">{p.material_name}</span>
												<span class="text-[10px] text-base-content/50 font-mono mt-0.5">{p.material_code}</span>
											</div>
										</td>
										<td>
											{#if p.plan_level === 'day'}
												<span class="font-semibold">{p.equipment_name || p.equipment_code}</span>
											{:else}
												<span class="text-base-content/40 font-mono">-</span>
											{/if}
										</td>
										<td>
											{#if p.plan_level === 'day'}
												<div class="flex flex-col">
													<span>{p.tooling_name || p.tooling_code}</span>
													<span class="text-[10px] text-base-content/40 mt-0.5">{p.tooling_code}</span>
												</div>
											{:else}
												<span class="text-base-content/40 font-mono">-</span>
											{/if}
										</td>
										<td class="text-right">
											<div class="flex flex-col items-end">
												<span class="font-black text-sm">{p.plan_qty} <span class="text-[10px] font-normal text-base-content/60">件</span></span>
												{#if progress.completed > 0}
													<div class="text-[10px] text-success font-semibold mt-0.5" title="累计完成数">已报合格: {progress.completed}</div>
													<progress class="progress progress-success w-16 h-1 mt-0.5" value={progress.percent} max="100" title="完工进度: {progress.percent}%"></progress>
												{/if}
											</div>
										</td>
										<td class="font-semibold text-primary">
											{#if p.plan_level === 'day'}
												{formatDuration(p.estimated_duration_minutes)}
											{:else}
												<span class="text-base-content/40 font-mono">-</span>
											{/if}
										</td>
										<td>
											<div class="flex flex-col gap-0.5">
												{#if p.status === "排产中"}
													<span class="badge badge-neutral badge-sm font-bold scale-95">排产中</span>
												{:else if p.status === "已下发"}
													<span class="badge badge-primary badge-sm font-bold scale-95">已下发</span>
												{:else if p.status === "生产中"}
													<span class="badge badge-info badge-sm text-white font-bold scale-95">生产中</span>
												{:else if p.status === "已完成"}
													<span class="badge badge-success badge-sm font-bold scale-95">已完成</span>
												{/if}
											</div>
										</td>
										<td class="text-center">
											<div class="flex items-center justify-center gap-1">
												{#if p.plan_level === 'day'}
													{#if p.status === "排产中"}
														<button class="btn btn-xs btn-primary font-bold" on:click={() => dispatchPlan(p.plan_code)}>
															下发
														</button>
														<button class="btn btn-xs btn-outline btn-error font-bold" on:click={() => deletePlan(p.plan_code)}>
															删除
														</button>
													{:else}
														{#if p.status === "已下发" || p.status === "生产中"}
															<button class="btn btn-xs btn-success text-success-content font-bold" on:click={() => completePlan(p.plan_code)}>
																完工
															</button>
														{/if}
														<button class="btn btn-xs btn-outline btn-error font-bold" on:click={() => deletePlan(p.plan_code)}>
															删除
														</button>
													{/if}
												{:else}
													<button class="btn btn-xs btn-outline btn-error font-bold" on:click={() => deletePlan(p.plan_code)}>
														删除
													</button>
												{/if}
											</div>
										</td>
									</tr>
								{/each}
								{#if filteredPlans.length === 0}
									<tr>
										<td colspan="9" class="text-center text-xs text-base-content/50 py-12">
											没有找到符合条件的排产计划明细。
										</td>
									</tr>
								{/if}
							</tbody>
						</table>
					</div>

				</div>
			</div>
		{/if}

	</main>

	<!-- Gantt Modal details -->
	{#if showPlanModal && modalPlan}
		<div class="modal modal-open z-50">
			<div class="modal-box max-w-lg">
				<h3 class="font-black text-lg flex items-center justify-between border-b pb-3">
					<span class="flex items-center gap-1.5">
						<Icon icon="mdi:calendar-text-outline" class="text-primary text-xl" />
						排产计划详情 - {modalPlan.plan_code}
					</span>
					<span class="badge {
						modalPlan.status === '已完成' ? 'badge-success text-success-content' :
						modalPlan.status === '已下发' ? 'badge-primary text-primary-content' :
						modalPlan.status === '生产中' ? 'badge-info text-white font-bold' :
						'badge-warning'
					} font-bold">{modalPlan.status}</span>
				</h3>

				<div class="py-4 space-y-3.5 text-sm">
					<div class="grid grid-cols-2 gap-4">
						<div class="bg-base-200/50 p-2.5 rounded">
							<div class="text-[10px] text-base-content/50 font-bold">关联需求/交付单</div>
							<div class="font-mono text-xs font-bold mt-0.5">{modalPlan.execution_code || modalPlan.forecast_code}</div>
						</div>
						<div class="bg-base-200/50 p-2.5 rounded">
							<div class="text-[10px] text-base-content/50 font-bold">单据类型</div>
							<div class="text-xs font-bold mt-0.5 flex items-center gap-1 uppercase">
								<span class="badge badge-accent badge-sm font-bold">APS排产单</span>
							</div>
						</div>
					</div>

					<div class="grid grid-cols-2 gap-3">
						<div class="bg-base-200/50 p-2.5 rounded">
							<div class="text-[10px] text-base-content/50 font-bold">排产日期</div>
							<div class="text-xs font-bold mt-0.5 flex items-center gap-1">
								<Icon icon="mdi:calendar" class="text-base-content/60" />
								{modalPlan.scheduled_date}
							</div>
						</div>
						<div class="bg-base-200/50 p-2.5 rounded">
							<div class="text-[10px] text-base-content/50 font-bold">周视图归属</div>
							<div class="text-xs font-bold mt-0.5">{modalPlan.scheduled_date ? getISOWeekString(modalPlan.scheduled_date) : "-"}</div>
						</div>
					</div>

					<div class="bg-base-200/50 p-3 rounded">
						<div class="text-[10px] text-base-content/50 font-bold">成品物料</div>
						<div class="font-bold text-sm mt-0.5">{modalPlan.material_name || '未知成品'}</div>
						<div class="text-xs text-base-content/50 font-mono mt-0.5">{modalPlan.material_code || '未知编码'}</div>
					</div>

					<div class="grid grid-cols-3 gap-3">
						<div class="border border-base-300 p-2.5 rounded text-center">
							<div class="text-[10px] text-base-content/50 font-semibold">计划数量</div>
							<div class="text-base font-black mt-0.5">{modalPlan.plan_qty} <span class="text-xs font-normal">件</span></div>
						</div>
						<div class="border border-base-300 p-2.5 rounded text-center">
							<div class="text-[10px] text-base-content/50 font-semibold">预计用时</div>
							<div class="text-base font-black mt-0.5 text-primary">
								{formatDuration(modalPlan.estimated_duration_minutes)}
							</div>
						</div>
						<div class="border border-base-300 p-2.5 rounded text-center">
							<div class="text-[10px] text-base-content/50 font-semibold">运行机台</div>
							<div class="text-xs font-bold mt-1.5 truncate" title={modalPlan.equipment_name || modalPlan.equipment_code}>
								{modalPlan.equipment_name || modalPlan.equipment_code || '-'}
							</div>
						</div>
					</div>

						<div class="grid grid-cols-2 gap-3">
							<div class="bg-base-200/20 border border-base-300/40 p-2.5 rounded">
								<div class="text-[10px] text-base-content/50 font-bold">工装模具</div>
								<div class="text-xs font-bold mt-0.5 truncate" title={modalPlan.tooling_name || modalPlan.tooling_code}>
									{modalPlan.tooling_name || modalPlan.tooling_code || '-'}
								</div>
							</div>
							<div class="bg-base-200/20 border border-base-300/40 p-2.5 rounded">
								<div class="text-[10px] text-base-content/50 font-bold">模具节拍</div>
								<div class="text-xs font-mono font-bold mt-0.5">
									{modalPlan.estimated_duration_minutes && modalPlan.plan_qty ? 
										(modalPlan.estimated_duration_minutes / modalPlan.plan_qty).toFixed(1) : '-'} 分钟/件
								</div>
							</div>
						</div>

						<!-- Deviation / Rescheduling Section -->
						<div class="border-t pt-3.5 space-y-3">
							<h4 class="font-bold text-xs text-base-content/75 flex items-center gap-1">
								<Icon icon="mdi:alert-decagram-outline" class="text-warning text-sm" />
								排产调整与异常跟踪
							</h4>
							<div class="grid grid-cols-2 gap-3">
								<label class="form-control">
									<span class="label-text text-[10px] font-bold text-base-content/60">调整排产日期</span>
									<input type="date" class="input input-xs input-bordered w-full mt-1 font-bold" bind:value={modalPlan.scheduled_date} />
								</label>
								<label class="form-control">
									<span class="label-text text-[10px] font-bold text-base-content/60">异常原因登记</span>
									<select class="select select-xs select-bordered w-full mt-1 font-bold" bind:value={modalPlan.deviation_reason}>
										<option value={null}>-- 无异常 --</option>
										<option value="设备停机检修">设备停机检修</option>
										<option value="原材料配套缺料">原材料配套缺料</option>
										<option value="工装模具寿命到期">工装模具寿命到期</option>
										<option value="车间人员不足">车间人员不足</option>
										<option value="工艺质量缺陷纠正">工艺质量缺陷纠正</option>
										<option value="其他临时调整">其他临时调整</option>
									</select>
								</label>
							</div>
							<label class="form-control w-full">
								<span class="label-text text-[10px] font-bold text-base-content/60">纠偏纠错对策措施</span>
								<input type="text" class="input input-xs input-bordered w-full mt-1" placeholder="输入纠正预防措施，跟踪偏差闭环" bind:value={modalPlan.adjustment_action} />
							</label>
							<div class="flex items-center gap-2 mt-1 bg-warning/5 border border-warning/10 p-2 rounded-md">
								<input type="checkbox" class="checkbox checkbox-xs checkbox-primary" id="modalCloseDev" bind:checked={modalCloseDeviation} />
								<label for="modalCloseDev" class="text-xs text-base-content/75 font-semibold cursor-pointer">关闭此计划的异常偏差（偏差闭环）</label>
							</div>
						</div>

					{#if modalPlan.remark}
						<div class="bg-base-200/50 p-2.5 rounded">
							<div class="text-[10px] text-base-content/50 font-bold">排产备注</div>
							<div class="text-xs text-base-content/85 mt-0.5">{modalPlan.remark}</div>
						</div>
					{/if}
				</div>

				<div class="modal-action border-t pt-3 flex flex-wrap gap-2 justify-end">
					<button class="btn btn-neutral btn-sm" on:click={closePlanModal}>关闭</button>
					
					{#if modalPlan.plan_level === 'day'}
						<button class="btn btn-primary btn-sm font-bold" on:click={updatePlanFromModal}>
							<Icon icon="mdi:content-save" /> 保存调整
						</button>
					{/if}

					{#if modalPlan.status === "排产中"}
						{#if modalPlan.plan_level === 'day'}
							<button 
								class="btn btn-primary btn-sm btn-outline font-bold" 
								on:click={async () => {
									if (modalPlan) {
										await dispatchPlan(modalPlan.plan_code);
										closePlanModal();
									}
								}}
							>
								下发车间
							</button>
						{/if}
						<button 
							class="btn btn-error btn-sm btn-outline font-bold" 
							on:click={async () => {
								if (modalPlan) {
									await deletePlan(modalPlan.plan_code);
									closePlanModal();
								}
							}}
						>
							删除计划
						</button>
					{:else if modalPlan.status === "已下发" || modalPlan.status === "生产中"}
						{#if modalPlan.plan_level === 'day'}
							<button 
								class="btn btn-success text-success-content btn-sm font-bold" 
								on:click={async () => {
									if (modalPlan) {
										await completePlan(modalPlan.plan_code);
										closePlanModal();
									}
								}}
							>
								完工报工
							</button>
						{/if}
						<button 
							class="btn btn-error btn-sm btn-outline font-bold" 
							on:click={async () => {
								if (modalPlan) {
									await deletePlan(modalPlan.plan_code);
									closePlanModal();
								}
							}}
						>
							删除计划
						</button>
					{:else if modalPlan.status === "已完成"}
						<span class="text-success text-xs font-bold flex items-center gap-1 py-1.5 px-3 bg-success/10 border border-success/20 rounded-md">
							<Icon icon="mdi:check-circle" /> 已入库并自动抵扣 BOM 原料库存
						</span>
					{/if}
				</div>
			</div>
			<!-- svelte-ignore a11y-click-events-have-key-events -->
			<!-- svelte-ignore a11y-no-static-element-interactions -->
			<div class="modal-backdrop bg-black/40" on:click={closePlanModal}></div>
		</div>
	{/if}

	<!-- Auto Schedule Proposals Modal -->
	{#if autoScheduleModalOpen}
		<div class="modal modal-open z-50">
			<div class="modal-box max-w-2xl">
				<h3 class="font-black text-lg flex items-center gap-1.5 border-b pb-3 text-primary">
					<Icon icon="mdi:lightning-bolt" class="text-xl" />
					智能自动排产建议 (多设备负载分摊)
				</h3>
				
				<div class="py-4 space-y-4">
					{#if autoScheduleWarning}
						<div class="alert alert-warning text-xs shadow-sm rounded-lg">
							<Icon icon="mdi:alert-circle" class="text-lg shrink-0 text-warning" />
							<span>{autoScheduleWarning}</span>
						</div>
					{/if}

					<div class="text-xs space-y-1.5 bg-base-200/50 p-3 rounded-lg border border-base-300">
						<div>成品物料: <strong class="text-secondary">{selectedDeliveryReq?.material_code} ({selectedDeliveryReq?.material_name})</strong></div>
						<div>计划总量: <strong>{planQty} 件</strong> | 推荐工装: <strong>{autoScheduleToolingCode} ({toolings.find(t => t.tooling_code === autoScheduleToolingCode)?.tooling_name || '工装'}, 节拍 {autoScheduleTakt}分钟)</strong></div>
						<div class="mt-2 text-base-content/60 font-semibold">推荐分摊方案如下：</div>
					</div>

					<div class="overflow-x-auto border border-base-200 rounded-lg max-h-60">
						<table class="table table-sm table-zebra w-full text-xs">
							<thead>
								<tr class="bg-base-200">
									<th>生产日期</th>
									<th>排产机台</th>
									<th class="text-right">产量分配</th>
									<th>预计时长</th>
									<th>排产备注</th>
								</tr>
							</thead>
							<tbody>
								{#each autoScheduleProposals as prop}
									<tr>
										<td class="font-bold">{prop.scheduled_date}</td>
										<td>{prop.equipment_name} (<span class="font-mono">{prop.equipment_code}</span>)</td>
										<td class="text-right font-black text-success">{prop.plan_qty} 件</td>
										<td class="font-semibold text-primary">{formatDuration(prop.estimated_duration_minutes)}</td>
										<td>
											<input type="text" class="input input-xs input-bordered w-full" bind:value={prop.remark} />
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				<div class="modal-action border-t pt-3 flex gap-2 justify-end">
					<button class="btn btn-neutral btn-sm" on:click={() => autoScheduleModalOpen = false}>取消</button>
					<button class="btn btn-primary btn-sm font-bold" on:click={executeAutoScheduleBatch}>
						<Icon icon="mdi:calendar-check" />
						确认一键下发排产
					</button>
				</div>
			</div>
			<!-- svelte-ignore a11y-click-events-have-key-events -->
			<!-- svelte-ignore a11y-no-static-element-interactions -->
			<div class="modal-backdrop bg-black/40" on:click={() => autoScheduleModalOpen = false}></div>
		</div>
	{/if}
</div>
