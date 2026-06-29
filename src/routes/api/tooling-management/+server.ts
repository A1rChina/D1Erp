import {
	devProjectProducts,
	devProjects,
	devToolingProductRelations,
	devToolings,
} from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Types ==========
type Tooling = {
	id: number;
	tooling_code: string;
	tooling_name: string;
	status: number; // 1-启用, 2-停用
	takt_minutes: number;
	remark: string | null;
	created_at: string;
	updated_at: string;
	products?: any[];
};

function getBeijingTimestamp() {
	return new Intl.DateTimeFormat("sv-SE", {
		timeZone: "Asia/Shanghai",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	}).format(new Date());
}

function parseNumber(value: unknown, fallback = 0) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : fallback;
}

// ========== GET: List all toolings or detail ==========
export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db?.default;
	const toolingId = url.searchParams.get("tooling_id");

	// Case 1: Mock dev store fallback
	if (!db) {
		// Fetch all products first to use for dropdown options
		const allProducts = devProjectProducts.map((p) => {
			const project = devProjects.find((proj) => proj.id === p.project_id);
			return {
				id: p.id,
				product_name: p.product_name,
				material_code: p.material_code,
				project_name: project ? project.project_name : "",
				customer_name: project ? project.customer_name : "",
			};
		});

		if (toolingId) {
			const tid = parseInt(toolingId);
			const tooling = devToolings.find((t) => t.id === tid);
			if (!tooling) return json({ success: false, error: "工装不存在" }, { status: 404 });

			const relations = devToolingProductRelations.filter((r) => r.tooling_id === tid);
			const linkedProducts = relations.map((r) => {
				const prod = devProjectProducts.find((p) => p.id === r.product_id);
				const project = prod
					? devProjects.find((proj) => proj.id === prod.project_id)
					: null;
				return {
					id: r.product_id,
					product_name: prod ? prod.product_name : "",
					material_code: prod ? prod.material_code : "",
					project_name: project ? project.project_name : "",
				};
			});

			return json({
				success: true,
				data: { tooling: { ...tooling, products: linkedProducts }, products: allProducts },
			});
		} else {
			const list = devToolings.map((t) => {
				const relations = devToolingProductRelations.filter((r) => r.tooling_id === t.id);
				const linkedProducts = relations.map((r) => {
					const prod = devProjectProducts.find((p) => p.id === r.product_id);
					const project = prod
						? devProjects.find((proj) => proj.id === prod.project_id)
						: null;
					return {
						id: r.product_id,
						product_name: prod ? prod.product_name : "",
						material_code: prod ? prod.material_code : "",
						project_name: project ? project.project_name : "",
					};
				});
				return { ...t, products: linkedProducts };
			});

			list.sort((a, b) => b.id - a.id);
			return json({ success: true, data: { toolings: list, products: allProducts } });
		}
	}

	// Case 2: SQLite D1 queries
	try {
		// Fetch all products for select option
		const productsRes = await db
			.prepare(
				`
			SELECT pp.id, pp.product_name, pp.material_code, pm.project_name, pm.customer_name 
			FROM project_product pp 
			JOIN project_master pm ON pp.project_id = pm.id 
			ORDER BY pm.project_name ASC, pp.product_name ASC
		`,
			)
			.all<any>();
		const allProducts = productsRes.results || [];

		if (toolingId) {
			const tooling = await db
				.prepare("SELECT * FROM tooling WHERE id = ?")
				.bind(toolingId)
				.first<Tooling>();
			if (!tooling) return json({ success: false, error: "工装不存在" }, { status: 404 });

			const linkedProductsRes = await db
				.prepare(
					`
				SELECT r.product_id as id, pp.product_name, pp.material_code, pm.project_name
				FROM tooling_product_relation r
				JOIN project_product pp ON r.product_id = pp.id
				JOIN project_master pm ON pp.project_id = pm.id
				WHERE r.tooling_id = ?
			`,
				)
				.bind(toolingId)
				.all<any>();

			return json({
				success: true,
				data: {
					tooling: { ...tooling, products: linkedProductsRes.results || [] },
					products: allProducts,
				},
			});
		} else {
			const toolingsRes = await db
				.prepare("SELECT * FROM tooling ORDER BY id DESC")
				.all<Tooling>();
			const toolings = toolingsRes.results || [];

			// Attach products to each tooling
			for (const t of toolings) {
				const linkedProductsRes = await db
					.prepare(
						`
					SELECT r.product_id as id, pp.product_name, pp.material_code, pm.project_name
					FROM tooling_product_relation r
					JOIN project_product pp ON r.product_id = pp.id
					JOIN project_master pm ON pp.project_id = pm.id
					WHERE r.tooling_id = ?
				`,
					)
					.bind(t.id)
					.all<any>();
				t.products = linkedProductsRes.results || [];
			}

			return json({
				success: true,
				data: { toolings, products: allProducts },
			});
		}
	} catch (err) {
		return json({ success: false, error: String(err) }, { status: 500 });
	}
};

// ========== POST: CRUD ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { action } = body;

	// Case 1: Mock dev store fallback
	if (!db) {
		try {
			if (action === "create_tooling") {
				const { tooling_code, tooling_name, status, takt_minutes, remark, product_ids } =
					body;
				if (!tooling_code || !tooling_name) {
					return json(
						{ success: false, error: "工装编码和名称为必填项" },
						{ status: 400 },
					);
				}
				if (devToolings.some((t) => t.tooling_code === tooling_code)) {
					return json({ success: false, error: "工装编码已存在" }, { status: 409 });
				}

				const newId =
					devToolings.length > 0 ? Math.max(...devToolings.map((t) => t.id)) + 1 : 1;
				const now = getBeijingTimestamp();
				const newTooling = {
					id: newId,
					tooling_code,
					tooling_name,
					status: status !== undefined ? parseInt(status) : 1,
					life_limit: 0,
					current_runs: 0,
					takt_minutes: parseNumber(takt_minutes),
					remark: remark || null,
					created_at: now,
					updated_at: now,
				};

				devToolings.push(newTooling);

				if (product_ids && Array.isArray(product_ids)) {
					for (const pid of product_ids) {
						devToolingProductRelations.push({
							id: devToolingProductRelations.length + 1,
							tooling_id: newId,
							product_id: parseInt(pid),
							created_at: now,
						});
					}
				}

				return json({ success: true, data: newTooling });
			}

			if (action === "update_tooling") {
				const { id, tooling_name, status, takt_minutes, remark, product_ids } = body;
				const tooling = devToolings.find((t) => t.id === id);
				if (!tooling) return json({ success: false, error: "工装未找到" }, { status: 404 });

				const now = getBeijingTimestamp();
				tooling.tooling_name = tooling_name;
				tooling.status = parseInt(status);
				tooling.life_limit = 0;
				tooling.current_runs = 0;
				tooling.takt_minutes = parseNumber(takt_minutes);
				tooling.remark = remark || null;
				tooling.updated_at = now;

				// Reset product relations
				const nextRelations = devToolingProductRelations.filter((r) => r.tooling_id !== id);
				devToolingProductRelations.length = 0;
				devToolingProductRelations.push(...nextRelations);

				if (product_ids && Array.isArray(product_ids)) {
					for (const pid of product_ids) {
						devToolingProductRelations.push({
							id: devToolingProductRelations.length + 1,
							tooling_id: id,
							product_id: parseInt(pid),
							created_at: now,
						});
					}
				}

				return json({ success: true });
			}

			if (action === "delete_tooling") {
				const { id } = body;
				const idx = devToolings.findIndex((t) => t.id === id);
				if (idx !== -1) {
					devToolings.splice(idx, 1);
				}
				// Remove relations
				const nextRelations = devToolingProductRelations.filter((r) => r.tooling_id !== id);
				devToolingProductRelations.length = 0;
				devToolingProductRelations.push(...nextRelations);
				return json({ success: true });
			}

			return json({ success: false, error: "Unknown action" }, { status: 400 });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// Case 2: SQLite D1 Execution
	try {
		if (action === "create_tooling") {
			const { tooling_code, tooling_name, status, takt_minutes, remark, product_ids } = body;
			if (!tooling_code || !tooling_name) {
				return json({ success: false, error: "工装编码和名称为必填项" }, { status: 400 });
			}

			// Insert tooling
			const now = getBeijingTimestamp();
			const insertRes = await db
				.prepare(
					`
				INSERT INTO tooling (tooling_code, tooling_name, status, life_limit, current_runs, takt_minutes, remark, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			`,
				)
				.bind(
					tooling_code,
					tooling_name,
					status !== undefined ? parseInt(status) : 1,
					0,
					0,
					parseNumber(takt_minutes),
					remark || null,
					now,
					now,
				)
				.run();

			// Find the inserted id
			const created = await db
				.prepare("SELECT * FROM tooling WHERE tooling_code = ?")
				.bind(tooling_code)
				.first<Tooling>();
			if (!created) {
				return json({ success: false, error: "创建工装失败" }, { status: 500 });
			}

			// Insert product relations
			if (product_ids && Array.isArray(product_ids)) {
				for (const pid of product_ids) {
					await db
						.prepare(
							`
						INSERT INTO tooling_product_relation (tooling_id, product_id, created_at)
						VALUES (?, ?, ?)
					`,
						)
						.bind(created.id, parseInt(pid), now)
						.run();
				}
			}

			return json({ success: true, data: created });
		}

		if (action === "update_tooling") {
			const { id, tooling_name, status, takt_minutes, remark, product_ids } = body;
			const now = getBeijingTimestamp();

			await db
				.prepare(
					`
				UPDATE tooling
				SET tooling_name = ?, status = ?, life_limit = ?, current_runs = ?, takt_minutes = ?, remark = ?, updated_at = ?
				WHERE id = ?
			`,
				)
				.bind(
					tooling_name,
					parseInt(status),
					0,
					0,
					parseNumber(takt_minutes),
					remark || null,
					now,
					id,
				)
				.run();

			// Delete old relations
			await db
				.prepare("DELETE FROM tooling_product_relation WHERE tooling_id = ?")
				.bind(id)
				.run();

			// Insert new relations
			if (product_ids && Array.isArray(product_ids)) {
				for (const pid of product_ids) {
					await db
						.prepare(
							`
						INSERT INTO tooling_product_relation (tooling_id, product_id, created_at)
						VALUES (?, ?, ?)
					`,
						)
						.bind(id, parseInt(pid), now)
						.run();
				}
			}

			return json({ success: true });
		}

		if (action === "delete_tooling") {
			const { id } = body;
			await db.prepare("DELETE FROM tooling WHERE id = ?").bind(id).run();
			return json({ success: true });
		}

		return json({ success: false, error: "Unknown action" }, { status: 400 });
	} catch (err) {
		const msg = String(err);
		if (msg.includes("UNIQUE constraint")) {
			return json({ success: false, error: "工装编码已存在" }, { status: 409 });
		}
		return json({ success: false, error: msg }, { status: 500 });
	}
};
