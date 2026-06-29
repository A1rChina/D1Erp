import { getMockLineage } from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url, locals }) => {
	const demandCode = url.searchParams.get("code");
	if (!demandCode) {
		throw error(400, "Missing demand code");
	}

	const db = locals.db?.default;

	if (!db) {
		console.warn("D1 database binding 'DB' not found. Returning mock lineage data.");
		const data = getMockLineage(demandCode);
		return json({ success: true, data });
	}

	try {
		// 1. 并行捞取所有涉及该 Forecast 编码的下游单据明细
		const eoPromise = db
			.prepare(
				`SELECT * FROM execution_order WHERE forecast_code = ? ORDER BY pushed_at DESC`,
			)
			.bind(demandCode)
			.all();
		const plnPromise = db
			.prepare(
				`SELECT * FROM production_plan WHERE forecast_code = ? ORDER BY created_at DESC`,
			)
			.bind(demandCode)
			.all();
		const mesPromise = db
			.prepare(`SELECT * FROM mes_reporting WHERE forecast_code = ? ORDER BY created_at DESC`)
			.bind(demandCode)
			.all();
		const wmsPromise = db
			.prepare(`SELECT * FROM wms_outbound WHERE forecast_code = ? ORDER BY created_at DESC`)
			.bind(demandCode)
			.all();

		// 2. 等待 D1 异步矩阵返回
		const [eoRes, plnRes, mesRes, wmsRes] = await Promise.all([
			eoPromise,
			plnPromise,
			mesPromise,
			wmsPromise,
		]);

		// 3. 打包为结构化 JSON 响应
		return json({
			success: true,
			data: {
				orders: eoRes.results || [], // 对应节点 1
				plans: plnRes.results || [], // 对应节点 2
				mes: mesRes.results || [], // 对应节点 3
				wms: wmsRes.results || [], // 对应节点 4
			},
		});
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
