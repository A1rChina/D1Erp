import { devRawMaterials, devSuppliers } from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Types ==========
type Supplier = {
	id: number;
	supplier_code: string;
	supplier_name: string;
	contact: string | null;
	phone: string | null;
	address: string | null;
	status: number;
	remark: string | null;
	created_at: string;
	updated_at: string;
	material_count?: number;
};

type RawMaterial = {
	id: number;
	material_code: string;
	material_name: string;
	spec: string | null;
	unit: string;
	is_shared: number;
	supplier_id: number;
	supplier_name: string | null;
	safety_stock: number;
	status: number;
	remark: string | null;
	created_at: string;
	updated_at: string;
};

// ========== GET: list suppliers or fetch single supplier with materials ==========
export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db?.default;
	const supplierId = url.searchParams.get("supplier_id");

	// Case 1: In-memory dev fallback when DB is not configured
	if (!db) {
		if (supplierId) {
			const sid = parseInt(supplierId);
			const supplier = devSuppliers.find((s) => s.id === sid);
			if (!supplier) return json({ success: false, error: "供应商不存在" }, { status: 404 });

			const materials = devRawMaterials.filter((m) => m.supplier_id === sid);
			return json({ success: true, data: { supplier, materials } });
		} else {
			const list = devSuppliers.map((s) => {
				const material_count = devRawMaterials.filter((m) => m.supplier_id === s.id).length;
				return { ...s, material_count };
			});
			// Sort newest first
			list.sort((a, b) => b.id - a.id);
			return json({ success: true, data: list });
		}
	}

	// Case 2: D1 Database queries
	try {
		if (supplierId) {
			const supplier = await db
				.prepare("SELECT * FROM supplier WHERE id = ?")
				.bind(supplierId)
				.first<Supplier>();
			if (!supplier) return json({ success: false, error: "供应商不存在" }, { status: 404 });

			const materials = await db
				.prepare("SELECT * FROM raw_material WHERE supplier_id = ? ORDER BY id ASC")
				.bind(supplierId)
				.all<RawMaterial>();

			return json({ success: true, data: { supplier, materials: materials.results } });
		} else {
			const result = await db
				.prepare(
					`SELECT s.*, (SELECT COUNT(*) FROM raw_material WHERE supplier_id = s.id) as material_count
					 FROM supplier s ORDER BY s.id DESC`,
				)
				.all<Supplier & { material_count: number }>();

			return json({ success: true, data: result.results });
		}
	} catch (err) {
		return json({ success: false, error: String(err) }, { status: 500 });
	}
};

// ========== POST: create/update supplier or toggle status ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = await request.json();
	const { action } = body as { action: string };

	// Case 1: In-memory dev fallback when DB is not configured
	if (!db) {
		try {
			if (action === "create_supplier") {
				const { supplier_code, supplier_name, contact, phone, address, remark } = body as {
					supplier_code: string;
					supplier_name: string;
					contact?: string;
					phone?: string;
					address?: string;
					remark?: string;
				};

				if (!supplier_code || !supplier_name) {
					return json(
						{ success: false, error: "供应商编码和供应商名称为必填项" },
						{ status: 400 },
					);
				}

				if (devSuppliers.some((s) => s.supplier_code === supplier_code)) {
					return json(
						{ success: false, error: "供应商编码已存在，请使用不同的编码" },
						{ status: 409 },
					);
				}

				const newId =
					devSuppliers.length > 0 ? Math.max(...devSuppliers.map((s) => s.id)) + 1 : 1;
				const newSupplier = {
					id: newId,
					supplier_code,
					supplier_name,
					contact: contact || null,
					phone: phone || null,
					address: address || null,
					status: 1,
					remark: remark || null,
					created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
					updated_at: new Date().toISOString().slice(0, 19).replace("T", " "),
				};
				devSuppliers.push(newSupplier);
				return json({ success: true, data: newSupplier });
			}

			if (action === "update_supplier") {
				const { id, supplier_name, contact, phone, address, status, remark } = body as {
					id: number;
					supplier_name: string;
					contact?: string;
					phone?: string;
					address?: string;
					status: number;
					remark?: string;
				};

				const supplier = devSuppliers.find((s) => s.id === id);
				if (!supplier)
					return json({ success: false, error: "供应商未找到" }, { status: 404 });

				supplier.supplier_name = supplier_name;
				supplier.contact = contact || null;
				supplier.phone = phone || null;
				supplier.address = address || null;
				supplier.status = status;
				supplier.remark = remark || null;
				supplier.updated_at = new Date().toISOString().slice(0, 19).replace("T", " ");

				return json({ success: true });
			}

			if (action === "toggle_status") {
				const { id, status } = body as { id: number; status: number };
				const supplier = devSuppliers.find((s) => s.id === id);
				if (!supplier)
					return json({ success: false, error: "供应商未找到" }, { status: 404 });

				supplier.status = status;
				supplier.updated_at = new Date().toISOString().slice(0, 19).replace("T", " ");

				return json({ success: true });
			}

			return json({ success: false, error: "Unknown action" }, { status: 400 });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// Case 2: DB Execution
	try {
		if (action === "create_supplier") {
			const { supplier_code, supplier_name, contact, phone, address, remark } = body as {
				supplier_code: string;
				supplier_name: string;
				contact?: string;
				phone?: string;
				address?: string;
				remark?: string;
			};

			if (!supplier_code || !supplier_name) {
				return json(
					{ success: false, error: "供应商编码和供应商名称为必填项" },
					{ status: 400 },
				);
			}

			await db
				.prepare(
					`INSERT INTO supplier (supplier_code, supplier_name, contact, phone, address, remark)
					 VALUES (?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					supplier_code,
					supplier_name,
					contact || null,
					phone || null,
					address || null,
					remark || null,
				)
				.run();

			const created = await db
				.prepare("SELECT * FROM supplier WHERE supplier_code = ?")
				.bind(supplier_code)
				.first<Supplier>();

			return json({ success: true, data: created });
		}

		if (action === "update_supplier") {
			const { id, supplier_name, contact, phone, address, status, remark } = body as {
				id: number;
				supplier_name: string;
				contact?: string;
				phone?: string;
				address?: string;
				status: number;
				remark?: string;
			};

			await db
				.prepare(
					`UPDATE supplier
					 SET supplier_name = ?, contact = ?, phone = ?, address = ?, status = ?, remark = ?, updated_at = CURRENT_TIMESTAMP
					 WHERE id = ?`,
				)
				.bind(
					supplier_name,
					contact || null,
					phone || null,
					address || null,
					status,
					remark || null,
					id,
				)
				.run();

			return json({ success: true });
		}

		if (action === "toggle_status") {
			const { id, status } = body as { id: number; status: number };

			await db
				.prepare(
					"UPDATE supplier SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
				)
				.bind(status, id)
				.run();

			return json({ success: true });
		}

		return json({ success: false, error: "Unknown action" }, { status: 400 });
	} catch (err) {
		const msg = String(err);
		if (msg.includes("UNIQUE constraint")) {
			return json(
				{ success: false, error: "供应商编码已存在，请使用不同的编码" },
				{ status: 409 },
			);
		}
		return json({ success: false, error: msg }, { status: 500 });
	}
};
