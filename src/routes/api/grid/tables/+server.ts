import { ensureMetaTable, getDB, getTables } from "$lib/grid/db";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = getDB(locals, url);

	// 每次调用自动确保元数据表存在
	await ensureMetaTable(db);

	const tables = await getTables(db);
	return json(tables);
};

export const POST: RequestHandler = async ({ locals, url, request }) => {
	const db = getDB(locals, url);
	await ensureMetaTable(db);

	let body: {
		table: string;
		columns: Array<{ name: string; type: string }>;
	};

	try {
		body = await request.json();
	} catch {
		throw error(400, "Invalid JSON payload");
	}

	const { table, columns } = body;

	if (!table || !columns || !Array.isArray(columns) || columns.length === 0) {
		throw error(400, "Missing required parameters: table, columns");
	}

	// 校验表名合法性：中英文字母、数字和下划线，且不能以数字开头，排除系统表与元数据表名
	if (
		!/^[a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5]*$/.test(table) ||
		table === "grid_field_meta"
	) {
		throw error(400, `Invalid table name format: ${table}`);
	}

	// 拼装列定义 SQL，对列名进行安全过滤，排除 SQL 关键字注入
	const colDefs: string[] = [];
	for (const col of columns) {
		const name = col.name.trim();
		const type = col.type.toUpperCase();

		if (!/^[a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5]*$/.test(name)) {
			throw error(400, `Invalid column name format: ${name}`);
		}
		if (name.toLowerCase() === "id") {
			continue; // 'id' 作为主键自增默认自动创建，跳过重复定义
		}
		if (!["TEXT", "INTEGER", "REAL", "NUMERIC", "BOOLEAN", "BLOB"].includes(type)) {
			throw error(400, `Unsupported column type: ${type}`);
		}

		colDefs.push(`\`${name}\` ${type}`);
	}

	const createSql = `
		CREATE TABLE \`${table}\` (
			id INTEGER PRIMARY KEY AUTOINCREMENT${colDefs.length > 0 ? `, ${colDefs.join(", ")}` : ""}
		)
	`;

	try {
		await db.prepare(createSql).run();
		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Failed to create table: ${err.message}`);
	}
};
