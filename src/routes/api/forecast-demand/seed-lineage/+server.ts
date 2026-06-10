import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { clearAllDevStore } from "$lib/server/devStore";

export const POST: RequestHandler = async ({ locals }) => {
	const db = locals.db?.default;

	if (!db) {
		clearAllDevStore();
		return json({ success: true, message: "Mock store cleared." });
	}

	try {
		// Clear all tables in D1 database
		await db.prepare("DELETE FROM production_plan").run();
		await db.prepare("DELETE FROM mes_reporting").run();
		await db.prepare("DELETE FROM wms_outbound").run();
		await db.prepare("DELETE FROM execution_order_material").run();
		await db.prepare("DELETE FROM purchase_inbound").run();
		await db.prepare("DELETE FROM execution_order").run();
		await db.prepare("DELETE FROM forecast_demand").run();
		await db.prepare("DELETE FROM inventory_ledger").run();
		await db.prepare("DELETE FROM inventory_transaction").run();
		await db.prepare("DELETE FROM finished_goods_record").run();
		await db.prepare("DELETE FROM defect_record").run();

		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
