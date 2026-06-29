import { devDemands, ensureEOMaterials } from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { demands, pushed_by } = body; // demands is an array of { code: string, quantity: number }

	if (!demands || !Array.isArray(demands) || demands.length === 0) {
		throw error(400, "Missing demands to push");
	}

	if (!db) {
		console.warn(
			"D1 database binding 'DB' not found. Performing push on local in-memory mock.",
		);
		for (const p of demands) {
			const demand = devDemands.find((d) => d.code === p.code);
			if (!demand) continue;

			const orderCode = `${demand.code}-EO${String(demand.pushes.length + 1).padStart(2, "0")}`;
			demand.pushes.push({
				orderCode,
				quantity: p.quantity,
				createdAt: new Date().toISOString().slice(0, 10),
			});
			demand.manuallyClosed = false;

			// Initialize mock material requirements
			ensureEOMaterials(orderCode, demand.materialCode, p.quantity);
		}
		return json({ success: true });
	}

	try {
		for (const p of demands) {
			// 1. Query current demand
			const demand = await db
				.prepare("SELECT * FROM forecast_demand WHERE demand_code = ?")
				.bind(p.code)
				.first<any>();
			if (!demand) {
				continue;
			}

			// 2. Count existing orders
			const countRes = await db
				.prepare(
					"SELECT COUNT(*) as count FROM execution_order WHERE forecast_demand_id = ?",
				)
				.bind(demand.id)
				.first<any>();
			const count = countRes?.count || 0;

			// 3. Generate execution_code
			const orderCode = `${demand.demand_code}-EO${String(count + 1).padStart(2, "0")}`;

			// 4. Insert execution_order
			await db
				.prepare(
					`INSERT INTO execution_order (
					execution_code, forecast_demand_id, forecast_code, push_qty, status, pushed_by
				) VALUES (?, ?, ?, ?, 1, ?)`,
				)
				.bind(orderCode, demand.id, demand.demand_code, p.quantity, pushed_by || "system")
				.run();

			// Generate material profile requirement for D1 by querying BOM dynamically
			const materialCode = demand.material_code;
			const bomItems = await db
				.prepare(
					`SELECT b.usage_per_unit, rm.material_code as profile_code, rm.material_name as profile_name
				 FROM material_product_bom b
				 JOIN raw_material rm ON b.material_id = rm.id
				 WHERE b.product_material_code = ?`,
				)
				.bind(materialCode)
				.all<any>();

			if (bomItems?.results && bomItems.results.length > 0) {
				for (const bomItem of bomItems.results) {
					await db
						.prepare(
							`INSERT INTO execution_order_material (
							execution_code, material_code, material_name, required_qty, estimated_arrival, status, inbound_qty
						) VALUES (?, ?, ?, ?, ?, '待催办', 0)`,
						)
						.bind(
							orderCode,
							bomItem.profile_code,
							bomItem.profile_name,
							p.quantity,
							new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
						)
						.run();
				}
			} else {
				// Fallback generic profile
				await db
					.prepare(
						`INSERT INTO execution_order_material (
						execution_code, material_code, material_name, required_qty, estimated_arrival, status, inbound_qty
					) VALUES (?, 'PROF-GEN-999', '通用生产型材', ?, ?, '待催办', 0)`,
					)
					.bind(
						orderCode,
						p.quantity,
						new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
					)
					.run();
			}

			// 5. Update forecast_demand pushed_qty and status
			const nextPushedQty = demand.pushed_qty + p.quantity;
			const nextStatus = nextPushedQty >= demand.estimated_qty ? 3 : 2; // 3 is auto closed, 2 is partially pushed

			await db
				.prepare(
					"UPDATE forecast_demand SET pushed_qty = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
				)
				.bind(nextPushedQty, nextStatus, demand.id)
				.run();
		}

		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
