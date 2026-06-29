import { getDB, validateTable } from "$lib/grid/db";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = getDB(locals, url);

	const tableName = url.searchParams.get("table");
	if (!tableName) {
		throw error(400, "Missing table parameter");
	}

	const isTableValid = await validateTable(db, tableName);
	if (!isTableValid) {
		throw error(400, `Invalid table name: ${tableName}`);
	}

	const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
	const pageSize = Math.max(1, Number(url.searchParams.get("pageSize")) || 100);
	const offset = (page - 1) * pageSize;

	// 查询总行数
	const countResult = await db
		.prepare(`SELECT COUNT(*) AS total FROM \`${tableName}\``)
		.all<{ total: number }>();
	const total = countResult.results?.[0]?.total || 0;

	// 查询分页数据
	const dataResult = await db
		.prepare(
			`
		SELECT * FROM \`${tableName}\` LIMIT ? OFFSET ?
	`,
		)
		.bind(pageSize, offset)
		.all<any>();

	const rows = dataResult.results || [];

	return json({
		rows,
		total,
	});
};
