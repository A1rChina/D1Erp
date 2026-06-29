import { devMaterialBom, devProjects, devRawMaterials, devSuppliers } from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Types ==========
type RawMaterial = {
	id: number;
	material_code: string;
	material_name: string;
	spec: string | null;
	unit: string;
	is_shared: number;
	supplier_id: number | null;
	supplier_name?: string | null;
	safety_stock: number;
	status: number;
	remark: string | null;
	created_at: string;
	updated_at: string;
};

type MaterialBom = {
	id: number;
	material_id: number;
	project_id: number | null;
	project_name?: string | null;
	customer_name?: string | null;
	product_name: string;
	product_material_code: string | null;
	usage_per_unit: number;
	unit: string;
	remark: string | null;
};

// ========== GET: list materials or single material with BOM ==========
export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db?.default;
	const materialId = url.searchParams.get("material_id");

	// Case 1: In-memory dev fallback when DB is not configured
	if (!db) {
		if (materialId) {
			const pid = parseInt(materialId);
			const material = devRawMaterials.find((m) => m.id === pid);
			if (!material) return json({ success: false, error: "物料不存在" }, { status: 404 });

			const bom = devMaterialBom
				.filter((b) => b.material_id === pid)
				.map((b) => {
					const project = devProjects.find((p) => p.id === b.project_id);
					return {
						...b,
						project_name: project?.project_name ?? null,
						customer_name: project?.customer_name ?? null,
					};
				});

			return json({ success: true, data: { material, bom } });
		} else {
			const list = devRawMaterials.map((m) => {
				const supplier = devSuppliers.find((s) => s.id === m.supplier_id);
				const bom_count = devMaterialBom.filter((b) => b.material_id === m.id).length;
				return {
					...m,
					supplier_name: supplier?.supplier_name ?? m.supplier_name ?? null,
					bom_count,
				};
			});
			list.sort((a, b) => b.id - a.id);
			return json({ success: true, data: list });
		}
	}

	// Case 2: D1 Database queries
	try {
		if (materialId) {
			const material = await db
				.prepare(
					`SELECT rm.*, s.supplier_name
					 FROM raw_material rm
					 LEFT JOIN supplier s ON rm.supplier_id = s.id
					 WHERE rm.id = ?`,
				)
				.bind(materialId)
				.first<RawMaterial>();
			if (!material) return json({ success: false, error: "物料不存在" }, { status: 404 });

			const bom = await db
				.prepare(
					`SELECT b.*, p.project_name, p.customer_name
					 FROM material_product_bom b
					 LEFT JOIN project_master p ON b.project_id = p.id
					 WHERE b.material_id = ?`,
				)
				.bind(materialId)
				.all<MaterialBom>();

			return json({ success: true, data: { material, bom: bom.results } });
		} else {
			const result = await db
				.prepare(
					`SELECT rm.*, s.supplier_name,
					 (SELECT COUNT(*) FROM material_product_bom WHERE material_id = rm.id) as bom_count
					 FROM raw_material rm
					 LEFT JOIN supplier s ON rm.supplier_id = s.id
					 ORDER BY rm.id DESC`,
				)
				.all<RawMaterial & { bom_count: number }>();

			return json({ success: true, data: result.results });
		}
	} catch (err) {
		return json({ success: false, error: String(err) }, { status: 500 });
	}
};

// ========== POST: create/update material or BOM entry ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = await request.json();
	const { action } = body as { action: string };

	// Case 1: In-memory dev fallback when DB is not configured
	if (!db) {
		try {
			if (action === "create_material") {
				const {
					material_code,
					material_name,
					spec,
					unit,
					is_shared,
					supplier_id,
					safety_stock,
					remark,
				} = body as {
					material_code: string;
					material_name: string;
					spec?: string;
					unit?: string;
					is_shared?: number;
					supplier_id?: number;
					safety_stock?: number;
					remark?: string;
				};

				if (!material_code || !material_name) {
					return json(
						{ success: false, error: "物料编码和物料名称为必填项" },
						{ status: 400 },
					);
				}

				if (devRawMaterials.some((m) => m.material_code === material_code)) {
					return json(
						{ success: false, error: "物料编码已存在，请使用不同的编码" },
						{ status: 409 },
					);
				}

				const newId =
					devRawMaterials.length > 0
						? Math.max(...devRawMaterials.map((m) => m.id)) + 1
						: 1;
				const supplier = devSuppliers.find((s) => s.id === supplier_id);
				const now = new Date().toISOString().slice(0, 19).replace("T", " ");
				const newMaterial = {
					id: newId,
					material_code,
					material_name,
					spec: spec || null,
					unit: unit || "件",
					is_shared: is_shared ?? 0,
					supplier_id: supplier_id || null,
					supplier_name: supplier?.supplier_name ?? null,
					safety_stock: safety_stock ?? 0,
					status: 1,
					remark: remark || null,
					created_at: now,
					updated_at: now,
				};
				devRawMaterials.push(newMaterial);
				return json({ success: true, data: newMaterial });
			}

			if (action === "update_material") {
				const {
					id,
					material_name,
					spec,
					unit,
					is_shared,
					supplier_id,
					safety_stock,
					status,
					remark,
				} = body as {
					id: number;
					material_name: string;
					spec?: string;
					unit?: string;
					is_shared?: number;
					supplier_id?: number;
					safety_stock?: number;
					status?: number;
					remark?: string;
				};

				const mat = devRawMaterials.find((m) => m.id === id);
				if (!mat) return json({ success: false, error: "物料未找到" }, { status: 404 });

				const supplier = devSuppliers.find((s) => s.id === supplier_id);
				mat.material_name = material_name;
				mat.spec = spec ?? mat.spec;
				mat.unit = unit ?? mat.unit;
				mat.is_shared = is_shared ?? mat.is_shared;
				mat.supplier_id = supplier_id ?? mat.supplier_id;
				mat.supplier_name = supplier?.supplier_name ?? mat.supplier_name;
				mat.safety_stock = safety_stock ?? mat.safety_stock;
				mat.status = status ?? mat.status;
				mat.remark = remark !== undefined ? remark || null : mat.remark;
				mat.updated_at = new Date().toISOString().slice(0, 19).replace("T", " ");

				return json({ success: true });
			}

			if (action === "add_bom") {
				const {
					material_id,
					project_id,
					items,
					product_name,
					product_material_code,
					usage_per_unit,
					unit,
					remark,
				} = body as {
					material_id: number;
					project_id?: number;
					items?: Array<{
						product_name: string;
						product_material_code: string | null;
						usage_per_unit: number;
						unit: string;
						remark: string | null;
					}>;
					product_name?: string;
					product_material_code?: string;
					usage_per_unit?: number;
					unit?: string;
					remark?: string;
				};

				const project = devProjects.find((p) => p.id === project_id);
				if (items && items.length > 0) {
					let newId =
						devMaterialBom.length > 0
							? Math.max(...devMaterialBom.map((b) => b.id)) + 1
							: 1;
					for (const item of items) {
						devMaterialBom.push({
							id: newId++,
							material_id,
							project_id: project_id || null,
							project_name: project?.project_name ?? null,
							customer_name: project?.customer_name ?? null,
							product_name: item.product_name,
							product_material_code: item.product_material_code || null,
							usage_per_unit: parseFloat(item.usage_per_unit as any),
							unit: item.unit || "件",
							remark: item.remark || null,
						});
					}
				} else if (product_name) {
					const newId =
						devMaterialBom.length > 0
							? Math.max(...devMaterialBom.map((b) => b.id)) + 1
							: 1;
					devMaterialBom.push({
						id: newId,
						material_id,
						project_id: project_id || null,
						project_name: project?.project_name ?? null,
						customer_name: project?.customer_name ?? null,
						product_name: product_name,
						product_material_code: product_material_code || null,
						usage_per_unit: parseFloat(usage_per_unit as any),
						unit: unit || "件",
						remark: remark || null,
					});
				}
				return json({ success: true });
			}

			if (action === "update_bom") {
				const { id, product_name, product_material_code, usage_per_unit, unit, remark } =
					body as {
						id: number;
						product_name: string;
						product_material_code?: string;
						usage_per_unit: number;
						unit?: string;
						remark?: string;
					};

				const bom = devMaterialBom.find((b) => b.id === id);
				if (!bom) return json({ success: false, error: "BOM条目未找到" }, { status: 404 });

				bom.product_name = product_name;
				bom.product_material_code = product_material_code || null;
				bom.usage_per_unit = parseFloat(usage_per_unit as any);
				bom.unit = unit ?? bom.unit;
				bom.remark = remark !== undefined ? remark || null : bom.remark;

				return json({ success: true });
			}

			if (action === "delete_bom") {
				const { id } = body as { id: number };
				const idx = devMaterialBom.findIndex((b) => b.id === id);
				if (idx !== -1) {
					devMaterialBom.splice(idx, 1);
				}
				return json({ success: true });
			}

			return json({ success: false, error: "Unknown action" }, { status: 400 });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// Case 2: DB Execution
	try {
		if (action === "create_material") {
			const {
				material_code,
				material_name,
				spec,
				unit,
				is_shared,
				supplier_id,
				safety_stock,
				remark,
			} = body as {
				material_code: string;
				material_name: string;
				spec?: string;
				unit?: string;
				is_shared?: number;
				supplier_id?: number;
				safety_stock?: number;
				remark?: string;
			};

			if (!material_code || !material_name) {
				return json(
					{ success: false, error: "物料编码和物料名称为必填项" },
					{ status: 400 },
				);
			}

			await db
				.prepare(
					`INSERT INTO raw_material (material_code, material_name, spec, unit, is_shared, supplier_id, safety_stock, remark)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					material_code,
					material_name,
					spec || null,
					unit || "件",
					is_shared ?? 0,
					supplier_id || null,
					safety_stock ?? 0,
					remark || null,
				)
				.run();

			const created = await db
				.prepare("SELECT * FROM raw_material WHERE material_code = ?")
				.bind(material_code)
				.first<RawMaterial>();

			return json({ success: true, data: created });
		}

		if (action === "update_material") {
			const {
				id,
				material_name,
				spec,
				unit,
				is_shared,
				supplier_id,
				safety_stock,
				status,
				remark,
			} = body as {
				id: number;
				material_name: string;
				spec?: string;
				unit?: string;
				is_shared?: number;
				supplier_id?: number;
				safety_stock?: number;
				status?: number;
				remark?: string;
			};

			await db
				.prepare(
					`UPDATE raw_material
					 SET material_name = ?, spec = ?, unit = ?, is_shared = ?, supplier_id = ?,
					     safety_stock = ?, status = ?, remark = ?, updated_at = CURRENT_TIMESTAMP
					 WHERE id = ?`,
				)
				.bind(
					material_name,
					spec || null,
					unit || "件",
					is_shared ?? 0,
					supplier_id || null,
					safety_stock ?? 0,
					status ?? 1,
					remark || null,
					id,
				)
				.run();

			return json({ success: true });
		}

		if (action === "add_bom") {
			const {
				material_id,
				project_id,
				items,
				product_name,
				product_material_code,
				usage_per_unit,
				unit,
				remark,
			} = body as {
				material_id: number;
				project_id?: number;
				items?: Array<{
					product_name: string;
					product_material_code: string | null;
					usage_per_unit: number;
					unit: string;
					remark: string | null;
				}>;
				product_name?: string;
				product_material_code?: string;
				usage_per_unit?: number;
				unit?: string;
				remark?: string;
			};

			if (items && items.length > 0) {
				const stmt = db.prepare(
					`INSERT INTO material_product_bom (material_id, project_id, product_name, product_material_code, usage_per_unit, unit, remark)
					 VALUES (?, ?, ?, ?, ?, ?, ?)`,
				);
				const batchStmts = items.map((item) =>
					stmt.bind(
						material_id,
						project_id || null,
						item.product_name,
						item.product_material_code || null,
						item.usage_per_unit,
						item.unit || "件",
						item.remark || null,
					),
				);
				await db.batch(batchStmts);
			} else if (product_name) {
				await db
					.prepare(
						`INSERT INTO material_product_bom (material_id, project_id, product_name, product_material_code, usage_per_unit, unit, remark)
						 VALUES (?, ?, ?, ?, ?, ?, ?)`,
					)
					.bind(
						material_id,
						project_id || null,
						product_name,
						product_material_code || null,
						usage_per_unit,
						unit || "件",
						remark || null,
					)
					.run();
			}

			return json({ success: true });
		}

		if (action === "update_bom") {
			const { id, product_name, product_material_code, usage_per_unit, unit, remark } =
				body as {
					id: number;
					product_name: string;
					product_material_code?: string;
					usage_per_unit: number;
					unit?: string;
					remark?: string;
				};

			await db
				.prepare(
					`UPDATE material_product_bom
					 SET product_name = ?, product_material_code = ?, usage_per_unit = ?, unit = ?, remark = ?
					 WHERE id = ?`,
				)
				.bind(
					product_name,
					product_material_code || null,
					usage_per_unit,
					unit || "件",
					remark || null,
					id,
				)
				.run();

			return json({ success: true });
		}

		if (action === "delete_bom") {
			const { id } = body as { id: number };
			await db.prepare("DELETE FROM material_product_bom WHERE id = ?").bind(id).run();
			return json({ success: true });
		}

		return json({ success: false, error: "Unknown action" }, { status: 400 });
	} catch (err) {
		const msg = String(err);
		if (msg.includes("UNIQUE constraint")) {
			return json(
				{ success: false, error: "物料编码已存在，请使用不同的编码" },
				{ status: 409 },
			);
		}
		return json({ success: false, error: msg }, { status: 500 });
	}
};
