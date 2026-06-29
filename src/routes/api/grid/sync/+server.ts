import { ensureMetaTable, getDB, validateColumns, validateTable } from "$lib/grid/db";
import type { D1Database } from "@cloudflare/workers-types";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

async function resequenceIntegerIdPrimaryKey(db: D1Database, table: string, primaryKey: string) {
	const result = await db
		.prepare(
			`
		SELECT \`${primaryKey}\` AS id
		FROM \`${table}\`
		ORDER BY \`${primaryKey}\` ASC
	`,
		)
		.all<{ id: number }>();

	const ids = (result.results || [])
		.map((row) => Number(row.id))
		.filter((id) => Number.isFinite(id));

	const seqTable = await db
		.prepare(
			`
		SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'
	`,
		)
		.all<{ name: string }>();

	if (ids.length === 0) {
		if ((seqTable.results || []).length > 0) {
			await db.prepare("UPDATE sqlite_sequence SET seq = 0 WHERE name = ?").bind(table).run();
		}
		return;
	}

	const maxId = Math.max(...ids);
	const tempBase = maxId + ids.length + 1;
	const statements: any[] = [];

	ids.forEach((id, index) => {
		statements.push(
			db
				.prepare(
					`UPDATE \`${table}\` SET \`${primaryKey}\` = ? WHERE \`${primaryKey}\` = ?`,
				)
				.bind(tempBase + index, id),
		);
	});

	ids.forEach((_, index) => {
		statements.push(
			db
				.prepare(
					`UPDATE \`${table}\` SET \`${primaryKey}\` = ? WHERE \`${primaryKey}\` = ?`,
				)
				.bind(index + 1, tempBase + index),
		);
	});

	await db.batch(statements);

	if ((seqTable.results || []).length > 0) {
		await db
			.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = ?")
			.bind(ids.length, table)
			.run();
	}
}

async function checkTableDeletions(
	db: D1Database,
	table: string,
	primaryKey: string,
	id: string | number,
) {
	const tbl = table.toLowerCase();

	if (tbl === "forecast_demand") {
		const row = await db
			.prepare(`SELECT id, demand_code FROM \`${table}\` WHERE \`${primaryKey}\` = ?`)
			.bind(id)
			.first<any>();
		if (row) {
			const code = row.demand_code;
			const eo = await db
				.prepare(
					"SELECT COUNT(*) AS count FROM execution_order WHERE forecast_demand_id = ? OR forecast_code = ?",
				)
				.bind(row.id, code)
				.first<{ count: number }>();
			if (eo && eo.count > 0) {
				throw new Error(
					`无法删除 Forecast 需求「${code}」：存在关联的执行订单，请先删除关联的执行订单。`,
				);
			}
			const pp = await db
				.prepare("SELECT COUNT(*) AS count FROM production_plan WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (pp && pp.count > 0) {
				throw new Error(
					`无法删除 Forecast 需求「${code}」：存在关联的生产计划，请先删除关联的生产计划。`,
				);
			}
			const mes = await db
				.prepare("SELECT COUNT(*) AS count FROM mes_reporting WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (mes && mes.count > 0) {
				throw new Error(
					`无法删除 Forecast 需求「${code}」：存在关联的 MES 报工，请先删除关联的 MES 报工。`,
				);
			}
			const wms = await db
				.prepare("SELECT COUNT(*) AS count FROM wms_outbound WHERE forecast_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (wms && wms.count > 0) {
				throw new Error(
					`无法删除 Forecast 需求「${code}」：存在关联的 WMS 销售出库，请先删除关联的 WMS 销售出库。`,
				);
			}
		}
	} else if (tbl === "execution_order") {
		const row = await db
			.prepare(`SELECT id, execution_code FROM \`${table}\` WHERE \`${primaryKey}\` = ?`)
			.bind(id)
			.first<any>();
		if (row) {
			const code = row.execution_code;
			const eom = await db
				.prepare(
					"SELECT COUNT(*) AS count FROM execution_order_material WHERE execution_code = ?",
				)
				.bind(code)
				.first<{ count: number }>();
			if (eom && eom.count > 0) {
				throw new Error(
					`无法删除执行订单「${code}」：存在关联的型材需求，请先删除关联的型材需求。`,
				);
			}
			const pi = await db
				.prepare("SELECT COUNT(*) AS count FROM purchase_inbound WHERE execution_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (pi && pi.count > 0) {
				throw new Error(
					`无法删除执行订单「${code}」：存在关联的采购入库，请先删除关联的采购入库。`,
				);
			}
			const pp = await db
				.prepare("SELECT COUNT(*) AS count FROM production_plan WHERE execution_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (pp && pp.count > 0) {
				throw new Error(
					`无法删除执行订单「${code}」：存在关联的生产计划，请先删除关联的生产计划。`,
				);
			}
		}
	} else if (tbl === "production_plan") {
		const row = await db
			.prepare(`SELECT plan_code FROM \`${table}\` WHERE \`${primaryKey}\` = ?`)
			.bind(id)
			.first<any>();
		if (row) {
			const code = row.plan_code;
			const mes = await db
				.prepare("SELECT COUNT(*) AS count FROM mes_reporting WHERE plan_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (mes && mes.count > 0) {
				throw new Error(
					`无法删除生产计划「${code}」：存在关联的 MES 报工，请先删除关联的 MES 报工。`,
				);
			}
		}
	} else if (tbl === "project_master") {
		const row = await db
			.prepare(`SELECT id, project_name FROM \`${table}\` WHERE \`${primaryKey}\` = ?`)
			.bind(id)
			.first<any>();
		if (row) {
			const name = row.project_name;
			const pp = await db
				.prepare("SELECT COUNT(*) AS count FROM project_product WHERE project_id = ?")
				.bind(row.id)
				.first<{ count: number }>();
			if (pp && pp.count > 0) {
				throw new Error(
					`无法删除项目「${name}」：存在关联的产品范围，请先删除关联的产品范围。`,
				);
			}
			const bom = await db
				.prepare("SELECT COUNT(*) AS count FROM material_product_bom WHERE project_id = ?")
				.bind(row.id)
				.first<{ count: number }>();
			if (bom && bom.count > 0) {
				throw new Error(
					`无法删除项目「${name}」：存在关联的物料 BOM，请先删除关联的物料 BOM。`,
				);
			}
			const fg = await db
				.prepare("SELECT COUNT(*) AS count FROM finished_goods_record WHERE project_id = ?")
				.bind(row.id)
				.first<{ count: number }>();
			if (fg && fg.count > 0) {
				throw new Error(
					`无法删除项目「${name}」：存在关联的成品记录，请先删除关联的成品记录。`,
				);
			}
		}
	} else if (tbl === "supplier") {
		const row = await db
			.prepare(`SELECT id, supplier_name FROM \`${table}\` WHERE \`${primaryKey}\` = ?`)
			.bind(id)
			.first<any>();
		if (row) {
			const name = row.supplier_name;
			const rm = await db
				.prepare("SELECT COUNT(*) AS count FROM raw_material WHERE supplier_id = ?")
				.bind(row.id)
				.first<{ count: number }>();
			if (rm && rm.count > 0) {
				throw new Error(
					`无法删除供应商「${name}」：存在关联的原材料档案，请先删除关联的原材料档案。`,
				);
			}
		}
	} else if (tbl === "raw_material") {
		const row = await db
			.prepare(
				`SELECT id, material_code, material_name FROM \`${table}\` WHERE \`${primaryKey}\` = ?`,
			)
			.bind(id)
			.first<any>();
		if (row) {
			const code = row.material_code;
			const name = row.material_name;
			const bom = await db
				.prepare("SELECT COUNT(*) AS count FROM material_product_bom WHERE material_id = ?")
				.bind(row.id)
				.first<{ count: number }>();
			if (bom && bom.count > 0) {
				throw new Error(
					`无法删除物料「${name}」：存在关联的物料 BOM，请先删除关联的物料 BOM。`,
				);
			}
			const eom = await db
				.prepare(
					"SELECT COUNT(*) AS count FROM execution_order_material WHERE material_code = ?",
				)
				.bind(code)
				.first<{ count: number }>();
			if (eom && eom.count > 0) {
				throw new Error(
					`无法删除物料「${name}」：存在关联的执行订单型材需求，请先删除关联的执行订单型材需求。`,
				);
			}
			const pi = await db
				.prepare("SELECT COUNT(*) AS count FROM purchase_inbound WHERE material_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (pi && pi.count > 0) {
				throw new Error(
					`无法删除物料「${name}」：存在关联的采购入库，请先删除关联的采购入库。`,
				);
			}
			const fg = await db
				.prepare(
					"SELECT COUNT(*) AS count FROM finished_goods_record WHERE material_code = ?",
				)
				.bind(code)
				.first<{ count: number }>();
			if (fg && fg.count > 0) {
				throw new Error(
					`无法删除物料「${name}」：存在关联的成品记录，请先删除关联的成品记录。`,
				);
			}
			const def = await db
				.prepare("SELECT COUNT(*) AS count FROM defect_record WHERE material_code = ?")
				.bind(code)
				.first<{ count: number }>();
			if (def && def.count > 0) {
				throw new Error(
					`无法删除物料「${name}」：存在关联的不良品记录，请先删除关联的不良品记录。`,
				);
			}
			const inv = await db
				.prepare(
					"SELECT SUM(qty_on_hand) AS total_qty FROM inventory_ledger WHERE material_code = ?",
				)
				.bind(code)
				.first<{ total_qty: number | null }>();
			if (inv && inv.total_qty !== null && inv.total_qty > 0) {
				throw new Error(
					`无法删除物料「${name}」：当前库存不为零（存量: ${inv.total_qty}），请先调整或消耗库存。`,
				);
			}
			const txn = await db
				.prepare(
					"SELECT COUNT(*) AS count FROM inventory_transaction WHERE material_code = ?",
				)
				.bind(code)
				.first<{ count: number }>();
			if (txn && txn.count > 0) {
				throw new Error(
					`无法删除物料「${name}」：存在关联的库存变动流水，请先删除关联的流水。`,
				);
			}
		}
	}
}

export const POST: RequestHandler = async ({ locals, url, request }) => {
	const db = getDB(locals, url);
	await ensureMetaTable(db);

	let body: {
		table: string;
		primaryKey: string;
		columns?: {
			add?: Array<{ name: string; type: string }>;
			rename?: Array<{ oldName: string; newName: string }>;
			drop?: string[];
		};
		rows?: {
			add?: any[];
			update?: Array<{ id: string | number; field: string; value: any }>;
			delete?: Array<string | number>;
		};
	};

	try {
		body = await request.json();
	} catch {
		throw error(400, "Invalid JSON payload");
	}

	const { table, primaryKey, columns, rows } = body;

	if (!table || !primaryKey) {
		throw error(400, "Missing required table parameters: table, primaryKey");
	}

	// 1. 验证表名在白名单中
	const isTableValid = await validateTable(db, table);
	if (!isTableValid) {
		throw error(400, `Invalid table name: ${table}`);
	}

	// 2. 验证主键字段在表中真实存在
	const isPkValid = await validateColumns(db, table, [primaryKey]);
	if (!isPkValid) {
		throw error(400, `Invalid primary key: ${primaryKey}`);
	}

	const statements: any[] = [];
	const nameRegex = /^[a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5]*$/;

	// 获取现有列名集合，用于动态验证
	const info = await db
		.prepare(`PRAGMA table_info(\`${table}\`)`)
		.all<{ name: string; type: string; pk: number }>();
	const existingCols = new Set(info.results?.map((c) => c.name) || []);
	const primaryKeyInfo = info.results?.find((c) => c.name === primaryKey);
	const canResequencePrimaryKey =
		primaryKey.toLowerCase() === "id" &&
		(primaryKeyInfo?.pk || 0) > 0 &&
		(primaryKeyInfo?.type || "").toUpperCase().includes("INT");

	// 在 batch 执行期间的虚拟新列名集合（用以校验 INSERT/UPDATE 字段）
	const virtualCols = new Set(existingCols);

	// --- A. 处理物理列修改 (Columns Schema Mutations) ---
	if (columns) {
		// 1. 新增字段
		if (columns.add && Array.isArray(columns.add)) {
			for (const col of columns.add) {
				const colName = col.name.trim();
				const colType = col.type.toUpperCase();
				if (!nameRegex.test(colName)) {
					throw error(400, `Invalid new column name format: ${colName}`);
				}
				if (!["TEXT", "INTEGER", "REAL", "NUMERIC", "BOOLEAN", "BLOB"].includes(colType)) {
					throw error(400, `Unsupported column type: ${colType}`);
				}
				if (virtualCols.has(colName)) {
					throw error(400, `Column already exists: ${colName}`);
				}

				statements.push(
					db.prepare(`ALTER TABLE \`${table}\` ADD COLUMN \`${colName}\` ${colType}`),
				);
				virtualCols.add(colName);
			}
		}

		// 2. 重命名字段
		if (columns.rename && Array.isArray(columns.rename)) {
			for (const rename of columns.rename) {
				const { oldName, newName } = rename;
				const targetOld = oldName.trim();
				const targetNew = newName.trim();

				if (!virtualCols.has(targetOld)) {
					throw error(400, `Column to rename does not exist: ${targetOld}`);
				}
				if (!nameRegex.test(targetNew)) {
					throw error(400, `Invalid new column name format: ${targetNew}`);
				}
				if (virtualCols.has(targetNew)) {
					throw error(400, `Rename target column already exists: ${targetNew}`);
				}

				statements.push(
					db.prepare(
						`ALTER TABLE \`${table}\` RENAME COLUMN \`${targetOld}\` TO \`${targetNew}\``,
					),
				);
				statements.push(
					db
						.prepare(
							`
					UPDATE grid_field_meta
					SET field_name = ?
					WHERE table_name = ? AND field_name = ?
				`,
						)
						.bind(targetNew, table, targetOld),
				);

				virtualCols.delete(targetOld);
				virtualCols.add(targetNew);
			}
		}

		// 3. 物理删除字段
		if (columns.drop && Array.isArray(columns.drop)) {
			for (const dropCol of columns.drop) {
				const targetCol = dropCol.trim();
				if (targetCol.toLowerCase() === "id" || targetCol === primaryKey) {
					throw error(400, "Cannot drop the primary key column");
				}
				if (!virtualCols.has(targetCol)) {
					throw error(400, `Column to drop does not exist: ${targetCol}`);
				}

				statements.push(
					db.prepare(`ALTER TABLE \`${table}\` DROP COLUMN \`${targetCol}\``),
				);
				statements.push(
					db
						.prepare(
							`
					DELETE FROM grid_field_meta
					WHERE table_name = ? AND field_name = ?
				`,
						)
						.bind(table, targetCol),
				);

				virtualCols.delete(targetCol);
			}
		}
	}

	// --- B. 处理行级数据修改 (Rows Data Mutations) ---
	if (rows) {
		// 1. 删除数据行
		if (rows.delete && Array.isArray(rows.delete)) {
			for (const id of rows.delete) {
				try {
					await checkTableDeletions(db, table, primaryKey, id);
				} catch (err: any) {
					throw error(400, err.message);
				}
				statements.push(
					db.prepare(`DELETE FROM \`${table}\` WHERE \`${primaryKey}\` = ?`).bind(id),
				);
			}
		}

		// 2. 更新数据行
		if (rows.update && Array.isArray(rows.update)) {
			for (const updateItem of rows.update) {
				const { id, field, value } = updateItem;
				const colName = field.trim();

				if (!virtualCols.has(colName)) {
					throw error(400, `Column '${colName}' does not exist in target schema`);
				}
				if (colName.toLowerCase() === "id" || colName === primaryKey) {
					throw error(400, "Cannot update primary key value");
				}

				// 将真/假转换为 1/0 保存以兼容 SQLite
				let targetVal = value;
				if (value === true) targetVal = 1;
				if (value === false) targetVal = 0;

				statements.push(
					db
						.prepare(
							`
						UPDATE \`${table}\`
						SET \`${colName}\` = ?
						WHERE \`${primaryKey}\` = ?
					`,
						)
						.bind(targetVal, id),
				);
			}
		}

		// 3. 新增数据行
		if (rows.add && Array.isArray(rows.add)) {
			for (const addRow of rows.add) {
				// 提取除了主键之外的需要插入的字段
				const rowCols = Object.keys(addRow).filter(
					(k) =>
						k.toLowerCase() !== "id" &&
						k !== primaryKey &&
						!String(k).startsWith("temp_"),
				);

				for (const c of rowCols) {
					if (!virtualCols.has(c)) {
						throw error(400, `Inserted column '${c}' does not exist in target schema`);
					}
				}

				if (rowCols.length > 0) {
					const colsStr = rowCols.map((c) => `\`${c}\``).join(", ");
					const placeholders = rowCols.map(() => "?").join(", ");
					const vals = rowCols.map((c) => {
						const v = addRow[c];
						if (v === true) return 1;
						if (v === false) return 0;
						return v;
					});

					statements.push(
						db
							.prepare(
								`INSERT INTO \`${table}\` (${colsStr}) VALUES (${placeholders})`,
							)
							.bind(...vals),
					);
				} else {
					// 插入默认空行
					statements.push(db.prepare(`INSERT INTO \`${table}\` DEFAULT VALUES`));
				}
			}
		}
	}

	// 统一提交执行批处理
	try {
		if (statements.length > 0) {
			await db.batch(statements);
		}
		if (
			canResequencePrimaryKey &&
			rows &&
			((rows.delete && rows.delete.length > 0) || (rows.add && rows.add.length > 0))
		) {
			await resequenceIntegerIdPrimaryKey(db, table, primaryKey);
		}
		return json({ success: true });
	} catch (err: any) {
		throw error(500, `Batch synchronization failed: ${err.message}`);
	}
};
