import { devDemands, getMockLineage, updateDevDemands } from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals }) => {
	const db = locals.db?.default;

	if (!db) {
		console.warn("D1 database binding 'DB' not found. Falling back to local in-memory mock.");
		return json(devDemands);
	}

	try {
		const demandsRes = await db
			.prepare("SELECT * FROM forecast_demand ORDER BY created_at DESC")
			.all();
		const ordersRes = await db
			.prepare("SELECT * FROM execution_order ORDER BY pushed_at DESC")
			.all();

		const dbDemands = demandsRes.results || [];
		const dbOrders = ordersRes.results || [];

		const demands = dbDemands.map((d: any) => {
			const pushes = dbOrders
				.filter((o: any) => o.forecast_demand_id === d.id)
				.map((o: any) => ({
					orderCode: o.execution_code,
					quantity: o.push_qty,
					createdAt: o.pushed_at ? o.pushed_at.slice(0, 10) : "",
				}));

			return {
				id: d.id,
				code: d.demand_code,
				project: d.project_name,
				customer: d.customer_name,
				materialName: d.material_name,
				materialCode: d.material_code,
				quantity: d.estimated_qty,
				yearWeek: d.demand_year_week,
				manuallyClosed: d.status === 4,
				pushes,
			};
		});

		return json(demands);
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;

	const { code, project, customer, materialCode, materialName, quantity, yearWeek, editingCode } =
		body;

	if (!project || !customer || !materialCode || !materialName || !yearWeek || !quantity) {
		throw error(400, "Missing required fields");
	}

	if (!db) {
		console.warn(
			"D1 database binding 'DB' not found. Performing write to local in-memory mock.",
		);
		if (editingCode) {
			const idx = devDemands.findIndex((d) => d.code === editingCode);
			if (idx !== -1) {
				devDemands[idx] = {
					...devDemands[idx],
					code,
					project,
					customer,
					materialCode,
					materialName,
					quantity,
					yearWeek,
				};
			}
		} else {
			devDemands.unshift({
				id: Date.now(),
				code,
				project,
				customer,
				materialCode,
				materialName,
				quantity,
				yearWeek,
				pushes: [],
				manuallyClosed: false,
			});
		}
		return json({ success: true });
	}

	try {
		if (editingCode) {
			// Update existing demand
			// Get current status to see if it's manually closed or needs recalculating
			const existing = await db
				.prepare("SELECT * FROM forecast_demand WHERE demand_code = ?")
				.bind(editingCode)
				.first<any>();
			if (!existing) {
				throw error(404, "Forecast demand not found");
			}

			// If quantity changed, recalculate status (e.g. if estimated_qty >= pushed_qty)
			let status = existing.status;
			if (status !== 4) {
				// Not manually closed
				if (existing.pushed_qty >= quantity) {
					status = 3; // auto closed
				} else if (existing.pushed_qty > 0) {
					status = 2; // partially pushed
				} else {
					status = 1; // not pushed
				}
			}

			await db
				.prepare(
					`UPDATE forecast_demand SET 
					demand_code = ?, project_name = ?, customer_name = ?, 
					material_code = ?, material_name = ?, demand_year_week = ?, 
					estimated_qty = ?, status = ?, updated_at = CURRENT_TIMESTAMP
				WHERE demand_code = ?`,
				)
				.bind(
					code,
					project,
					customer,
					materialCode,
					materialName,
					yearWeek,
					quantity,
					status,
					editingCode,
				)
				.run();

			// Also update execution_order redundant forecast_code
			await db
				.prepare(
					"UPDATE execution_order SET forecast_code = ? WHERE forecast_demand_id = ?",
				)
				.bind(code, existing.id)
				.run();
		} else {
			// Create new demand
			await db
				.prepare(
					`INSERT INTO forecast_demand (
					demand_code, project_name, customer_name, material_code, material_name, 
					demand_year_week, estimated_qty, pushed_qty, status, create_by
				) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 'system')`,
				)
				.bind(code, project, customer, materialCode, materialName, yearWeek, quantity)
				.run();
		}

		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const { codes } = (await request.json()) as any;

	if (!codes || !Array.isArray(codes)) {
		throw error(400, "Missing codes to delete");
	}

	if (!db) {
		console.warn(
			"D1 database binding 'DB' not found. Performing delete on local in-memory mock.",
		);
		for (const code of codes) {
			const mockLineage = getMockLineage(code);
			if (mockLineage.orders.length > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的执行订单，请先删除关联的执行订单。`,
				);
			}
			if (mockLineage.plans.length > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的生产计划，请先删除关联的生产计划。`,
				);
			}
			if (mockLineage.mes.length > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的 MES 报工，请先删除关联的 MES 报工。`,
				);
			}
			if (mockLineage.wms.length > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的 WMS 销售出库，请先删除关联的 WMS 销售出库。`,
				);
			}
		}
		const codesSet = new Set(codes);
		updateDevDemands(devDemands.filter((d) => !codesSet.has(d.code)));
		return json({ success: true });
	}

	try {
		for (const code of codes) {
			// Check if any associated records exist:
			// 1. execution_order
			const eo = await db
				.prepare("SELECT COUNT(*) AS count FROM execution_order WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (eo && eo.count > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的执行订单，请先删除关联的执行订单。`,
				);
			}
			// 2. production_plan
			const pp = await db
				.prepare("SELECT COUNT(*) AS count FROM production_plan WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (pp && pp.count > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的生产计划，请先删除关联的生产计划。`,
				);
			}
			// 3. mes_reporting
			const mes = await db
				.prepare("SELECT COUNT(*) AS count FROM mes_reporting WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (mes && mes.count > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的 MES 报工，请先删除关联的 MES 报工。`,
				);
			}
			// 4. wms_outbound
			const wms = await db
				.prepare("SELECT COUNT(*) AS count FROM wms_outbound WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (wms && wms.count > 0) {
				throw error(
					400,
					`无法删除 Forecast 需求「${code}」：存在关联的 WMS 销售出库，请先删除关联的 WMS 销售出库。`,
				);
			}
		}

		// Cascade delete matching lineage records
		const statements = codes.flatMap((code) => [
			db.prepare("DELETE FROM forecast_demand WHERE demand_code = ?").bind(code),
			db.prepare("DELETE FROM production_plan WHERE forecast_code = ?").bind(code),
			db.prepare("DELETE FROM mes_reporting WHERE forecast_code = ?").bind(code),
			db.prepare("DELETE FROM wms_outbound WHERE forecast_code = ?").bind(code),
		]);
		await db.batch(statements);
		return json({ success: true });
	} catch (err: any) {
		if (err.status === 400) throw err;
		throw error(500, `Database error: ${err.message}`);
	}
};
