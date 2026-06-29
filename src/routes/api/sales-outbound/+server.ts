import {
	devContainers,
	devDeliveryRequirements,
	devFinishedGoods,
	devInventoryLedger,
	devProductContainerStandards,
	devSalesOutboundOrders,
	devVehicleDispatches,
} from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const dateStr = () => new Date().toISOString().slice(0, 10);

type JsonRecord = Record<string, any>;
type CountRow = { count: number };
type VehicleStatusRow = { status: string };
type OutboundOrderRow = {
	outbound_code: string;
	project_name: string;
	customer_name: string;
	material_code: string;
	material_name: string;
	qty: number;
	status: string;
	[key: string]: any;
};

// Helper to generate codes (e.g. OUT-20260611-001)
function generateCode(prefix: string, list: any[], field: string): string {
	const today = dateStr().replace(/-/g, "");
	const pattern = `${prefix}-${today}-`;
	const existing = list
		.map((r) => r[field] as string)
		.filter((c) => c && c.startsWith(pattern))
		.map((c) => parseInt(c.slice(pattern.length), 10))
		.filter((n) => !isNaN(n));
	const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
	return `${pattern}${String(next).padStart(3, "0")}`;
}

// Finished Goods inventory deduction helper
async function deductFGInventory(
	db: any,
	params: {
		project_name: string;
		customer_name: string;
		material_code: string;
		material_name: string;
		qty: number;
		operator: string;
		ref_code: string;
	},
) {
	const today = dateStr().replace(/-/g, "");
	const prefix = "FG-OUT";

	if (!db) {
		const pattern = `${prefix}-${today}-`;
		const existingCodes = devFinishedGoods
			.map((f) => f.record_code)
			.filter((c) => c && c.startsWith(pattern))
			.map((c) => parseInt(c.slice(pattern.length), 10))
			.filter((n) => !isNaN(n));
		const nextSeq = existingCodes.length > 0 ? Math.max(...existingCodes) + 1 : 1;
		const record_code = `${pattern}${String(nextSeq).padStart(3, "0")}`;

		const newId =
			devFinishedGoods.length > 0 ? Math.max(...devFinishedGoods.map((f) => f.id)) + 1 : 1;

		devFinishedGoods.push({
			id: newId,
			record_code,
			project_id: null,
			project_name: params.project_name,
			customer_name: params.customer_name,
			material_code: params.material_code,
			material_name: params.material_name,
			trans_type: "outbound",
			qty: params.qty,
			operator: params.operator,
			remark: `销售出库发货单 ${params.ref_code} 自动扣减成品库存`,
			created_at: nowStr(),
		});

		// Deduct from ledger
		const ledgerItem = devInventoryLedger.find(
			(il) => il.material_code === params.material_code && il.material_type === "fg",
		);
		if (ledgerItem) {
			ledgerItem.qty_on_hand = (ledgerItem.qty_on_hand || 0) - params.qty;
			ledgerItem.updated_at = nowStr();
		} else {
			const nextLId =
				devInventoryLedger.length > 0
					? Math.max(...devInventoryLedger.map((l) => l.id)) + 1
					: 1;
			devInventoryLedger.push({
				id: nextLId,
				material_code: params.material_code,
				material_name: params.material_name,
				material_type: "fg",
				warehouse_location: "成品区",
				qty_on_hand: -params.qty,
				unit: "件",
				updated_at: nowStr(),
			});
		}
	} else {
		// D1 Database mode
		const res = await db
			.prepare("SELECT record_code FROM finished_goods_record WHERE record_code LIKE ?")
			.bind(`${prefix}-${today}-%`)
			.all();
		const seqs = (res.results || [])
			.map((r: any) => parseInt(r.record_code.split("-")[3], 10))
			.filter((n: any) => !isNaN(n));
		const nextSeq = seqs.length > 0 ? Math.max(...seqs) + 1 : 1;
		const record_code = `${prefix}-${today}-${String(nextSeq).padStart(3, "0")}`;

		// Insert Finished Goods Outbound Record
		await db
			.prepare(
				`
			INSERT INTO finished_goods_record (
				record_code, project_name, customer_name, material_code, material_name, 
				trans_type, qty, operator, remark
			) VALUES (?, ?, ?, ?, ?, 'outbound', ?, ?, ?)
		`,
			)
			.bind(
				record_code,
				params.project_name,
				params.customer_name,
				params.material_code,
				params.material_name,
				params.qty,
				params.operator,
				`销售出库发货单 ${params.ref_code} 自动扣减成品库存`,
			)
			.run();

		// Update or Insert inventory ledger
		const ledgerExist = (await db
			.prepare(
				"SELECT id FROM inventory_ledger WHERE material_code = ? AND material_type = 'fg'",
			)
			.bind(params.material_code)
			.first()) as { id: number } | null;

		if (ledgerExist) {
			await db
				.prepare(
					`
				UPDATE inventory_ledger 
				SET qty_on_hand = qty_on_hand - ?, updated_at = CURRENT_TIMESTAMP
				WHERE material_code = ? AND material_type = 'fg'
			`,
				)
				.bind(params.qty, params.material_code)
				.run();
		} else {
			await db
				.prepare(
					`
				INSERT INTO inventory_ledger (material_code, material_name, material_type, warehouse_location, qty_on_hand, unit)
				VALUES (?, ?, 'fg', '成品区', ?, '件')
			`,
				)
				.bind(params.material_code, params.material_name, -params.qty)
				.run();
		}
	}
}

// GET Handler
export const GET: RequestHandler = async ({ url, locals }) => {
	const db = locals.db?.default;
	const type = url.searchParams.get("type") || "all";

	if (!db) {
		const res: any = { success: true };
		if (type === "all" || type === "containers") res.containers = devContainers;
		if (type === "all" || type === "standards") res.standards = devProductContainerStandards;
		if (type === "all" || type === "vehicles") res.vehicles = devVehicleDispatches;
		if (type === "all" || type === "outbounds") {
			res.outbounds = devSalesOutboundOrders.map((o) => {
				const container = devContainers.find((c) => c.container_code === o.container_code);
				return {
					...o,
					container_name: container ? container.container_name : "",
					container_type: container ? container.container_type : "",
				};
			});
		}
		return json(res);
	}

	try {
		const res: any = { success: true };

		if (type === "all" || type === "containers") {
			const containersRes = await db
				.prepare("SELECT * FROM container_master ORDER BY container_code")
				.all();
			res.containers = containersRes.results || [];
		}

		if (type === "all" || type === "standards") {
			const standardsRes = await db
				.prepare("SELECT * FROM product_container_standard ORDER BY material_code")
				.all();
			res.standards = standardsRes.results || [];
		}

		if (type === "all" || type === "vehicles") {
			const vehiclesRes = await db
				.prepare(
					"SELECT * FROM vehicle_dispatch ORDER BY shipping_date DESC, created_at DESC",
				)
				.all();
			res.vehicles = vehiclesRes.results || [];
		}

		if (type === "all" || type === "outbounds") {
			const outboundsRes = await db
				.prepare(
					`
				SELECT o.*, c.container_name, c.container_type 
				FROM sales_outbound_order o 
				LEFT JOIN container_master c ON o.container_code = c.container_code 
				ORDER BY o.outbound_code DESC
			`,
				)
				.all();
			res.outbounds = outboundsRes.results || [];
		}

		return json(res);
	} catch (err: any) {
		throw error(500, `Database query failed: ${err.message}`);
	}
};

// POST Handler
export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as JsonRecord;
	const { action } = body;

	if (!action) {
		throw error(400, "Action is required");
	}

	// 1. SAVE CONTAINER
	if (action === "save_container") {
		const {
			id,
			container_code,
			container_name,
			container_type,
			max_weight,
			dimensions,
			remark,
		} = body;
		if (!container_code || !container_name || !container_type) {
			throw error(400, "Missing required fields for container");
		}

		if (!db) {
			if (id) {
				const idx = devContainers.findIndex((c) => c.id === id);
				if (idx !== -1) {
					devContainers[idx] = {
						...devContainers[idx],
						container_code,
						container_name,
						container_type,
						max_weight,
						dimensions,
						remark,
					};
				}
			} else {
				const exists = devContainers.some((c) => c.container_code === container_code);
				if (exists) throw error(400, `盛具编码 ${container_code} 已存在`);
				const nextId =
					devContainers.length > 0 ? Math.max(...devContainers.map((c) => c.id)) + 1 : 1;
				devContainers.push({
					id: nextId,
					container_code,
					container_name,
					container_type,
					max_weight: max_weight || 0,
					dimensions,
					remark,
				});
			}
			return json({ success: true });
		}

		try {
			if (id) {
				await db
					.prepare(
						`
					UPDATE container_master 
					SET container_code = ?, container_name = ?, container_type = ?, max_weight = ?, dimensions = ?, remark = ?
					WHERE id = ?
				`,
					)
					.bind(
						container_code,
						container_name,
						container_type,
						max_weight || 0,
						dimensions,
						remark,
						id,
					)
					.run();
			} else {
				await db
					.prepare(
						`
					INSERT INTO container_master (container_code, container_name, container_type, max_weight, dimensions, remark)
					VALUES (?, ?, ?, ?, ?, ?)
				`,
					)
					.bind(
						container_code,
						container_name,
						container_type,
						max_weight || 0,
						dimensions,
						remark,
					)
					.run();
			}
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to save container: ${err.message}`);
		}
	}

	// 2. DELETE CONTAINER
	if (action === "delete_container") {
		const { container_code } = body;
		if (!container_code) throw error(400, "Container code is required");

		if (!db) {
			const idx = devContainers.findIndex((c) => c.container_code === container_code);
			if (idx !== -1) devContainers.splice(idx, 1);
			return json({ success: true });
		}

		try {
			await db
				.prepare("DELETE FROM container_master WHERE container_code = ?")
				.bind(container_code)
				.run();
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to delete container: ${err.message}`);
		}
	}

	// 3. SAVE STANDARD
	if (action === "save_standard") {
		const { id, material_code, material_name, container_code, standard_qty, remark } = body;
		if (!material_code || !material_name || !container_code || !standard_qty) {
			throw error(400, "Missing required fields for standard packing qty");
		}

		if (!db) {
			if (id) {
				const idx = devProductContainerStandards.findIndex((s) => s.id === id);
				if (idx !== -1) {
					devProductContainerStandards[idx] = {
						...devProductContainerStandards[idx],
						material_code,
						material_name,
						container_code,
						standard_qty,
						remark,
					};
				}
			} else {
				const exists = devProductContainerStandards.some(
					(s) => s.material_code === material_code && s.container_code === container_code,
				);
				if (exists) throw error(400, `该物料对于此盛具的装箱标准已存在`);
				const nextId =
					devProductContainerStandards.length > 0
						? Math.max(...devProductContainerStandards.map((s) => s.id)) + 1
						: 1;
				devProductContainerStandards.push({
					id: nextId,
					material_code,
					material_name,
					container_code,
					standard_qty,
					remark,
				});
			}
			return json({ success: true });
		}

		try {
			if (id) {
				await db
					.prepare(
						`
					UPDATE product_container_standard 
					SET material_code = ?, material_name = ?, container_code = ?, standard_qty = ?, remark = ?
					WHERE id = ?
				`,
					)
					.bind(material_code, material_name, container_code, standard_qty, remark, id)
					.run();
			} else {
				await db
					.prepare(
						`
					INSERT INTO product_container_standard (material_code, material_name, container_code, standard_qty, remark)
					VALUES (?, ?, ?, ?, ?)
				`,
					)
					.bind(material_code, material_name, container_code, standard_qty, remark)
					.run();
			}
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to save standard: ${err.message}`);
		}
	}

	// 4. DELETE STANDARD
	if (action === "delete_standard") {
		const { id } = body;
		if (!id) throw error(400, "Standard ID is required");

		if (!db) {
			const idx = devProductContainerStandards.findIndex((s) => s.id === id);
			if (idx !== -1) devProductContainerStandards.splice(idx, 1);
			return json({ success: true });
		}

		try {
			await db.prepare("DELETE FROM product_container_standard WHERE id = ?").bind(id).run();
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to delete standard: ${err.message}`);
		}
	}

	// 5. SAVE VEHICLE DISPATCH
	if (action === "save_vehicle") {
		const {
			id,
			license_plate,
			driver_name,
			driver_phone,
			carrier,
			load_weight,
			shipping_date,
			status,
			remark,
		} = body;
		if (!license_plate || !driver_name || !shipping_date) {
			throw error(400, "Missing required fields for vehicle dispatch");
		}

		if (!db) {
			if (id) {
				const idx = devVehicleDispatches.findIndex((v) => v.id === id);
				if (idx !== -1) {
					devVehicleDispatches[idx] = {
						...devVehicleDispatches[idx],
						license_plate,
						driver_name,
						driver_phone,
						carrier,
						load_weight,
						shipping_date,
						status: status || "待发车",
						remark,
					};
				}
			} else {
				const dispatch_code = generateCode("DSP", devVehicleDispatches, "dispatch_code");
				const nextId =
					devVehicleDispatches.length > 0
						? Math.max(...devVehicleDispatches.map((v) => v.id)) + 1
						: 1;
				devVehicleDispatches.push({
					id: nextId,
					dispatch_code,
					license_plate,
					driver_name,
					driver_phone,
					carrier,
					load_weight: load_weight || 0,
					shipping_date,
					status: status || "待发车",
					remark,
				});
			}
			return json({ success: true });
		}

		try {
			if (id) {
				await db
					.prepare(
						`
					UPDATE vehicle_dispatch 
					SET license_plate = ?, driver_name = ?, driver_phone = ?, carrier = ?, load_weight = ?, shipping_date = ?, status = ?, remark = ?
					WHERE id = ?
				`,
					)
					.bind(
						license_plate,
						driver_name,
						driver_phone,
						carrier,
						load_weight || 0,
						shipping_date,
						status || "待发车",
						remark,
						id,
					)
					.run();
			} else {
				const dispatch_code = generateCode("DSP", [], "dispatch_code"); // SQL query placeholder
				// Let's generate it correctly using a SELECT count or similar in SQL
				const todayStr = dateStr().replace(/-/g, "");
				const countRes = (await db
					.prepare(
						"SELECT COUNT(*) as count FROM vehicle_dispatch WHERE dispatch_code LIKE ?",
					)
					.bind(`DSP-${todayStr}-%`)
					.first()) as CountRow | null;
				const nextSeq = (countRes?.count || 0) + 1;
				const genDispatchCode = `DSP-${todayStr}-${String(nextSeq).padStart(3, "0")}`;

				await db
					.prepare(
						`
					INSERT INTO vehicle_dispatch (dispatch_code, license_plate, driver_name, driver_phone, carrier, load_weight, shipping_date, status, remark)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
				`,
					)
					.bind(
						genDispatchCode,
						license_plate,
						driver_name,
						driver_phone,
						carrier,
						load_weight || 0,
						shipping_date,
						status || "待发车",
						remark,
					)
					.run();
			}
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to save vehicle: ${err.message}`);
		}
	}

	// 6. DELETE VEHICLE
	if (action === "delete_vehicle") {
		const { dispatch_code } = body;
		if (!dispatch_code) throw error(400, "Dispatch code is required");

		if (!db) {
			const idx = devVehicleDispatches.findIndex((v) => v.dispatch_code === dispatch_code);
			if (idx !== -1) devVehicleDispatches.splice(idx, 1);
			// Set associated outbounds to null dispatch
			devSalesOutboundOrders.forEach((o) => {
				if (o.dispatch_code === dispatch_code) {
					o.dispatch_code = null;
					if (o.status === "运输中") o.status = "已发货";
				}
			});
			return json({ success: true });
		}

		try {
			await db
				.prepare("DELETE FROM vehicle_dispatch WHERE dispatch_code = ?")
				.bind(dispatch_code)
				.run();
			await db
				.prepare(
					"UPDATE sales_outbound_order SET dispatch_code = NULL, status = '待发货' WHERE dispatch_code = ? AND status = '运输中'",
				)
				.bind(dispatch_code)
				.run();
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to delete vehicle: ${err.message}`);
		}
	}

	// 7. CREATE OUTBOUND ORDER
	if (action === "create_outbound") {
		const {
			delivery_code,
			customer_name,
			project_name,
			material_code,
			material_name,
			qty,
			container_code,
			container_qty,
			operator,
			remark,
		} = body;
		if (!delivery_code || !material_code || !qty || !container_code || !container_qty) {
			throw error(400, "Missing required fields for outbound order creation");
		}

		if (!db) {
			const outbound_code = generateCode("OUT", devSalesOutboundOrders, "outbound_code");
			const nextId =
				devSalesOutboundOrders.length > 0
					? Math.max(...devSalesOutboundOrders.map((o) => o.id)) + 1
					: 1;

			const newOrder = {
				id: nextId,
				outbound_code,
				dispatch_code: null,
				delivery_code,
				customer_name,
				project_name,
				material_code,
				material_name,
				qty,
				container_code,
				container_qty,
				status: "待发货",
				print_status: "未打印",
				outbound_date: null,
				operator: operator || "system",
				remark,
				created_at: nowStr(),
			};
			devSalesOutboundOrders.push(newOrder);

			// Update delivery requirement status
			const dr = devDeliveryRequirements.find((d) => d.delivery_code === delivery_code);
			if (dr) {
				dr.status = "已交付";
			}

			return json({ success: true, data: newOrder });
		}

		try {
			// Generate outbound code
			const todayStr = dateStr().replace(/-/g, "");
			const countRes = (await db
				.prepare(
					"SELECT COUNT(*) as count FROM sales_outbound_order WHERE outbound_code LIKE ?",
				)
				.bind(`OUT-${todayStr}-%`)
				.first()) as CountRow | null;
			const nextSeq = (countRes?.count || 0) + 1;
			const outbound_code = `OUT-${todayStr}-${String(nextSeq).padStart(3, "0")}`;

			await db
				.prepare(
					`
				INSERT INTO sales_outbound_order (
					outbound_code, dispatch_code, delivery_code, customer_name, project_name, 
					material_code, material_name, qty, container_code, container_qty, 
					status, print_status, outbound_date, operator, remark
				) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, '待发货', '未打印', NULL, ?, ?)
			`,
				)
				.bind(
					outbound_code,
					delivery_code,
					customer_name,
					project_name,
					material_code,
					material_name,
					qty,
					container_code,
					container_qty,
					operator || "system",
					remark || "",
				)
				.run();

			// Update delivery requirement
			await db
				.prepare(
					"UPDATE delivery_requirement SET status = '已交付' WHERE delivery_code = ?",
				)
				.bind(delivery_code)
				.run();

			return json({ success: true, data: { outbound_code } });
		} catch (err: any) {
			throw error(500, `Failed to create outbound: ${err.message}`);
		}
	}

	// 8. ASSIGN VEHICLE TO OUTBOUNDS
	if (action === "assign_vehicle") {
		const { outbound_codes, dispatch_code, operator } = body;
		if (!outbound_codes || !Array.isArray(outbound_codes) || outbound_codes.length === 0) {
			throw error(400, "Outbound codes are required");
		}

		if (!db) {
			const vehicle = devVehicleDispatches.find((v) => v.dispatch_code === dispatch_code);
			const isTransit = vehicle ? vehicle.status === "在途" : false;
			const isSigned = vehicle ? vehicle.status === "已签收" : false;
			const nextStatus = isSigned ? "已签收" : isTransit ? "运输中" : "已发货";

			for (const code of outbound_codes) {
				const order = devSalesOutboundOrders.find((o) => o.outbound_code === code);
				if (order) {
					const prevStatus = order.status;
					order.dispatch_code = dispatch_code || null;
					order.status = nextStatus;
					if (order.outbound_date === null) {
						order.outbound_date = dateStr();
					}
					// Inventory deduction if transitioning from 待发货 to a shipping status
					if (
						prevStatus === "待发货" &&
						(nextStatus === "已发货" ||
							nextStatus === "运输中" ||
							nextStatus === "已签收")
					) {
						await deductFGInventory(null, {
							project_name: order.project_name,
							customer_name: order.customer_name,
							material_code: order.material_code,
							material_name: order.material_name,
							qty: order.qty,
							operator: operator || "system",
							ref_code: order.outbound_code,
						});
					}
				}
			}
			return json({ success: true });
		}

		try {
			const vehicle = (await db
				.prepare("SELECT status FROM vehicle_dispatch WHERE dispatch_code = ?")
				.bind(dispatch_code)
				.first()) as VehicleStatusRow | null;
			const vehicleStatus = vehicle ? vehicle.status : "待发车";
			const nextStatus =
				vehicleStatus === "已签收"
					? "已签收"
					: vehicleStatus === "在途"
						? "运输中"
						: "已发货";

			for (const code of outbound_codes) {
				const order = (await db
					.prepare("SELECT * FROM sales_outbound_order WHERE outbound_code = ?")
					.bind(code)
					.first()) as OutboundOrderRow | null;
				if (order) {
					const prevStatus = order.status;
					await db
						.prepare(
							`
						UPDATE sales_outbound_order 
						SET dispatch_code = ?, status = ?, outbound_date = COALESCE(outbound_date, ?)
						WHERE outbound_code = ?
					`,
						)
						.bind(dispatch_code || null, nextStatus, dateStr(), code)
						.run();

					if (
						prevStatus === "待发货" &&
						(nextStatus === "已发货" ||
							nextStatus === "运输中" ||
							nextStatus === "已签收")
					) {
						await deductFGInventory(db, {
							project_name: order.project_name,
							customer_name: order.customer_name,
							material_code: order.material_code,
							material_name: order.material_name,
							qty: order.qty,
							operator: operator || "system",
							ref_code: order.outbound_code,
						});
					}
				}
			}
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to assign vehicle: ${err.message}`);
		}
	}

	// 9. UPDATE OUTBOUND ORDER STATUS
	if (action === "update_outbound_status") {
		const { outbound_code, status, operator } = body;
		if (!outbound_code || !status) throw error(400, "Outbound code and status are required");

		if (!db) {
			const order = devSalesOutboundOrders.find((o) => o.outbound_code === outbound_code);
			if (!order) throw error(404, "Outbound order not found");
			const prevStatus = order.status;
			order.status = status;
			if (status !== "待发货" && order.outbound_date === null) {
				order.outbound_date = dateStr();
			}

			// Inventory deduction if status transitions to shipped
			if (
				prevStatus === "待发货" &&
				(status === "已发货" || status === "运输中" || status === "已签收")
			) {
				await deductFGInventory(null, {
					project_name: order.project_name,
					customer_name: order.customer_name,
					material_code: order.material_code,
					material_name: order.material_name,
					qty: order.qty,
					operator: operator || "system",
					ref_code: order.outbound_code,
				});
			}
			return json({ success: true });
		}

		try {
			const order = (await db
				.prepare("SELECT * FROM sales_outbound_order WHERE outbound_code = ?")
				.bind(outbound_code)
				.first()) as OutboundOrderRow | null;
			if (!order) throw error(404, "Outbound order not found");
			const prevStatus = order.status;

			await db
				.prepare(
					`
				UPDATE sales_outbound_order 
				SET status = ?, outbound_date = COALESCE(outbound_date, ?) 
				WHERE outbound_code = ?
			`,
				)
				.bind(status, dateStr(), outbound_code)
				.run();

			if (
				prevStatus === "待发货" &&
				(status === "已发货" || status === "运输中" || status === "已签收")
			) {
				await deductFGInventory(db, {
					project_name: order.project_name,
					customer_name: order.customer_name,
					material_code: order.material_code,
					material_name: order.material_name,
					qty: order.qty,
					operator: operator || "system",
					ref_code: order.outbound_code,
				});
			}
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to update status: ${err.message}`);
		}
	}

	// 10. MARK PRINTED
	if (action === "print_outbound") {
		const { outbound_code } = body;
		if (!outbound_code) throw error(400, "Outbound code is required");

		if (!db) {
			const order = devSalesOutboundOrders.find((o) => o.outbound_code === outbound_code);
			if (order) order.print_status = "已打印";
			return json({ success: true });
		}

		try {
			await db
				.prepare(
					"UPDATE sales_outbound_order SET print_status = '已打印' WHERE outbound_code = ?",
				)
				.bind(outbound_code)
				.run();
			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to mark printed: ${err.message}`);
		}
	}

	// 11. UPDATE DISPATCH VEHICLE STATUS
	if (action === "update_vehicle_status") {
		const { dispatch_code, status, operator } = body;
		if (!dispatch_code || !status) throw error(400, "Dispatch code and status are required");

		if (!db) {
			const vehicle = devVehicleDispatches.find((v) => v.dispatch_code === dispatch_code);
			if (vehicle) {
				vehicle.status = status;

				// Sync outbound orders
				const nextOutboundStatus =
					status === "已签收" ? "已签收" : status === "在途" ? "运输中" : "已发货";
				devSalesOutboundOrders.forEach(async (o) => {
					if (o.dispatch_code === dispatch_code) {
						const prev = o.status;
						o.status = nextOutboundStatus;
						if (o.outbound_date === null) {
							o.outbound_date = dateStr();
						}
						if (
							prev === "待发货" &&
							(nextOutboundStatus === "已发货" ||
								nextOutboundStatus === "运输中" ||
								nextOutboundStatus === "已签收")
						) {
							await deductFGInventory(null, {
								project_name: o.project_name,
								customer_name: o.customer_name,
								material_code: o.material_code,
								material_name: o.material_name,
								qty: o.qty,
								operator: operator || "system",
								ref_code: o.outbound_code,
							});
						}
					}
				});
			}
			return json({ success: true });
		}

		try {
			await db
				.prepare("UPDATE vehicle_dispatch SET status = ? WHERE dispatch_code = ?")
				.bind(status, dispatch_code)
				.run();

			// Sync outbound orders
			const nextOutboundStatus =
				status === "已签收" ? "已签收" : status === "在途" ? "运输中" : "已发货";
			const outbounds = await db
				.prepare("SELECT * FROM sales_outbound_order WHERE dispatch_code = ?")
				.bind(dispatch_code)
				.all();
			const list = (outbounds.results || []) as OutboundOrderRow[];

			for (const order of list) {
				const prev = order.status;
				await db
					.prepare(
						`
					UPDATE sales_outbound_order 
					SET status = ?, outbound_date = COALESCE(outbound_date, ?) 
					WHERE outbound_code = ?
				`,
					)
					.bind(nextOutboundStatus, dateStr(), order.outbound_code)
					.run();

				if (
					prev === "待发货" &&
					(nextOutboundStatus === "已发货" ||
						nextOutboundStatus === "运输中" ||
						nextOutboundStatus === "已签收")
				) {
					await deductFGInventory(db, {
						project_name: order.project_name,
						customer_name: order.customer_name,
						material_code: order.material_code,
						material_name: order.material_name,
						qty: order.qty,
						operator: operator || "system",
						ref_code: order.outbound_code,
					});
				}
			}

			return json({ success: true });
		} catch (err: any) {
			throw error(500, `Failed to update vehicle status: ${err.message}`);
		}
	}

	return json({ success: false, error: "Action not supported" }, { status: 400 });
};
