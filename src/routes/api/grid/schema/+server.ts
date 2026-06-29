import { ensureMetaTable, getDB, validateColumns, validateTable } from "$lib/grid/db";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// 映射 SQLite 原始类型到多维表格字段类型
function mapSqliteType(type: string, name: string): string {
	const t = type.toUpperCase();
	const n = name.toLowerCase();

	if (
		t.includes("INT") ||
		t.includes("REAL") ||
		t.includes("NUMERIC") ||
		t.includes("DOUBLE") ||
		t.includes("FLOAT")
	) {
		return "number";
	}
	if (t.includes("BOOL")) {
		return "checkbox";
	}
	if (t.includes("DATE") || t.includes("TIME")) {
		return "date";
	}
	// 针对可能表示布尔值的特殊命名
	if (n.startsWith("is_") || n.startsWith("has_") || n.endsWith("_flag")) {
		return "checkbox";
	}
	return "text";
}

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = getDB(locals, url);
	await ensureMetaTable(db);

	const tableName = url.searchParams.get("table");
	if (!tableName) {
		throw error(400, "Missing table parameter");
	}

	// 白名单校验表名
	const isTableValid = await validateTable(db, tableName);
	if (!isTableValid) {
		throw error(400, `Invalid or unauthorized table name: ${tableName}`);
	}

	// 获取 SQLite 表的原生结构
	const tableInfo = await db.prepare(`PRAGMA table_info(\`${tableName}\`)`).all<{
		cid: number;
		name: string;
		type: string;
		notnull: number;
		dflt_value: any;
		pk: number;
	}>();

	if (!tableInfo.results) {
		throw error(404, `Table schema not found for ${tableName}`);
	}

	// 从元数据表中获取自定义配置
	const metaConfig = await db
		.prepare(
			`
		SELECT * FROM grid_field_meta WHERE table_name = ?
	`,
		)
		.bind(tableName)
		.all<{
			field_name: string;
			field_type: string;
			relation_table: string | null;
			relation_value_field: string | null;
			relation_label_field: string | null;
			options_json: string | null;
		}>();

	const metaMap = new Map<string, (typeof metaConfig.results)[0]>();
	if (metaConfig.results) {
		for (const row of metaConfig.results) {
			metaMap.set(row.field_name, row);
		}
	}

	// 合并原生类型与元数据配置
	const columns = tableInfo.results.map((col) => {
		const meta = metaMap.get(col.name);
		const type = meta ? meta.field_type : mapSqliteType(col.type, col.name);

		let options = null;
		if (meta?.options_json) {
			try {
				options = JSON.parse(meta.options_json);
			} catch {
				options = null;
			}
		}

		return {
			name: col.name,
			type: type, // text | number | date | checkbox | select | status | relation | readonly
			sqliteType: col.type,
			notnull: col.notnull === 1,
			pk: col.pk > 0,
			dflt_value: col.dflt_value,
			relationTable: meta?.relation_table || null,
			relationValueField: meta?.relation_value_field || null,
			relationLabelField: meta?.relation_label_field || null,
			options: options,
		};
	});

	return json({
		table: tableName,
		columns: columns,
	});
};

export const POST: RequestHandler = async ({ locals, url, request }) => {
	const db = getDB(locals, url);
	await ensureMetaTable(db);

	let body: {
		table: string;
		field: string;
		type: string;
		relationTable?: string | null;
		relationValueField?: string | null;
		relationLabelField?: string | null;
		options?: any[] | null;
	};

	try {
		body = await request.json();
	} catch {
		throw error(400, "Invalid JSON payload");
	}

	const { table, field, type, relationTable, relationValueField, relationLabelField, options } =
		body;

	if (!table || !field || !type) {
		throw error(400, "Missing required fields: table, field, type");
	}

	// 白名单校验表名和字段名
	const isTableValid = await validateTable(db, table);
	if (!isTableValid) {
		throw error(400, `Invalid table name: ${table}`);
	}

	const isFieldValid = await validateColumns(db, table, [field]);
	if (!isFieldValid) {
		throw error(400, `Invalid field name: ${field} in table ${table}`);
	}

	// 校验 relation 类型所需的额外字段
	if (type === "relation") {
		if (!relationTable || !relationValueField || !relationLabelField) {
			throw error(
				400,
				"Relation field type requires relationTable, relationValueField, and relationLabelField",
			);
		}
		// 校验关联表和关联表中的字段
		const isRelTableValid = await validateTable(db, relationTable);
		if (!isRelTableValid) {
			throw error(400, `Invalid relation table name: ${relationTable}`);
		}
		const isRelFieldsValid = await validateColumns(db, relationTable, [
			relationValueField,
			relationLabelField,
		]);
		if (!isRelFieldsValid) {
			throw error(
				400,
				`Invalid fields in relation table: ${relationValueField} or ${relationLabelField}`,
			);
		}
	}

	const optionsJson = options ? JSON.stringify(options) : null;

	// 执行插入或更新
	await db
		.prepare(
			`
		INSERT INTO grid_field_meta (
			table_name, field_name, field_type, relation_table, relation_value_field, relation_label_field, options_json, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(table_name, field_name) DO UPDATE SET
			field_type = excluded.field_type,
			relation_table = excluded.relation_table,
			relation_value_field = excluded.relation_value_field,
			relation_label_field = excluded.relation_label_field,
			options_json = excluded.options_json,
			updated_at = CURRENT_TIMESTAMP
	`,
		)
		.bind(
			table,
			field,
			type,
			relationTable || null,
			relationValueField || null,
			relationLabelField || null,
			optionsJson,
		)
		.run();

	return json({ success: true });
};
