import type { D1Database } from "@cloudflare/workers-types";
import { error } from "@sveltejs/kit";

/**
 * 获取 D1 数据库实例
 */
export function getDB(locals: any, url: URL): D1Database {
	const dbms = locals.db || {};
	const dbKeys = Object.keys(dbms);
	if (dbKeys.length === 0) {
		throw error(500, "No D1 databases bound to this Worker.");
	}

	const dbName = url.searchParams.get("database") || "default";
	// 如果指定名字存在则用，否则用第一个
	const db = dbms[dbName] || dbms[dbKeys[0]];
	if (!db) {
		throw error(404, `Database '${dbName}' not found.`);
	}
	return db;
}

/**
 * 确保元数据表 grid_field_meta 存在
 */
export async function ensureMetaTable(db: D1Database): Promise<void> {
	await db
		.prepare(
			`
		CREATE TABLE IF NOT EXISTS grid_field_meta (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			table_name TEXT NOT NULL,
			field_name TEXT NOT NULL,
			field_type TEXT NOT NULL,
			relation_table TEXT,
			relation_value_field TEXT,
			relation_label_field TEXT,
			options_json TEXT,
			created_at TEXT DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
			UNIQUE(table_name, field_name)
		)
	`,
		)
		.run();
}

/**
 * 获取所有业务表名称列表（白名单校验数据源）
 */
export async function getTables(db: D1Database): Promise<string[]> {
	const result = await db.prepare("PRAGMA table_list").all<{
		name: string;
	}>();

	if (!result.results) return [];

	return result.results
		.map((r) => r.name)
		.filter((name) => {
			// 排除系统表和元数据表自身
			if (name.startsWith("_cf_") || name.startsWith("sqlite_") || name.startsWith("d1_")) {
				return false;
			}
			if (name === "grid_field_meta") {
				return false;
			}
			return true;
		});
}

/**
 * 白名单校验：检查表名是否合法存在
 */
export async function validateTable(db: D1Database, table: string): Promise<boolean> {
	if (!table || typeof table !== "string") return false;
	const tables = await getTables(db);
	return tables.includes(table);
}

/**
 * 白名单校验：检查指定表里的字段名是否合法存在
 */
export async function validateColumns(
	db: D1Database,
	table: string,
	columns: string[],
): Promise<boolean> {
	if (columns.length === 0) return true;

	const info = await db.prepare(`PRAGMA table_info(\`${table}\`)`).all<{
		name: string;
	}>();

	if (!info.results) return false;

	const existingCols = info.results.map((c) => c.name);
	return columns.every((col) => existingCols.includes(col));
}
