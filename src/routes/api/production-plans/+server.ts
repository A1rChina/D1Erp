import {
	devDeliveryRequirements,
	devDemands,
	devEquipments,
	devFinishedGoods,
	devInventoryLedger,
	devInventoryTransactions,
	devMaterialBom,
	devMaterials,
	devMesReporting,
	devProductionPlans,
	devToolings,
} from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Helper: generate unique plan code ==========
function genPlanCode(prefix: string, devList: any[], field: string, datePart?: string): string {
	const today = datePart || new Date().toISOString().slice(0, 10).replace(/-/g, "");
	const pattern = `${prefix}-${today}-`;
	const existing = devList
		.map((r) => r[field] as string)
		.filter((c) => c && c.startsWith(pattern))
		.map((c) => parseInt(c.slice(pattern.length), 10))
		.filter((n) => !isNaN(n));
	const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
	return `${pattern}${String(next).padStart(3, "0")}`;
}

const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");

// Get all BOM items in memory to speed up checks (Mock Mode)
function getMockBoms(productMaterialCode: string) {
	let bom = devMaterialBom.filter((b) => b.product_material_code === productMaterialCode);
	if (bom.length === 0) {
		bom = [
			{
				material_code: "RM-AL-001",
				material_name: "铝合金型材",
				usage_per_unit: 2.5,
				unit: "米",
			},
			{
				material_code: "RM-CAB-001",
				material_name: "金属柜体板",
				usage_per_unit: 1.0,
				unit: "件",
			},
			{
				material_code: "RM-COP-001",
				material_name: "排导铜带",
				usage_per_unit: 3.2,
				unit: "米",
			},
		];
	}
	return bom;
}

type CoverageBomItem = {
	material_code: string;
	material_name: string;
	usage_per_unit: number;
	unit?: string;
	is_shared?: number;
};

type CoverageShortage = {
	material_code: string;
	material_name: string;
	required: number;
	on_hand: number;
	short: number;
	unit?: string;
};

function consumeRawStock(
	rawStockMap: Record<string, number>,
	materialCodes: string[],
	qty: number,
) {
	let remaining = qty;
	for (const code of materialCodes) {
		if (remaining <= 0) break;
		const current = rawStockMap[code] || 0;
		const consumed = Math.min(Math.max(0, current), remaining);
		rawStockMap[code] = current - consumed;
		remaining -= consumed;
	}

	if (remaining > 0 && materialCodes[0]) {
		rawStockMap[materialCodes[0]] = (rawStockMap[materialCodes[0]] || 0) - remaining;
	}
}

function calculateCoverageShortages(
	bomItems: CoverageBomItem[],
	rawStockMap: Record<string, number>,
	netQty: number,
) {
	const shortages: CoverageShortage[] = [];
	const sharedGroups = new Map<string, CoverageBomItem[]>();
	const singleItems: CoverageBomItem[] = [];

	for (const bom of bomItems) {
		const shared = Number(bom.is_shared || 0) === 1;
		if (shared) {
			const groupKey = bom.material_name || bom.material_code;
			const list = sharedGroups.get(groupKey) || [];
			list.push(bom);
			sharedGroups.set(groupKey, list);
		} else {
			singleItems.push(bom);
		}
	}

	for (const bom of singleItems) {
		const reqQty = Number(bom.usage_per_unit || 0) * netQty;
		const rawStock = rawStockMap[bom.material_code] || 0;
		if (rawStock < reqQty) {
			shortages.push({
				material_code: bom.material_code,
				material_name: bom.material_name,
				required: reqQty,
				on_hand: rawStock,
				short: reqQty - rawStock,
				unit: bom.unit,
			});
		}
		rawStockMap[bom.material_code] = rawStock - reqQty;
	}

	for (const [groupName, items] of sharedGroups) {
		const materialCodes = items.map((item) => item.material_code);
		const reqQty = Math.max(...items.map((item) => Number(item.usage_per_unit || 0) * netQty));
		const rawStock = materialCodes.reduce((sum, code) => sum + (rawStockMap[code] || 0), 0);

		if (rawStock < reqQty) {
			const displayCode = materialCodes.join(" / ");
			shortages.push({
				material_code: displayCode,
				material_name: groupName,
				required: reqQty,
				on_hand: rawStock,
				short: reqQty - rawStock,
				unit: items[0]?.unit,
			});
		}

		consumeRawStock(rawStockMap, materialCodes, reqQty);
	}

	return shortages;
}

// ========== GET: List, Simulate, Auto-Schedule, or Coverage Analysis ==========
export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db?.default;
	const action = url.searchParams.get("action");
	const planLevel = url.searchParams.get("plan_level"); // month | week | day | all

	// ----------------------------------------------------
	// Case 1: Real-time APS Simulation (simulate)
	// ----------------------------------------------------
	if (action === "simulate") {
		const materialCode = url.searchParams.get("material_code") || "";
		const quantity = parseInt(url.searchParams.get("quantity") || "0");
		const scheduledDate = url.searchParams.get("scheduled_date") || "";
		const equipmentCode = url.searchParams.get("equipment_code") || "";
		const toolingCode = url.searchParams.get("tooling_code") || "";
		const deliveryCode = url.searchParams.get("delivery_code") || "";

		if (!db) {
			// 1. Calculate Allocated Stock from other uncompleted plans
			const allocatedMap: Record<string, number> = {};
			devProductionPlans
				.filter((p) => p.status !== "已完成" && p.plan_level === "day")
				.forEach((p) => {
					const demand = devDemands.find((d) => d.code === p.forecast_code);
					if (demand) {
						const bom = getMockBoms(demand.materialCode);
						bom.forEach((b) => {
							allocatedMap[b.material_code] =
								(allocatedMap[b.material_code] || 0) +
								b.usage_per_unit * p.plan_qty;
						});
					}
				});

			// 2. Raw Materials Check
			const mockBOMs = getMockBoms(materialCode);
			let kitComplete = true;
			let minProducible = Infinity;

			const rawMaterials = mockBOMs.map((bom) => {
				const ledger = devInventoryLedger.find(
					(il) => il.material_code === bom.material_code && il.material_type === "raw",
				);
				const onHand = ledger ? ledger.qty_on_hand : 0;
				const allocated = allocatedMap[bom.material_code] || 0;
				const available = Math.max(0, onHand - allocated);
				const required = bom.usage_per_unit * quantity;
				const shortage = Math.max(0, required - available);

				if (shortage > 0) kitComplete = false;

				const maxFromThis =
					bom.usage_per_unit > 0 ? Math.floor(available / bom.usage_per_unit) : Infinity;
				if (maxFromThis < minProducible) {
					minProducible = maxFromThis;
				}

				return {
					material_code: bom.material_code,
					material_name: bom.material_name,
					usage_per_unit: bom.usage_per_unit,
					required,
					on_hand: onHand,
					allocated,
					available,
					unit: bom.unit,
					short: shortage,
				};
			});

			if (minProducible === Infinity) minProducible = 0;
			const maxProducibleQty = Math.max(0, minProducible);
			const completenessRate =
				quantity > 0 ? Math.min(100, Math.round((maxProducibleQty / quantity) * 100)) : 100;
			const kitStatus =
				completenessRate === 100
					? "完全齐套"
					: completenessRate > 0
						? `部分齐套 (最大可产 ${maxProducibleQty} 件)`
						: "严重缺料";

			// WIP and Finished Goods inventory
			const wipLedger = devInventoryLedger.find(
				(il) => il.material_code === materialCode && il.material_type === "wip",
			);
			const fgLedger = devInventoryLedger.find(
				(il) => il.material_code === materialCode && il.material_type === "fg",
			);
			const inventory = {
				wip: wipLedger ? wipLedger.qty_on_hand : 0,
				fg: fgLedger ? fgLedger.qty_on_hand : 0,
			};

			// Machine load check
			const dailyLimitMinutes = 21 * 60;
			const sameDayPlans = devProductionPlans.filter(
				(p) =>
					p.scheduled_date === scheduledDate &&
					p.equipment_code === equipmentCode &&
					p.status !== "已完成" &&
					p.plan_level === "day",
			);
			const occupiedMinutes = sameDayPlans.reduce(
				(sum, p) => sum + (p.estimated_duration_minutes || 0),
				0,
			);

			// Delivery Lead Time & Multi-day checks
			const deliveryCheck = {
				leadTimeStatus: "none",
				leadTimeMsg: "",
				daysRequired: 1,
				suggestion: "",
			};

			if (deliveryCode) {
				const delReq = devDeliveryRequirements.find(
					(r: any) => r.delivery_code === deliveryCode,
				);
				if (delReq) {
					const pDate = new Date(scheduledDate);
					const dDate = new Date(delReq.delivery_date);
					const diffTime = dDate.getTime() - pDate.getTime();
					const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

					if (diffDays < 0) {
						deliveryCheck.leadTimeStatus = "error";
						deliveryCheck.leadTimeMsg = `排产日期 (${scheduledDate}) 晚于交付交期 (${delReq.delivery_date})，会导致交期延误！`;
					} else if (diffDays === 0) {
						deliveryCheck.leadTimeStatus = "warning";
						deliveryCheck.leadTimeMsg = "当天生产并交付，无缓冲时间。";
					} else {
						deliveryCheck.leadTimeStatus = "success";
						deliveryCheck.leadTimeMsg = `生产比交期提前了 ${diffDays} 天交付。`;
					}
				}
			}

			const tooling = devToolings.find((t) => t.tooling_code === toolingCode);
			const takt = tooling ? tooling.takt_minutes : 5;
			const totalMins = quantity * takt;
			if (totalMins > dailyLimitMinutes) {
				const days = Math.ceil(totalMins / dailyLimitMinutes);
				deliveryCheck.daysRequired = days;
				deliveryCheck.suggestion = `该排产需求总工时为 ${totalMins.toFixed(0)} 分钟，超出一机单日 21 小时负荷。单台设备至少需要分摊在 ${days} 个工作日中生产，建议提前至少 ${days} 天开始排产。`;
			} else {
				deliveryCheck.daysRequired = 1;
				deliveryCheck.suggestion = `预计生产时间为 ${totalMins.toFixed(0)} 分钟，可在单日内单台设备完成生产。`;
			}

			return json({
				success: true,
				data: {
					rawMaterials,
					inventory,
					machineLoad: {
						occupied_minutes: occupiedMinutes,
						daily_limit_minutes: dailyLimitMinutes,
					},
					deliveryCheck,
					kitStatus,
					completenessRate,
					maxProducibleQty,
				},
			});
		}

		// Cloudflare D1 Mode
		try {
			// Query all uncompleted day plans to calculate allocated stock
			const uncompletedRes = await db
				.prepare(
					`
				SELECT pp.plan_qty, fd.material_code
				FROM production_plan pp
				JOIN forecast_demand fd ON pp.forecast_code = fd.demand_code
				WHERE pp.status != '已完成' AND pp.plan_level = 'day'
			`,
				)
				.all<any>();

			const allBomsRes = await db
				.prepare(
					`
				SELECT b.product_material_code, b.usage_per_unit, rm.material_code
				FROM material_product_bom b
				JOIN raw_material rm ON b.material_id = rm.id
			`,
				)
				.all<any>();
			const allBoms = allBomsRes.results || [];

			const allocatedMap: Record<string, number> = {};
			(uncompletedRes.results || []).forEach((p: any) => {
				const boms = allBoms.filter((b) => b.product_material_code === p.material_code);
				boms.forEach((b) => {
					allocatedMap[b.material_code] =
						(allocatedMap[b.material_code] || 0) + b.usage_per_unit * p.plan_qty;
				});
			});

			// Query BOM dynamically for this material
			const bomRes = await db
				.prepare(
					`
				SELECT b.usage_per_unit, rm.material_code, rm.material_name, rm.unit
				FROM material_product_bom b
				JOIN raw_material rm ON b.material_id = rm.id
				WHERE b.product_material_code = ?
			`,
				)
				.bind(materialCode)
				.all<any>();
			let bomItems = bomRes.results || [];
			if (bomItems.length === 0) {
				bomItems = [
					{
						material_code: "RM-AL-001",
						material_name: "铝合金型材",
						usage_per_unit: 2.5,
						unit: "米",
					},
					{
						material_code: "RM-CAB-001",
						material_name: "金属柜体板",
						usage_per_unit: 1.0,
						unit: "件",
					},
					{
						material_code: "RM-COP-001",
						material_name: "排导铜带",
						usage_per_unit: 3.2,
						unit: "米",
					},
				];
			}

			let kitComplete = true;
			let minProducible = Infinity;
			const rawMaterials = [];

			for (const bom of bomItems) {
				const stockRes = await db
					.prepare(
						`
					SELECT SUM(qty_on_hand) as qty_on_hand
					FROM inventory_ledger
					WHERE material_code = ? AND material_type = 'raw'
				`,
					)
					.bind(bom.material_code)
					.first<{ qty_on_hand: number }>();
				const onHand = stockRes?.qty_on_hand || 0;
				const allocated = allocatedMap[bom.material_code] || 0;
				const available = Math.max(0, onHand - allocated);
				const required = bom.usage_per_unit * quantity;
				const shortage = Math.max(0, required - available);

				if (shortage > 0) kitComplete = false;

				const maxFromThis =
					bom.usage_per_unit > 0 ? Math.floor(available / bom.usage_per_unit) : Infinity;
				if (maxFromThis < minProducible) {
					minProducible = maxFromThis;
				}

				rawMaterials.push({
					material_code: bom.material_code,
					material_name: bom.material_name,
					usage_per_unit: bom.usage_per_unit,
					required,
					on_hand: onHand,
					allocated,
					available,
					unit: bom.unit,
					short: shortage,
				});
			}

			if (minProducible === Infinity) minProducible = 0;
			const maxProducibleQty = Math.max(0, minProducible);
			const completenessRate =
				quantity > 0 ? Math.min(100, Math.round((maxProducibleQty / quantity) * 100)) : 100;
			const kitStatus =
				completenessRate === 100
					? "完全齐套"
					: completenessRate > 0
						? `部分齐套 (最大可产 ${maxProducibleQty} 件)`
						: "严重缺料";

			// WIP and Finished Goods inventory
			const wipRes = await db
				.prepare(
					"SELECT SUM(qty_on_hand) as qty FROM inventory_ledger WHERE material_code = ? AND material_type = 'wip'",
				)
				.bind(materialCode)
				.first<{ qty: number }>();
			const fgRes = await db
				.prepare(
					"SELECT SUM(qty_on_hand) as qty FROM inventory_ledger WHERE material_code = ? AND material_type = 'fg'",
				)
				.bind(materialCode)
				.first<{ qty: number }>();
			const inventory = {
				wip: wipRes?.qty || 0,
				fg: fgRes?.qty || 0,
			};

			// Machine load check
			const dailyLimitMinutes = 21 * 60;
			const loadRes = await db
				.prepare(
					`
				SELECT SUM(estimated_duration_minutes) as occupied
				FROM production_plan
				WHERE scheduled_date = ? AND equipment_code = ? AND status != '已完成' AND plan_level = 'day'
			`,
				)
				.bind(scheduledDate, equipmentCode)
				.first<{ occupied: number }>();
			const occupiedMinutes = loadRes?.occupied || 0;

			// Delivery Lead Time
			const deliveryCheck = {
				leadTimeStatus: "none",
				leadTimeMsg: "",
				daysRequired: 1,
				suggestion: "",
			};

			if (deliveryCode) {
				const delReq = await db
					.prepare(
						"SELECT delivery_date, delivery_qty FROM delivery_requirement WHERE delivery_code = ?",
					)
					.bind(deliveryCode)
					.first<any>();
				if (delReq) {
					const pDate = new Date(scheduledDate);
					const dDate = new Date(delReq.delivery_date);
					const diffTime = dDate.getTime() - pDate.getTime();
					const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

					if (diffDays < 0) {
						deliveryCheck.leadTimeStatus = "error";
						deliveryCheck.leadTimeMsg = `排产日期 (${scheduledDate}) 晚于交付交期 (${delReq.delivery_date})，会导致交期延误！`;
					} else if (diffDays === 0) {
						deliveryCheck.leadTimeStatus = "warning";
						deliveryCheck.leadTimeMsg = "当天生产并交付，无缓冲时间。";
					} else {
						deliveryCheck.leadTimeStatus = "success";
						deliveryCheck.leadTimeMsg = `生产比交期提前了 ${diffDays} 天交付。`;
					}
				}
			}

			const tooling = await db
				.prepare("SELECT takt_minutes FROM tooling WHERE tooling_code = ?")
				.bind(toolingCode)
				.first<{ takt_minutes: number }>();
			const takt = tooling?.takt_minutes || 5;
			const totalMins = quantity * takt;
			if (totalMins > dailyLimitMinutes) {
				const days = Math.ceil(totalMins / dailyLimitMinutes);
				deliveryCheck.daysRequired = days;
				deliveryCheck.suggestion = `该排产需求总工时为 ${totalMins.toFixed(0)} 分钟，超出一机单日 21 小时负荷。单台设备至少需要分摊在 ${days} 个工作日中生产，建议提前至少 ${days} 天开始排产。`;
			} else {
				deliveryCheck.daysRequired = 1;
				deliveryCheck.suggestion = `预计生产时间为 ${totalMins.toFixed(0)} 分钟，可在单日内单台设备完成生产。`;
			}

			return json({
				success: true,
				data: {
					rawMaterials,
					inventory,
					machineLoad: {
						occupied_minutes: occupiedMinutes,
						daily_limit_minutes: dailyLimitMinutes,
					},
					deliveryCheck,
					kitStatus,
					completenessRate,
					maxProducibleQty,
				},
			});
		} catch (err: any) {
			return json({ success: false, error: err.message }, { status: 500 });
		}
	}

	// ----------------------------------------------------
	// Case 2: Smart Auto-Scheduling (auto-schedule)
	// ----------------------------------------------------
	if (action === "auto-schedule") {
		const materialCode = url.searchParams.get("material_code") || "";
		const quantity = parseInt(url.searchParams.get("quantity") || "0");
		const deliveryDate = url.searchParams.get("delivery_date") || "";
		const deliveryCode = url.searchParams.get("delivery_code") || "";

		if (!materialCode || !quantity || !deliveryDate) {
			return json({ success: false, error: "缺少必要排产计算参数" }, { status: 400 });
		}

		const dailyLimitMinutes = 21 * 60; // 1260 mins

		// Fetch tooling details to find takt minutes
		let takt = 5.0;
		let toolingCode = "";
		let toolingName = "";

		if (!db) {
			const compToolings = devToolings.filter(
				(t) => t.products && t.products.some((p: any) => p.material_code === materialCode),
			);
			const tooling = compToolings[0] || devToolings[0];
			if (tooling) {
				takt = tooling.takt_minutes;
				toolingCode = tooling.tooling_code;
				toolingName = tooling.tooling_name;
			}
		} else {
			try {
				const toolRelation = await db
					.prepare(
						`
					SELECT t.tooling_code, t.tooling_name, t.takt_minutes 
					FROM tooling t
					JOIN tooling_product_relation tpr ON t.id = tpr.tooling_id
					JOIN project_product pp ON tpr.product_id = pp.id
					WHERE pp.material_code = ? AND t.status = 1
					LIMIT 1
				`,
					)
					.bind(materialCode)
					.first<any>();
				if (toolRelation) {
					takt = toolRelation.takt_minutes;
					toolingCode = toolRelation.tooling_code;
					toolingName = toolRelation.tooling_name;
				} else {
					// Fallback to first active tooling
					const firstActive = await db
						.prepare(
							"SELECT tooling_code, tooling_name, takt_minutes FROM tooling WHERE status = 1 LIMIT 1",
						)
						.first<any>();
					if (firstActive) {
						takt = firstActive.takt_minutes;
						toolingCode = firstActive.tooling_code;
						toolingName = firstActive.tooling_name;
					}
				}
			} catch (err) {
				console.error("Auto-schedule tooling lookup error", err);
			}
		}

		// List of active equipments
		let activeEquips: any[] = [];
		if (!db) {
			activeEquips = devEquipments.filter((e) => e.status === 1);
		} else {
			try {
				const eqRes = await db
					.prepare("SELECT * FROM equipment WHERE status = 1")
					.all<any>();
				activeEquips = eqRes.results || [];
			} catch (err) {
				console.error("Auto-schedule equipment lookup error", err);
			}
		}

		if (activeEquips.length === 0) {
			return json({ success: false, error: "系统中没有可用的运行设备机台" }, { status: 400 });
		}

		// Calculate total duration in minutes
		const totalMinutesRequired = quantity * takt;

		// We will suggest a backward schedule starting from deliveryDate
		// If capacity is not enough, it will spill to previous days
		let remainingQtyToSchedule = quantity;
		const proposals: any[] = [];

		let currentDay = new Date(deliveryDate);
		const today = new Date();
		today.setHours(0, 0, 0, 0);

		let loopCount = 0;
		let warningMsg = "";

		// Load existing day plans load map for local lookup during calculation
		const dailyLoadMap: Record<string, Record<string, number>> = {}; // YYYY-MM-DD -> { eq_code -> occupied_mins }

		if (!db) {
			devProductionPlans
				.filter((p) => p.plan_level === "day" && p.status !== "已完成")
				.forEach((p) => {
					if (!dailyLoadMap[p.scheduled_date]) dailyLoadMap[p.scheduled_date] = {};
					dailyLoadMap[p.scheduled_date][p.equipment_code] =
						(dailyLoadMap[p.scheduled_date][p.equipment_code] || 0) +
						(p.estimated_duration_minutes || 0);
				});
		} else {
			try {
				const existingLoads = await db
					.prepare(
						`
					SELECT scheduled_date, equipment_code, SUM(estimated_duration_minutes) as occupied
					FROM production_plan
					WHERE plan_level = 'day' AND status != '已完成'
					GROUP BY scheduled_date, equipment_code
				`,
					)
					.all<any>();
				(existingLoads.results || []).forEach((row: any) => {
					if (!dailyLoadMap[row.scheduled_date]) dailyLoadMap[row.scheduled_date] = {};
					dailyLoadMap[row.scheduled_date][row.equipment_code] = row.occupied;
				});
			} catch (err) {
				console.error("Auto-schedule existing load query error", err);
			}
		}

		// Loop backwards up to 30 days
		while (remainingQtyToSchedule > 0 && loopCount < 30) {
			loopCount++;
			const dateStr = currentDay.toISOString().slice(0, 10);
			const isPastDate = currentDay.getTime() < today.getTime();

			if (isPastDate) {
				// If we exceed today, we must push the dates forward or accept scheduling in the past (which represents a backlog)
				// Here, we flag a warning that JIT scheduling is impossible, and spillover has to start from today going forward
				warningMsg = `⚠️ 产能饱和或订单量过大，准时交付（JIT）无法满足！建议提前至少 ${Math.ceil(totalMinutesRequired / dailyLimitMinutes)} 天排产，或调整交付交期。部分排产已被自动推移到今日 (${today.toISOString().slice(0, 10)}) 开始顺序排产。`;

				// Re-schedule remaining quantity starting from today going FORWARD
				let forwardDay = new Date(today);
				let fLoop = 0;
				while (remainingQtyToSchedule > 0 && fLoop < 30) {
					fLoop++;
					const fDateStr = forwardDay.toISOString().slice(0, 10);

					// Find equipment with lowest load on this day
					let bestEq = activeEquips[0];
					let minLoad = Infinity;

					activeEquips.forEach((eq) => {
						const occupied =
							(dailyLoadMap[fDateStr] && dailyLoadMap[fDateStr][eq.equipment_code]) ||
							0;
						if (occupied < minLoad) {
							minLoad = occupied;
							bestEq = eq;
						}
					});

					const availMins = Math.max(0, dailyLimitMinutes - minLoad);
					if (availMins > 10) {
						// at least 10 mins available
						const maxQtyThisSlot = Math.floor(availMins / takt);
						const allocatedQty = Math.min(remainingQtyToSchedule, maxQtyThisSlot);

						if (allocatedQty > 0) {
							const duration = allocatedQty * takt;
							proposals.push({
								equipment_code: bestEq.equipment_code,
								equipment_name: bestEq.equipment_name,
								scheduled_date: fDateStr,
								plan_qty: allocatedQty,
								estimated_duration_minutes: duration,
								tooling_code: toolingCode,
								tooling_name: toolingName,
								remark: `智能排产分流（前推）`,
							});

							// Update local load cache
							if (!dailyLoadMap[fDateStr]) dailyLoadMap[fDateStr] = {};
							dailyLoadMap[fDateStr][bestEq.equipment_code] = minLoad + duration;
							remainingQtyToSchedule -= allocatedQty;
						}
					}
					// Move to next day forward
					forwardDay.setDate(forwardDay.getDate() + 1);
				}
				break;
			}

			// Schedule on currentDay backwards
			// Find equipment with lowest load on this day
			let bestEq = activeEquips[0];
			let minLoad = Infinity;

			activeEquips.forEach((eq) => {
				const occupied =
					(dailyLoadMap[dateStr] && dailyLoadMap[dateStr][eq.equipment_code]) || 0;
				if (occupied < minLoad) {
					minLoad = occupied;
					bestEq = eq;
				}
			});

			const availMins = Math.max(0, dailyLimitMinutes - minLoad);
			if (availMins > 10) {
				const maxQtyThisSlot = Math.floor(availMins / takt);
				const allocatedQty = Math.min(remainingQtyToSchedule, maxQtyThisSlot);

				if (allocatedQty > 0) {
					const duration = allocatedQty * takt;
					proposals.push({
						equipment_code: bestEq.equipment_code,
						equipment_name: bestEq.equipment_name,
						scheduled_date: dateStr,
						plan_qty: allocatedQty,
						estimated_duration_minutes: duration,
						tooling_code: toolingCode,
						tooling_name: toolingName,
						remark: `智能排产分流（倒排）`,
					});

					// Update local load cache
					if (!dailyLoadMap[dateStr]) dailyLoadMap[dateStr] = {};
					dailyLoadMap[dateStr][bestEq.equipment_code] = minLoad + duration;
					remainingQtyToSchedule -= allocatedQty;
				}
			}

			// Move currentDay backwards
			currentDay.setDate(currentDay.getDate() - 1);
		}

		if (remainingQtyToSchedule > 0) {
			return json(
				{
					success: false,
					error: "产能完全耗尽，无法为此订单规划排产计划！请增加机台设备或暂停其他生产线。",
				},
				{ status: 400 },
			);
		}

		// Sort proposals chronologically
		proposals.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));

		return json({
			success: true,
			data: {
				proposals,
				totalQuantity: quantity,
				totalDurationMinutes: totalMinutesRequired,
				toolingCode,
				toolingName,
				takt,
				warning: warningMsg || null,
			},
		});
	}

	// ----------------------------------------------------
	// Case 3: Material & FG Delivery Coverage Analysis (coverage-analysis)
	// ----------------------------------------------------
	if (action === "coverage-analysis") {
		if (!db) {
			const activeDeliveries = devDeliveryRequirements.map((dr) => {
				const demand = devDemands.find((d) => d.code === dr.forecast_code);
				return {
					delivery_code: dr.delivery_code,
					forecast_code: dr.forecast_code,
					delivery_date: dr.delivery_date,
					delivery_qty: dr.delivery_qty,
					status: dr.status,
					material_code: demand ? demand.materialCode : "",
					material_name: demand ? demand.materialName : "未知成品",
					project_name: demand ? demand.project : "",
				};
			});

			activeDeliveries.sort(
				(a, b) =>
					a.delivery_date.localeCompare(b.delivery_date) ||
					a.delivery_code.localeCompare(b.delivery_code),
			);

			// Get expected raw material arrivals
			const expectedArrivals = devMaterials
				.filter(
					(m) => ["待催办", "在途", "部分到货"].includes(m.status) && m.estimated_arrival,
				)
				.map((m) => ({
					material_code: m.material_code,
					qty: Math.max(0, m.required_qty - m.inbound_qty),
					arrival_date: m.estimated_arrival,
				}))
				.filter((m) => m.qty > 0);

			expectedArrivals.sort((a, b) => a.arrival_date.localeCompare(b.arrival_date));

			const rawStockMap: Record<string, number> = {};
			devInventoryLedger
				.filter((il) => il.material_type === "raw")
				.forEach((il) => {
					rawStockMap[il.material_code] =
						(rawStockMap[il.material_code] || 0) + il.qty_on_hand;
				});

			const fgStockMap: Record<string, number> = {};
			devInventoryLedger
				.filter((il) => il.material_type === "fg")
				.forEach((il) => {
					fgStockMap[il.material_code] =
						(fgStockMap[il.material_code] || 0) + il.qty_on_hand;
				});

			const steps = [];
			let coveredUntilDate = "无交付计划";
			let isShortageTriggered = false;
			let firstShortageDate = "";
			let firstShortageItem = "";

			let deliveredCount = 0;
			let fgSatisfiedCount = 0;
			let prodSatisfiedCount = 0;
			let shortageCount = 0;

			let appliedArrivalsIndex = 0;

			for (const delivery of activeDeliveries) {
				// Apply expected arrivals that happen on or before this delivery date
				while (appliedArrivalsIndex < expectedArrivals.length) {
					const arrival = expectedArrivals[appliedArrivalsIndex];
					if (arrival.arrival_date <= delivery.delivery_date) {
						rawStockMap[arrival.material_code] =
							(rawStockMap[arrival.material_code] || 0) + arrival.qty;
						appliedArrivalsIndex++;
					} else {
						break;
					}
				}

				if (delivery.status === "已交付") {
					deliveredCount++;
					steps.push({
						delivery_code: delivery.delivery_code,
						forecast_code: delivery.forecast_code,
						delivery_date: delivery.delivery_date,
						delivery_qty: delivery.delivery_qty,
						material_code: delivery.material_code,
						material_name: delivery.material_name,
						project_name: delivery.project_name,
						fg_covered_qty: delivery.delivery_qty,
						production_required_qty: 0,
						status: "已交付",
						is_covered: true,
						shortages: [],
					});
					continue;
				}

				const materialCode = delivery.material_code;
				const qty = delivery.delivery_qty;
				const fgStock = fgStockMap[materialCode] || 0;
				const fgCovered = Math.min(qty, fgStock);
				const netQty = qty - fgCovered;

				// Deduct from Finished Goods
				fgStockMap[materialCode] = fgStock - fgCovered;

				if (netQty === 0) {
					fgSatisfiedCount++;
					steps.push({
						delivery_code: delivery.delivery_code,
						forecast_code: delivery.forecast_code,
						delivery_date: delivery.delivery_date,
						delivery_qty: delivery.delivery_qty,
						material_code: delivery.material_code,
						material_name: delivery.material_name,
						project_name: delivery.project_name,
						fg_covered_qty: fgCovered,
						production_required_qty: 0,
						status: "成品现货满足",
						is_covered: true,
						shortages: [],
					});
					if (!isShortageTriggered) {
						coveredUntilDate = delivery.delivery_date;
					}
				} else {
					const bomItems = getMockBoms(materialCode);
					const shortages = calculateCoverageShortages(bomItems, rawStockMap, netQty);

					const isCovered = shortages.length === 0;
					if (isCovered) {
						prodSatisfiedCount++;
						steps.push({
							delivery_code: delivery.delivery_code,
							forecast_code: delivery.forecast_code,
							delivery_date: delivery.delivery_date,
							delivery_qty: delivery.delivery_qty,
							material_code: delivery.material_code,
							material_name: delivery.material_name,
							project_name: delivery.project_name,
							fg_covered_qty: fgCovered,
							production_required_qty: netQty,
							status: "材料齐套可排产",
							is_covered: true,
							shortages: [],
						});
						if (!isShortageTriggered) {
							coveredUntilDate = delivery.delivery_date;
						}
					} else {
						shortageCount++;
						steps.push({
							delivery_code: delivery.delivery_code,
							forecast_code: delivery.forecast_code,
							delivery_date: delivery.delivery_date,
							delivery_qty: delivery.delivery_qty,
							material_code: delivery.material_code,
							material_name: delivery.material_name,
							project_name: delivery.project_name,
							fg_covered_qty: fgCovered,
							production_required_qty: netQty,
							status: "材料不足缺料",
							is_covered: false,
							shortages,
						});
						if (!isShortageTriggered) {
							isShortageTriggered = true;
							firstShortageDate = delivery.delivery_date;
							firstShortageItem = shortages
								.map((s) => `${s.material_name} 缺 ${s.short.toFixed(1)}`)
								.join(", ");
						}
					}
				}
			}

			if (activeDeliveries.length > 0 && !isShortageTriggered) {
				coveredUntilDate = activeDeliveries[activeDeliveries.length - 1].delivery_date;
			}

			const total = activeDeliveries.length;
			const fgRate =
				total > 0 ? Math.round(((deliveredCount + fgSatisfiedCount) / total) * 100) : 100;
			const overallRate =
				total > 0
					? Math.round(
							((deliveredCount + fgSatisfiedCount + prodSatisfiedCount) / total) *
								100,
						)
					: 100;

			return json({
				success: true,
				data: {
					coveredUntilDate,
					firstShortageDate,
					firstShortageItem,
					total_deliveries: total,
					delivered_count: deliveredCount,
					fg_satisfied_count: fgSatisfiedCount,
					prod_satisfied_count: prodSatisfiedCount,
					shortage_count: shortageCount,
					fg_satisfaction_rate: fgRate,
					overall_satisfaction_rate: overallRate,
					steps,
				},
			});
		}

		try {
			const deliveriesRes = await db
				.prepare(
					`
				SELECT dr.*, 
					   fd.material_name, 
					   fd.material_code,
					   fd.project_name
				FROM delivery_requirement dr
				LEFT JOIN forecast_demand fd ON dr.forecast_code = fd.demand_code
				ORDER BY dr.delivery_date ASC, dr.delivery_code ASC
			`,
				)
				.all<any>();
			const activeDeliveries = deliveriesRes.results || [];

			const arrivalsRes = await db
				.prepare(
					`
				SELECT material_code, 
					   (required_qty - inbound_qty) as qty,
					   estimated_arrival as arrival_date
				FROM execution_order_material
				WHERE status IN ('待催办', '在途', '部分到货') 
				  AND estimated_arrival IS NOT NULL 
				  AND estimated_arrival != ''
			`,
				)
				.all<any>();
			const expectedArrivals = (arrivalsRes.results || [])
				.map((row: any) => ({
					material_code: row.material_code,
					qty: Math.max(0, row.qty),
					arrival_date: row.arrival_date,
				}))
				.filter((m) => m.qty > 0);

			expectedArrivals.sort((a, b) => a.arrival_date.localeCompare(b.arrival_date));

			const fgStockRes = await db
				.prepare(
					"SELECT material_code, SUM(qty_on_hand) as qty FROM inventory_ledger WHERE material_type = 'fg' GROUP BY material_code",
				)
				.all<any>();
			const fgStockMap: Record<string, number> = {};
			(fgStockRes.results || []).forEach((row: any) => {
				fgStockMap[row.material_code] = row.qty;
			});

			const rawStockRes = await db
				.prepare(
					"SELECT material_code, SUM(qty_on_hand) as qty FROM inventory_ledger WHERE material_type = 'raw' GROUP BY material_code",
				)
				.all<any>();
			const rawStockMap: Record<string, number> = {};
			(rawStockRes.results || []).forEach((row: any) => {
				rawStockMap[row.material_code] = row.qty;
			});

			const steps = [];
			let coveredUntilDate = "无交付计划";
			let isShortageTriggered = false;
			let firstShortageDate = "";
			let firstShortageItem = "";

			let deliveredCount = 0;
			let fgSatisfiedCount = 0;
			let prodSatisfiedCount = 0;
			let shortageCount = 0;

			let appliedArrivalsIndex = 0;

			for (const delivery of activeDeliveries) {
				// Apply expected arrivals that happen on or before this delivery date
				while (appliedArrivalsIndex < expectedArrivals.length) {
					const arrival = expectedArrivals[appliedArrivalsIndex];
					if (arrival.arrival_date <= delivery.delivery_date) {
						rawStockMap[arrival.material_code] =
							(rawStockMap[arrival.material_code] || 0) + arrival.qty;
						appliedArrivalsIndex++;
					} else {
						break;
					}
				}

				if (delivery.status === "已交付") {
					deliveredCount++;
					steps.push({
						delivery_code: delivery.delivery_code,
						forecast_code: delivery.forecast_code,
						delivery_date: delivery.delivery_date,
						delivery_qty: delivery.delivery_qty,
						material_code: delivery.material_code,
						material_name: delivery.material_name,
						project_name: delivery.project_name,
						fg_covered_qty: delivery.delivery_qty,
						production_required_qty: 0,
						status: "已交付",
						is_covered: true,
						shortages: [],
					});
					continue;
				}

				const materialCode = delivery.material_code;
				const qty = delivery.delivery_qty;
				const fgStock = fgStockMap[materialCode] || 0;
				const fgCovered = Math.min(qty, fgStock);
				const netQty = qty - fgCovered;

				fgStockMap[materialCode] = fgStock - fgCovered;

				if (netQty === 0) {
					fgSatisfiedCount++;
					steps.push({
						delivery_code: delivery.delivery_code,
						forecast_code: delivery.forecast_code,
						delivery_date: delivery.delivery_date,
						delivery_qty: delivery.delivery_qty,
						material_code: delivery.material_code,
						material_name: delivery.material_name,
						project_name: delivery.project_name,
						fg_covered_qty: fgCovered,
						production_required_qty: 0,
						status: "成品现货满足",
						is_covered: true,
						shortages: [],
					});
					if (!isShortageTriggered) {
						coveredUntilDate = delivery.delivery_date;
					}
				} else {
					const bomRes = await db
						.prepare(
							`
						SELECT b.usage_per_unit, rm.material_code, rm.material_name, rm.unit, rm.is_shared
						FROM material_product_bom b
						JOIN raw_material rm ON b.material_id = rm.id
						WHERE b.product_material_code = ?
					`,
						)
						.bind(materialCode)
						.all<any>();
					let bomItems = bomRes.results || [];
					if (bomItems.length === 0) {
						bomItems = [
							{
								material_code: "RM-AL-001",
								material_name: "铝合金型材",
								usage_per_unit: 2.5,
							},
							{
								material_code: "RM-CAB-001",
								material_name: "金属柜体板",
								usage_per_unit: 1.0,
							},
							{
								material_code: "RM-COP-001",
								material_name: "排导铜带",
								usage_per_unit: 3.2,
							},
						];
					}

					const shortages = calculateCoverageShortages(bomItems, rawStockMap, netQty);

					const isCovered = shortages.length === 0;
					if (isCovered) {
						prodSatisfiedCount++;
						steps.push({
							delivery_code: delivery.delivery_code,
							forecast_code: delivery.forecast_code,
							delivery_date: delivery.delivery_date,
							delivery_qty: delivery.delivery_qty,
							material_code: delivery.material_code,
							material_name: delivery.material_name,
							project_name: delivery.project_name,
							fg_covered_qty: fgCovered,
							production_required_qty: netQty,
							status: "材料齐套可排产",
							is_covered: true,
							shortages: [],
						});
						if (!isShortageTriggered) {
							coveredUntilDate = delivery.delivery_date;
						}
					} else {
						shortageCount++;
						steps.push({
							delivery_code: delivery.delivery_code,
							forecast_code: delivery.forecast_code,
							delivery_date: delivery.delivery_date,
							delivery_qty: delivery.delivery_qty,
							material_code: delivery.material_code,
							material_name: delivery.material_name,
							project_name: delivery.project_name,
							fg_covered_qty: fgCovered,
							production_required_qty: netQty,
							status: "材料不足缺料",
							is_covered: false,
							shortages,
						});
						if (!isShortageTriggered) {
							isShortageTriggered = true;
							firstShortageDate = delivery.delivery_date;
							firstShortageItem = shortages
								.map((s) => `${s.material_name} 缺 ${s.short.toFixed(1)}`)
								.join(", ");
						}
					}
				}
			}

			if (activeDeliveries.length > 0 && !isShortageTriggered) {
				coveredUntilDate = activeDeliveries[activeDeliveries.length - 1].delivery_date;
			}

			const total = activeDeliveries.length;
			const fgRate =
				total > 0 ? Math.round(((deliveredCount + fgSatisfiedCount) / total) * 100) : 100;
			const overallRate =
				total > 0
					? Math.round(
							((deliveredCount + fgSatisfiedCount + prodSatisfiedCount) / total) *
								100,
						)
					: 100;

			return json({
				success: true,
				data: {
					coveredUntilDate,
					firstShortageDate,
					firstShortageItem,
					total_deliveries: total,
					delivered_count: deliveredCount,
					fg_satisfied_count: fgSatisfiedCount,
					prod_satisfied_count: prodSatisfiedCount,
					shortage_count: shortageCount,
					fg_satisfaction_rate: fgRate,
					overall_satisfaction_rate: overallRate,
					steps,
				},
			});
		} catch (err: any) {
			return json({ success: false, error: err.message }, { status: 500 });
		}
	}

	// ----------------------------------------------------
	// Case 4: List all production plans (supports level filter)
	// ----------------------------------------------------
	if (!db) {
		let list = devProductionPlans.map((p) => {
			const eq = devEquipments.find((e) => e.equipment_code === p.equipment_code);
			const tl = devToolings.find((t) => t.tooling_code === p.tooling_code);
			const demand = devDemands.find((d) => d.code === p.forecast_code);

			// Calculate accumulated reported qty and defect qty from devMesReporting
			const planReports = devMesReporting.filter((r: any) => r.plan_code === p.plan_code);
			const reported_qty = planReports.reduce(
				(sum: number, r: any) => sum + parseInt(r.reported_qty || 0),
				0,
			);
			const defect_qty = planReports.reduce(
				(sum: number, r: any) => sum + parseInt(r.defect_qty || 0),
				0,
			);

			return {
				...p,
				equipment_name: eq ? eq.equipment_name : p.equipment_code,
				tooling_name: tl ? tl.tooling_name : p.tooling_code,
				material_name: demand ? demand.materialName : "未知成品",
				material_code: demand ? demand.materialCode : "",
				reported_qty,
				defect_qty,
			};
		});

		if (planLevel && planLevel !== "all") {
			list = list.filter((p) => p.plan_level === planLevel);
		}

		list.sort((a, b) => b.created_at.localeCompare(a.created_at));
		return json({ success: true, data: list });
	}

	try {
		let query = `
			SELECT pp.*, 
				   eq.equipment_name, 
				   t.tooling_name,
				   fd.material_name,
				   fd.material_code,
				   COALESCE((SELECT SUM(reported_qty) FROM mes_reporting WHERE plan_code = pp.plan_code), 0) as reported_qty,
				   COALESCE((SELECT SUM(defect_qty) FROM mes_reporting WHERE plan_code = pp.plan_code), 0) as defect_qty
			FROM production_plan pp
			LEFT JOIN equipment eq ON pp.equipment_code = eq.equipment_code
			LEFT JOIN tooling t ON pp.tooling_code = t.tooling_code
			LEFT JOIN forecast_demand fd ON pp.forecast_code = fd.demand_code
		`;

		let bindings: string[] = [];
		if (planLevel && planLevel !== "all") {
			query += " WHERE pp.plan_level = ? ";
			bindings.push(planLevel);
		}

		query += " ORDER BY pp.created_at DESC ";

		const res = await db
			.prepare(query)
			.bind(...bindings)
			.all<any>();
		return json({ success: true, data: res.results || [] });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};

// ========== POST: CRUD and Dispatch/Complete ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { action } = body;

	if (!db) {
		try {
			if (action === "create_plan") {
				const {
					forecast_code,
					execution_code,
					plan_qty,
					scheduled_date,
					equipment_code,
					tooling_code,
					estimated_duration_minutes,
					remark,
				} = body;

				if (
					!forecast_code ||
					!execution_code ||
					!plan_qty ||
					!scheduled_date ||
					!equipment_code ||
					!tooling_code
				) {
					return json({ success: false, error: "缺少必填参数" }, { status: 400 });
				}

				const plan_code = genPlanCode("PLN", devProductionPlans, "plan_code");

				const newPlan = {
					id: Date.now(),
					plan_code,
					forecast_code,
					execution_code,
					plan_qty: parseInt(plan_qty),
					scheduled_date,
					equipment_code,
					tooling_code,
					estimated_duration_minutes: parseFloat(estimated_duration_minutes || 0),
					remark: remark || null,
					status: "排产中",
					plan_level: "day",
					parent_plan_code: null,
					year_month: null,
					year_week: null,
					deviation_reason: null,
					adjustment_action: null,
					adjusted_date: null,
					closed_at: null,
					created_at: nowStr(),
				};
				devProductionPlans.push(newPlan);

				const delReq = devDeliveryRequirements.find(
					(r: any) => r.delivery_code === execution_code,
				);
				if (delReq) {
					delReq.status = "排产中";
				}

				return json({ success: true, data: newPlan });
			}

			if (action === "create_batch_plans") {
				const { proposals, forecast_code, execution_code } = body;
				if (!proposals || !Array.isArray(proposals) || proposals.length === 0) {
					return json({ success: false, error: "无效的排产草案" }, { status: 400 });
				}

				const createdList = [];
				for (const prop of proposals) {
					const plan_code = genPlanCode("PLN", devProductionPlans, "plan_code");
					const newPlan = {
						id: Date.now() + Math.floor(Math.random() * 1000),
						plan_code,
						forecast_code,
						execution_code: execution_code || "",
						plan_qty: prop.plan_qty,
						scheduled_date: prop.scheduled_date,
						equipment_code: prop.equipment_code,
						tooling_code: prop.tooling_code,
						estimated_duration_minutes: prop.estimated_duration_minutes,
						remark: prop.remark || "智能自动排产下发",
						status: "排产中",
						plan_level: "day",
						parent_plan_code: null,
						year_month: null,
						year_week: null,
						deviation_reason: null,
						adjustment_action: null,
						adjusted_date: null,
						closed_at: null,
						created_at: nowStr(),
					};
					devProductionPlans.push(newPlan);
					createdList.push(newPlan);
				}

				// Update delivery requirement status
				if (execution_code) {
					const delReq = devDeliveryRequirements.find(
						(r: any) => r.delivery_code === execution_code,
					);
					if (delReq) {
						delReq.status = "排产中";
					}
				}

				return json({ success: true, count: createdList.length, data: createdList });
			}

			if (action === "register_deviation") {
				const {
					plan_code,
					deviation_reason,
					adjustment_action,
					adjusted_date,
					close_deviation,
				} = body;
				const plan = devProductionPlans.find((p) => p.plan_code === plan_code);
				if (!plan) return json({ success: false, error: "计划不存在" }, { status: 404 });

				plan.deviation_reason = deviation_reason || null;
				plan.adjustment_action = adjustment_action || null;

				if (adjusted_date) {
					plan.adjusted_date = adjusted_date;
					plan.scheduled_date = adjusted_date; // reschedule
				}

				if (close_deviation) {
					plan.closed_at = nowStr();
				} else {
					plan.closed_at = null; // reopen if updated
				}

				return json({ success: true, data: plan });
			}

			if (action === "dispatch_plan") {
				const { plan_code } = body;
				const plan = devProductionPlans.find((p) => p.plan_code === plan_code);
				if (!plan) return json({ success: false, error: "计划不存在" }, { status: 404 });
				plan.status = "已下发";
				return json({ success: true });
			}

			if (action === "complete_plan") {
				const { plan_code, operator } = body;
				const plan = devProductionPlans.find((p) => p.plan_code === plan_code);
				if (!plan) return json({ success: false, error: "计划不存在" }, { status: 404 });
				if (plan.status === "已完成") {
					return json({ success: false, error: "该计划已是完成状态" }, { status: 400 });
				}

				// Calculate already reported and remaining quantity
				const planReports = devMesReporting.filter((r: any) => r.plan_code === plan_code);
				const totalReportedGood = planReports.reduce(
					(sum: number, r: any) => sum + parseInt(r.reported_qty || 0),
					0,
				);
				const remainingQty = Math.max(0, plan.plan_qty - totalReportedGood);

				// 1. Mark Plan as Completed
				plan.status = "已完成";
				plan.closed_at = nowStr();

				// Update delivery requirement status
				const delReq = devDeliveryRequirements.find(
					(r: any) => r.delivery_code === plan.execution_code,
				);
				if (delReq) {
					delReq.status = "已交付";
				}

				// If there's remaining quantity, log a report and process inventory changes for it
				if (remainingQty > 0) {
					const reporting_code = genPlanCode("MES", devMesReporting, "reporting_code");
					devMesReporting.push({
						id: Date.now(),
						reporting_code,
						forecast_code: plan.forecast_code,
						plan_code: plan.plan_code,
						reported_qty: remainingQty,
						defect_qty: 0,
						operator: operator || "计划员手动完工",
						status: "已报工",
						remark: "台账手动确认完工并结案",
						created_at: nowStr(),
					});

					// 2. Increment Tooling runs
					const tooling = devToolings.find((t) => t.tooling_code === plan.tooling_code);
					if (tooling) {
						tooling.current_runs = (tooling.current_runs || 0) + remainingQty;
						tooling.updated_at = nowStr();
					}

					// Get demand/material details
					const demand = devDemands.find((d) => d.code === plan.forecast_code);
					const materialCode = demand ? demand.materialCode : "UNKNOWN-FG";
					const materialName = demand ? demand.materialName : "未知成品";

					// 3. Deduct raw materials based on BOM
					const mockBOMs = getMockBoms(materialCode);
					for (const bom of mockBOMs) {
						const requiredQty = bom.usage_per_unit * remainingQty;
						let ledger = devInventoryLedger.find(
							(il) =>
								il.material_code === bom.material_code &&
								il.material_type === "raw",
						);
						const qtyBefore = ledger ? ledger.qty_on_hand : 0;
						const qtyAfter = qtyBefore - requiredQty;

						if (ledger) {
							ledger.qty_on_hand = qtyAfter;
							ledger.updated_at = nowStr();
						} else {
							ledger = {
								id: Date.now() + Math.floor(Math.random() * 100),
								material_code: bom.material_code,
								material_name: bom.material_name,
								material_type: "raw",
								warehouse_location: "默认仓",
								qty_on_hand: qtyAfter,
								unit: bom.unit,
								updated_at: nowStr(),
							};
							devInventoryLedger.push(ledger);
						}

						// Log transaction for RM outbound
						const txnCode = genPlanCode("TXN", devInventoryTransactions, "trans_code");
						devInventoryTransactions.push({
							id: Date.now() + Math.floor(Math.random() * 1000),
							trans_code: txnCode,
							material_code: bom.material_code,
							material_name: bom.material_name,
							material_type: "raw",
							trans_type: "outbound",
							qty: requiredQty,
							qty_before: qtyBefore,
							qty_after: qtyAfter,
							ref_code: plan.plan_code,
							warehouse_location: "默认仓",
							operator: operator || "system",
							remark: `APS排产 [${plan.plan_code}] 完工扣料`,
							created_at: nowStr(),
						});
					}

					// 4. Inbound finished goods (FG)
					let fgLedger = devInventoryLedger.find(
						(il) => il.material_code === materialCode && il.material_type === "fg",
					);
					const fgBefore = fgLedger ? fgLedger.qty_on_hand : 0;
					const fgAfter = fgBefore + remainingQty;

					if (fgLedger) {
						fgLedger.qty_on_hand = fgAfter;
						fgLedger.updated_at = nowStr();
					} else {
						fgLedger = {
							id: Date.now() + Math.floor(Math.random() * 100),
							material_code: materialCode,
							material_name: materialName,
							material_type: "fg",
							warehouse_location: "成品区",
							qty_on_hand: fgAfter,
							unit: "件",
							updated_at: nowStr(),
						};
						devInventoryLedger.push(fgLedger);
					}

					// Log Finished Goods Record
					const fgRecordCode = genPlanCode("FG-IN", devFinishedGoods, "record_code");
					devFinishedGoods.push({
						id: Date.now() + Math.floor(Math.random() * 100),
						record_code: fgRecordCode,
						project_id: null,
						project_name: "APS排产完工",
						customer_name: "系统自动",
						material_code: materialCode,
						material_name: materialName,
						trans_type: "inbound",
						qty: remainingQty,
						operator: operator || "system",
						remark: `APS排产 [${plan.plan_code}] 完工入库`,
						created_at: nowStr(),
					});

					// Log transaction for FG Inbound
					const fgTxnCode = genPlanCode("TXN", devInventoryTransactions, "trans_code");
					devInventoryTransactions.push({
						id: Date.now() + Math.floor(Math.random() * 1000),
						trans_code: fgTxnCode,
						material_code: materialCode,
						material_name: materialName,
						material_type: "fg",
						trans_type: "inbound",
						qty: remainingQty,
						qty_before: fgBefore,
						qty_after: fgAfter,
						ref_code: fgRecordCode,
						warehouse_location: "成品区",
						operator: operator || "system",
						remark: `APS排产 [${plan.plan_code}] 完工入库`,
						created_at: nowStr(),
					});
				}

				return json({ success: true });
			}

			return json({ success: false, error: "未知操作" }, { status: 400 });
		} catch (err: any) {
			return json({ success: false, error: err.message }, { status: 500 });
		}
	}

	// ----------------------------------------------------
	// Case 2: D1 Database Mode
	// ----------------------------------------------------
	try {
		if (action === "create_plan") {
			const {
				forecast_code,
				execution_code,
				plan_qty,
				scheduled_date,
				equipment_code,
				tooling_code,
				estimated_duration_minutes,
				remark,
			} = body;

			if (
				!forecast_code ||
				!execution_code ||
				!plan_qty ||
				!scheduled_date ||
				!equipment_code ||
				!tooling_code
			) {
				return json({ success: false, error: "缺少必填参数" }, { status: 400 });
			}

			// Generate plan code using DB sequence
			const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
			const existingRes = await db
				.prepare("SELECT plan_code FROM production_plan WHERE plan_code LIKE ?")
				.bind(`PLN-${today}-%`)
				.all<{ plan_code: string }>();
			const pattern = `PLN-${today}-`;
			const existingNums = (existingRes.results || [])
				.map((r) => r.plan_code)
				.map((c) => parseInt(c.slice(pattern.length), 10))
				.filter((n) => !isNaN(n));
			const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
			const plan_code = `PLN-${today}-${String(nextNum).padStart(3, "0")}`;

			await db
				.prepare(
					`
				INSERT INTO production_plan (
					plan_code, forecast_code, execution_code, plan_qty, scheduled_date, equipment_code, tooling_code, estimated_duration_minutes, remark, status,
					plan_level, parent_plan_code, year_month, year_week, created_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '排产中', ?, ?, ?, ?, CURRENT_TIMESTAMP)
			`,
				)
				.bind(
					plan_code,
					forecast_code,
					execution_code,
					parseInt(plan_qty),
					scheduled_date,
					equipment_code,
					tooling_code,
					parseFloat(estimated_duration_minutes || 0),
					remark || null,
					"day",
					null,
					null,
					null,
				)
				.run();

			await db
				.prepare(
					"UPDATE delivery_requirement SET status = '排产中' WHERE delivery_code = ?",
				)
				.bind(execution_code)
				.run();

			return json({ success: true, data: { plan_code } });
		}

		if (action === "create_batch_plans") {
			const { proposals, forecast_code, execution_code } = body;
			if (!proposals || !Array.isArray(proposals) || proposals.length === 0) {
				return json({ success: false, error: "无效的排产草案" }, { status: 400 });
			}

			const statements = [];
			const createdCodes = [];
			const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");

			// We need to fetch existing plans of today first to determine starting prefix sequence
			const existingRes = await db
				.prepare("SELECT plan_code FROM production_plan WHERE plan_code LIKE ?")
				.bind(`PLN-${today}-%`)
				.all<{ plan_code: string }>();
			const pattern = `PLN-${today}-`;
			const existingNums = (existingRes.results || [])
				.map((r) => r.plan_code)
				.map((c) => parseInt(c.slice(pattern.length), 10))
				.filter((n) => !isNaN(n));
			let nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;

			for (const prop of proposals) {
				const plan_code = `PLN-${today}-${String(nextNum).padStart(3, "0")}`;
				nextNum++;
				createdCodes.push(plan_code);

				statements.push(
					db
						.prepare(
							`
					INSERT INTO production_plan (
						plan_code, forecast_code, execution_code, plan_qty, scheduled_date, equipment_code, tooling_code, estimated_duration_minutes, remark, status,
						plan_level, parent_plan_code, created_at
					) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '排产中', 'day', ?, CURRENT_TIMESTAMP)
				`,
						)
						.bind(
							plan_code,
							forecast_code,
							execution_code || "",
							parseInt(prop.plan_qty),
							prop.scheduled_date,
							prop.equipment_code,
							prop.tooling_code,
							parseFloat(prop.estimated_duration_minutes || 0),
							prop.remark || "智能自动排产分流",
							null,
						),
				);
			}

			// Update delivery requirement status to '排产中'
			if (execution_code) {
				statements.push(
					db
						.prepare(
							"UPDATE delivery_requirement SET status = '排产中' WHERE delivery_code = ?",
						)
						.bind(execution_code),
				);
			}

			await db.batch(statements);

			return json({ success: true, count: createdCodes.length, data: createdCodes });
		}

		if (action === "register_deviation") {
			const {
				plan_code,
				deviation_reason,
				adjustment_action,
				adjusted_date,
				close_deviation,
			} = body;

			let query = `
				UPDATE production_plan 
				SET deviation_reason = ?, 
					adjustment_action = ?, 
					closed_at = ?
			`;
			const bindings: any[] = [deviation_reason || null, adjustment_action || null];

			if (close_deviation) {
				bindings.push(nowStr());
			} else {
				bindings.push(null);
			}

			if (adjusted_date) {
				query += ", adjusted_date = ?, scheduled_date = ? ";
				bindings.push(adjusted_date, adjusted_date); // update scheduled_date as well
			}

			query += " WHERE plan_code = ? ";
			bindings.push(plan_code);

			await db
				.prepare(query)
				.bind(...bindings)
				.run();

			return json({ success: true });
		}

		if (action === "dispatch_plan") {
			const { plan_code } = body;
			await db
				.prepare("UPDATE production_plan SET status = '已下发' WHERE plan_code = ?")
				.bind(plan_code)
				.run();
			return json({ success: true });
		}

		if (action === "complete_plan") {
			const { plan_code, operator } = body;

			// 1. Fetch the plan details
			const plan = await db
				.prepare("SELECT * FROM production_plan WHERE plan_code = ?")
				.bind(plan_code)
				.first<any>();
			if (!plan) return json({ success: false, error: "计划不存在" }, { status: 404 });
			if (plan.status === "已完成") {
				return json({ success: false, error: "该计划已是完成状态" }, { status: 400 });
			}

			// Calculate already reported and remaining quantity
			const reportedRes = await db
				.prepare(
					"SELECT COALESCE(SUM(reported_qty), 0) as reported FROM mes_reporting WHERE plan_code = ?",
				)
				.bind(plan_code)
				.first<{ reported: number }>();
			const totalReportedGood = reportedRes?.reported || 0;
			const remainingQty = Math.max(0, plan.plan_qty - totalReportedGood);

			// 2. Fetch the material code and name from forecast demand
			const demand = await db
				.prepare(
					"SELECT material_code, material_name FROM forecast_demand WHERE demand_code = ?",
				)
				.bind(plan.forecast_code)
				.first<any>();
			const materialCode = demand ? demand.material_code : "UNKNOWN-FG";
			const materialName = demand ? demand.material_name : "未知成品";

			// 3. Fetch BOM raw materials
			const bomRes = await db
				.prepare(
					`
				SELECT b.usage_per_unit, rm.material_code, rm.material_name, rm.unit
				FROM material_product_bom b
				JOIN raw_material rm ON b.material_id = rm.id
				WHERE b.product_material_code = ?
			`,
				)
				.bind(materialCode)
				.all<any>();
			const bomItems = bomRes.results || [];

			// Prepare batch statements
			const statements = [];

			// Update plan status
			statements.push(
				db
					.prepare(
						"UPDATE production_plan SET status = '已完成', closed_at = COALESCE(closed_at, CURRENT_TIMESTAMP) WHERE plan_code = ?",
					)
					.bind(plan_code),
			);

			// Update delivery requirement status to '已交付'
			statements.push(
				db
					.prepare(
						"UPDATE delivery_requirement SET status = '已交付' WHERE delivery_code = ?",
					)
					.bind(plan.execution_code),
			);

			// If there's remaining quantity, log a report and process inventory changes for it
			if (remainingQty > 0) {
				const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
				const randomSuffix = Math.floor(Math.random() * 900) + 100;
				const reporting_code = `MES-${today}-${randomSuffix}`;

				// Insert into mes_reporting
				statements.push(
					db
						.prepare(
							`
					INSERT INTO mes_reporting (reporting_code, forecast_code, plan_code, reported_qty, defect_qty, operator, status, remark, created_at)
					VALUES (?, ?, ?, ?, 0, ?, '已报工', '台账手动确认完工并结案', CURRENT_TIMESTAMP)
				`,
						)
						.bind(
							reporting_code,
							plan.forecast_code,
							plan.plan_code,
							remainingQty,
							operator || "计划员手动完工",
						),
				);

				// Increment tooling usage
				statements.push(
					db
						.prepare(
							"UPDATE tooling SET current_runs = current_runs + ?, updated_at = CURRENT_TIMESTAMP WHERE tooling_code = ?",
						)
						.bind(remainingQty, plan.tooling_code),
				);

				// Deduct Raw Materials and insert transaction logs
				for (const bom of bomItems) {
					const requiredQty = bom.usage_per_unit * remainingQty;

					statements.push(
						db
							.prepare(
								`
						INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at)
						VALUES (?, ?, 'raw', '默认仓', ?, ?, CURRENT_TIMESTAMP)
						ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
						qty_on_hand = qty_on_hand - excluded.qty_on_hand,
						updated_at = CURRENT_TIMESTAMP
					`,
							)
							.bind(bom.material_code, bom.material_name, requiredQty, bom.unit),
					);

					const txnCode = `TXN-${today}-RM-${Math.floor(Math.random() * 900) + 100}`;

					statements.push(
						db
							.prepare(
								`
						INSERT INTO inventory_transaction (
							trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
						) VALUES (
							?, ?, ?, 'raw', 'outbound', ?,
							COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'raw' AND warehouse_location = '默认仓'), 0) + ?,
							COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'raw' AND warehouse_location = '默认仓'), 0),
							?, '默认仓', ?, ?
						)
					`,
							)
							.bind(
								txnCode,
								bom.material_code,
								bom.material_name,
								requiredQty,
								bom.material_code,
								requiredQty,
								bom.material_code,
								plan.plan_code,
								operator || "system",
								`APS排产 [${plan.plan_code}] 完工扣料`,
							),
					);
				}

				// Inbound finished goods (FG)
				statements.push(
					db
						.prepare(
							`
					INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at)
					VALUES (?, ?, 'fg', '成品区', ?, '件', CURRENT_TIMESTAMP)
					ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
					qty_on_hand = qty_on_hand + excluded.qty_on_hand,
					updated_at = CURRENT_TIMESTAMP
				`,
						)
						.bind(materialCode, materialName, remainingQty),
				);

				const fgRecordCode = `FG-IN-${today}-${randomSuffix}`;

				statements.push(
					db
						.prepare(
							`
					INSERT INTO finished_goods_record (
						record_code, project_id, project_name, customer_name, material_code, material_name, trans_type, qty, operator, remark
					) VALUES (?, NULL, 'APS排产完工', '系统自动', ?, ?, 'inbound', ?, ?, ?)
				`,
						)
						.bind(
							fgRecordCode,
							materialCode,
							materialName,
							remainingQty,
							operator || "system",
							`APS排产 [${plan.plan_code}] 完工入库`,
						),
				);

				const fgTxnCode = `TXN-${today}-FG-${randomSuffix}`;

				statements.push(
					db
						.prepare(
							`
					INSERT INTO inventory_transaction (
						trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
					) VALUES (
						?, ?, ?, 'fg', 'inbound', ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'fg' AND warehouse_location = '成品区'), 0) - ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'fg' AND warehouse_location = '成品区'), 0),
						?, '成品区', ?, ?
					)
				`,
						)
						.bind(
							fgTxnCode,
							materialCode,
							materialName,
							remainingQty,
							materialCode,
							remainingQty,
							materialCode,
							fgRecordCode,
							operator || "system",
							`APS排产 [${plan.plan_code}] 完工入库`,
						),
				);
			}

			await db.batch(statements);

			return json({ success: true });
		}

		return json({ success: false, error: "未知操作" }, { status: 400 });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};

// ========== DELETE: Delete a plan ==========
export const DELETE: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { plan_code } = body;

	if (!plan_code) {
		throw error(400, "缺少计划编码");
	}

	if (!db) {
		const idx = devProductionPlans.findIndex((p) => p.plan_code === plan_code);
		if (idx !== -1) {
			const plan = devProductionPlans[idx];
			if (plan.status === "已完成") {
				return json({ success: false, error: "已完成的计划不能被删除" }, { status: 400 });
			}
			devProductionPlans.splice(idx, 1);

			// Revert delivery requirement status back to '待排产' if no other plans exist
			if (plan.plan_level === "day" && plan.execution_code) {
				const delReq = devDeliveryRequirements.find(
					(r: any) => r.delivery_code === plan.execution_code,
				);
				if (delReq) {
					const otherPlans = devProductionPlans.filter(
						(p) => p.execution_code === plan.execution_code && p.plan_level === "day",
					);
					delReq.status = otherPlans.length > 0 ? "排产中" : "待排产";
				}
			}

			return json({ success: true });
		}
		return json({ success: false, error: "计划不存在" }, { status: 404 });
	}

	try {
		const plan = await db
			.prepare("SELECT * FROM production_plan WHERE plan_code = ?")
			.bind(plan_code)
			.first<any>();
		if (!plan) return json({ success: false, error: "计划不存在" }, { status: 404 });
		if (plan.status === "已完成") {
			return json({ success: false, error: "已完成的计划不能被删除" }, { status: 400 });
		}

		await db.prepare("DELETE FROM production_plan WHERE plan_code = ?").bind(plan_code).run();

		// Update delivery requirement status back to '待排产' if no other plans exist
		if (plan.plan_level === "day" && plan.execution_code) {
			const otherPlansRes = await db
				.prepare(
					"SELECT COUNT(*) as count FROM production_plan WHERE execution_code = ? AND plan_level = 'day'",
				)
				.bind(plan.execution_code)
				.first<{ count: number }>();
			const count = otherPlansRes?.count || 0;
			if (count === 0) {
				await db
					.prepare(
						"UPDATE delivery_requirement SET status = '待排产' WHERE delivery_code = ?",
					)
					.bind(plan.execution_code)
					.run();
			}
		}

		return json({ success: true });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};
