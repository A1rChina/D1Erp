import {
	devDefects,
	devDeliveryRequirements,
	devDemands,
	devFinishedGoods,
	devInventoryLedger,
	devInventoryTransactions,
	devMaterialBom,
	devMesReporting,
	devProductionPlans,
	devToolings,
} from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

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

// Generate unique transaction codes for Mock mode
function genCode(prefix: string, devList: any[], field: string): string {
	const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
	const pattern = `${prefix}-${today}-`;
	const existing = devList
		.map((r) => r[field] as string)
		.filter((c) => c && c.startsWith(pattern))
		.map((c) => parseInt(c.slice(pattern.length), 10))
		.filter((n) => !isNaN(n));
	const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
	return `${pattern}${String(next).padStart(3, "0")}`;
}

// ========== GET: List reporting logs ==========
export const GET: RequestHandler = async ({ locals }) => {
	const db = locals.db?.default;

	if (!db) {
		const list = devMesReporting
			.map((mr) => {
				const plan = devProductionPlans.find((p) => p.plan_code === mr.plan_code);
				const demand = devDemands.find((d) => d.code === mr.forecast_code);
				const defect = devDefects.find((d) => d.ref_code === mr.reporting_code);
				return {
					...mr,
					material_name: demand ? demand.materialName : "未知成品",
					material_code: demand ? demand.materialCode : "UNKNOWN-FG",
					equipment_code: plan ? plan.equipment_code : "",
					tooling_code: plan ? plan.tooling_code : "",
					defect_code: defect ? defect.defect_code : null,
					defect_status: defect ? defect.disposition : null,
				};
			})
			.sort((a, b) => b.created_at.localeCompare(a.created_at));

		return json({ success: true, data: list });
	}

	try {
		const query = `
			SELECT mr.*, fd.material_name, fd.material_code, pp.equipment_code, pp.tooling_code,
			       dr.defect_code, dr.disposition as defect_status
			FROM mes_reporting mr
			LEFT JOIN production_plan pp ON mr.plan_code = pp.plan_code
			LEFT JOIN forecast_demand fd ON mr.forecast_code = fd.demand_code
			LEFT JOIN defect_record dr ON mr.reporting_code = dr.ref_code
			ORDER BY mr.created_at DESC
		`;
		const res = await db.prepare(query).all<any>();
		return json({ success: true, data: res.results || [] });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};

// ========== POST: Submit completion report (报工) ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { action } = body;

	if (action !== "report_completion") {
		return json({ success: false, error: "未知操作类型" }, { status: 400 });
	}

	const { plan_code, reported_qty, defect_qty, operator, remark } = body;

	if (!plan_code || reported_qty == null || defect_qty == null || !operator) {
		return json(
			{
				success: false,
				error: "缺少必要报工参数(plan_code, reported_qty, defect_qty, operator)",
			},
			{ status: 400 },
		);
	}

	const totalQty = parseInt(reported_qty) + parseInt(defect_qty);
	if (totalQty <= 0) {
		return json(
			{ success: false, error: "报工合格品数与不良品数合计必须大于0" },
			{ status: 400 },
		);
	}

	if (!db) {
		// Mock Mode
		try {
			const plan = devProductionPlans.find((p) => p.plan_code === plan_code);
			if (!plan) return json({ success: false, error: "派工任务未找到" }, { status: 404 });
			if (plan.status === "已完成")
				return json(
					{ success: false, error: "该机台任务已完成报工，请勿重复操作" },
					{ status: 400 },
				);

			// Find Finished Goods Material details
			const demand = devDemands.find((d) => d.code === plan.forecast_code);
			const materialCode = demand ? demand.materialCode : "UNKNOWN-FG";
			const materialName = demand ? demand.materialName : "未知成品";

			// 1. Insert into devMesReporting
			const reporting_code = genCode("MES", devMesReporting, "reporting_code");
			const newReportingRecord = {
				id: Date.now(),
				reporting_code,
				forecast_code: plan.forecast_code,
				plan_code: plan.plan_code,
				reported_qty: parseInt(reported_qty),
				defect_qty: parseInt(defect_qty),
				operator,
				status: "已报工",
				remark: remark || null,
				created_at: nowStr(),
			};
			devMesReporting.push(newReportingRecord);

			// 2. Update Plan status based on accumulated quantity
			const prevGood = devMesReporting
				.filter((r) => r.plan_code === plan_code)
				.reduce((sum, r) => sum + parseInt(r.reported_qty || 0), 0);
			const newTotalGood = prevGood + parseInt(reported_qty);

			if (newTotalGood >= plan.plan_qty) {
				plan.status = "已完成";
				plan.closed_at = nowStr();

				// 3. Update Delivery Requirement status if day plan
				if (plan.plan_level === "day" && plan.execution_code) {
					const delReq = devDeliveryRequirements.find(
						(r) => r.delivery_code === plan.execution_code,
					);
					if (delReq) {
						delReq.status = "已交付";
					}
				}
			} else {
				plan.status = "生产中";
			}

			// 4. Update Tooling usage
			const tooling = devToolings.find((t: any) => t.tooling_code === plan.tooling_code);
			if (tooling) {
				tooling.current_runs = (tooling.current_runs || 0) + totalQty;
				tooling.updated_at = nowStr();
			}

			// 5. Deduct raw materials based on BOM (using total qty: good + defect)
			const mockBoms = getMockBoms(materialCode);
			for (const bom of mockBoms) {
				const requiredQty = bom.usage_per_unit * totalQty;
				let ledger = devInventoryLedger.find(
					(il) => il.material_code === bom.material_code && il.material_type === "raw",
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
						qty_on_hand: -requiredQty,
						unit: bom.unit,
						updated_at: nowStr(),
					};
					devInventoryLedger.push(ledger);
				}

				// Log transaction for RM outbound
				const txnCode = genCode("TXN", devInventoryTransactions, "trans_code");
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
					operator,
					remark: `机台报工 [${reporting_code}] 扣料（包含良品与不良品消耗）`,
					created_at: nowStr(),
				});
			}

			// 6. Inbound finished goods (FG) for qualified goods only
			if (parseInt(reported_qty) > 0) {
				let fgLedger = devInventoryLedger.find(
					(il) => il.material_code === materialCode && il.material_type === "fg",
				);
				const fgBefore = fgLedger ? fgLedger.qty_on_hand : 0;
				const fgAfter = fgBefore + parseInt(reported_qty);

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

				// Log Finished Goods Inbound Record
				const fgRecordCode = genCode("FG-IN", devFinishedGoods, "record_code");
				devFinishedGoods.push({
					id: Date.now() + Math.floor(Math.random() * 100),
					record_code: fgRecordCode,
					project_id: null,
					project_name: "生产报工完工",
					customer_name: "生产现场",
					material_code: materialCode,
					material_name: materialName,
					trans_type: "inbound",
					qty: parseInt(reported_qty),
					operator,
					remark: `机台报工 [${reporting_code}] 完工入库`,
					created_at: nowStr(),
				});

				// Log transaction for FG Inbound
				const fgTxnCode = genCode("TXN", devInventoryTransactions, "trans_code");
				devInventoryTransactions.push({
					id: Date.now() + Math.floor(Math.random() * 1000),
					trans_code: fgTxnCode,
					material_code: materialCode,
					material_name: materialName,
					material_type: "fg",
					trans_type: "inbound",
					qty: parseInt(reported_qty),
					qty_before: fgBefore,
					qty_after: fgAfter,
					ref_code: fgRecordCode,
					warehouse_location: "成品区",
					operator,
					remark: `机台报工 [${reporting_code}] 完工入库`,
					created_at: nowStr(),
				});
			}

			// 7. Log defects in devDefects if defect_qty > 0
			if (parseInt(defect_qty) > 0) {
				const defectCode = genCode("DEF", devDefects, "defect_code");
				devDefects.push({
					id: Date.now() + Math.floor(Math.random() * 100),
					defect_code: defectCode,
					material_code: materialCode,
					material_name: materialName,
					material_type: "fg",
					defect_qty: parseInt(defect_qty),
					defect_reason: remark || "生产报工自动登记",
					disposition: "待处理",
					ref_code: reporting_code,
					operator,
					remark: `机台报工 [${reporting_code}] 自动记录不良`,
					created_at: nowStr(),
					updated_at: nowStr(),
				});

				// Update inventory ledger for defect
				let defectLedger = devInventoryLedger.find(
					(il) =>
						il.material_code === materialCode &&
						il.material_type === "defect" &&
						il.warehouse_location === "不良品区",
				);
				const defBefore = defectLedger ? defectLedger.qty_on_hand : 0;
				const defAfter = defBefore + parseInt(defect_qty);
				if (defectLedger) {
					defectLedger.qty_on_hand = defAfter;
					defectLedger.updated_at = nowStr();
				} else {
					devInventoryLedger.push({
						id: Date.now() + Math.floor(Math.random() * 100) + 200,
						material_code: materialCode,
						material_name: materialName,
						material_type: "defect",
						warehouse_location: "不良品区",
						qty_on_hand: defAfter,
						unit: "件",
						updated_at: nowStr(),
					});
				}

				// Log inventory transaction for defect
				const defTxnCode = genCode("TXN", devInventoryTransactions, "trans_code");
				devInventoryTransactions.push({
					id: Date.now() + Math.floor(Math.random() * 1000) + 300,
					trans_code: defTxnCode,
					material_code: materialCode,
					material_name: materialName,
					material_type: "defect",
					trans_type: "inbound",
					qty: parseInt(defect_qty),
					qty_before: defBefore,
					qty_after: defAfter,
					ref_code: defectCode,
					warehouse_location: "不良品区",
					operator,
					remark: `机台报工 [${reporting_code}] 自动记录不良`,
					created_at: nowStr(),
				});
			}

			return json({ success: true, reporting_code });
		} catch (err: any) {
			return json({ success: false, error: err.message }, { status: 500 });
		}
	}

	// Cloudflare D1 Mode
	try {
		// 1. Fetch Plan Details
		const plan = await db
			.prepare("SELECT * FROM production_plan WHERE plan_code = ?")
			.bind(plan_code)
			.first<any>();
		if (!plan) return json({ success: false, error: "派工任务未找到" }, { status: 404 });
		if (plan.status === "已完成")
			return json(
				{ success: false, error: "该机台任务已完成报工，请勿重复操作" },
				{ status: 400 },
			);

		// Fetch finished product info
		const demand = await db
			.prepare(
				"SELECT material_code, material_name FROM forecast_demand WHERE demand_code = ?",
			)
			.bind(plan.forecast_code)
			.first<any>();
		const materialCode = demand ? demand.material_code : "UNKNOWN-FG";
		const materialName = demand ? demand.material_name : "未知成品";

		// Fetch BOM raw materials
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

		// Query accumulated previous reported qualified quantity
		const reportedRes = await db
			.prepare(
				"SELECT COALESCE(SUM(reported_qty), 0) as reported FROM mes_reporting WHERE plan_code = ?",
			)
			.bind(plan_code)
			.first<{ reported: number }>();
		const prevGood = reportedRes?.reported || 0;
		const newTotalGood = prevGood + parseInt(reported_qty);

		// Generate unique reporting code using timestamp + random prefix
		const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
		const randomStr = Math.floor(Math.random() * 900) + 100;
		const reporting_code = `MES-${today}-${randomStr}`;

		const statements = [];

		// Statement 1: Insert into mes_reporting
		statements.push(
			db
				.prepare(
					`
				INSERT INTO mes_reporting (reporting_code, forecast_code, plan_code, reported_qty, defect_qty, operator, status, remark, created_at)
				VALUES (?, ?, ?, ?, ?, ?, '已报工', ?, CURRENT_TIMESTAMP)
			`,
				)
				.bind(
					reporting_code,
					plan.forecast_code,
					plan.plan_code,
					parseInt(reported_qty),
					parseInt(defect_qty),
					operator,
					remark || null,
				),
		);

		// Statement 2: Update production plan status based on accumulated quantity
		if (newTotalGood >= plan.plan_qty) {
			statements.push(
				db
					.prepare(
						"UPDATE production_plan SET status = '已完成', closed_at = CURRENT_TIMESTAMP WHERE plan_code = ?",
					)
					.bind(plan_code),
			);
			// Statement 4: Update delivery requirement status to completed
			if (plan.execution_code) {
				statements.push(
					db
						.prepare(
							"UPDATE delivery_requirement SET status = '已交付' WHERE delivery_code = ?",
						)
						.bind(plan.execution_code),
				);
			}
		} else {
			statements.push(
				db
					.prepare("UPDATE production_plan SET status = '生产中' WHERE plan_code = ?")
					.bind(plan_code),
			);
		}

		// Statement 3: Update tooling usage runs
		statements.push(
			db
				.prepare(
					"UPDATE tooling SET current_runs = current_runs + ?, updated_at = CURRENT_TIMESTAMP WHERE tooling_code = ?",
				)
				.bind(totalQty, plan.tooling_code),
		);

		// Statement 5: Deduct Raw Materials from inventory
		for (const bom of bomItems) {
			const requiredQty = bom.usage_per_unit * totalQty;

			// Deduct ledger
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

			// Log Transaction
			const txnSuffix = Math.floor(Math.random() * 900) + 100;
			const txnCode = `TXN-${today}-RM-${txnSuffix}`;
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
						operator,
						`机台报工 [${reporting_code}] 扣料（包含良品与不良品消耗）`,
					),
			);
		}

		// Statement 6: Inbound Finished Goods
		if (parseInt(reported_qty) > 0) {
			// Update ledger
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
					.bind(materialCode, materialName, parseInt(reported_qty)),
			);

			// Inbound record
			const fgSuffix = Math.floor(Math.random() * 900) + 100;
			const fgRecordCode = `FG-IN-${today}-${fgSuffix}`;
			statements.push(
				db
					.prepare(
						`
					INSERT INTO finished_goods_record (
						record_code, project_id, project_name, customer_name, material_code, material_name, trans_type, qty, operator, remark
					) VALUES (?, NULL, '生产报工完工', '生产现场', ?, ?, 'inbound', ?, ?, ?)
				`,
					)
					.bind(
						fgRecordCode,
						materialCode,
						materialName,
						parseInt(reported_qty),
						operator,
						`机台报工 [${reporting_code}] 完工入库`,
					),
			);

			// Outbound/Inbound Transaction logs
			const fgTxnCode = `TXN-${today}-FG-${fgSuffix}`;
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
						parseInt(reported_qty),
						materialCode,
						parseInt(reported_qty),
						materialCode,
						fgRecordCode,
						operator,
						`机台报工 [${reporting_code}] 完工入库`,
					),
			);
		}

		// Statement 7: Log Defects
		if (parseInt(defect_qty) > 0) {
			const defSuffix = Math.floor(Math.random() * 900) + 100;
			const defect_code = `DEF-${today}-${defSuffix}`;

			statements.push(
				db
					.prepare(
						`
					INSERT INTO defect_record (
						defect_code, material_code, material_name, material_type, defect_qty, defect_reason, disposition, ref_code, operator, remark
					) VALUES (?, ?, ?, 'fg', ?, ?, '待处理', ?, ?, ?)
				`,
					)
					.bind(
						defect_code,
						materialCode,
						materialName,
						parseInt(defect_qty),
						remark || "生产报工自动登记",
						reporting_code,
						operator,
						`机台报工 [${reporting_code}] 自动记录不良`,
					),
			);

			// Statement 8: Update inventory ledger for defect
			statements.push(
				db
					.prepare(
						`
					INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at)
					VALUES (?, ?, 'defect', '不良品区', ?, '件', CURRENT_TIMESTAMP)
					ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
					qty_on_hand = qty_on_hand + excluded.qty_on_hand,
					updated_at = CURRENT_TIMESTAMP
				`,
					)
					.bind(materialCode, materialName, parseInt(defect_qty)),
			);

			// Statement 9: Log Transaction for defect
			const txnSuffix = Math.floor(Math.random() * 900) + 100;
			const txnCode = `TXN-${today}-DF-${txnSuffix}`;
			statements.push(
				db
					.prepare(
						`
					INSERT INTO inventory_transaction (
						trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
					) VALUES (
						?, ?, ?, 'defect', 'inbound', ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'), 0) - ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'), 0),
						?, '不良品区', ?, ?
					)
				`,
					)
					.bind(
						txnCode,
						materialCode,
						materialName,
						parseInt(defect_qty),
						materialCode,
						parseInt(defect_qty),
						materialCode,
						defect_code,
						operator,
						`机台报工 [${reporting_code}] 自动记录不良`,
					),
			);
		}

		// Execute transaction
		await db.batch(statements);

		return json({ success: true, reporting_code });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};
