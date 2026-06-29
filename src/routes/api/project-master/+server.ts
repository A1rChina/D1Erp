import { devProjectProducts, devProjects } from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Types ==========
type ProjectMaster = {
	id: number;
	project_code: string;
	project_name: string;
	customer_name: string;
	status: number;
	remark: string | null;
	created_at: string;
	updated_at: string;
	products?: ProjectProduct[];
};

type ProjectProduct = {
	id: number;
	project_id: number;
	product_name: string;
	material_code: string;
	unit_usage: number;
	unit: string;
	remark: string | null;
	created_at: string;
};

// ========== GET: list projects (optionally with products of one project) ==========
export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db?.default;
	const projectId = url.searchParams.get("project_id");

	// Case 1: In-memory dev fallback when DB is not configured
	if (!db) {
		if (projectId) {
			const pid = parseInt(projectId);
			const project = devProjects.find((p) => p.id === pid);
			if (!project) return json({ success: false, error: "项目不存在" }, { status: 404 });

			const products = devProjectProducts.filter((p) => p.project_id === pid);
			return json({ success: true, data: { project, products } });
		} else {
			const list = devProjects.map((p) => {
				const product_count = devProjectProducts.filter(
					(pr) => pr.project_id === p.id,
				).length;
				return { ...p, product_count };
			});
			// Sort newest first
			list.sort((a, b) => b.id - a.id);
			return json({ success: true, data: list });
		}
	}

	// Case 2: D1 Database queries
	try {
		if (projectId) {
			const project = await db
				.prepare("SELECT * FROM project_master WHERE id = ?")
				.bind(projectId)
				.first<ProjectMaster>();
			if (!project) return json({ success: false, error: "项目不存在" }, { status: 404 });

			const products = await db
				.prepare("SELECT * FROM project_product WHERE project_id = ? ORDER BY id ASC")
				.bind(projectId)
				.all<ProjectProduct>();

			return json({ success: true, data: { project, products: products.results } });
		} else {
			const result = await db
				.prepare(
					`SELECT pm.*, 
					 (SELECT COUNT(*) FROM project_product WHERE project_id = pm.id) AS product_count
					 FROM project_master pm ORDER BY pm.id DESC`,
				)
				.all<ProjectMaster & { product_count: number }>();

			return json({ success: true, data: result.results });
		}
	} catch (err) {
		return json({ success: false, error: String(err) }, { status: 500 });
	}
};

// ========== POST: create/update project or product ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = await request.json();
	const { action } = body as { action: string };

	// Case 1: In-memory dev fallback when DB is not configured
	if (!db) {
		try {
			if (action === "create_project") {
				const { project_code, project_name, customer_name, remark } = body as {
					project_code: string;
					project_name: string;
					customer_name: string;
					remark?: string;
				};

				if (!project_code || !project_name || !customer_name) {
					return json(
						{ success: false, error: "项目编码、项目名称和客户名称为必填项" },
						{ status: 400 },
					);
				}

				if (devProjects.some((p) => p.project_code === project_code)) {
					return json(
						{ success: false, error: "项目编码已存在，请使用不同的编码" },
						{ status: 409 },
					);
				}

				const newId =
					devProjects.length > 0 ? Math.max(...devProjects.map((p) => p.id)) + 1 : 1;
				const newProj = {
					id: newId,
					project_code,
					project_name,
					customer_name,
					status: 1,
					remark: remark || null,
					created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
					updated_at: new Date().toISOString().slice(0, 19).replace("T", " "),
				};
				devProjects.push(newProj);
				return json({ success: true, data: newProj });
			}

			if (action === "update_project") {
				const { id, project_name, customer_name, status, remark } = body as {
					id: number;
					project_name: string;
					customer_name: string;
					status: number;
					remark?: string;
				};

				const proj = devProjects.find((p) => p.id === id);
				if (!proj) return json({ success: false, error: "项目未找到" }, { status: 404 });

				proj.project_name = project_name;
				proj.customer_name = customer_name;
				proj.status = status;
				proj.remark = remark || null;
				proj.updated_at = new Date().toISOString().slice(0, 19).replace("T", " ");

				return json({ success: true });
			}

			if (action === "archive_project") {
				const { id } = body as { id: number };
				const proj = devProjects.find((p) => p.id === id);
				if (proj) {
					proj.status = 2;
					proj.updated_at = new Date().toISOString().slice(0, 19).replace("T", " ");
				}
				return json({ success: true });
			}

			if (action === "add_product") {
				const { project_id, product_name, material_code, unit_usage, unit, remark } =
					body as {
						project_id: number;
						product_name: string;
						material_code: string;
						unit_usage: number;
						unit?: string;
						remark?: string;
					};

				if (!project_id || !product_name || !material_code || unit_usage == null) {
					return json(
						{ success: false, error: "产品名称、物料编码、单车用量为必填项" },
						{ status: 400 },
					);
				}

				const newId =
					devProjectProducts.length > 0
						? Math.max(...devProjectProducts.map((p) => p.id)) + 1
						: 1001;
				devProjectProducts.push({
					id: newId,
					project_id,
					product_name,
					material_code,
					unit_usage: parseFloat(unit_usage as any),
					unit: unit || "件",
					remark: remark || null,
					created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
				});
				return json({ success: true });
			}

			if (action === "update_product") {
				const { id, product_name, material_code, unit_usage, unit, remark } = body as {
					id: number;
					product_name: string;
					material_code: string;
					unit_usage: number;
					unit?: string;
					remark?: string;
				};

				const prod = devProjectProducts.find((p) => p.id === id);
				if (!prod) return json({ success: false, error: "产品未找到" }, { status: 404 });

				prod.product_name = product_name;
				prod.material_code = material_code;
				prod.unit_usage = parseFloat(unit_usage as any);
				prod.unit = unit || "件";
				prod.remark = remark || null;

				return json({ success: true });
			}

			if (action === "delete_product") {
				const { id } = body as { id: number };
				const idx = devProjectProducts.findIndex((p) => p.id === id);
				if (idx !== -1) {
					devProjectProducts.splice(idx, 1);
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
		if (action === "create_project") {
			const { project_code, project_name, customer_name, remark } = body as {
				project_code: string;
				project_name: string;
				customer_name: string;
				remark?: string;
			};

			if (!project_code || !project_name || !customer_name) {
				return json(
					{ success: false, error: "项目编码、项目名称和客户名称为必填项" },
					{ status: 400 },
				);
			}

			await db
				.prepare(
					`INSERT INTO project_master (project_code, project_name, customer_name, remark)
					 VALUES (?, ?, ?, ?)`,
				)
				.bind(project_code, project_name, customer_name, remark || null)
				.run();

			const created = await db
				.prepare("SELECT * FROM project_master WHERE project_code = ?")
				.bind(project_code)
				.first<ProjectMaster>();

			return json({ success: true, data: created });
		}

		if (action === "update_project") {
			const { id, project_name, customer_name, status, remark } = body as {
				id: number;
				project_name: string;
				customer_name: string;
				status: number;
				remark?: string;
			};

			await db
				.prepare(
					`UPDATE project_master 
					 SET project_name = ?, customer_name = ?, status = ?, remark = ?, updated_at = CURRENT_TIMESTAMP
					 WHERE id = ?`,
				)
				.bind(project_name, customer_name, status, remark || null, id)
				.run();

			return json({ success: true });
		}

		if (action === "archive_project") {
			const { id } = body as { id: number };
			await db
				.prepare(
					"UPDATE project_master SET status = 2, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
				)
				.bind(id)
				.run();
			return json({ success: true });
		}

		if (action === "add_product") {
			const { project_id, product_name, material_code, unit_usage, unit, remark } = body as {
				project_id: number;
				product_name: string;
				material_code: string;
				unit_usage: number;
				unit?: string;
				remark?: string;
			};

			if (!project_id || !product_name || !material_code || unit_usage == null) {
				return json(
					{ success: false, error: "产品名称、物料编码、单车用量为必填项" },
					{ status: 400 },
				);
			}

			await db
				.prepare(
					`INSERT INTO project_product (project_id, product_name, material_code, unit_usage, unit, remark)
					 VALUES (?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					project_id,
					product_name,
					material_code,
					unit_usage,
					unit || "件",
					remark || null,
				)
				.run();

			return json({ success: true });
		}

		if (action === "update_product") {
			const { id, product_name, material_code, unit_usage, unit, remark } = body as {
				id: number;
				product_name: string;
				material_code: string;
				unit_usage: number;
				unit?: string;
				remark?: string;
			};

			await db
				.prepare(
					`UPDATE project_product 
					 SET product_name = ?, material_code = ?, unit_usage = ?, unit = ?, remark = ?, updated_at = CURRENT_TIMESTAMP
					 WHERE id = ?`,
				)
				.bind(product_name, material_code, unit_usage, unit || "件", remark || null, id)
				.run();

			return json({ success: true });
		}

		if (action === "delete_product") {
			const { id } = body as { id: number };
			await db.prepare("DELETE FROM project_product WHERE id = ?").bind(id).run();
			return json({ success: true });
		}

		return json({ success: false, error: "Unknown action" }, { status: 400 });
	} catch (err) {
		const msg = String(err);
		if (msg.includes("UNIQUE constraint")) {
			return json(
				{ success: false, error: "项目编码已存在，请使用不同的编码" },
				{ status: 409 },
			);
		}
		return json({ success: false, error: msg }, { status: 500 });
	}
};
