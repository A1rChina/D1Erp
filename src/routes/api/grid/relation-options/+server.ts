import { getDB, validateColumns, validateTable } from "$lib/grid/db";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = getDB(locals, url);

	const tableName = url.searchParams.get("table");
	const valueField = url.searchParams.get("valueField");
	const labelField = url.searchParams.get("labelField");

	if (!tableName || !valueField || !labelField) {
		throw error(400, "Missing required parameters: table, valueField, labelField");
	}

	// 1. 验证目标表名
	const isTableValid = await validateTable(db, tableName);
	if (!isTableValid) {
		throw error(400, `Invalid table name: ${tableName}`);
	}

	// 2. 验证字段名是否均在该表内合法存在
	const areFieldsValid = await validateColumns(db, tableName, [valueField, labelField]);
	if (!areFieldsValid) {
		throw error(400, `Invalid valueField or labelField in table: ${tableName}`);
	}

	// 3. 执行查询并返回
	// 由于字段名和表名已通过白名单校验，直接拼入 SELECT 结构是完全安全的
	const result = await db
		.prepare(
			`
		SELECT \`${valueField}\` AS value, \`${labelField}\` AS label FROM \`${tableName}\`
	`,
		)
		.all<{ value: any; label: any }>();

	const options = result.results || [];

	return json(options);
};
