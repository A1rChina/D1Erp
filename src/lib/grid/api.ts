export interface GridColumn {
	name: string;
	type: string; // text | number | date | checkbox | select | status | relation | readonly
	sqliteType: string;
	notnull: boolean;
	pk: boolean;
	dflt_value: any;
	relationTable: string | null;
	relationValueField: string | null;
	relationLabelField: string | null;
	options: Array<{ label: string; value: any }> | null;
}

export interface SchemaResponse {
	table: string;
	columns: GridColumn[];
}

export interface RowsResponse {
	rows: any[];
	total: number;
}

// 缓存关系字段选项，以减少重复请求
const relationCache = new Map<string, Array<{ label: string; value: any }>>();

export async function fetchTables(database: string): Promise<string[]> {
	const res = await fetch(`/api/grid/tables?database=${encodeURIComponent(database)}`);
	if (!res.ok) throw new Error(await res.text());
	return res.json();
}

export async function fetchSchema(database: string, table: string): Promise<SchemaResponse> {
	const res = await fetch(
		`/api/grid/schema?database=${encodeURIComponent(database)}&table=${encodeURIComponent(table)}`,
	);
	if (!res.ok) throw new Error(await res.text());
	return res.json();
}

export async function saveFieldMeta(
	database: string,
	payload: {
		table: string;
		field: string;
		type: string;
		relationTable?: string | null;
		relationValueField?: string | null;
		relationLabelField?: string | null;
		options?: any[] | null;
	},
): Promise<{ success: boolean }> {
	const res = await fetch(`/api/grid/schema?database=${encodeURIComponent(database)}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
	});
	if (!res.ok) throw new Error(await res.text());
	return res.json();
}

export async function fetchRows(
	database: string,
	table: string,
	page: number,
	pageSize: number,
): Promise<RowsResponse> {
	const res = await fetch(
		`/api/grid/rows?database=${encodeURIComponent(database)}&table=${encodeURIComponent(table)}&page=${page}&pageSize=${pageSize}`,
	);
	if (!res.ok) throw new Error(await res.text());
	return res.json();
}

export async function fetchRelationOptions(
	database: string,
	table: string,
	valueField: string,
	labelField: string,
	bypassCache = false,
): Promise<Array<{ label: string; value: any }>> {
	const cacheKey = `${database}:${table}:${valueField}:${labelField}`;
	if (!bypassCache && relationCache.has(cacheKey)) {
		return relationCache.get(cacheKey)!;
	}

	const res = await fetch(
		`/api/grid/relation-options?database=${encodeURIComponent(database)}&table=${encodeURIComponent(
			table,
		)}&valueField=${encodeURIComponent(valueField)}&labelField=${encodeURIComponent(labelField)}`,
	);
	if (!res.ok) throw new Error(await res.text());

	const data = await res.json<Array<{ label: string; value: any }>>();
	relationCache.set(cacheKey, data);
	return data;
}

export async function createTable(
	database: string,
	table: string,
	columns: Array<{ name: string; type: string }>,
): Promise<{ success: boolean }> {
	const res = await fetch(`/api/grid/tables?database=${encodeURIComponent(database)}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ table, columns }),
	});
	if (!res.ok) throw new Error(await res.text());
	return res.json();
}

export async function syncChanges(
	database: string,
	payload: {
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
	},
): Promise<{ success: boolean }> {
	const res = await fetch(`/api/grid/sync?database=${encodeURIComponent(database)}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
	});
	if (!res.ok) throw new Error(await res.text());
	return res.json();
}
