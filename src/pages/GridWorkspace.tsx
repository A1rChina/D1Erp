import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Grid } from "../components/grid/Grid";
import type { GridColumn, SchemaResponse } from "../lib/grid/api";
import {
	createTable,
	fetchRelationOptions,
	fetchRows,
	fetchSchema,
	fetchTables,
	saveFieldMeta,
	syncChanges,
} from "../lib/grid/api";

interface GridWorkspaceProps {
	database: string;
}

export const GridWorkspace: React.FC<GridWorkspaceProps> = ({ database }) => {
	const [tables, setTables] = useState<string[]>([]);
	const [activeTable, setActiveTable] = useState<string>("");
	const [schema, setSchema] = useState<SchemaResponse | null>(null);

	// Pagination & Data Rows
	const [rows, setRows] = useState<any[]>([]);
	const [total, setTotal] = useState<number>(0);
	const [page, setPage] = useState<number>(1);
	const [pageSize] = useState<number>(100);
	const [selectedRows, setSelectedRows] = useState<any[]>([]);

	// Status of sync & notifications
	const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
	const [loading, setLoading] = useState<boolean>(false);
	const [toastMsg, setToastMsg] = useState<{
		text: string;
		type: "success" | "error" | "info";
	} | null>(null);

	// Local buffering states
	const [pendingChanges, setPendingChanges] = useState<Record<string, Record<string, any>>>({}); // Cell updates for existing rows
	const [pendingNewRows, setPendingNewRows] = useState<any[]>([]); // Locally added rows
	const [pendingDeletedRows, setPendingDeletedRows] = useState<Array<string | number>>([]); // Row deletions
	const [pendingNewCols, setPendingNewCols] = useState<Array<{ name: string; type: string }>>([]); // Locally added columns
	const [pendingRenamedCols, setPendingRenamedCols] = useState<
		Array<{ oldName: string; newName: string }>
	>([]); // Column renames
	const [pendingDroppedCols, setPendingDroppedCols] = useState<string[]>([]); // Column drops

	// Relation dropdown options map
	const [relationOptionsMap, setRelationOptionsMap] = useState<
		Record<string, Array<{ label: string; value: any }>>
	>({});

	// Modals controls
	const [showCreateTableModal, setShowCreateTableModal] = useState<boolean>(false);
	const [newTableName, setNewTableName] = useState<string>("");
	const [newTableColName, setNewTableColName] = useState<string>("");
	const [newTableColType, setNewTableColType] = useState<string>("TEXT");

	const [showAddColModal, setShowAddColModal] = useState<boolean>(false);
	const [newColName, setNewColName] = useState<string>("");
	const [newColType, setNewColType] = useState<string>("text");

	const [editingColumn, setEditingColumn] = useState<GridColumn | null>(null);

	// Column meta settings editing inputs
	const [colType, setColType] = useState<string>("text");
	const [relationTable, setRelationTable] = useState<string>("");
	const [relationValueField, setRelationValueField] = useState<string>("id");
	const [relationLabelField, setRelationLabelField] = useState<string>("");
	const [optionsText, setOptionsText] = useState<string>("");
	const [renameTo, setRenameTo] = useState<string>("");

	// Toast notification display helper
	const showToast = useCallback((text: string, type: "success" | "error" | "info" = "info") => {
		setToastMsg({ text, type });
		setTimeout(() => {
			setToastMsg((prev) => (prev?.text === text ? null : prev));
		}, 3000);
	}, []);

	// Load all tables from database
	const loadTables = useCallback(async () => {
		try {
			const data = await fetchTables(database);
			setTables(data);
			if (data.length > 0 && !activeTable) {
				setActiveTable(data[0]);
			}
		} catch (err: any) {
			showToast("操作失败：" + err.message, "error");
		}
	}, [database, activeTable, showToast]);

	useEffect(() => {
		loadTables();
	}, [database]);

	// Load schema and data rows for selected table
	const loadTableData = useCallback(
		async (tableName: string, targetPage = page) => {
			if (!tableName) return;
			setLoading(true);
			try {
				// Reset all frontend local buffers
				setPendingChanges({});
				setPendingNewRows([]);
				setPendingDeletedRows([]);
				setPendingNewCols([]);
				setPendingRenamedCols([]);
				setPendingDroppedCols([]);
				const [schemaData, rowsData] = await Promise.all([
					fetchSchema(database, tableName),
					fetchRows(database, tableName, targetPage, pageSize),
				]);

				setSchema(schemaData);
				setRows(rowsData.rows);
				setTotal(rowsData.total);
				setPage(targetPage);

				// Pre-fetch options for relation columns
				const relCols = schemaData.columns.filter((c) => c.type === "relation");
				const relationTables = Array.from(
					new Set(relCols.map((c) => c.relationTable).filter(Boolean)),
				);

				for (const rTable of relationTables) {
					if (rTable) {
						const col = relCols.find((c) => c.relationTable === rTable);
						if (col && col.relationValueField && col.relationLabelField) {
							try {
								const options = await fetchRelationOptions(
									database,
									rTable,
									col.relationValueField,
									col.relationLabelField,
								);
								setRelationOptionsMap((prev) => ({
									...prev,
									[rTable]: options,
								}));
							} catch (e) {
								console.error("Failed to load relation options for " + rTable, e);
							}
						}
					}
				}
			} catch (err: any) {
				showToast("加载表 " + tableName + " 失败：" + err.message, "error");
			} finally {
				setLoading(false);
			}
		},
		[database, page, pageSize, showToast],
	);

	useEffect(() => {
		if (activeTable) {
			loadTableData(activeTable, 1);
		}
	}, [activeTable]);

	// Compute primary key column name
	const primaryKey = useMemo(() => {
		return schema?.columns.find((c) => c.pk)?.name || "id";
	}, [schema]);

	// Compute Columns schema with local buffers applied
	const computedColumns = useMemo(() => {
		if (!schema) return [];
		let cols = [...schema.columns];
		// Filter out dropped columns
		cols = cols.filter((c) => !pendingDroppedCols.includes(c.name));
		// Map renamed columns
		cols = cols.map((c) => {
			const rename = pendingRenamedCols.find((r) => r.oldName === c.name);
			if (rename) {
				return { ...c, name: rename.newName };
			}
			return c;
		});
		// Append locally added columns
		pendingNewCols.forEach((col) => {
			cols.push({
				name: col.name,
				type: col.type,
				sqliteType: col.type === "number" ? "INTEGER" : "TEXT",
				notnull: false,
				pk: false,
				dflt_value: null,
				relationTable: null,
				relationValueField: null,
				relationLabelField: null,
				options: null,
			});
		});
		return cols;
	}, [schema, pendingNewCols, pendingRenamedCols, pendingDroppedCols]);

	// Hide the `id` column from the grid display (while keeping it in schema/rows data)
	const filteredColumns = useMemo(() => {
		return computedColumns.filter((c) => c.name.toLowerCase() !== "id");
	}, [computedColumns]);

	const editableFields = useMemo(() => {
		return filteredColumns
			.filter((c) => c.name !== primaryKey && !c.pk && c.type !== "readonly")
			.map((c) => c.name);
	}, [filteredColumns, primaryKey]);

	const createEmptyDraftRow = useCallback(
		(tempId: string) => {
			const row: Record<string, any> = {
				[primaryKey]: tempId,
			};

			computedColumns.forEach((c) => {
				if (c.name === primaryKey) {
					row[c.name] = tempId;
					return;
				}

				row[c.name] =
					c.dflt_value !== null && c.dflt_value !== undefined ? c.dflt_value : null;
			});

			return row;
		},
		[computedColumns, primaryKey],
	);

	// Compute rows with local buffers applied
	const computedRows = useMemo(() => {
		const deletedIds = new Set(pendingDeletedRows.map((id) => String(id)));
		return [...rows, ...pendingNewRows].filter((r) => !deletedIds.has(String(r[primaryKey])));
	}, [rows, pendingNewRows, pendingDeletedRows, primaryKey]);

	// Total pending changes count
	const pendingCount = useMemo(() => {
		const cellEdits = Object.keys(pendingChanges).reduce(
			(sum, rowId) => sum + Object.keys(pendingChanges[rowId]).length,
			0,
		);
		return (
			cellEdits +
			pendingNewRows.length +
			pendingDeletedRows.length +
			pendingNewCols.length +
			pendingRenamedCols.length +
			pendingDroppedCols.length
		);
	}, [
		pendingChanges,
		pendingNewRows,
		pendingDeletedRows,
		pendingNewCols,
		pendingRenamedCols,
		pendingDroppedCols,
	]);

	useEffect(() => {
		if (pendingCount > 0 && saveStatus === "saved") {
			setSaveStatus("idle");
		}
	}, [pendingCount, saveStatus]);

	useEffect(() => {
		if (saveStatus !== "saved" && saveStatus !== "error") return;

		const timer = window.setTimeout(() => {
			setSaveStatus((current) => (current === saveStatus ? "idle" : current));
		}, 2500);

		return () => window.clearTimeout(timer);
	}, [saveStatus]);

	// Safe page changer
	const handlePageChange = useCallback(
		(newPage: number) => {
			if (pendingCount > 0) {
				if (
					!window.confirm(
						"Unsaved local changes will be discarded when changing pages. Continue?",
					)
				) {
					return;
				}
			}
			loadTableData(activeTable, newPage);
		},
		[pendingCount, activeTable, loadTableData],
	);

	// Handle cell edit changes locally
	const handleCellChange = useCallback(
		(rowId: string | number, field: string, value: any) => {
			if (String(rowId).startsWith("temp_")) {
				// Update locally added row directly
				setPendingNewRows((prev) =>
					prev.map((r) => (r[primaryKey] === rowId ? { ...r, [field]: value } : r)),
				);
			} else {
				// Track modifications for existing rows
				setPendingChanges((prev) => {
					const rowChanges = prev[rowId] ? { ...prev[rowId] } : {};
					const originalRow = rows.find((r) => r[primaryKey] === rowId);
					const originalVal = originalRow ? originalRow[field] : undefined;

					if (originalVal === value) {
						delete rowChanges[field];
					} else {
						rowChanges[field] = value;
					}

					const next = { ...prev };
					if (Object.keys(rowChanges).length === 0) {
						delete next[rowId];
					} else {
						next[rowId] = rowChanges;
					}
					return next;
				});
			}
		},
		[rows, primaryKey],
	);

	// Row tracking
	const handleRowsSelect = useCallback((rows: any[]) => {
		setSelectedRows(rows);
	}, []);

	const coercePastedValue = useCallback(
		(col: GridColumn, rawValue: string) => {
			const trimmed = rawValue.trim();
			if (trimmed === "") return null;
			if (col.type === "checkbox") {
				const lower = trimmed.toLowerCase();
				return lower === "true" || lower === "1" || lower === "yes" || lower === "y"
					? 1
					: 0;
			}

			if (col.type === "number") {
				const normalized = trimmed.replace(/,/g, "");
				const parsed = Number(normalized);
				return Number.isFinite(parsed) ? parsed : rawValue;
			}

			if (col.type === "select" || col.type === "status") {
				const option = (col.options || []).find(
					(opt) => String(opt.value) === rawValue || String(opt.label) === rawValue,
				);
				return option ? option.value : rawValue;
			}

			if (col.type === "relation") {
				const options = relationOptionsMap[col.relationTable || ""] || [];
				const option = options.find(
					(opt) => String(opt.value) === rawValue || String(opt.label) === rawValue,
				);
				return option ? option.value : rawValue;
			}

			return rawValue;
		},
		[relationOptionsMap],
	);

	const handleBlankCellEdit = useCallback(
		(field: string, rawValue: any) => {
			if (!schema) return;

			const col = filteredColumns.find((c) => c.name === field);
			if (!col || !editableFields.includes(field)) return;

			const value =
				typeof rawValue === "string" ? coercePastedValue(col, rawValue) : rawValue;
			if (value === null || value === undefined || value === "") return;

			const tempId = "temp_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
			const newRow = {
				...createEmptyDraftRow(tempId),
				[field]: value,
			};

			setPendingNewRows((prev) => [...prev, newRow]);
			showToast("Added a draft row from the blank row", "success");
		},
		[
			schema,
			filteredColumns,
			editableFields,
			coercePastedValue,
			createEmptyDraftRow,
			showToast,
		],
	);

	const handlePasteCells = useCallback(
		(target: readonly [number, number], values: readonly (readonly string[])[]) => {
			if (!schema || values.length === 0) return false;

			const [startCol, startRow] = target;
			if (startCol < 0 || startRow < 0) return false;

			const pasteRows = values.filter((row) => row.some((cell) => cell !== ""));
			if (pasteRows.length === 0) return false;

			const missingRowCount = Math.max(0, startRow + pasteRows.length - computedRows.length);
			const now = Date.now();
			const newRows = Array.from({ length: missingRowCount }, (_, index) =>
				createEmptyDraftRow(
					"temp_" + now + "_" + index + "_" + Math.random().toString(36).substring(2, 7),
				),
			);
			const targetRows = [...computedRows, ...newRows];
			const tempRowUpdates = new Map<string | number, Record<string, any>>();
			const existingEdits: Array<{ rowId: string | number; field: string; value: any }> = [];

			pasteRows.forEach((pasteRow, rowOffset) => {
				const row = targetRows[startRow + rowOffset];
				if (!row) return;

				const rowId = row[primaryKey];
				pasteRow.forEach((rawValue, colOffset) => {
					const col = filteredColumns[startCol + colOffset];
					if (!col || !editableFields.includes(col.name)) return;

					const value = coercePastedValue(col, rawValue);
					if (String(rowId).startsWith("temp_")) {
						const rowChanges = tempRowUpdates.get(rowId) || {};
						rowChanges[col.name] = value;
						tempRowUpdates.set(rowId, rowChanges);
					} else {
						existingEdits.push({ rowId, field: col.name, value });
					}
				});
			});

			if (tempRowUpdates.size > 0 || newRows.length > 0) {
				setPendingNewRows((prev) => {
					const updatedExistingDrafts = prev.map((row) => {
						const rowUpdates = tempRowUpdates.get(row[primaryKey]);
						return rowUpdates ? { ...row, ...rowUpdates } : row;
					});
					const addedDrafts = newRows.map((row) => {
						const rowUpdates = tempRowUpdates.get(row[primaryKey]);
						return rowUpdates ? { ...row, ...rowUpdates } : row;
					});
					return [...updatedExistingDrafts, ...addedDrafts];
				});
			}

			existingEdits.forEach(({ rowId, field, value }) => {
				handleCellChange(rowId, field, value);
			});

			showToast("已粘贴 " + pasteRows.length + " 行", "success");
			return false;
		},
		[
			schema,
			computedRows,
			createEmptyDraftRow,
			primaryKey,
			filteredColumns,
			editableFields,
			coercePastedValue,
			handleCellChange,
			showToast,
		],
	);

	// Remove/Delete Selected Row locally
	const handleDeleteRow = useCallback(() => {
		if (selectedRows.length === 0) {
			showToast("请先选中一行或多行", "info");
			return;
		}

		const selectedRowIds = selectedRows.map((row) => row[primaryKey]);
		const draftRowIds = new Set(selectedRowIds.filter((id) => String(id).startsWith("temp_")));
		const persistedRowIds = selectedRowIds.filter((id) => !String(id).startsWith("temp_"));

		if (draftRowIds.size > 0) {
			setPendingNewRows((prev) => prev.filter((row) => !draftRowIds.has(row[primaryKey])));
		}

		if (persistedRowIds.length > 0) {
			setPendingDeletedRows((prev) => {
				const next = new Map(prev.map((id) => [String(id), id]));
				persistedRowIds.forEach((id) => next.set(String(id), id));
				return Array.from(next.values());
			});
		}

		setSelectedRows([]);
		showToast(`已从视图中移除 ${selectedRowIds.length} 行，保存后将删除数据库记录`, "info");
	}, [selectedRows, primaryKey, showToast]);

	// Add Column locally
	const handleAddField = useCallback(
		(name: string, type: string) => {
			const nameRegex = /^[a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5]*$/;
			if (!nameRegex.test(name)) {
				showToast("列名格式无效", "error");
				return;
			}
			if (computedColumns.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
				showToast("列名已存在", "error");
				return;
			}

			setPendingNewCols((prev) => [...prev, { name, type }]);
			setPendingNewRows((prev) => prev.map((r) => ({ ...r, [name]: null })));
			setShowAddColModal(false);
			setNewColName("");
			showToast("已新增列 " + name, "success");
		},
		[computedColumns, showToast],
	);

	// Save all pending changes to database
	const handleSyncChanges = useCallback(async () => {
		if (!activeTable || !schema) return;

		const updateArray: Array<{ id: string | number; field: string; value: any }> = [];
		Object.keys(pendingChanges).forEach((rowId) => {
			const idVal = isNaN(Number(rowId)) ? rowId : Number(rowId);
			if (pendingDeletedRows.includes(rowId) || pendingDeletedRows.includes(idVal)) return;

			Object.keys(pendingChanges[rowId]).forEach((field) => {
				updateArray.push({
					id: idVal,
					field,
					value: pendingChanges[rowId][field],
				});
			});
		});

		const addArray = pendingNewRows.map((r) => {
			const copy = { ...r };
			delete copy[primaryKey];
			return copy;
		});

		const deleteArray = pendingDeletedRows.map((id) => (isNaN(Number(id)) ? id : Number(id)));

		const payload = {
			table: activeTable,
			primaryKey,
			columns: {
				add: pendingNewCols.map((c) => ({
					name: c.name,
					type: c.type === "number" ? "INTEGER" : "TEXT",
				})),
				rename: pendingRenamedCols,
				drop: pendingDroppedCols,
			},
			rows: {
				add: addArray,
				update: updateArray,
				delete: deleteArray,
			},
		};

		setSaveStatus("saving");
		try {
			await syncChanges(database, payload);
			showToast("所有修改已保存", "success");
			setSaveStatus("saved");
			await loadTableData(activeTable, page);
		} catch (err: any) {
			showToast("操作失败：" + err.message, "error");
			setSaveStatus("error");
		}
	}, [
		database,
		activeTable,
		schema,
		primaryKey,
		pendingChanges,
		pendingNewRows,
		pendingDeletedRows,
		pendingNewCols,
		pendingRenamedCols,
		pendingDroppedCols,
		page,
		loadTableData,
		showToast,
	]);

	// Discard all local modifications
	const handleDiscardChanges = useCallback(() => {
		if (window.confirm("Discard all unsaved changes? This cannot be undone.")) {
			if (activeTable) {
				loadTableData(activeTable, page);
				showToast("Discarded local changes", "info");
			}
		}
	}, [activeTable, page, loadTableData, showToast]);

	// Create a new table
	const handleCreateTable = useCallback(
		async (e: React.FormEvent) => {
			e.preventDefault();
			if (!newTableName) return;
			const nameRegex = /^[a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5]*$/;
			if (!nameRegex.test(newTableName)) {
				showToast("Invalid table name", "error");
				return;
			}

			setLoading(true);
			try {
				await createTable(database, newTableName, [
					{ name: newTableColName || "title", type: newTableColType || "TEXT" },
				]);
				showToast("Created table " + newTableName, "success");
				setShowCreateTableModal(false);
				setNewTableName("");
				setNewTableColName("");
				setNewTableColType("TEXT");

				const data = await fetchTables(database);
				setTables(data);
				setActiveTable(newTableName);
			} catch (err: any) {
				showToast("操作失败：" + err.message, "error");
			} finally {
				setLoading(false);
			}
		},
		[database, newTableName, newTableColName, newTableColType, showToast],
	);

	// Double click column header handler to open Column Settings Modal
	const handleHeaderDoubleClick = useCallback(
		(fieldName: string) => {
			const col = computedColumns.find((c) => c.name === fieldName);
			if (col) {
				setEditingColumn(col);
				setRenameTo(col.name);
				setColType(col.type || "text");
				setRelationTable(col.relationTable || "");
				setRelationValueField(col.relationValueField || "id");
				setRelationLabelField(col.relationLabelField || "");
				setOptionsText(
					col.options
						? col.options.map((o) => String(o.label) + ":" + String(o.value)).join("\n")
						: "",
				);
			}
		},
		[computedColumns],
	);

	// Rename a column locally
	const handleRenameField = useCallback(
		(oldName: string, newName: string) => {
			const nameRegex = /^[a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5]*$/;
			if (!nameRegex.test(newName)) {
				showToast("列名格式无效", "error");
				return;
			}
			if (computedColumns.some((c) => c.name.toLowerCase() === newName.toLowerCase())) {
				showToast("列名已存在", "error");
				return;
			}

			// Update locally added column if it is not yet saved to DB
			if (pendingNewCols.some((c) => c.name === oldName)) {
				setPendingNewCols((prev) =>
					prev.map((c) => (c.name === oldName ? { ...c, name: newName } : c)),
				);
				setPendingNewRows((prev) =>
					prev.map((r) => {
						const { [oldName]: val, ...rest } = r;
						return { ...rest, [newName]: val };
					}),
				);
			} else {
				// Update pendingRenamedCols for existing columns
				const existingRenameIdx = pendingRenamedCols.findIndex(
					(r) => r.newName === oldName,
				);
				if (existingRenameIdx > -1) {
					setPendingRenamedCols((prev) =>
						prev.map((r, idx) => (idx === existingRenameIdx ? { ...r, newName } : r)),
					);
				} else {
					setPendingRenamedCols((prev) => [...prev, { oldName, newName }]);
				}
			}

			// Update pendingChanges mapping
			setPendingChanges((prev) => {
				const next = { ...prev };
				Object.keys(next).forEach((rowId) => {
					if (oldName in next[rowId]) {
						next[rowId] = { ...next[rowId], [newName]: next[rowId][oldName] };
						delete next[rowId][oldName];
					}
				});
				return next;
			});

			setEditingColumn(null);
			showToast("已重命名 " + oldName + " 为 " + newName, "info");
		},
		[pendingNewCols, pendingRenamedCols, computedColumns, showToast],
	);

	// Drop a column locally
	const handleDeleteField = useCallback(
		(fieldName: string) => {
			if (pendingNewCols.some((c) => c.name === fieldName)) {
				setPendingNewCols((prev) => prev.filter((c) => c.name !== fieldName));
			} else {
				setPendingDroppedCols((prev) => [...prev, fieldName]);
			}

			// Clean up pendingChanges for this field
			setPendingChanges((prev) => {
				const next = { ...prev };
				Object.keys(next).forEach((rowId) => {
					if (fieldName in next[rowId]) {
						next[rowId] = { ...next[rowId] };
						delete next[rowId][fieldName];
						if (Object.keys(next[rowId]).length === 0) {
							delete next[rowId];
						}
					}
				});
				return next;
			});

			setEditingColumn(null);
			showToast("已删除列 " + fieldName, "info");
		},
		[pendingNewCols, showToast],
	);

	// Save modified column metadata (immediate sync)
	const handleSaveColumnMeta = useCallback(
		async (fieldName: string, type: string, metaPayload: any) => {
			if (!activeTable) return;
			setLoading(true);
			try {
				await saveFieldMeta(database, {
					table: activeTable,
					field: fieldName,
					type,
					...metaPayload,
				});
				showToast("已更新列 " + fieldName, "success");
				setEditingColumn(null);
				await loadTableData(activeTable, page);
			} catch (err: any) {
				showToast("操作失败：" + err.message, "error");
			} finally {
				setLoading(false);
			}
		},
		[database, activeTable, page, loadTableData, showToast],
	);

	// CSV Export
	const handleExportCSV = useCallback(() => {
		if (!activeTable || computedColumns.length === 0) return;
		try {
			const headers = computedColumns.map((c) => c.name);
			const csvLines = [headers.join(",")];

			computedRows.forEach((row) => {
				const line = computedColumns.map((col) => {
					const rowId = row[primaryKey];
					const hasPending = pendingChanges[rowId] && col.name in pendingChanges[rowId];
					const val = hasPending ? pendingChanges[rowId][col.name] : row[col.name];

					if (val === null || val === undefined) return "";
					const strVal = String(val).replace(/"/g, '""');
					return '"' + strVal + '"';
				});
				csvLines.push(line.join(","));
			});

			const blob = new Blob(["\uFEFF" + csvLines.join("\n")], {
				type: "text/csv;charset=utf-8;",
			});
			const link = document.createElement("a");
			link.href = URL.createObjectURL(blob);
			link.download = activeTable + "_export.csv";
			link.click();
			showToast("CSV 导出成功", "success");
		} catch (err: any) {
			showToast("CSV 导出失败：" + err.message, "error");
		}
	}, [activeTable, computedColumns, computedRows, primaryKey, pendingChanges, showToast]);

	// CSV Import
	const handleImportCSV = useCallback(() => {
		if (!activeTable || computedColumns.length === 0) return;
		const fileInput = document.createElement("input");
		fileInput.type = "file";
		fileInput.accept = ".csv";
		fileInput.onchange = async () => {
			if (!fileInput.files || fileInput.files.length !== 1) return;
			const file = fileInput.files[0];
			setLoading(true);
			try {
				const text = await file.text();
				const csvData: string[][] = [];
				let row: string[] = [];
				let inQuotes = false;
				let current = "";

				for (let i = 0; i < text.length; i++) {
					const char = text[i];
					const nextChar = text[i + 1];

					if (char === '"') {
						if (inQuotes && nextChar === '"') {
							current += '"';
							i++;
						} else {
							inQuotes = !inQuotes;
						}
					} else if (char === "," && !inQuotes) {
						row.push(current);
						current = "";
					} else if ((char === "\n" || char === "\r") && !inQuotes) {
						if (char === "\r" && nextChar === "\n") {
							i++;
						}
						row.push(current);
						csvData.push(row);
						row = [];
						current = "";
					} else {
						current += char;
					}
				}
				if (current || row.length > 0) {
					row.push(current);
					csvData.push(row);
				}

				if (csvData.length <= 1) {
					showToast("CSV 没有数据行", "error");
					return;
				}

				const headers = csvData[0].map((h) => h.trim().replace(/^["']|["']$/g, ""));
				const schemaCols = computedColumns.map((c) => c.name);

				let importCount = 0;
				const importedRows: any[] = [];
				for (let i = 1; i < csvData.length; i++) {
					const lineVals = csvData[i];
					if (lineVals.length === 0 || (lineVals.length === 1 && lineVals[0] === ""))
						continue;

					const insertValues: Record<string, any> = {};
					headers.forEach((header, index) => {
						if (schemaCols.includes(header) && lineVals[index] !== undefined) {
							const v = lineVals[index].trim();
							insertValues[header] = v === "" ? null : v;
						}
					});

					const tempId =
						"temp_" +
						Date.now() +
						"_" +
						Math.random().toString(36).substring(2, 7) +
						"_" +
						i;
					importedRows.push({
						...createEmptyDraftRow(tempId),
						...insertValues,
					});
					importCount++;
				}

				setPendingNewRows((prev) => [...prev, ...importedRows]);
				showToast("已导入 " + importCount + " 行", "success");
			} catch (err: any) {
				showToast("CSV 导入失败：" + err.message, "error");
			} finally {
				setLoading(false);
				fileInput.remove();
			}
		};
		fileInput.click();
	}, [activeTable, computedColumns, createEmptyDraftRow, showToast]);

	return (
		<div className="bg-base-100 text-base-content flex h-full w-full overflow-hidden font-sans">
			<style
				dangerouslySetInnerHTML={{
					__html: `
				.gdg-d19meir1, [class*="overlay"], [class*="portal"] {
					z-index: 9999 !important;
				}
				.gdg-d19meir1.gdg-style {
					background-color: var(--fallback-b1,oklch(var(--b1))) !important;
					color: var(--fallback-bc,oklch(var(--bc))) !important;
					border: 1px solid var(--fallback-b3,oklch(var(--b3))) !important;
					border-radius: 8px !important;
					box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05) !important;
				}
			`,
				}}
			/>

			<div className="bg-base-200 border-base-300 flex w-60 shrink-0 flex-col overflow-y-auto border-r p-4">
				<div className="mb-4 flex items-center justify-between px-2">
					<h3 className="text-sm font-bold opacity-60">数据表</h3>
					<button
						onClick={() => setShowCreateTableModal(true)}
						className="btn btn-xs btn-outline btn-primary font-semibold transition-all hover:scale-105"
					>
						新建表
					</button>
				</div>
				<div className="flex flex-col gap-1">
					{tables.length === 0 ? (
						<div className="px-2 py-4 text-center text-xs opacity-50">暂无数据表</div>
					) : (
						tables.map((t) => (
							<button
								key={t}
								onClick={() => setActiveTable(t)}
								className={`btn btn-sm justify-start text-left font-medium normal-case transition-all ${
									activeTable === t
										? "bg-primary text-primary-content hover:bg-primary/95 shadow-md"
										: "btn-ghost hover:bg-base-300"
								}`}
							>
								<span className="truncate">{t}</span>
							</button>
						))
					)}
				</div>
			</div>

			<div className="flex min-w-0 flex-1 flex-col overflow-hidden">
				<div className="navbar bg-base-100 border-base-300 z-10 shrink-0 flex-wrap gap-2 border-b px-4 py-2">
					<div className="flex min-w-0 flex-1 items-center gap-3">
						<span className="from-primary to-accent truncate bg-gradient-to-r bg-clip-text text-xl font-extrabold tracking-tight text-transparent">
							{activeTable || "请选择数据表"}
						</span>
						{saveStatus === "saving" ? (
							<span className="badge badge-warning animate-pulse gap-1.5 py-2 text-xs">
								保存中...
							</span>
						) : pendingCount > 0 ? (
							<span className="badge badge-info animate-pulse gap-1 py-2 text-xs text-white">
								待保存 {pendingCount}
							</span>
						) : saveStatus === "saved" ? (
							<span className="badge badge-success gap-1.5 py-2 text-xs text-white">
								已保存
							</span>
						) : saveStatus === "error" ? (
							<span className="badge badge-error gap-1.5 py-2 text-xs text-white">
								保存失败
							</span>
						) : (
							<span className="w-0" aria-hidden="true"></span>
						)}
					</div>

					<div className="flex flex-none items-center gap-2">
						{activeTable && (
							<>
								<button
									onClick={() => setShowAddColModal(true)}
									className="btn btn-sm btn-outline btn-secondary gap-1 transition-all hover:scale-105"
								>
									新增列
								</button>
								<button
									onClick={handleDeleteRow}
									disabled={selectedRows.length === 0}
									className="btn btn-sm btn-outline btn-error gap-1 transition-all hover:scale-105"
								>
									删除选中行
									{selectedRows.length > 1 ? ` (${selectedRows.length})` : ""}
								</button>
								<div className="dropdown dropdown-end">
									<label
										tabIndex={0}
										className="btn btn-sm btn-outline btn-neutral transition-all"
									>
										CSV
									</label>
									<ul
										tabIndex={0}
										className="dropdown-content menu bg-base-100 rounded-box border-base-200 mt-1 w-36 border p-2 shadow"
									>
										<li>
											<a onClick={handleExportCSV}>导出 CSV</a>
										</li>
										<li>
											<a onClick={handleImportCSV}>导入 CSV</a>
										</li>
									</ul>
								</div>
								<div className="bg-base-300 mx-1 h-6 w-[1px]"></div>
								{pendingCount > 0 && (
									<>
										<button
											onClick={handleDiscardChanges}
											className="btn btn-sm btn-ghost text-error hover:bg-error/10 transition-all"
										>
											放弃修改
										</button>
										<button
											onClick={handleSyncChanges}
											disabled={saveStatus === "saving"}
											className="btn btn-sm border-none bg-gradient-to-r from-emerald-500 to-teal-600 font-bold text-white shadow-lg shadow-teal-500/20 hover:from-emerald-600 hover:to-teal-700"
										>
											保存修改 ({pendingCount})
										</button>
									</>
								)}
							</>
						)}
					</div>
				</div>

				<div className="bg-base-200/40 relative min-h-0 w-full min-w-0 flex-1 p-4">
					{loading && (
						<div className="bg-base-100/60 absolute inset-0 z-20 flex items-center justify-center backdrop-blur-[1px]">
							<div className="flex flex-col items-center gap-2">
								<span className="loading loading-spinner loading-md text-primary"></span>
								<span className="text-xs opacity-60">加载中...</span>
							</div>
						</div>
					)}

					{activeTable ? (
						<Grid
							columns={filteredColumns}
							rows={computedRows}
							primaryKey={primaryKey}
							editableFields={editableFields}
							pendingChanges={pendingChanges}
							relationOptions={relationOptionsMap}
							onCellChange={handleCellChange}
							onRowsSelect={handleRowsSelect}
							onHeaderDoubleClick={handleHeaderDoubleClick}
							onBlankCellEdit={handleBlankCellEdit}
							onPasteCells={handlePasteCells}
						/>
					) : (
						<div className="border-base-300 bg-base-100 flex h-full w-full flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center">
							<span className="mb-4 text-5xl">表</span>
							<h3 className="text-lg font-bold">请选择或创建数据表</h3>
							<p className="mt-1 max-w-sm text-sm opacity-60">
								从左侧选择已有表，或创建新表后开始编辑数据。
							</p>
							<button
								onClick={() => setShowCreateTableModal(true)}
								className="btn btn-primary mt-4 font-semibold text-white transition-all hover:scale-105"
							>
								新建数据表
							</button>
						</div>
					)}
				</div>

				{activeTable && (
					<div className="bg-base-100 border-base-300 flex shrink-0 items-center justify-between border-t p-3 px-4 text-xs">
						<div className="font-semibold opacity-70">
							当前 {computedRows.length} 行 / 共 {total} 行（新增{" "}
							{pendingNewRows.length}，删除 {pendingDeletedRows.length}）
						</div>
						<div className="join border-base-200 border shadow-sm">
							<button
								onClick={() => handlePageChange(page - 1)}
								disabled={page <= 1}
								className="join-item btn btn-xs btn-outline"
							>
								上一页
							</button>
							<span className="join-item btn btn-xs btn-active bg-base-200 text-base-content border-base-300 cursor-default">
								第 {page} 页
							</span>
							<button
								onClick={() => handlePageChange(page + 1)}
								disabled={
									computedRows.length < pageSize && page * pageSize >= total
								}
								className="join-item btn btn-xs btn-outline"
							>
								下一页
							</button>
						</div>
					</div>
				)}
			</div>

			{showCreateTableModal && (
				<div className="modal modal-open z-50">
					<div className="modal-box bg-base-100 border-base-200 max-w-md border">
						<h3 className="text-primary text-lg font-bold">新建数据表</h3>
						<form onSubmit={handleCreateTable} className="mt-4 flex flex-col gap-3">
							<div className="form-control">
								<label className="label py-1">
									<span className="label-text text-xs font-semibold">表名</span>
								</label>
								<input
									type="text"
									placeholder="例如 customer_orders"
									value={newTableName}
									onChange={(e) => setNewTableName(e.target.value)}
									required
									className="input input-bordered input-sm font-mono"
								/>
							</div>
							<div className="mt-1 flex gap-3">
								<div className="form-control flex-1">
									<label className="label py-1">
										<span className="label-text text-xs font-semibold">
											首列名称
										</span>
									</label>
									<input
										type="text"
										placeholder="例如 name"
										value={newTableColName}
										onChange={(e) => setNewTableColName(e.target.value)}
										className="input input-bordered input-sm w-full font-mono"
									/>
								</div>
								<div className="form-control w-28">
									<label className="label py-1">
										<span className="label-text text-xs font-semibold">
											首列类型
										</span>
									</label>
									<select
										value={newTableColType}
										onChange={(e) => setNewTableColType(e.target.value)}
										className="select select-bordered select-sm w-full font-mono text-xs"
									>
										<option value="TEXT">TEXT</option>
										<option value="INTEGER">INTEGER</option>
										<option value="REAL">REAL</option>
										<option value="BOOLEAN">BOOLEAN</option>
									</select>
								</div>
							</div>
							<p className="text-[11px] leading-normal opacity-60">
								系统会自动创建 id 主键列。
							</p>
							<div className="modal-action mt-6 gap-2">
								<button
									type="button"
									className="btn btn-sm btn-outline btn-neutral"
									onClick={() => setShowCreateTableModal(false)}
								>
									取消
								</button>
								<button
									type="submit"
									className="btn btn-sm btn-primary text-white"
									disabled={loading || !newTableName}
								>
									创建
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{showAddColModal && (
				<div className="modal modal-open z-50">
					<div className="modal-box bg-base-100 border-base-200 max-w-sm border">
						<h3 className="text-primary text-lg font-bold">新增列</h3>
						<div className="mt-4 flex flex-col gap-4">
							<div className="form-control">
								<label className="label py-1">
									<span className="label-text text-xs font-semibold">列名</span>
								</label>
								<input
									type="text"
									placeholder="例如 age, description"
									value={newColName}
									onChange={(e) => setNewColName(e.target.value)}
									className="input input-bordered input-sm font-mono"
								/>
							</div>
							<div className="form-control">
								<label className="label py-1">
									<span className="label-text text-xs font-semibold">类型</span>
								</label>
								<select
									value={newColType}
									onChange={(e) => setNewColType(e.target.value)}
									className="select select-bordered select-sm w-full font-mono text-xs"
								>
									<option value="text">TEXT（文本）</option>
									<option value="number">NUMBER（数字）</option>
								</select>
							</div>
							<p className="text-[11px] leading-normal opacity-60">
								新增列会先保存为本地变更，点击保存修改后同步到 D1。
							</p>
							<div className="modal-action gap-2">
								<button
									type="button"
									className="btn btn-sm btn-outline btn-neutral"
									onClick={() => setShowAddColModal(false)}
								>
									取消
								</button>
								<button
									type="button"
									onClick={() => handleAddField(newColName, newColType)}
									className="btn btn-sm btn-primary text-white"
									disabled={!newColName}
								>
									添加列
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{editingColumn && (
				<div className="modal modal-open z-50">
					<div className="modal-box bg-base-100 border-base-200 max-w-md border">
						<div className="border-base-200 flex items-start justify-between border-b pb-3">
							<h3 className="text-primary text-lg font-bold">
								列设置：{editingColumn.name}
							</h3>
							<span className="badge badge-outline font-mono text-[10px] uppercase opacity-50">
								{editingColumn.sqliteType}
							</span>
						</div>
						<div className="mt-4 flex flex-col gap-4">
							<div className="form-control">
								<label className="label py-1">
									<span className="label-text text-xs font-semibold">重命名</span>
								</label>
								<div className="flex gap-2">
									<input
										type="text"
										value={renameTo}
										onChange={(e) => setRenameTo(e.target.value)}
										className="input input-bordered input-sm flex-1 font-mono"
									/>
									<button
										type="button"
										onClick={() =>
											handleRenameField(editingColumn.name, renameTo)
										}
										className="btn btn-sm btn-primary text-white"
									>
										重命名
									</button>
								</div>
							</div>

							{pendingNewCols.some((c) => c.name === editingColumn.name) ? (
								<div className="bg-info/10 text-info rounded-lg p-3 text-xs leading-normal">
									这是本地新增列，保存修改后会写入 Cloudflare D1。
								</div>
							) : (
								<>
									<div className="divider my-1 opacity-50"></div>
									<div className="flex flex-col gap-3">
										<h4 className="text-xs font-bold opacity-70">
											显示与编辑类型
										</h4>
										<div className="form-control">
											<label className="label py-1">
												<span className="label-text text-xs font-semibold">
													类型
												</span>
											</label>
											<select
												value={colType}
												onChange={(e) => setColType(e.target.value)}
												className="select select-bordered select-sm w-full text-xs"
											>
												<option value="text">Text（文本）</option>
												<option value="number">Number（数字）</option>
												<option value="checkbox">Checkbox（复选框）</option>
												<option value="date">Date（日期）</option>
												<option value="select">Select（下拉选项）</option>
												<option value="status">Status（状态）</option>
												<option value="relation">Relation（关联表）</option>
											</select>
										</div>

										{(colType === "select" || colType === "status") && (
											<div className="form-control">
												<label className="label py-1">
													<span className="label-text text-xs font-semibold">
														选项（每行 label:value）
													</span>
												</label>
												<textarea
													rows={4}
													placeholder={
														"待处理:pending\n进行中:doing\n完成:done"
													}
													value={optionsText}
													onChange={(e) => setOptionsText(e.target.value)}
													className="textarea textarea-bordered w-full font-mono text-xs"
												/>
											</div>
										)}

										{colType === "relation" && (
											<div className="bg-base-200 flex flex-col gap-2 rounded-lg p-3">
												<div className="form-control">
													<label className="label py-0.5">
														<span className="label-text text-xs font-semibold">
															关联表
														</span>
													</label>
													<select
														value={relationTable}
														onChange={(e) =>
															setRelationTable(e.target.value)
														}
														className="select select-bordered select-sm w-full text-xs"
													>
														<option value="">请选择关联表</option>
														{tables.map((t) => (
															<option key={t} value={t}>
																{t}
															</option>
														))}
													</select>
												</div>
												<div className="flex gap-2">
													<div className="form-control flex-1">
														<label className="label py-0.5">
															<span className="label-text text-[10px] font-semibold">
																值字段
															</span>
														</label>
														<input
															type="text"
															placeholder="id"
															value={relationValueField}
															onChange={(e) =>
																setRelationValueField(
																	e.target.value,
																)
															}
															className="input input-bordered input-xs w-full font-mono"
														/>
													</div>
													<div className="form-control flex-1">
														<label className="label py-0.5">
															<span className="label-text text-[10px] font-semibold">
																显示字段
															</span>
														</label>
														<input
															type="text"
															placeholder="name, title"
															value={relationLabelField}
															onChange={(e) =>
																setRelationLabelField(
																	e.target.value,
																)
															}
															className="input input-bordered input-xs w-full font-mono"
														/>
													</div>
												</div>
											</div>
										)}

										<button
											type="button"
											onClick={() => {
												let parsedOptions = null;
												if (colType === "select" || colType === "status") {
													const lines = optionsText
														.split("\n")
														.map((l) => l.trim())
														.filter(Boolean);
													parsedOptions = lines.map((line) => {
														const parts = line.split(":");
														const label = parts[0]?.trim();
														const val = parts[1]?.trim() || label;
														return { label, value: val };
													});
												}
												handleSaveColumnMeta(editingColumn.name, colType, {
													relationTable:
														colType === "relation"
															? relationTable
															: null,
													relationValueField:
														colType === "relation"
															? relationValueField
															: null,
													relationLabelField:
														colType === "relation"
															? relationLabelField
															: null,
													options: parsedOptions,
												});
											}}
											className="btn btn-sm btn-accent mt-1 w-full text-white"
										>
											保存列设置
										</button>
									</div>
								</>
							)}

							<div className="border-base-200 mt-2 flex items-center justify-between border-t pt-4">
								<button
									type="button"
									onClick={() => handleDeleteField(editingColumn.name)}
									className="btn btn-sm btn-error text-white"
								>
									删除列
								</button>
								<button
									type="button"
									className="btn btn-sm btn-outline btn-neutral"
									onClick={() => setEditingColumn(null)}
								>
									关闭
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{toastMsg && (
				<div className="toast toast-bottom toast-end z-50">
					<div
						className={`alert rounded-xl border-none px-4 py-2.5 text-white shadow-lg ${
							toastMsg.type === "success"
								? "bg-emerald-600"
								: toastMsg.type === "error"
									? "bg-red-600"
									: "bg-blue-600"
						}`}
					>
						<span className="text-xs font-semibold">{toastMsg.text}</span>
					</div>
				</div>
			)}
		</div>
	);
};
