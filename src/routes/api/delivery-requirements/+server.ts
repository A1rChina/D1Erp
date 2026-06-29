import { devDeliveryRequirements, devDemands } from "$lib/server/devStore";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

// ========== Helper: generate unique delivery code ==========
function genDeliveryCode(prefix: string, devList: any[], field: string): string {
	const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
	const pattern = `${prefix}-${today}-`;
	const existing = devList
		.map((r) => r[field] as string)
		.filter((c) => c && c.startsWith(pattern))
		.map((c) => parseInt(c.slice(pattern.length), 10))
		.filter((n) => !isNaN(n));
	const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
	return `${pattern}${String(next).padStart(3, "0")}`;
}

const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");

// ========== GET: List delivery requirements ==========
export const GET: RequestHandler = async ({ locals }) => {
	const db = locals.db?.default;

	if (!db) {
		const list = devDeliveryRequirements.map((dr) => {
			const demand = devDemands.find((d) => d.code === dr.forecast_code);
			return {
				...dr,
				material_name: demand ? demand.materialName : "未知成品",
				material_code: demand ? demand.materialCode : "",
				project_name: demand ? demand.project : "",
				customer_name: demand ? demand.customer : "",
			};
		});
		list.sort(
			(a, b) =>
				a.delivery_date.localeCompare(b.delivery_date) ||
				b.delivery_code.localeCompare(a.delivery_code),
		);
		return json({ success: true, data: list });
	}

	try {
		const res = await db
			.prepare(
				`
			SELECT dr.*, 
				   fd.material_name, 
				   fd.material_code,
				   fd.project_name,
				   fd.customer_name
			FROM delivery_requirement dr
			LEFT JOIN forecast_demand fd ON dr.forecast_code = fd.demand_code
			ORDER BY dr.delivery_date ASC, dr.delivery_code DESC
		`,
			)
			.all<any>();
		return json({ success: true, data: res.results || [] });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};

// ========== POST: Create or Batch Generate ==========
export const POST: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { action } = body;

	if (!db) {
		try {
			if (action === "create") {
				const { forecast_code, delivery_date, delivery_qty, remark } = body;
				if (!forecast_code || !delivery_date || !delivery_qty) {
					return json({ success: false, error: "缺少必填字段" }, { status: 400 });
				}

				const delivery_code = genDeliveryCode(
					"DEL",
					devDeliveryRequirements,
					"delivery_code",
				);
				const newReq = {
					id: Date.now(),
					delivery_code,
					forecast_code,
					delivery_date,
					delivery_qty: parseInt(delivery_qty),
					status: "待排产",
					remark: remark || null,
					created_at: nowStr(),
				};
				devDeliveryRequirements.push(newReq);
				return json({ success: true, data: newReq });
			}

			if (action === "batch_generate") {
				const {
					forecast_code,
					start_date,
					end_date,
					qty,
					mode,
					interval_days,
					exclude_weekdays,
					remark,
				} = body;
				if (!forecast_code || !start_date || !end_date || !qty || !mode) {
					return json({ success: false, error: "缺少批量生成参数" }, { status: 400 });
				}

				const generated = [];
				const start = new Date(start_date);
				const end = new Date(end_date);
				const excludeSet = new Set(exclude_weekdays || []); // 0=Sunday, 1=Monday...

				let dayCounter = 0;
				let current = new Date(start);

				while (current <= end) {
					const weekday = current.getDay(); // 0-6

					// Skip excluded weekdays
					if (excludeSet.has(weekday)) {
						current.setDate(current.getDate() + 1);
						continue;
					}

					let shouldCreate = false;
					let currentQty = parseInt(qty);

					if (mode === "daily") {
						shouldCreate = true;
					} else if (mode === "interval") {
						const intDays = parseInt(interval_days || "1");
						if (dayCounter % intDays === 0) {
							shouldCreate = true;
						}
					} else if (mode === "consolidate") {
						const consDays = parseInt(body.consolidate_days || "2");
						if ((dayCounter + 1) % consDays === 0) {
							shouldCreate = true;
							currentQty = parseInt(qty) * consDays;
						}
					}

					if (shouldCreate) {
						const dateStr = current.toISOString().slice(0, 10);
						const delivery_code = genDeliveryCode(
							"DEL",
							[...devDeliveryRequirements, ...generated],
							"delivery_code",
						);
						generated.push({
							id: Date.now() + generated.length + Math.floor(Math.random() * 100),
							delivery_code,
							forecast_code,
							delivery_date: dateStr,
							delivery_qty: currentQty,
							status: "待排产",
							remark: remark ? `${remark} (批量生成)` : "批量生成",
							created_at: nowStr(),
						});
					}

					dayCounter++;
					current.setDate(current.getDate() + 1);
				}

				devDeliveryRequirements.push(...generated);
				return json({ success: true, count: generated.length });
			}

			return json({ success: false, error: "未知操作" }, { status: 400 });
		} catch (err: any) {
			return json({ success: false, error: err.message }, { status: 500 });
		}
	}

	// Cloudflare D1 Mode
	try {
		if (action === "create") {
			const { forecast_code, delivery_date, delivery_qty, remark } = body;
			if (!forecast_code || !delivery_date || !delivery_qty) {
				return json({ success: false, error: "缺少必填字段" }, { status: 400 });
			}

			const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
			const existingRes = await db
				.prepare(
					"SELECT delivery_code FROM delivery_requirement WHERE delivery_code LIKE ?",
				)
				.bind(`DEL-${today}-%`)
				.all<{ delivery_code: string }>();
			const existingCodes = existingRes.results || [];
			const pattern = `DEL-${today}-`;
			const existingNums = existingCodes
				.map((r) => r.delivery_code)
				.map((c) => parseInt(c.slice(pattern.length), 10))
				.filter((n) => !isNaN(n));
			const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
			const delivery_code = `DEL-${today}-${String(nextNum).padStart(3, "0")}`;

			await db
				.prepare(
					`
				INSERT INTO delivery_requirement (
					delivery_code, forecast_code, delivery_date, delivery_qty, status, remark
				) VALUES (?, ?, ?, ?, '待排产', ?)
			`,
				)
				.bind(
					delivery_code,
					forecast_code,
					delivery_date,
					parseInt(delivery_qty),
					remark || null,
				)
				.run();

			return json({ success: true, data: { delivery_code } });
		}

		if (action === "batch_generate") {
			const {
				forecast_code,
				start_date,
				end_date,
				qty,
				mode,
				interval_days,
				exclude_weekdays,
				remark,
			} = body;
			if (!forecast_code || !start_date || !end_date || !qty || !mode) {
				return json({ success: false, error: "缺少批量生成参数" }, { status: 400 });
			}

			const start = new Date(start_date);
			const end = new Date(end_date);
			const excludeSet = new Set(exclude_weekdays || []);

			const statements = [];
			const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");

			const existingRes = await db
				.prepare(
					"SELECT delivery_code FROM delivery_requirement WHERE delivery_code LIKE ?",
				)
				.bind(`DEL-${today}-%`)
				.all<{ delivery_code: string }>();
			const existingCodes = existingRes.results || [];
			const pattern = `DEL-${today}-`;
			const existingNums = existingCodes
				.map((r) => r.delivery_code)
				.map((c) => parseInt(c.slice(pattern.length), 10))
				.filter((n) => !isNaN(n));
			let nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;

			let dayCounter = 0;
			let current = new Date(start);
			let createdCount = 0;

			while (current <= end) {
				const weekday = current.getDay();

				if (excludeSet.has(weekday)) {
					current.setDate(current.getDate() + 1);
					continue;
				}

				let shouldCreate = false;
				let currentQty = parseInt(qty);

				if (mode === "daily") {
					shouldCreate = true;
				} else if (mode === "interval") {
					const intDays = parseInt(interval_days || "1");
					if (dayCounter % intDays === 0) {
						shouldCreate = true;
					}
				} else if (mode === "consolidate") {
					const consDays = parseInt(body.consolidate_days || "2");
					if ((dayCounter + 1) % consDays === 0) {
						shouldCreate = true;
						currentQty = parseInt(qty) * consDays;
					}
				}

				if (shouldCreate) {
					const dateStr = current.toISOString().slice(0, 10);
					const delivery_code = `DEL-${today}-${String(nextNum).padStart(3, "0")}`;
					nextNum++;
					statements.push(
						db
							.prepare(
								`
							INSERT INTO delivery_requirement (
								delivery_code, forecast_code, delivery_date, delivery_qty, status, remark
							) VALUES (?, ?, ?, ?, '待排产', ?)
						`,
							)
							.bind(
								delivery_code,
								forecast_code,
								dateStr,
								currentQty,
								remark ? `${remark} (批量生成)` : "批量生成",
							),
					);
					createdCount++;
				}

				dayCounter++;
				current.setDate(current.getDate() + 1);
			}

			if (statements.length > 0) {
				await db.batch(statements);
			}

			return json({ success: true, count: createdCount });
		}

		return json({ success: false, error: "未知操作" }, { status: 400 });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};

// ========== DELETE: Delete a requirement ==========
export const DELETE: RequestHandler = async ({ locals, request }) => {
	const db = locals.db?.default;
	const body = (await request.json()) as any;
	const { delivery_code } = body;

	if (!delivery_code) {
		throw error(400, "缺少交付单号");
	}

	if (!db) {
		const idx = devDeliveryRequirements.findIndex((dr) => dr.delivery_code === delivery_code);
		if (idx !== -1) {
			const req = devDeliveryRequirements[idx];
			if (req.status !== "待排产") {
				return json(
					{ success: false, error: "已排产或已交付的订单不能被删除" },
					{ status: 400 },
				);
			}
			devDeliveryRequirements.splice(idx, 1);
			return json({ success: true });
		}
		return json({ success: false, error: "交付计划不存在" }, { status: 404 });
	}

	try {
		const req = await db
			.prepare("SELECT status FROM delivery_requirement WHERE delivery_code = ?")
			.bind(delivery_code)
			.first<any>();
		if (!req) return json({ success: false, error: "交付计划不存在" }, { status: 404 });
		if (req.status !== "待排产") {
			return json(
				{ success: false, error: "已排产或已交付的订单不能被删除" },
				{ status: 400 },
			);
		}

		await db
			.prepare("DELETE FROM delivery_requirement WHERE delivery_code = ?")
			.bind(delivery_code)
			.run();
		return json({ success: true });
	} catch (err: any) {
		return json({ success: false, error: err.message }, { status: 500 });
	}
};
