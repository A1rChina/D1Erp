import { devDemands, devInbounds, devMaterials } from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

type MaterialProgress = {
	required_qty: number;
	inbound_qty: number;
	status: string;
};

function deriveExecutionStatus(materials: MaterialProgress[]) {
	if (materials.length === 0) return 1;

	const isSatisfied = (m: MaterialProgress) =>
		Number(m.inbound_qty || 0) >= Number(m.required_qty || 0);
	if (materials.every(isSatisfied)) return 3;

	const hasProgress = materials.some(
		(m) =>
			Number(m.inbound_qty || 0) > 0 ||
			m.status === "在途" ||
			m.status === "部分到货" ||
			m.status === "已到货",
	);

	return hasProgress ? 2 : 1;
}

function normalizeManualMaterialStatus(material: MaterialProgress, nextStatus: string) {
	if (nextStatus !== "已到货") return nextStatus;
	if (Number(material.inbound_qty || 0) >= Number(material.required_qty || 0)) return "已到货";
	return Number(material.inbound_qty || 0) > 0 ? "部分到货" : "在途";
}

export const GET: RequestHandler = async ({ url, locals }) => {
	const db = locals.db?.default;
	const executionCode = url.searchParams.get("execution_code");
	const type = url.searchParams.get("type");

	// Case 0: Fetch all warehouse data (materials & inbounds) in one request
	if (type === "all_warehouse_data") {
		if (!db) {
			const materials = devMaterials.map((m) => {
				const eo = devDemands
					.flatMap((d) =>
						d.pushes.map((p: any) => ({
							...p,
							project: d.project,
							customer: d.customer,
						})),
					)
					.find((p) => p.orderCode === m.execution_code);
				return {
					...m,
					project_name: eo ? eo.project : "",
					customer_name: eo ? eo.customer : "",
				};
			});
			const inbounds = [...devInbounds];
			return json({ success: true, data: { materials, inbounds } });
		}

		try {
			const materialsRes = await db
				.prepare(
					`
				SELECT 
					eom.*,
					fd.project_name,
					fd.customer_name
				FROM execution_order_material eom
				LEFT JOIN execution_order eo ON eom.execution_code = eo.execution_code
				LEFT JOIN forecast_demand fd ON eo.forecast_demand_id = fd.id
			`,
				)
				.all<any>();

			const inboundsRes = await db
				.prepare("SELECT * FROM purchase_inbound ORDER BY created_at DESC")
				.all<any>();

			return json({
				success: true,
				data: {
					materials: materialsRes.results || [],
					inbounds: inboundsRes.results || [],
				},
			});
		} catch (err: any) {
			throw error(500, `Database error: ${err.message}`);
		}
	}

	// Case 1: Fetch details (materials & inbounds) for a specific EO
	if (executionCode) {
		if (!db) {
			const materials = devMaterials
				.filter((m) => m.execution_code === executionCode)
				.map((m) => ({
					...m,
					is_shared:
						m.is_shared !== undefined
							? m.is_shared
							: m.material_code.includes("GEN") || m.material_name.includes("共用")
								? 1
								: 0,
				}));
			const inbounds = devInbounds.filter((i) => i.execution_code === executionCode);
			return json({ success: true, data: { materials, inbounds } });
		}

		try {
			const materialsRes = await db
				.prepare(
					`
				SELECT eom.*, IFNULL(rm.is_shared, 0) as is_shared
				FROM execution_order_material eom
				LEFT JOIN raw_material rm ON eom.material_code = rm.material_code
				WHERE eom.execution_code = ?
			`,
				)
				.bind(executionCode)
				.all<any>();

			const inboundsRes = await db
				.prepare(
					"SELECT * FROM purchase_inbound WHERE execution_code = ? ORDER BY created_at DESC",
				)
				.bind(executionCode)
				.all<any>();

			return json({
				success: true,
				data: {
					materials: materialsRes.results || [],
					inbounds: inboundsRes.results || [],
				},
			});
		} catch (err: any) {
			throw error(500, `Database error: ${err.message}`);
		}
	}

	// Case 2: Fetch all execution orders (list ledger)
	if (!db) {
		const orders: any[] = [];
		devDemands.forEach((d) => {
			d.pushes.forEach((p: any) => {
				const orderMaterials = devMaterials.filter((m) => m.execution_code === p.orderCode);
				const status = deriveExecutionStatus(orderMaterials);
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
					status,
				});
			});
		});
		// Sort by pushed_at descending
		orders.sort((a, b) => b.execution_code.localeCompare(a.execution_code));
		return json({ success: true, data: orders });
	}

	try {
		// Join forecast_demand to display product details on the list page
		const ordersRes = await db
			.prepare(
				`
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
		`,
			)
			.all<any>();

		const orders = ordersRes.results || [];

		// Query materials to dynamically align execution order status with warehousing progress
		for (const order of orders) {
			const materialsRes = await db
				.prepare(
					"SELECT required_qty, inbound_qty, status FROM execution_order_material WHERE execution_code = ?",
				)
				.bind(order.execution_code)
				.all<MaterialProgress>();
			const nextStatus = deriveExecutionStatus(materialsRes.results || []);

			if (order.status !== nextStatus) {
				order.status = nextStatus;
				await db
					.prepare("UPDATE execution_order SET status = ? WHERE execution_code = ?")
					.bind(nextStatus, order.execution_code)
					.run();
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
			(m) => m.execution_code === execution_code && m.material_code === material_code,
		);
		if (idx !== -1) {
			if (status !== undefined) {
				devMaterials[idx].status = normalizeManualMaterialStatus(devMaterials[idx], status);
			}
			if (estimated_arrival !== undefined)
				devMaterials[idx].estimated_arrival = estimated_arrival;
		}
		return json({ success: true });
	}

	try {
		const currentMaterial = await db
			.prepare(
				"SELECT required_qty, inbound_qty, status FROM execution_order_material WHERE execution_code = ? AND material_code = ?",
			)
			.bind(execution_code, material_code)
			.first<MaterialProgress>();

		if (!currentMaterial) {
			throw error(404, "Material requirement not found");
		}

		const nextMaterialStatus = normalizeManualMaterialStatus(currentMaterial, status);

		await db
			.prepare(
				`
			UPDATE execution_order_material 
			SET status = ?, estimated_arrival = ? 
			WHERE execution_code = ? AND material_code = ?
		`,
			)
			.bind(nextMaterialStatus, estimated_arrival, execution_code, material_code)
			.run();

		// Trigger check to update parent EO status if status transitions
		const materialsRes = await db
			.prepare(
				"SELECT required_qty, inbound_qty, status FROM execution_order_material WHERE execution_code = ?",
			)
			.bind(execution_code)
			.all<MaterialProgress>();
		const nextStatus = deriveExecutionStatus(materialsRes.results || []);
		await db
			.prepare("UPDATE execution_order SET status = ? WHERE execution_code = ?")
			.bind(nextStatus, execution_code)
			.run();

		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
