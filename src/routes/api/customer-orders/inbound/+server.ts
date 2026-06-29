import {
	devDemands,
	devInbounds,
	devInventoryLedger,
	devInventoryTransactions,
	devMaterials,
} from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const DEFAULT_LOCATIONS: Record<string, string> = {
	"PROF-AL-001": "原材料区-A01",
	"PROF-PL-003": "原材料区-B02",
	"WIRE-HV-010": "原材料区-C03",
	"SCREW-M4-50": "辅料区-D01",
};

const getDefaultLocation = (code: string) => DEFAULT_LOCATIONS[code] || "默认仓";

type MaterialProgress = {
	required_qty: number;
	inbound_qty: number;
	status: string;
};

function deriveMaterialStatus(requiredQty: number, inboundQty: number) {
	if (inboundQty >= requiredQty) return "已到货";
	if (inboundQty > 0) return "部分到货";
	return "待催办";
}

function deriveExecutionStatus(materials: MaterialProgress[]) {
	if (materials.length === 0) return 1;

	if (materials.every((m) => Number(m.inbound_qty || 0) >= Number(m.required_qty || 0))) {
		return 3;
	}

	const hasProgress = materials.some(
		(m) =>
			Number(m.inbound_qty || 0) > 0 ||
			m.status === "在途" ||
			m.status === "部分到货" ||
			m.status === "已到货",
	);

	return hasProgress ? 2 : 1;
}

export const POST: RequestHandler = async ({ request, locals }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { execution_code, material_code, inbound_qty, operator } = body;

	if (!execution_code || !material_code || !inbound_qty || inbound_qty <= 0) {
		throw error(400, "Invalid or missing parameters");
	}

	const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");

	// Case 1: Mock fallback
	if (!db) {
		const matIdx = devMaterials.findIndex(
			(m) => m.execution_code === execution_code && m.material_code === material_code,
		);
		if (matIdx === -1) {
			throw error(404, "Material requirement not found");
		}

		const mat = devMaterials[matIdx];
		const remainingQty = Math.max(0, mat.required_qty - mat.inbound_qty);
		if (remainingQty <= 0) {
			throw error(400, "Material requirement is already fully received");
		}
		if (inbound_qty > remainingQty) {
			throw error(400, `Inbound quantity cannot exceed remaining quantity ${remainingQty}`);
		}

		const nextInbound = Math.min(mat.required_qty, mat.inbound_qty + inbound_qty);
		mat.inbound_qty = nextInbound;
		mat.status = deriveMaterialStatus(mat.required_qty, nextInbound);

		const count = devInbounds.filter((i) =>
			i.created_at?.startsWith(new Date().toISOString().slice(0, 10)),
		).length;
		const inboundCode = `INB-${dateStr}-${String(count + 1).padStart(2, "0")}`;

		devInbounds.unshift({
			id: Date.now(),
			inbound_code: inboundCode,
			execution_code,
			material_code,
			material_name: mat.material_name,
			inbound_qty,
			operator: operator || "system",
			created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
		});

		// Trigger parent EO status update in devDemands
		for (const d of devDemands) {
			const push = d.pushes.find((p: any) => p.orderCode === execution_code);
			if (push) {
				// We don't store status directly on pushes in devStore (we calculate dynamically on GET),
				// but let's make sure it matches.
			}
		}

		// Update inventory ledger in mock store
		let ledgerEntry = devInventoryLedger.find(
			(il) => il.material_code === material_code && il.material_type === "raw",
		);
		const location = ledgerEntry
			? ledgerEntry.warehouse_location
			: getDefaultLocation(material_code);
		const qtyBefore = ledgerEntry ? ledgerEntry.qty_on_hand : 0;
		const qtyAfter = qtyBefore + inbound_qty;

		if (ledgerEntry) {
			ledgerEntry.qty_on_hand = qtyAfter;
			ledgerEntry.updated_at = new Date().toISOString().slice(0, 19).replace("T", " ");
		} else {
			const newId =
				devInventoryLedger.length > 0
					? Math.max(...devInventoryLedger.map((il) => il.id)) + 1
					: 1;
			devInventoryLedger.push({
				id: newId,
				material_code,
				material_name: mat.material_name,
				material_type: "raw",
				warehouse_location: location,
				qty_on_hand: qtyAfter,
				unit: "件",
				updated_at: new Date().toISOString().slice(0, 19).replace("T", " "),
			});
		}

		// Insert transaction into mock store
		const txnPrefix = `TXN-${dateStr}-`;
		const txnExisting = devInventoryTransactions
			.map((r: any) => r.trans_code as string)
			.filter((c: any) => c && c.startsWith(txnPrefix))
			.map((c: any) => parseInt(c.slice(txnPrefix.length), 10))
			.filter((n: any) => !isNaN(n));
		const txnNext = txnExisting.length > 0 ? Math.max(...txnExisting) + 1 : 1;
		const txnCode = `${txnPrefix}${String(txnNext).padStart(3, "0")}`;

		const newTxnId =
			devInventoryTransactions.length > 0
				? Math.max(...devInventoryTransactions.map((t) => t.id)) + 1
				: 1;

		devInventoryTransactions.unshift({
			id: newTxnId,
			trans_code: txnCode,
			material_code,
			material_name: mat.material_name,
			material_type: "raw",
			trans_type: "inbound",
			qty: inbound_qty,
			qty_before: qtyBefore,
			qty_after: qtyAfter,
			ref_code: inboundCode,
			warehouse_location: location,
			operator: operator || "system",
			remark: "收货入库",
			created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
		});

		return json({ success: true, inbound_code: inboundCode });
	}

	// Case 2: D1 database
	try {
		// 1. Get current material requirement
		const mat = await db
			.prepare(
				"SELECT * FROM execution_order_material WHERE execution_code = ? AND material_code = ?",
			)
			.bind(execution_code, material_code)
			.first<any>();

		if (!mat) {
			throw error(404, "Material requirement not found");
		}

		const remainingQty = Math.max(0, mat.required_qty - mat.inbound_qty);
		if (remainingQty <= 0) {
			throw error(400, "Material requirement is already fully received");
		}
		if (inbound_qty > remainingQty) {
			throw error(400, `Inbound quantity cannot exceed remaining quantity ${remainingQty}`);
		}

		// 2. Count existing inbounds today to generate sequential inbound_code
		const todayStart = new Date().toISOString().slice(0, 10);
		const countRes = await db
			.prepare("SELECT COUNT(*) as count FROM purchase_inbound WHERE created_at LIKE ?")
			.bind(`${todayStart}%`)
			.first<any>();
		const count = countRes?.count || 0;
		const inboundCode = `INB-${dateStr}-${String(count + 1).padStart(2, "0")}`;

		// 3. Insert purchase_inbound record
		await db
			.prepare(
				`
			INSERT INTO purchase_inbound (
				inbound_code, execution_code, material_code, material_name, inbound_qty, operator, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?)
		`,
			)
			.bind(
				inboundCode,
				execution_code,
				material_code,
				mat.material_name,
				inbound_qty,
				operator || "system",
				new Date().toISOString().slice(0, 19).replace("T", " "),
			)
			.run();

		// 4. Update material requirement status and inbound_qty
		const nextInbound = Math.min(mat.required_qty, mat.inbound_qty + inbound_qty);
		const nextMaterialStatus = deriveMaterialStatus(mat.required_qty, nextInbound);
		await db
			.prepare(
				`
			UPDATE execution_order_material 
			SET inbound_qty = ?, status = ? 
			WHERE execution_code = ? AND material_code = ?
		`,
			)
			.bind(nextInbound, nextMaterialStatus, execution_code, material_code)
			.run();

		// 5. Update parent EO status from all material rows, not only this inbound line.
		const materialsRes = await db
			.prepare(
				"SELECT required_qty, inbound_qty, status FROM execution_order_material WHERE execution_code = ?",
			)
			.bind(execution_code)
			.all<MaterialProgress>();
		const nextStatus = deriveExecutionStatus(materialsRes.results || []);

		await db
			.prepare("UPDATE execution_order SET status = ? WHERE execution_code = ?")
			.bind(nextStatus, execution_code)
			.run();

		// 6. Query current inventory before updating
		const ledgerRow = await db
			.prepare(
				"SELECT warehouse_location, qty_on_hand FROM inventory_ledger WHERE material_code = ? AND material_type = 'raw' LIMIT 1",
			)
			.bind(material_code)
			.first<any>();
		const locationDb = ledgerRow?.warehouse_location || getDefaultLocation(material_code);
		const qtyBeforeDb = ledgerRow?.qty_on_hand ?? 0;
		const qtyAfterDb = qtyBeforeDb + inbound_qty;

		// 7. Upsert into inventory_ledger
		await db
			.prepare(
				`
			INSERT INTO inventory_ledger (
				material_code, material_name, material_type, warehouse_location, qty_on_hand, unit, updated_at
			) VALUES (?, ?, 'raw', ?, ?, '件', CURRENT_TIMESTAMP)
			ON CONFLICT(material_code, material_type, warehouse_location) DO UPDATE SET
				qty_on_hand = qty_on_hand + EXCLUDED.qty_on_hand,
				updated_at = CURRENT_TIMESTAMP
		`,
			)
			.bind(material_code, mat.material_name, locationDb, inbound_qty)
			.run();

		// 8. Generate sequential transaction code
		const txnSeqRes = await db
			.prepare("SELECT COUNT(*) as count FROM inventory_transaction WHERE created_at LIKE ?")
			.bind(`${todayStart}%`)
			.first<any>();
		const txnSeq = txnSeqRes?.count || 0;
		const transCode = `TXN-${dateStr}-${String(txnSeq + 1).padStart(3, "0")}`;

		// 9. Insert into inventory_transaction
		await db
			.prepare(
				`
			INSERT INTO inventory_transaction (
				trans_code, material_code, material_name, material_type, trans_type, qty,
				qty_before, qty_after, ref_code, warehouse_location, operator, remark, created_at
			) VALUES (?, ?, ?, 'raw', 'inbound', ?, ?, ?, ?, ?, ?, '收货入库', ?)
		`,
			)
			.bind(
				transCode,
				material_code,
				mat.material_name,
				inbound_qty,
				qtyBeforeDb,
				qtyAfterDb,
				inboundCode,
				locationDb,
				operator || "system",
				new Date().toISOString().slice(0, 19).replace("T", " "),
			)
			.run();

		return json({ success: true, inbound_code: inboundCode });
	} catch (err: any) {
		throw error(500, `Database error: ${err.message}`);
	}
};
