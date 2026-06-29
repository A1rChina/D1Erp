import { devEquipments } from "$lib/server/devStore";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Types ==========
type Equipment = {
	id: number;
	equipment_code: string;
	asset_code: string | null;
	equipment_no: string | null;
	asset_subclass: string | null;
	equipment_name: string;
	model: string | null;
	brand_model: string | null;
	capacity: string | null;
	status: number; // 1-正常, 2-检修中, 3-停机
	remark: string | null;
	created_at: string;
	updated_at: string;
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

function normalizeEquipment(eq: Equipment) {
	return {
		...eq,
		asset_code: eq.asset_code || eq.equipment_code,
		equipment_no: eq.equipment_no || eq.equipment_code,
		asset_subclass: eq.asset_subclass || eq.capacity || "",
		brand_model: eq.brand_model || eq.model || "",
	};
}

// ========== GET: List or detail ==========
export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db?.default;
	const equipmentId = url.searchParams.get("equipment_id");

	// Case 1: Mock dev store fallback
	if (!db) {
		if (equipmentId) {
			const eqid = parseInt(equipmentId);
			const eq = devEquipments.find((e) => e.id === eqid);
			if (!eq) return json({ success: false, error: "设备不存在" }, { status: 404 });
			return json({ success: true, data: normalizeEquipment(eq) });
		} else {
			const list = devEquipments.map((eq) => normalizeEquipment(eq));
			list.sort((a, b) => b.id - a.id);
			return json({ success: true, data: list });
		}
	}

	// Case 2: SQLite D1 queries
	try {
		if (equipmentId) {
			const eq = await db
				.prepare("SELECT * FROM equipment WHERE id = ?")
				.bind(equipmentId)
				.first<Equipment>();
			if (!eq) return json({ success: false, error: "设备不存在" }, { status: 404 });
			return json({ success: true, data: normalizeEquipment(eq) });
		} else {
			const listRes = await db
				.prepare("SELECT * FROM equipment ORDER BY id DESC")
				.all<Equipment>();
			return json({
				success: true,
				data: (listRes.results || []).map((eq) => normalizeEquipment(eq)),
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
			if (action === "create_equipment") {
				const {
					asset_code,
					equipment_no,
					asset_subclass,
					equipment_name,
					brand_model,
					status,
					remark,
				} = body;
				if (!asset_code || !equipment_no || !equipment_name) {
					return json(
						{ success: false, error: "设备编码和名称为必填项" },
						{ status: 400 },
					);
				}
				if (
					devEquipments.some(
						(e) =>
							(e.asset_code || e.equipment_code) === asset_code ||
							e.equipment_no === equipment_no,
					)
				) {
					return json({ success: false, error: "设备编码已存在" }, { status: 409 });
				}

				const newId =
					devEquipments.length > 0 ? Math.max(...devEquipments.map((e) => e.id)) + 1 : 1;
				const now = getBeijingTimestamp();
				const newEq = {
					id: newId,
					equipment_code: asset_code,
					asset_code,
					equipment_no,
					asset_subclass: asset_subclass || null,
					equipment_name,
					model: brand_model || null,
					brand_model: brand_model || null,
					capacity: asset_subclass || null,
					status: status !== undefined ? parseInt(status) : 1,
					remark: remark || null,
					created_at: now,
					updated_at: now,
				};
				devEquipments.push(newEq);
				return json({ success: true, data: normalizeEquipment(newEq) });
			}

			if (action === "update_equipment") {
				const {
					id,
					asset_code,
					equipment_no,
					asset_subclass,
					equipment_name,
					brand_model,
					status,
					remark,
				} = body;
				const eq = devEquipments.find((e) => e.id === id);
				if (!eq) return json({ success: false, error: "设备未找到" }, { status: 404 });

				eq.equipment_code = asset_code;
				eq.asset_code = asset_code;
				eq.equipment_no = equipment_no;
				eq.asset_subclass = asset_subclass || null;
				eq.equipment_name = equipment_name;
				eq.model = brand_model || null;
				eq.brand_model = brand_model || null;
				eq.capacity = asset_subclass || null;
				eq.status = parseInt(status);
				eq.remark = remark || null;
				eq.updated_at = getBeijingTimestamp();

				return json({ success: true });
			}

			if (action === "delete_equipment") {
				const { id } = body;
				const idx = devEquipments.findIndex((e) => e.id === id);
				if (idx !== -1) {
					devEquipments.splice(idx, 1);
				}
				return json({ success: true });
			}

			return json({ success: false, error: "Unknown action" }, { status: 400 });
		} catch (err) {
			return json({ success: false, error: String(err) }, { status: 500 });
		}
	}

	// Case 2: SQLite D1 Execution
	try {
		if (action === "create_equipment") {
			const {
				asset_code,
				equipment_no,
				asset_subclass,
				equipment_name,
				brand_model,
				status,
				remark,
			} = body;
			if (!asset_code || !equipment_no || !equipment_name) {
				return json({ success: false, error: "设备编码和名称为必填项" }, { status: 400 });
			}

			const now = getBeijingTimestamp();
			await db
				.prepare(
					`
				INSERT INTO equipment (equipment_code, asset_code, equipment_no, asset_subclass, equipment_name, model, brand_model, capacity, status, remark, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`,
				)
				.bind(
					asset_code,
					asset_code,
					equipment_no,
					asset_subclass || null,
					equipment_name,
					brand_model || null,
					brand_model || null,
					asset_subclass || null,
					status !== undefined ? parseInt(status) : 1,
					remark || null,
					now,
					now,
				)
				.run();

			const created = await db
				.prepare("SELECT * FROM equipment WHERE asset_code = ?")
				.bind(asset_code)
				.first<Equipment>();
			return json({ success: true, data: created ? normalizeEquipment(created) : null });
		}

		if (action === "update_equipment") {
			const {
				id,
				asset_code,
				equipment_no,
				asset_subclass,
				equipment_name,
				brand_model,
				status,
				remark,
			} = body;
			const now = getBeijingTimestamp();

			await db
				.prepare(
					`
				UPDATE equipment
				SET equipment_code = ?, asset_code = ?, equipment_no = ?, asset_subclass = ?, equipment_name = ?, model = ?, brand_model = ?, capacity = ?, status = ?, remark = ?, updated_at = ?
				WHERE id = ?
			`,
				)
				.bind(
					asset_code,
					asset_code,
					equipment_no,
					asset_subclass || null,
					equipment_name,
					brand_model || null,
					brand_model || null,
					asset_subclass || null,
					parseInt(status),
					remark || null,
					now,
					id,
				)
				.run();

			return json({ success: true });
		}

		if (action === "delete_equipment") {
			const { id } = body;
			await db.prepare("DELETE FROM equipment WHERE id = ?").bind(id).run();
			return json({ success: true });
		}

		return json({ success: false, error: "Unknown action" }, { status: 400 });
	} catch (err) {
		const msg = String(err);
		if (msg.includes("UNIQUE constraint")) {
			return json({ success: false, error: "设备编码已存在" }, { status: 409 });
		}
		return json({ success: false, error: msg }, { status: 500 });
	}
};
