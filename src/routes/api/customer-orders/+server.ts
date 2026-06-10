import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { devDemands, devMaterials, devInbounds } from "$lib/server/devStore";

export const GET: RequestHandler = async ({ url, locals }) => {
	const db = locals.db?.default;
	const executionCode = url.searchParams.get("execution_code");
	const type = url.searchParams.get("type");

	// Case 0: Fetch all warehouse data (materials & inbounds) in one request
	if (type === "all_warehouse_data") {
		if (!db) {
			const materials = devMaterials.map(m => {
				const eo = devDemands.flatMap(d => d.pushes.map((p: any) => ({ ...p, project: d.project, customer: d.customer })))
					.find(p => p.orderCode === m.execution_code);
				return {
					...m,
					project_name: eo ? eo.project : "",
					customer_name: eo ? eo.customer : ""
				};
			});
			const inbounds = [...devInbounds];
			return json({ success: true, data: { materials, inbounds } });
		}

		try {
			const materialsRes = await db.prepare(`
				SELECT 
					eom.*,
					fd.project_name,
					fd.customer_name
				FROM execution_order_material eom
				LEFT JOIN execution_order eo ON eom.execution_code = eo.execution_code
				LEFT JOIN forecast_demand fd ON eo.forecast_demand_id = fd.id
			`).all<any>();

			const inboundsRes = await db.prepare(
				"SELECT * FROM purchase_inbound ORDER BY created_at DESC"
			).all<any>();

			return json({
				success: true,
				data: {
					materials: materialsRes.results || [],
					inbounds: inboundsRes.results || []
				}
			});
		} catch (err: any) {
			throw error(500, `Database error: ${err.message}`);
		}
	}

	// Case 1: Fetch details (materials & inbounds) for a specific EO
	if (executionCode) {
		if (!db) {
			const materials = devMaterials.filter(m => m.execution_code === executionCode);
			const inbounds = devInbounds.filter(i => i.execution_code === executionCode);
			return json({ success: true, data: { materials, inbounds } });
		}

		try {
			const materialsRes = await db.prepare(
				"SELECT * FROM execution_order_material WHERE execution_code = ?"
			).bind(executionCode).all<any>();

			const inboundsRes = await db.prepare(
				"SELECT * FROM purchase_inbound WHERE execution_code = ? ORDER BY created_at DESC"
			).bind(executionCode).all<any>();

			return json({
				success: true,
				data: {
					materials: materialsRes.results || [],
					inbounds: inboundsRes.results || []
				}
			});
		} catch (err: any) {
			throw error(500, `Database error: ${err.message}`);
		}
	}

	// Case 2: Fetch all execution orders (list ledger)
	if (!db) {
		const orders: any[] = [];
		devDemands.forEach(d => {
			d.pushes.forEach((p: any) => {
				// Find material to determine status
				const mat = devMaterials.find(m => m.execution_code === p.orderCode);
				let status = 1; // 1: 已生成
				if (mat) {
					if (mat.inbound_qty >= mat.required_qty) {
						status = 3; // 3: 已入库
					} else if (mat.inbound_qty > 0 || mat.status === "在途") {
						status = 2; // 2: 催料中 / 部分入库
					}
				}
				orders.push({
					execution_code: p.orderCode,
					forecast_code: d.code,
					push_qty: p.quantity,
					pushed_at: p.createdAt ? p.createdAt + " 10:00:00" : "",
					pushed_by: "system",
					project_name: d.project,
					customer_name: d.customer,
					material_name: d.materialName,
					material_code: d.materialCode,
					status
				});
			});
		});
		// Sort by pushed_at descending
		orders.sort((a, b) => b.execution_code.localeCompare(a.execution_code));
		return json({ success: true, data: orders });
	}

	try {
		// Join forecast_demand to display product details on the list page
		const ordersRes = await db.prepare(`
			SELECT 
				eo.execution_code,
				eo.forecast_code,
				eo.push_qty,
				eo.pushed_at,
				eo.pushed_by,
				fd.project_name,
				fd.customer_name,
				fd.material_name,
				fd.material_code,
				eo.status
			FROM execution_order eo
			LEFT JOIN forecast_demand fd ON eo.forecast_demand_id = fd.id
			ORDER BY eo.execution_code DESC
		`).all<any>();

		const orders = ordersRes.results || [];

		// Query materials to dynamically align execution order status with warehousing progress
		for (const order of orders) {
			const mat = await db.prepare(
				"SELECT required_qty, inbound_qty, status FROM execution_order_material WHERE execution_code = ?"
			).bind(order.execution_code).first<any>();
			
			if (mat) {
				let nextStatus = 1; // 1: 已生成
				if (mat.inbound_qty >= mat.required_qty) {
					nextStatus = 3; // 3: 已入库
				} else if (mat.inbound_qty > 0 || mat.status === "在途") {
					nextStatus = 2; // 2: 催料中
				}

				if (order.status !== nextStatus) {
					order.status = nextStatus;
					await db.prepare(
						"UPDATE execution_order SET status = ? WHERE execution_code = ?"
					).bind(nextStatus, order.execution_code).run();
				}
			}
		}

		return json({ success: true, data: orders });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { execution_code, material_code, status, estimated_arrival } = body;

	if (!execution_code || !material_code) {
		throw error(400, "Missing required fields");
	}

	if (!db) {
		const idx = devMaterials.findIndex(
			m => m.execution_code === execution_code && m.material_code === material_code
		);
		if (idx !== -1) {
			if (status !== undefined) devMaterials[idx].status = status;
			if (estimated_arrival !== undefined) devMaterials[idx].estimated_arrival = estimated_arrival;
		}
		return json({ success: true });
	}

	try {
		await db.prepare(`
			UPDATE execution_order_material 
			SET status = ?, estimated_arrival = ? 
			WHERE execution_code = ? AND material_code = ?
		`).bind(status, estimated_arrival, execution_code, material_code).run();

		// Trigger check to update parent EO status if status transitions
		const mat = await db.prepare(
			"SELECT required_qty, inbound_qty, status FROM execution_order_material WHERE execution_code = ?"
		).bind(execution_code).first<any>();
		
		if (mat) {
			let nextStatus = 1;
			if (mat.inbound_qty >= mat.required_qty) {
				nextStatus = 3; // 3: 已入库
			} else if (mat.inbound_qty > 0 || mat.status === "在途") {
				nextStatus = 2; // 2: 催料中
			}
			await db.prepare(
				"UPDATE execution_order SET status = ? WHERE execution_code = ?"
			).bind(nextStatus, execution_code).run();
		}

		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
