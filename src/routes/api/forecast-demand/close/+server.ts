import { devDemands } from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { codes, close } = body; // codes: string[], close: boolean

	if (!codes || !Array.isArray(codes) || codes.length === 0) {
		throw error(400, "Missing demand codes");
	}

	if (!db) {
		console.warn(
			"D1 database binding 'DB' not found. Performing close/reopen on local in-memory mock.",
		);
		const codesSet = new Set(codes);
		for (const d of devDemands) {
			if (codesSet.has(d.code)) {
				d.manuallyClosed = close;
			}
		}
		return json({ success: true });
	}

	try {
		if (close) {
			// Manually close: set status = 4 (手动结案)
			const statements = codes.map((code) =>
				db
					.prepare(
						"UPDATE forecast_demand SET status = 4, updated_at = CURRENT_TIMESTAMP WHERE demand_code = ?",
					)
					.bind(code),
			);
			await db.batch(statements);
		} else {
			// Reopen: recalculate status based on quantities
			const statements = codes.map((code) =>
				db
					.prepare(
						`UPDATE forecast_demand SET 
						status = CASE 
							WHEN pushed_qty >= estimated_qty THEN 3 
							WHEN pushed_qty > 0 THEN 2 
							ELSE 1 
						END,
						updated_at = CURRENT_TIMESTAMP 
					WHERE demand_code = ?`,
					)
					.bind(code),
			);
			await db.batch(statements);
		}

		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
