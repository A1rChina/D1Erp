import type { GridColumn } from "$lib/grid/api";
import type {
	DrawCellCallback,
	EditableGridCell,
	EditListItem,
	GridColumn as GDGColumn,
	GridCell,
	GridSelection,
	HeaderClickedEventArgs,
	Item,
	ProvideEditorComponent,
} from "@glideapps/glide-data-grid";
import DataEditor, {
	CompactSelection,
	drawTextCell,
	GridCellKind,
} from "@glideapps/glide-data-grid";
import "@glideapps/glide-data-grid/dist/index.css";
import React from "react";

const KEYBINDINGS = {
	acceptOverlayDown: true,
	acceptOverlayUp: true,
	acceptOverlayLeft: true,
	acceptOverlayRight: true,
	downFill: true,
	rightFill: true,
	search: true,
	selectAll: true,
	selectColumn: true,
	selectRow: true,
} as const;

function ellipsizeText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
	const normalized = text.replace(/\s*\r?\n\s*/g, " ");
	const ellipsis = "...";

	if (maxWidth <= 0 || ctx.measureText(normalized).width <= maxWidth) return normalized;
	if (ctx.measureText(ellipsis).width > maxWidth) return ellipsis;

	let low = 0;
	let high = normalized.length;
	while (low < high) {
		const mid = Math.ceil((low + high) / 2);
		const candidate = normalized.slice(0, mid) + ellipsis;
		if (ctx.measureText(candidate).width <= maxWidth) {
			low = mid;
		} else {
			high = mid - 1;
		}
	}

	return normalized.slice(0, low).trimEnd() + ellipsis;
}

const DropdownEditor: ProvideEditorComponent<GridCell> = (props) => {
	const cell = props.value as any;
	const options = cell.customOptions || [];
	const [search, setSearch] = React.useState("");
	const [activeIndex, setActiveIndex] = React.useState(0);

	const filtered = React.useMemo(() => {
		const query = search.toLowerCase();
		return options.filter(
			(opt: any) =>
				String(opt.label).toLowerCase().includes(query) ||
				String(opt.value).toLowerCase().includes(query),
		);
	}, [options, search]);

	React.useEffect(() => {
		setActiveIndex(0);
	}, [search]);

	const finishWith = React.useCallback(
		(opt: any) => {
			props.onFinishedEditing({
				...cell,
				data: String(opt.value),
				displayData: opt.label,
			});
		},
		[cell, props],
	);

	const handleKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActiveIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setActiveIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
		} else if (event.key === "Enter") {
			event.preventDefault();
			const opt = filtered[activeIndex];
			opt ? finishWith(opt) : props.onFinishedEditing(undefined);
		} else if (event.key === "Escape") {
			event.preventDefault();
			props.onFinishedEditing(undefined);
		}
	};

	return (
		<div
			className="bg-base-200 border-base-300 text-base-content z-50 flex min-w-[200px] flex-col gap-1 rounded-lg border p-2 shadow-lg"
			onKeyDown={handleKeyDown}
			style={{ pointerEvents: "auto" }}
		>
			<input
				type="text"
				placeholder="Search..."
				className="input input-bordered input-xs mb-1 w-full"
				value={search}
				onChange={(event) => setSearch(event.target.value)}
				autoFocus
			/>
			<div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
				{filtered.length === 0 ? (
					<div className="p-2 text-center text-xs opacity-50">No options</div>
				) : (
					filtered.map((opt: any, index: number) => (
						<button
							key={String(opt.value)}
							type="button"
							onClick={() => finishWith(opt)}
							className={`btn btn-xs w-full justify-start rounded border-none text-left normal-case ${
								activeIndex === index ? "btn-primary text-white" : "btn-ghost"
							}`}
						>
							<span className="truncate">{opt.label}</span>
						</button>
					))
				)}
			</div>
		</div>
	);
};

interface GridProps {
	columns: GridColumn[];
	rows: any[];
	primaryKey: string;
	editableFields: string[];
	pendingChanges: Record<string, Record<string, any>>;
	relationOptions: Record<string, Array<{ label: string; value: any }>>;
	onCellChange: (rowId: string | number, field: string, value: any) => void;
	onRowsSelect: (rows: any[]) => void;
	onHeaderDoubleClick?: (fieldName: string) => void;
	onBlankCellEdit?: (field: string, value: any) => void;
	onPasteCells?: (target: Item, values: readonly (readonly string[])[]) => boolean;
}

const GridInner: React.FC<GridProps> = ({
	columns,
	rows,
	primaryKey,
	editableFields,
	pendingChanges,
	relationOptions,
	onCellChange,
	onRowsSelect,
	onHeaderDoubleClick,
	onBlankCellEdit,
	onPasteCells,
}) => {
	const gdgColumns = React.useMemo<GDGColumn[]>(
		() =>
			columns.map((col) => ({
				title: col.name,
				width: col.type === "relation" ? 180 : 120,
				id: col.name,
			})),
		[columns],
	);

	const editableFieldSet = React.useMemo(() => new Set(editableFields), [editableFields]);
	const [gridSelection, setGridSelection] = React.useState<GridSelection>(() => ({
		columns: CompactSelection.empty(),
		rows: CompactSelection.empty(),
	}));

	React.useEffect(() => {
		setGridSelection({
			columns: CompactSelection.empty(),
			rows: CompactSelection.empty(),
		});
		onRowsSelect([]);
	}, [rows, onRowsSelect]);

	const selectRowsByIndexes = React.useCallback(
		(rowIndexes: number[]) => {
			const selectedRows = rowIndexes
				.filter((rowIndex) => rowIndex >= 0 && rowIndex < rows.length)
				.map((rowIndex) => rows[rowIndex]);
			onRowsSelect(selectedRows);
		},
		[rows, onRowsSelect],
	);

	const selectSingleRowByIndex = React.useCallback(
		(rowIndex: number | undefined) => {
			selectRowsByIndexes(rowIndex === undefined ? [] : [rowIndex]);
		},
		[selectRowsByIndexes],
	);

	const getCellContent = React.useCallback(
		(cell: Item): GridCell => {
			const [colIndex, rowIndex] = cell;
			const col = columns[colIndex];
			const row = rows[rowIndex];
			const editable = col ? editableFieldSet.has(col.name) : false;

			if (!col || !row) {
				return {
					kind: GridCellKind.Text,
					data: "",
					displayData: "",
					allowOverlay: true,
					readonly: !editable,
				};
			}

			const rowId = row[primaryKey];
			const isTempRow = String(rowId).startsWith("temp_");
			const hasPending = pendingChanges[rowId] && col.name in pendingChanges[rowId];
			const val = hasPending ? pendingChanges[rowId][col.name] : row[col.name];
			const activationBehaviorOverride = isTempRow ? "single-click" : undefined;

			const getThemeOverride = (): any => {
				if (isTempRow) {
					return {
						bgCell: "#dcfce7",
						bgCellMedium: "#bbf7d0",
						textDark: col.type === "relation" ? "#1d4ed8" : "#064e3b",
						textMedium: col.type === "relation" ? "#1d4ed8" : "#065f46",
						accentColor: "#16a34a",
						accentFg: "#ffffff",
					};
				}
				if (hasPending) return { bgCell: "#fef08a" };
				return undefined;
			};

			if (col.type === "checkbox") {
				return {
					kind: GridCellKind.Boolean,
					data: val === true || val === 1 || val === "true",
					allowOverlay: false,
					readonly: !editable,
					activationBehaviorOverride,
					themeOverride: getThemeOverride(),
				};
			}

			if (col.type === "number") {
				return {
					kind: GridCellKind.Number,
					data: val !== null && val !== undefined ? Number(val) : 0,
					displayData: String(val !== null && val !== undefined ? val : ""),
					allowOverlay: true,
					readonly: !editable,
					activationBehaviorOverride,
					themeOverride: getThemeOverride(),
				};
			}

			if (col.type === "relation") {
				const options = relationOptions[col.relationTable || ""] || [];
				const option = options.find((opt) => String(opt.value) === String(val));
				const displayData = option
					? option.label
					: String(val !== null && val !== undefined ? val : "");
				return {
					kind: GridCellKind.Text,
					data: String(val !== null && val !== undefined ? val : ""),
					displayData,
					allowOverlay: true,
					readonly: !editable,
					activationBehaviorOverride,
					themeOverride: getThemeOverride() || { textDark: "#2563eb" },
					columnType: "relation",
					customOptions: options,
				} as any;
			}

			if (col.type === "select" || col.type === "status") {
				const options = col.options || [];
				const option = options.find((opt) => String(opt.value) === String(val));
				const displayData = option
					? option.label
					: String(val !== null && val !== undefined ? val : "");
				let finalThemeOverride = getThemeOverride();

				if (!finalThemeOverride && col.type === "status") {
					const s = String(val).toLowerCase();
					if (s === "done" || s === "complete" || s === "completed" || s === "success") {
						finalThemeOverride = { bgCell: "#dcfce7", textDark: "#166534" };
					} else if (s === "doing" || s === "progress" || s === "working") {
						finalThemeOverride = { bgCell: "#dbeafe", textDark: "#1e40af" };
					} else if (
						s === "exception" ||
						s === "error" ||
						s === "fail" ||
						s === "failed" ||
						s === "critical"
					) {
						finalThemeOverride = { bgCell: "#fee2e2", textDark: "#991b1b" };
					} else if (s === "warning" || s === "hold" || s === "frozen") {
						finalThemeOverride = { bgCell: "#fef9c3", textDark: "#854d0e" };
					} else {
						finalThemeOverride = { bgCell: "#f3f4f6", textDark: "#374151" };
					}
				}

				return {
					kind: GridCellKind.Text,
					data: String(val !== null && val !== undefined ? val : ""),
					displayData,
					allowOverlay: true,
					readonly: !editable,
					activationBehaviorOverride,
					themeOverride: finalThemeOverride,
					columnType: col.type,
					customOptions: options,
				} as any;
			}

			const textVal = val !== null && val !== undefined ? String(val) : "";
			return {
				kind: GridCellKind.Text,
				data: textVal,
				displayData: textVal,
				allowOverlay: true,
				readonly: !editable,
				activationBehaviorOverride,
				themeOverride: getThemeOverride(),
			};
		},
		[columns, rows, primaryKey, editableFieldSet, pendingChanges, relationOptions],
	);

	const commitCellEdit = React.useCallback(
		(cell: Item, newValue: EditableGridCell) => {
			const [colIndex, rowIndex] = cell;
			const col = columns[colIndex];
			const row = rows[rowIndex];
			if (!col || !editableFieldSet.has(col.name)) return;

			let val: any = newValue.data;
			if (newValue.kind === GridCellKind.Boolean) val = newValue.data ? 1 : 0;

			if (!row) {
				if (rowIndex === rows.length) onBlankCellEdit?.(col.name, val);
				return;
			}

			onCellChange(row[primaryKey], col.name, val);
		},
		[columns, rows, primaryKey, editableFieldSet, onCellChange, onBlankCellEdit],
	);

	const onCellsEdited = React.useCallback(
		(newValues: readonly EditListItem[]) => {
			newValues.forEach(({ location, value }) => commitCellEdit(location, value));
			return true;
		},
		[commitCellEdit],
	);

	const provideEditor = React.useCallback((cell: GridCell) => {
		const customCell = cell as any;
		if (
			customCell.columnType === "select" ||
			customCell.columnType === "status" ||
			customCell.columnType === "relation"
		) {
			return DropdownEditor as any;
		}
		return undefined;
	}, []);

	const onCellActivated = React.useCallback(
		(cell: Item) => {
			const [, rowIndex] = cell;
			selectSingleRowByIndex(rowIndex);
		},
		[selectSingleRowByIndex],
	);

	const onGridSelectionChange = React.useCallback(
		(newSelection: GridSelection) => {
			setGridSelection(newSelection);

			const rowSelection = newSelection.rows.toArray();
			const selectedRowIndexes =
				rowSelection.length > 0
					? rowSelection
					: newSelection.current?.cell[1] !== undefined
						? [newSelection.current.cell[1]]
						: [];
			selectRowsByIndexes(selectedRowIndexes);
		},
		[selectRowsByIndexes],
	);

	const onSelectionCleared = React.useCallback(() => {
		setGridSelection({
			columns: CompactSelection.empty(),
			rows: CompactSelection.empty(),
		});
		onRowsSelect([]);
	}, [onRowsSelect]);

	const onGridHeaderClicked = React.useCallback(
		(colIndex: number, event: HeaderClickedEventArgs) => {
			if (event.isDoubleClick) {
				const col = columns[colIndex];
				if (col) onHeaderDoubleClick?.(col.name);
			}
		},
		[columns, onHeaderDoubleClick],
	);

	const onPaste = React.useCallback(
		(target: Item, values: readonly (readonly string[])[]) => {
			return onPasteCells ? onPasteCells(target, values) : true;
		},
		[onPasteCells],
	);

	const drawCell = React.useCallback<DrawCellCallback>((args, drawContent) => {
		const cell = args.cell as any;
		if (
			(cell.kind === GridCellKind.Text || cell.kind === GridCellKind.Number) &&
			typeof cell.displayData === "string" &&
			cell.displayData.length > 0
		) {
			const maxTextWidth = args.rect.width - args.theme.cellHorizontalPadding * 2 - 4;
			const displayText = ellipsizeText(args.ctx, cell.displayData, maxTextWidth);
			if (displayText !== cell.displayData.replace(/\s*\r?\n\s*/g, " ")) {
				drawTextCell(args as any, displayText, cell.contentAlign);
				return;
			}
		}

		drawContent();
	}, []);

	return (
		<div
			className="border-base-300 h-full w-full rounded-lg border"
			style={{ position: "relative" }}
		>
			<DataEditor
				width="100%"
				height="100%"
				rows={rows.length + 1}
				columns={gdgColumns}
				getCellContent={getCellContent}
				gridSelection={gridSelection}
				onCellEdited={commitCellEdit}
				onCellsEdited={onCellsEdited}
				onCellActivated={onCellActivated}
				onGridSelectionChange={onGridSelectionChange}
				onSelectionCleared={onSelectionCleared}
				onHeaderClicked={onGridHeaderClicked}
				onPaste={onPaste}
				drawCell={drawCell}
				provideEditor={provideEditor}
				smoothScrollX
				smoothScrollY
				rowMarkers="both"
				cellActivationBehavior="double-click"
				keybindings={KEYBINDINGS}
			/>
		</div>
	);
};

export const Grid = React.memo(GridInner);
