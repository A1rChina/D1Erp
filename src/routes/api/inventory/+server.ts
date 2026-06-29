import {
	devDefects,
	devDemands,
	devFinishedGoods,
	devInbounds,
	devInventoryLedger,
	devInventoryTransactions,
	devRawMaterials,
} from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Helper: generate unique code ==========
// genCode("TXN", devInventoryTransactions, "trans_code") → "TXN-20260608-001"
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

const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");

// ========== GET ==========
export const GET: RequestHandler = async ({ url, locals }) => {
	const db = locals.db?.default;
	const type = url.searchParams.get("type");
	const materialCode = url.searchParams.get("material_code");

	// ---- ?type=raw ----
	if (type === "raw") {
		if (!db) {
			const rawItems = devInventoryLedger
				.filter((il) => il.material_type === "raw")
				.map((il) => {
					const rm = devRawMaterials.find((r) => r.material_code === il.material_code);
					return { ...il, safety_stock: rm ? rm.safety_stock : 0 };
				})
				.sort((a, b) => a.material_code.localeCompare(b.material_code));
			return json({ success: true, data: rawItems });
		}
		try {
			const res = await db
				.prepare(
					`SELECT il.*, COALESCE(rm.safety_stock, 0) as safety_stock
					 FROM inventory_ledger il
					 LEFT JOIN raw_material rm ON il.material_code = rm.material_code
					 WHERE il.material_type = 'raw'
					 ORDER BY il.material_code`,
				)
				.all<any>();
			return json({ success: true, data: res.results || [] });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- ?type=wip ----
	if (type === "wip") {
		if (!db) {
			const wipItems = devInventoryLedger
				.filter((il) => il.material_type === "wip")
				.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
			return json({ success: true, data: wipItems });
		}
		try {
			const res = await db
				.prepare(
					`SELECT * FROM inventory_ledger WHERE material_type = 'wip' ORDER BY updated_at DESC`,
				)
				.all<any>();
			return json({ success: true, data: res.results || [] });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- ?type=fg ----
	if (type === "fg") {
		if (!db) {
			const ledger = devInventoryLedger.filter((il) => il.material_type === "fg");
			const records = [...devFinishedGoods].sort((a, b) =>
				b.created_at.localeCompare(a.created_at),
			);
			return json({ success: true, data: { ledger, records } });
		}
		try {
			const ledgerRes = await db
				.prepare(`SELECT * FROM inventory_ledger WHERE material_type = 'fg'`)
				.all<any>();
			const recordsRes = await db
				.prepare(`SELECT * FROM finished_goods_record ORDER BY created_at DESC LIMIT 50`)
				.all<any>();
			return json({
				success: true,
				data: {
					ledger: ledgerRes.results || [],
					records: recordsRes.results || [],
				},
			});
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- ?type=defect ----
	if (type === "defect") {
		if (!db) {
			const defects = [...devDefects].sort((a, b) =>
				b.created_at.localeCompare(a.created_at),
			);
			return json({ success: true, data: defects });
		}
		try {
			const res = await db
				.prepare(`SELECT * FROM defect_record ORDER BY created_at DESC`)
				.all<any>();
			return json({ success: true, data: res.results || [] });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- ?type=transactions&material_code=X ----
	if (type === "transactions") {
		if (!db) {
			const txns = devInventoryTransactions
				.filter((t) => !materialCode || t.material_code === materialCode)
				.sort((a, b) => b.created_at.localeCompare(a.created_at))
				.slice(0, 100);
			return json({ success: true, data: txns });
		}
		try {
			const res = await db
				.prepare(
					`SELECT * FROM inventory_transaction WHERE material_code = ? ORDER BY created_at DESC LIMIT 100`,
				)
				.bind(materialCode || "")
				.all<any>();
			return json({ success: true, data: res.results || [] });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- ?type=all_transactions ----
	if (type === "all_transactions") {
		if (!db) {
			const txns = devInventoryTransactions
				.map((t) => {
					let project_name = "";
					if (t.ref_code) {
						if (t.ref_code.startsWith("INB-")) {
							const pi = devInbounds.find((i) => i.inbound_code === t.ref_code);
							if (pi) {
								const demand = devDemands.find((d) =>
									d.pushes.some((p: any) => p.orderCode === pi.execution_code),
								);
								if (demand) project_name = demand.project_name;
							}
						} else if (t.ref_code.startsWith("FG-")) {
							const fgr = devFinishedGoods.find((f) => f.record_code === t.ref_code);
							if (fgr) project_name = fgr.project_name;
						} else {
							// check if ref_code is execution_code directly
							const demand = devDemands.find((d) =>
								d.pushes.some((p: any) => p.orderCode === t.ref_code),
							);
							if (demand) project_name = demand.project_name;
						}
					}
					return { ...t, project_name };
				})
				.sort((a, b) => b.created_at.localeCompare(a.created_at));
			return json({ success: true, data: txns });
		}
		try {
			const res = await db
				.prepare(
					`SELECT 
						t.*,
						COALESCE(fd.project_name, fgr.project_name, fd_def.project_name) as project_name
					 FROM inventory_transaction t
					 LEFT JOIN purchase_inbound pi ON t.ref_code = pi.inbound_code
					 LEFT JOIN execution_order eo ON pi.execution_code = eo.execution_code OR t.ref_code = eo.execution_code
					 LEFT JOIN forecast_demand fd ON eo.forecast_demand_id = fd.id
					 LEFT JOIN finished_goods_record fgr ON t.ref_code = fgr.record_code
					 LEFT JOIN execution_order eo_def ON t.ref_code = eo_def.execution_code
					 LEFT JOIN forecast_demand fd_def ON eo_def.forecast_demand_id = fd_def.id
					 ORDER BY t.created_at DESC`,
				)
				.all<any>();
			return json({ success: true, data: res.results || [] });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- Default: summary counts ----
	if (!db) {
		const summaryMap: Record<string, { item_count: number; total_qty: number }> = {};
		for (const il of devInventoryLedger) {
			const t = il.material_type as string;
			if (!summaryMap[t]) summaryMap[t] = { item_count: 0, total_qty: 0 };
			summaryMap[t].item_count += 1;
			summaryMap[t].total_qty += il.qty_on_hand ?? 0;
		}
		const summary = Object.entries(summaryMap).map(([material_type, v]) => ({
			material_type,
			...v,
		}));
		return json({ success: true, data: summary });
	}
	try {
		const res = await db
			.prepare(
				`SELECT material_type, COUNT(*) as item_count, SUM(qty_on_hand) as total_qty
				 FROM inventory_ledger
				 GROUP BY material_type`,
			)
			.all<any>();
		return json({ success: true, data: res.results || [] });
	} catch (err) {
		return json({ success: false, error: String(err) }, { status: 500 });
	}
};

// ========== POST ==========
export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = await request.json();
	const { action } = body as { action: string };

	// ---- adjust_inventory ----
	if (action === "adjust_inventory") {
		const {
			material_code,
			material_name,
			material_type,
			qty_delta,
			warehouse_location,
			operator,
			remark,
			ref_code,
		} = body as {
			material_code: string;
			material_name: string;
			material_type: string;
			qty_delta: number;
			warehouse_location?: string;
			operator?: string;
			remark?: string;
			ref_code?: string;
		};

		if (!material_code || !material_type || qty_delta == null) {
			return json(
				{ success: false, error: "material_code, material_type, qty_delta 为必填项" },
				{ status: 400 },
			);
		}

		if (!db) {
			try {
				// Find or create ledger entry
				let entry = devInventoryLedger.find(
					(il) =>
						il.material_code === material_code &&
						il.material_type === material_type &&
						(warehouse_location ? il.warehouse_location === warehouse_location : true),
				);
				const qtyBefore = entry ? entry.qty_on_hand : 0;
				const qtyAfter = qtyBefore + qty_delta;

				if (entry) {
					entry.qty_on_hand = qtyAfter;
					entry.updated_at = nowStr();
				} else {
					const newId =
						devInventoryLedger.length > 0
							? Math.max(...devInventoryLedger.map((il) => il.id)) + 1
							: 1;
					entry = {
						id: newId,
						material_code,
						material_name: material_name || material_code,
						material_type,
						warehouse_location: warehouse_location || "",
						qty_on_hand: qtyAfter,
						unit: "",
						updated_at: nowStr(),
					};
					devInventoryLedger.push(entry);
				}

				const trans_code = genCode("TXN", devInventoryTransactions, "trans_code");
				const newTxnId =
					devInventoryTransactions.length > 0
						? Math.max(...devInventoryTransactions.map((t) => t.id)) + 1
						: 1;
				devInventoryTransactions.push({
					id: newTxnId,
					trans_code,
					material_code,
					material_name: material_name || material_code,
					material_type,
					trans_type: qty_delta >= 0 ? "inbound" : "outbound",
					qty: Math.abs(qty_delta),
					qty_before: qtyBefore,
					qty_after: qtyAfter,
					ref_code: ref_code || null,
					warehouse_location: warehouse_location || "",
					operator: operator || "system",
					remark: remark || null,
					created_at: nowStr(),
				});

				return json({ success: true, data: { trans_code, qty_after: qtyAfter } });
			} catch (err) {
				return json({ success: false, error: String(err) }, { status: 500 });
			}
		}

		try {
			const trans_code = genCode("TXN", [], "trans_code"); // DB mode: code uniqueness guaranteed by DB sequence
			// Update or insert ledger
			await db
				.prepare(
					`UPDATE inventory_ledger
					 SET qty_on_hand = qty_on_hand + ?, updated_at = CURRENT_TIMESTAMP
					 WHERE material_code = ? AND material_type = ? AND warehouse_location = ?`,
				)
				.bind(qty_delta, material_code, material_type, warehouse_location || "")
				.run();

			// Fetch current qty_on_hand for transaction record
			const ledgerRow = await db
				.prepare(
					`SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = ? AND warehouse_location = ?`,
				)
				.bind(material_code, material_type, warehouse_location || "")
				.first<any>();

			const qtyAfter = ledgerRow?.qty_on_hand ?? qty_delta;

			await db
				.prepare(
					`INSERT INTO inventory_transaction
					 (trans_code, material_code, material_name, material_type, trans_type, qty,
					  qty_before, qty_after, ref_code, warehouse_location, operator, remark)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					trans_code,
					material_code,
					material_name || material_code,
					material_type,
					qty_delta >= 0 ? "inbound" : "outbound",
					Math.abs(qty_delta),
					qtyAfter - qty_delta,
					qtyAfter,
					ref_code || null,
					warehouse_location || "",
					operator || "system",
					remark || null,
				)
				.run();

			return json({ success: true, data: { trans_code, qty_after: qtyAfter } });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- record_fg ----
	if (action === "record_fg") {
		const {
			project_id,
			project_name,
			customer_name,
			material_code,
			material_name,
			trans_type,
			qty,
			operator,
			remark,
		} = body as {
			project_id?: number;
			project_name?: string;
			customer_name?: string;
			material_code: string;
			material_name: string;
			trans_type: "inbound" | "outbound";
			qty: number;
			operator?: string;
			remark?: string;
		};

		if (!material_code || !trans_type || qty == null) {
			return json(
				{ success: false, error: "material_code, trans_type, qty 为必填项" },
				{ status: 400 },
			);
		}

		const prefix = trans_type === "inbound" ? "FG-IN" : "FG-OUT";
		const qtyDelta = trans_type === "inbound" ? qty : -qty;

		if (!db) {
			try {
				const record_code = genCode(prefix, devFinishedGoods, "record_code");
				const newId =
					devFinishedGoods.length > 0
						? Math.max(...devFinishedGoods.map((fg) => fg.id)) + 1
						: 1;
				const newRecord = {
					id: newId,
					record_code,
					project_id: project_id || null,
					project_name: project_name || null,
					customer_name: customer_name || null,
					material_code,
					material_name,
					trans_type,
					qty,
					operator: operator || "system",
					remark: remark || null,
					created_at: nowStr(),
				};
				devFinishedGoods.push(newRecord);

				// Update FG ledger entry
				const fgEntry = devInventoryLedger.find(
					(il) => il.material_code === material_code && il.material_type === "fg",
				);
				if (fgEntry) {
					fgEntry.qty_on_hand = (fgEntry.qty_on_hand || 0) + qtyDelta;
					fgEntry.updated_at = nowStr();
				} else {
					const newLedgerId =
						devInventoryLedger.length > 0
							? Math.max(...devInventoryLedger.map((il) => il.id)) + 1
							: 1;
					devInventoryLedger.push({
						id: newLedgerId,
						material_code,
						material_name,
						material_type: "fg",
						warehouse_location: "成品区",
						qty_on_hand: qtyDelta,
						unit: "",
						updated_at: nowStr(),
					});
				}

				return json({ success: true, data: { record_code } });
			} catch (err) {
				return json({ success: false, error: String(err) }, { status: 500 });
			}
		}

		try {
			const record_code = genCode(prefix, [], "record_code");

			await db
				.prepare(
					`INSERT INTO finished_goods_record
					 (record_code, project_id, project_name, customer_name, material_code, material_name,
					  trans_type, qty, operator, remark)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					record_code,
					project_id || null,
					project_name || null,
					customer_name || null,
					material_code,
					material_name,
					trans_type,
					qty,
					operator || "system",
					remark || null,
				)
				.run();

			await db
				.prepare(
					`UPDATE inventory_ledger
					 SET qty_on_hand = qty_on_hand + ?, updated_at = CURRENT_TIMESTAMP
					 WHERE material_code = ? AND material_type = 'fg'`,
				)
				.bind(qtyDelta, material_code)
				.run();

			return json({ success: true, data: { record_code } });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- record_defect ----
	if (action === "record_defect") {
		const {
			material_code,
			material_name,
			material_type,
			defect_qty,
			defect_reason,
			ref_code,
			operator,
			remark,
		} = body as {
			material_code: string;
			material_name: string;
			material_type: string;
			defect_qty: number;
			defect_reason?: string;
			ref_code?: string;
			operator?: string;
			remark?: string;
		};

		if (!material_code || !material_type || defect_qty == null) {
			return json(
				{ success: false, error: "material_code, material_type, defect_qty 为必填项" },
				{ status: 400 },
			);
		}

		if (!db) {
			try {
				const defect_code = genCode("DEF", devDefects, "defect_code");
				const newId =
					devDefects.length > 0 ? Math.max(...devDefects.map((d) => d.id)) + 1 : 1;
				const newDefect = {
					id: newId,
					defect_code,
					material_code,
					material_name,
					material_type,
					defect_qty,
					defect_reason: defect_reason || null,
					disposition: "待处理",
					ref_code: ref_code || null,
					operator: operator || "system",
					remark: remark || null,
					created_at: nowStr(),
					updated_at: nowStr(),
				};
				devDefects.push(newDefect);

				// Update inventory ledger for defect
				let defectLedger = devInventoryLedger.find(
					(il) =>
						il.material_code === material_code &&
						il.material_type === "defect" &&
						il.warehouse_location === "不良品区",
				);
				const defBefore = defectLedger ? defectLedger.qty_on_hand : 0;
				const defAfter = defBefore + parseInt(defect_qty as any);
				if (defectLedger) {
					defectLedger.qty_on_hand = defAfter;
					defectLedger.updated_at = nowStr();
				} else {
					devInventoryLedger.push({
						id: Date.now() + Math.floor(Math.random() * 100),
						material_code,
						material_name,
						material_type: "defect",
						warehouse_location: "不良品区",
						qty_on_hand: defAfter,
						unit: "件",
						updated_at: nowStr(),
					});
				}

				// Log inventory transaction for defect
				const txnCode = genCode("TXN", devInventoryTransactions, "trans_code");
				devInventoryTransactions.push({
					id: Date.now() + Math.floor(Math.random() * 1000),
					trans_code: txnCode,
					material_code,
					material_name,
					material_type: "defect",
					trans_type: "inbound",
					qty: parseInt(defect_qty as any),
					qty_before: defBefore,
					qty_after: defAfter,
					ref_code: defect_code,
					warehouse_location: "不良品区",
					operator: operator || "system",
					remark: remark || `手动登记不良品入库 (${defect_reason || "无原因"})`,
					created_at: nowStr(),
				});

				return json({ success: true, data: { defect_code } });
			} catch (err) {
				return json({ success: false, error: String(err) }, { status: 500 });
			}
		}

		try {
			const defect_code = genCode("DEF", [], "defect_code");
			const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
			const txnCode = `TXN-${today}-DF-${Math.floor(Math.random() * 900) + 100}`;

			await db.batch([
				db
					.prepare(
						`INSERT INTO defect_record
					 (defect_code, material_code, material_name, material_type, defect_qty,
					  defect_reason, disposition, ref_code, operator, remark)
					 VALUES (?, ?, ?, ?, ?, ?, '待处理', ?, ?, ?)`,
					)
					.bind(
						defect_code,
						material_code,
						material_name,
						material_type,
						defect_qty,
						defect_reason || null,
						ref_code || null,
						operator || "system",
						remark || null,
					),
				db
					.prepare(
						`INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at)
					 VALUES (?, ?, 'defect', '不良品区', ?, '件', CURRENT_TIMESTAMP)
					 ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
					 qty_on_hand = qty_on_hand + excluded.qty_on_hand,
					 updated_at = CURRENT_TIMESTAMP`,
					)
					.bind(material_code, material_name, defect_qty),
				db
					.prepare(
						`INSERT INTO inventory_transaction (
						trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
					) VALUES (
						?, ?, ?, 'defect', 'inbound', ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'), 0) - ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'), 0),
						?, '不良品区', ?, ?
					)`,
					)
					.bind(
						txnCode,
						material_code,
						material_name,
						defect_qty,
						material_code,
						defect_qty,
						material_code,
						defect_code,
						operator || "system",
						remark || `手动登记不良品入库 (${defect_reason || "无原因"})`,
					),
			]);

			return json({ success: true, data: { defect_code } });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// ---- update_defect ----
	if (action === "update_defect") {
		const { id, disposition, remark } = body as {
			id: number;
			disposition: string;
			remark?: string;
		};

		if (!id || !disposition) {
			return json({ success: false, error: "id 和 disposition 为必填项" }, { status: 400 });
		}

		if (!db) {
			try {
				const defect = devDefects.find((d) => d.id === id);
				if (!defect)
					return json({ success: false, error: "不良记录未找到" }, { status: 404 });

				if (defect.disposition !== "待处理") {
					return json(
						{ success: false, error: "该不良品记录已处置，不可重复操作" },
						{ status: 400 },
					);
				}

				defect.disposition = disposition;
				defect.remark = remark ?? defect.remark;
				defect.updated_at = nowStr();

				const qty = parseInt(defect.defect_qty || 0);

				// 1. Deduct from defect stock
				let defectLedger = devInventoryLedger.find(
					(il) =>
						il.material_code === defect.material_code &&
						il.material_type === "defect" &&
						il.warehouse_location === "不良品区",
				);
				const defBefore = defectLedger ? defectLedger.qty_on_hand : 0;
				const defAfter = defBefore - qty;
				if (defectLedger) {
					defectLedger.qty_on_hand = defAfter;
					defectLedger.updated_at = nowStr();
				}

				// Log outbound transaction for defect
				const txnCode1 = genCode("TXN", devInventoryTransactions, "trans_code");
				devInventoryTransactions.push({
					id: Date.now() + Math.floor(Math.random() * 100),
					trans_code: txnCode1,
					material_code: defect.material_code,
					material_name: defect.material_name,
					material_type: "defect",
					trans_type: "outbound",
					qty: qty,
					qty_before: defBefore,
					qty_after: defAfter,
					ref_code: defect.defect_code,
					warehouse_location: "不良品区",
					operator: "QC-Manager",
					remark: `不良处置: ${disposition} 出库`,
					created_at: nowStr(),
				});

				// 2. Perform target stock inbound adjustments
				if (disposition === "返工" || disposition === "已返工") {
					let wipLedger = devInventoryLedger.find(
						(il) =>
							il.material_code === defect.material_code &&
							il.material_type === "wip" &&
							il.warehouse_location === "车间在制品区",
					);
					const wipBefore = wipLedger ? wipLedger.qty_on_hand : 0;
					const wipAfter = wipBefore + qty;
					if (wipLedger) {
						wipLedger.qty_on_hand = wipAfter;
						wipLedger.updated_at = nowStr();
					} else {
						devInventoryLedger.push({
							id: Date.now() + Math.floor(Math.random() * 1000),
							material_code: defect.material_code,
							material_name: defect.material_name,
							material_type: "wip",
							warehouse_location: "车间在制品区",
							qty_on_hand: wipAfter,
							unit: "件",
							updated_at: nowStr(),
						});
					}

					const txnCode2 = genCode("TXN", devInventoryTransactions, "trans_code");
					devInventoryTransactions.push({
						id: Date.now() + Math.floor(Math.random() * 1000),
						trans_code: txnCode2,
						material_code: defect.material_code,
						material_name: defect.material_name,
						material_type: "wip",
						trans_type: "inbound",
						qty: qty,
						qty_before: wipBefore,
						qty_after: wipAfter,
						ref_code: defect.defect_code,
						warehouse_location: "车间在制品区",
						operator: "QC-Manager",
						remark: `不良处置 [${defect.defect_code}] 返工转入在制品`,
						created_at: nowStr(),
					});
				} else if (disposition === "让步接收") {
					let fgLedger = devInventoryLedger.find(
						(il) =>
							il.material_code === defect.material_code &&
							il.material_type === "fg" &&
							il.warehouse_location === "成品区",
					);
					const fgBefore = fgLedger ? fgLedger.qty_on_hand : 0;
					const fgAfter = fgBefore + qty;
					if (fgLedger) {
						fgLedger.qty_on_hand = fgAfter;
						fgLedger.updated_at = nowStr();
					} else {
						devInventoryLedger.push({
							id: Date.now() + Math.floor(Math.random() * 1000),
							material_code: defect.material_code,
							material_name: defect.material_name,
							material_type: "fg",
							warehouse_location: "成品区",
							qty_on_hand: fgAfter,
							unit: "件",
							updated_at: nowStr(),
						});
					}

					// Log Finished Goods Record
					const fgRecordCode = genCode("FG-IN", devFinishedGoods, "record_code");
					devFinishedGoods.push({
						id: Date.now() + Math.floor(Math.random() * 100),
						record_code: fgRecordCode,
						project_id: null,
						project_name: "质量让步接收",
						customer_name: "质量处置",
						material_code: defect.material_code,
						material_name: defect.material_name,
						trans_type: "inbound",
						qty: qty,
						operator: "QC-Manager",
						remark: `不良处置 [${defect.defect_code}] 让步接收完工入库`,
						created_at: nowStr(),
					});

					const txnCode2 = genCode("TXN", devInventoryTransactions, "trans_code");
					devInventoryTransactions.push({
						id: Date.now() + Math.floor(Math.random() * 1000),
						trans_code: txnCode2,
						material_code: defect.material_code,
						material_name: defect.material_name,
						material_type: "fg",
						trans_type: "inbound",
						qty: qty,
						qty_before: fgBefore,
						qty_after: fgAfter,
						ref_code: fgRecordCode,
						warehouse_location: "成品区",
						operator: "QC-Manager",
						remark: `不良处置 [${defect.defect_code}] 让步接收转入成品`,
						created_at: nowStr(),
					});
				}

				return json({ success: true });
			} catch (err) {
				return json({ success: false, error: String(err) }, { status: 500 });
			}
		}

		try {
			const defect = await db
				.prepare("SELECT * FROM defect_record WHERE id = ?")
				.bind(id)
				.first<any>();

			if (!defect) {
				return json({ success: false, error: "不良记录未找到" }, { status: 404 });
			}

			if (defect.disposition !== "待处理") {
				return json(
					{ success: false, error: "该不良品记录已处置，不可重复操作" },
					{ status: 400 },
				);
			}

			const qty = defect.defect_qty;
			const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
			const txnCode1 = `TXN-${today}-DF-${Math.floor(Math.random() * 900) + 100}`;

			const statements = [];

			// 1. Update status
			statements.push(
				db
					.prepare(
						`UPDATE defect_record
					 SET disposition = ?, remark = ?, updated_at = CURRENT_TIMESTAMP
					 WHERE id = ?`,
					)
					.bind(disposition, remark ?? defect.remark, id),
			);

			// 2. Deduct defect stock
			statements.push(
				db
					.prepare(
						`UPDATE inventory_ledger
					 SET qty_on_hand = qty_on_hand - ?, updated_at = CURRENT_TIMESTAMP
					 WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'`,
					)
					.bind(qty, defect.material_code),
			);

			// Log outbound transaction for defect
			statements.push(
				db
					.prepare(
						`INSERT INTO inventory_transaction (
						trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
					) VALUES (
						?, ?, ?, 'defect', 'outbound', ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'), 0) + ?,
						COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'defect' AND warehouse_location = '不良品区'), 0),
						?, '不良品区', 'QC-Manager', ?
					)`,
					)
					.bind(
						txnCode1,
						defect.material_code,
						defect.material_name,
						qty,
						defect.material_code,
						qty,
						defect.material_code,
						defect.defect_code,
						`不良处置: ${disposition} 出库`,
					),
			);

			// 3. Inbound targets
			if (disposition === "返工" || disposition === "已返工") {
				statements.push(
					db
						.prepare(
							`INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at)
						 VALUES (?, ?, 'wip', '车间在制品区', ?, '件', CURRENT_TIMESTAMP)
						 ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
						 qty_on_hand = qty_on_hand + excluded.qty_on_hand,
						 updated_at = CURRENT_TIMESTAMP`,
						)
						.bind(defect.material_code, defect.material_name, qty),
				);

				const txnCode2 = `TXN-${today}-WP-${Math.floor(Math.random() * 900) + 100}`;
				statements.push(
					db
						.prepare(
							`INSERT INTO inventory_transaction (
							trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
						) VALUES (
							?, ?, ?, 'wip', 'inbound', ?,
							COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'wip' AND warehouse_location = '车间在制品区'), 0) - ?,
							COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'wip' AND warehouse_location = '车间在制品区'), 0),
							?, '车间在制品区', 'QC-Manager', ?
						)`,
						)
						.bind(
							txnCode2,
							defect.material_code,
							defect.material_name,
							qty,
							defect.material_code,
							qty,
							defect.material_code,
							defect.defect_code,
							`不良处置 [${defect.defect_code}] 返工转入在制品`,
						),
				);
			} else if (disposition === "让步接收") {
				statements.push(
					db
						.prepare(
							`INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at)
						 VALUES (?, ?, 'fg', '成品区', ?, '件', CURRENT_TIMESTAMP)
						 ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
						 qty_on_hand = qty_on_hand + excluded.qty_on_hand,
						 updated_at = CURRENT_TIMESTAMP`,
						)
						.bind(defect.material_code, defect.material_name, qty),
				);

				const fgSuffix = Math.floor(Math.random() * 900) + 100;
				const fgRecordCode = `FG-IN-${today}-${fgSuffix}`;
				statements.push(
					db
						.prepare(
							`INSERT INTO finished_goods_record (
							record_code, project_id, project_name, customer_name, material_code, material_name, trans_type, qty, operator, remark
						) VALUES (?, NULL, '质量让步接收', '质量处置', ?, ?, 'inbound', ?, 'QC-Manager', ?)`,
						)
						.bind(
							fgRecordCode,
							defect.material_code,
							defect.material_name,
							qty,
							`不良处置 [${defect.defect_code}] 让步接收完工入库`,
						),
				);

				const txnCode2 = `TXN-${today}-FG-${fgSuffix}`;
				statements.push(
					db
						.prepare(
							`INSERT INTO inventory_transaction (
							trans_code, material_code, material_name, material_type, trans_type, qty, qty_before, qty_after, ref_code, warehouse_location, operator, remark
						) VALUES (
							?, ?, ?, 'fg', 'inbound', ?,
							COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'fg' AND warehouse_location = '成品区'), 0) - ?,
							COALESCE((SELECT qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'fg' AND warehouse_location = '成品区'), 0),
							?, '成品区', 'QC-Manager', ?
						)`,
						)
						.bind(
							txnCode2,
							defect.material_code,
							defect.material_name,
							qty,
							defect.material_code,
							qty,
							defect.material_code,
							fgRecordCode,
							`不良处置 [${defect.defect_code}] 让步接收转入成品`,
						),
				);
			}

			await db.batch(statements);
			return json({ success: true });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	return json({ success: false, error: "Unknown action" }, { status: 400 });
};
