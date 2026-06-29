<script lang="ts">
	import { browser } from "$app/environment";
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type PushRecord = {
		orderCode: string;
		quantity: number;
		createdAt: string;
	};

	type ForecastDemand = {
		code: string;
		project: string;
		customer: string;
		materialName: string;
		materialCode: string;
		quantity: number;
		yearWeek: string;
		pushes: PushRecord[];
		manuallyClosed: boolean;
	};

	type ForecastDemandForm = Omit<ForecastDemand, "code" | "pushes" | "manuallyClosed">;

	type ProjectCustomerGroup = {
		key: string;
		project: string;
		customer: string;
		demands: ForecastDemand[];
		demandCount: number;
		totalEstimate: number;
		totalPushed: number;
		totalRemaining: number;
		openCount: number;
		closedCount: number;
		status: "待下推" | "推进中" | "全部结案";
	};

	const storageKey = "d1-manager.forecast-demand.v2";
	const legacyStorageKey = "d1-manager.forecast-demand.v1";
	const currentYearWeek = getCurrentYearWeek();

	const flowSteps = [
		{ label: "Forecast需求池", icon: "mdi:database-clock-outline" },
		{ label: "拆分下推", icon: "mdi:call-split" },
		{ label: "执行订单", icon: "mdi:clipboard-text-outline" },
		{ label: "缺料分析", icon: "mdi:alert-circle-outline" },
		{ label: "催料", icon: "mdi:truck-fast-outline" },
		{ label: "APS排产", icon: "mdi:calendar-clock" },
		{ label: "生产执行", icon: "mdi:factory" },
		{ label: "发货交付", icon: "mdi:package-variant-closed-check" },
	];

	let demands: ForecastDemand[] = [];
	let pushDrafts: Record<string, number> = {};
	let selectedCodes: string[] = [];
	let bulkPushQuantity = 1;
	let search = "";
	let selectedProjectGroupKey = "all";
	let editingCode = "";
	let isFormDrawerOpen = false;
	let message = "";
	let form: ForecastDemandForm = emptyForm();

	// Project-based creation states
	type ProjectOption = {
		id: number;
		project_code: string;
		project_name: string;
		customer_name: string;
		status: number;
		product_count?: number;
	};

	type ProjectProductOption = {
		id: number;
		project_id: number;
		product_name: string;
		material_code: string;
		unit_usage: number;
		unit: string;
		remark: string | null;
		selected?: boolean;
		customQty?: number;
	};

	let projectOptions: ProjectOption[] = [];
	let selectedProjectId: number | null = null;
	let projectProductsList: ProjectProductOption[] = [];
	let projectVehicleQty: number = 50;
	let creationMode: "project" | "manual" = "project";

	let isDrawerOpen = false;
	let selectedForecast: ForecastDemand | null = null;

	type LineageData = {
		orders: any[];
		plans: any[];
		mes: any[];
		wms: any[];
	};
	let lineageData: LineageData = { orders: [], plans: [], mes: [], wms: [] };
	let isLoadingLineage = false;

	let isNode1Open = false;
	let isNode2Open = false;
	let isNode3Open = false;
	let isNode4Open = false;

	async function handleDrillDown(demand: ForecastDemand) {
		selectedForecast = demand;
		isDrawerOpen = true;
		isLoadingLineage = true;
		
		try {
			const res = await fetch(`/api/lineage?code=${encodeURIComponent(demand.code)}`);
			if (res.ok) {
				const json = (await res.json()) as { success: boolean; data: LineageData };
				if (json.success) {
					lineageData = json.data;
					// Smart toggle states based on data length
					isNode1Open = lineageData.orders && lineageData.orders.length > 0;
					isNode2Open = lineageData.plans && lineageData.plans.length > 0;
					isNode3Open = lineageData.mes && lineageData.mes.length > 0;
					isNode4Open = lineageData.wms && lineageData.wms.length > 0;
				} else {
					message = "加载链路数据失败。";
				}
			} else {
				message = "加载链路数据失败。";
			}
		} catch (err) {
			message = "加载链路数据出错。";
		} finally {
			isLoadingLineage = false;
		}
	}

	$: normalizedSearch = search.trim().toLowerCase();
	$: searchMatchedDemands = normalizedSearch
		? demands.filter((demand) =>
				[
					demand.code,
					demand.project,
					demand.customer,
					demand.materialName,
					demand.materialCode,
					demand.yearWeek,
					getDemandStatus(demand),
					String(demand.quantity),
					String(getPushedQuantity(demand)),
				]
					.join(" ")
					.toLowerCase()
					.includes(normalizedSearch),
			)
		: demands;
	$: projectCustomerGroups = buildProjectCustomerGroups(searchMatchedDemands);
	$: if (
		selectedProjectGroupKey !== "all" &&
		!projectCustomerGroups.some((group) => group.key === selectedProjectGroupKey)
	) {
		selectedProjectGroupKey = "all";
	}
	$: activeProjectGroup =
		selectedProjectGroupKey === "all"
			? null
			: (projectCustomerGroups.find((group) => group.key === selectedProjectGroupKey) ?? null);
	$: filteredDemands = activeProjectGroup ? activeProjectGroup.demands : searchMatchedDemands;
	$: totalProjectGroups = projectCustomerGroups.length;
	$: closedProjectGroups = projectCustomerGroups.filter((group) => group.openCount === 0).length;
	$: activeGroupLabel = activeProjectGroup
		? `${activeProjectGroup.project} / ${activeProjectGroup.customer}`
		: "全部项目客户";
	$: totalEstimate = filteredDemands.reduce((sum, demand) => sum + demand.quantity, 0);
	$: totalPushed = filteredDemands.reduce((sum, demand) => sum + getPushedQuantity(demand), 0);
	$: totalRemaining = filteredDemands.reduce((sum, demand) => sum + getRemainingQuantity(demand), 0);
	$: selectedDemands = demands.filter((demand) => selectedCodes.includes(demand.code));
	$: selectedOpenDemands = selectedDemands.filter((demand) => !isDemandClosed(demand));
	$: selectedCount = selectedDemands.length;
	$: selectedOpenCount = selectedOpenDemands.length;
	$: allVisibleSelected =
		filteredDemands.length > 0 && filteredDemands.every((demand) => selectedCodes.includes(demand.code));
	$: bulkRemainingLimit =
		selectedOpenDemands.length > 0
			? Math.min(...selectedOpenDemands.map((demand) => getRemainingQuantity(demand)))
			: 0;

	onMount(() => {
		refreshDemands();
	});

	function emptyForm(): ForecastDemandForm {
		return {
			project: "",
			customer: "",
			materialName: "",
			materialCode: "",
			quantity: 1,
			yearWeek: currentYearWeek,
		};
	}

	async function submitDemand() {
		const nextForm = {
			project: form.project.trim(),
			customer: form.customer.trim(),
			materialName: form.materialName.trim(),
			materialCode: form.materialCode.trim(),
			quantity: Number(form.quantity),
			yearWeek: form.yearWeek,
		};

		if (
			!nextForm.project ||
			!nextForm.customer ||
			!nextForm.materialName ||
			!nextForm.materialCode ||
			!nextForm.yearWeek ||
			nextForm.quantity <= 0
		) {
			message = "请填写完整 Forecast 需求，预估数量必须大于 0。";
			return;
		}

		if (editingCode) {
			const existing = demands.find((demand) => demand.code === editingCode);
			const pushedQuantity = existing ? getPushedQuantity(existing) : 0;
			if (nextForm.quantity < pushedQuantity) {
				message = "预估数量不能小于已下推执行订单数量。";
				return;
			}
		}

		const code = editingCode
			? createDemandCode(nextForm.project, nextForm.yearWeek, editingCode)
			: createDemandCode(nextForm.project, nextForm.yearWeek);

		try {
			const res = await fetch("/api/forecast-demand", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					...nextForm,
					code,
					editingCode
				})
			});
			if (res.ok) {
				message = editingCode ? "Forecast 需求已修改。" : "Forecast 需求已创建。";
				cancelEdit();
				await refreshDemands();
			} else {
				message = "保存需求失败。";
			}
		} catch (err) {
			message = "保存需求出错。";
		}
	}

	function createDemandCode(project: string, yearWeek: string, currentCode = "") {
		const base = `${normalizeProject(project)}-${yearWeek.replace("-", "")}`;
		const reserved = new Set(demands.map((demand) => demand.code).filter((code) => code !== currentCode));
		if (!reserved.has(base)) return base;

		let index = 2;
		let candidate = `${base}-${String(index).padStart(2, "0")}`;
		while (reserved.has(candidate)) {
			index += 1;
			candidate = `${base}-${String(index).padStart(2, "0")}`;
		}
		return candidate;
	}

	function createExecutionOrderCode(demand: ForecastDemand) {
		return `${demand.code}-EO${String(demand.pushes.length + 1).padStart(2, "0")}`;
	}

	function normalizeProject(project: string) {
		return project.trim().replace(/\s+/g, "-");
	}

	function openCreateDrawer() {
		editingCode = "";
		form = emptyForm();
		isFormDrawerOpen = true;
		message = "";
		// Reset project selection states
		selectedProjectId = null;
		projectProductsList = [];
		projectVehicleQty = 50;
		creationMode = "project";
		fetchProjectsList();
	}

	async function fetchProjectsList() {
		try {
			const res = await fetch("/api/project-master");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					// Only list active projects
					projectOptions = json.data.filter((p: any) => p.status === 1);
				}
			}
		} catch (err) {
			console.error("加载项目列表失败", err);
		}
	}

	async function onProjectChange() {
		projectProductsList = [];

		if (!selectedProjectId) return;

		const selectedProj = projectOptions.find(p => p.id === selectedProjectId);
		if (selectedProj) {
			form.project = selectedProj.project_name;
			form.customer = selectedProj.customer_name;
		}

		try {
			const res = await fetch(`/api/project-master?project_id=${selectedProjectId}`);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					projectProductsList = json.data.products.map((p: any) => ({
						...p,
						selected: true,
						customQty: undefined
					}));
				}
			}
		} catch (err) {
			console.error("获取项目产品失败", err);
		}
	}

	function removeProductFromBatch(index: number) {
		if (projectProductsList[index]) {
			projectProductsList[index].selected = false;
		}
	}

	function updateProductCustomQty(index: number, qty: number) {
		if (projectProductsList[index]) {
			projectProductsList[index].customQty = qty;
		}
	}

	async function submitBatchProjectDemands() {
		const selectedProj = projectOptions.find(p => p.id === selectedProjectId);
		if (!selectedProj) {
			message = "请选择项目档案。";
			return;
		}

		if (!form.yearWeek) {
			message = "请选择需求年周。";
			return;
		}

		const selectedItems = projectProductsList.filter(p => p.selected);
		if (selectedItems.length === 0) {
			message = "当前选中的产品列表为空，请至少选择或保留一个产品进行录入。";
			return;
		}

		let successCount = 0;
		let failCount = 0;

		// Fetch fresh demand list first to get correct code generation prefixes
		await refreshDemands();

		for (const item of selectedItems) {
			const qty = item.customQty !== undefined ? item.customQty : Math.round(projectVehicleQty * item.unit_usage);
			if (qty <= 0) continue;

			const nextForm = {
				project: selectedProj.project_name.trim(),
				customer: selectedProj.customer_name.trim(),
				materialName: item.product_name.trim(),
				materialCode: item.material_code.trim(),
				quantity: qty,
				yearWeek: form.yearWeek
			};

			const code = createDemandCode(nextForm.project, nextForm.yearWeek);

			try {
				const res = await fetch("/api/forecast-demand", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ ...nextForm, code })
				});
				if (res.ok) {
					successCount++;
					// Push to local demands so subsequent items can get unique indexes (-02, -03 etc)
					demands = [{
						code,
						project: nextForm.project,
						customer: nextForm.customer,
						materialName: nextForm.materialName,
						materialCode: nextForm.materialCode,
						quantity: nextForm.quantity,
						yearWeek: nextForm.yearWeek,
						pushes: [],
						manuallyClosed: false
					}, ...demands];
				} else {
					failCount++;
				}
			} catch (err) {
				failCount++;
			}
		}

		if (failCount === 0) {
			message = `成功录入项目 ${selectedProj.project_name} 的 ${successCount} 个物料需求！`;
			cancelEdit();
			await refreshDemands();
		} else {
			message = `批量录入完成，成功: ${successCount}，失败: ${failCount}。`;
			await refreshDemands();
		}
	}

	function editDemand(demand: ForecastDemand) {
		editingCode = demand.code;
		creationMode = "manual";
		form = {
			project: demand.project,
			customer: demand.customer,
			materialName: demand.materialName,
			materialCode: demand.materialCode,
			quantity: demand.quantity,
			yearWeek: demand.yearWeek,
		};
		isFormDrawerOpen = true;
		message = "";
	}

	async function deleteDemand(code: string) {
		try {
			const res = await fetch("/api/forecast-demand", {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ codes: [code] })
			});
			if (res.ok) {
				selectedCodes = selectedCodes.filter((selectedCode) => selectedCode !== code);
				if (editingCode === code) {
					cancelEdit();
				}
				message = "Forecast 需求已删除。";
				await refreshDemands();
			} else {
				const json = await res.json() as any;
				message = json.message || "删除需求失败。";
			}
		} catch (err) {
			message = "删除需求出错。";
		}
	}

	function toggleDemandSelection(code: string) {
		selectedCodes = selectedCodes.includes(code)
			? selectedCodes.filter((selectedCode) => selectedCode !== code)
			: [...selectedCodes, code];
	}

	function toggleVisibleSelection() {
		if (allVisibleSelected) {
			const visibleCodes = new Set(filteredDemands.map((demand) => demand.code));
			selectedCodes = selectedCodes.filter((code) => !visibleCodes.has(code));
			return;
		}

		selectedCodes = Array.from(
			new Set([...selectedCodes, ...filteredDemands.map((demand) => demand.code)]),
		);
	}

	function clearSelection() {
		selectedCodes = [];
	}

	function editSelectedDemand() {
		if (selectedDemands.length !== 1) return;
		editDemand(selectedDemands[0]);
	}

	async function deleteSelectedDemands() {
		if (selectedCodes.length === 0) return;
		try {
			const res = await fetch("/api/forecast-demand", {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ codes: selectedCodes })
			});
			if (res.ok) {
				const deletedCount = selectedCodes.length;
				if (editingCode && selectedCodes.includes(editingCode)) {
					cancelEdit();
				}
				clearSelection();
				message = `已删除 ${deletedCount} 条 Forecast 需求。`;
				await refreshDemands();
			} else {
				const json = await res.json() as any;
				message = json.message || "删除需求失败。";
			}
		} catch (err) {
			message = "删除需求出错。";
		}
	}

	async function closeSelectedDemands() {
		if (selectedOpenDemands.length === 0) return;
		const codes = selectedOpenDemands.map((demand) => demand.code);
		try {
			const res = await fetch("/api/forecast-demand/close", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ codes, close: true })
			});
			if (res.ok) {
				message = `已手动结案 ${codes.length} 条需求。`;
				await refreshDemands();
			} else {
				message = "结案失败。";
			}
		} catch (err) {
			message = "结案出错。";
		}
	}

	async function pushSelectedDemands() {
		if (selectedOpenDemands.length === 0) return;

		const pushQuantity = Number(bulkPushQuantity || 0);
		if (pushQuantity <= 0) {
			message = "下推数量必须大于 0。";
			return;
		}

		const exceeded = selectedOpenDemands.find(
			(demand) => pushQuantity > getRemainingQuantity(demand),
		);
		if (exceeded) {
			message = `下推数量不能超过 ${exceeded.code} 的剩余数量 ${getRemainingQuantity(exceeded)}。`;
			return;
		}

		const pushItems = selectedOpenDemands.map(demand => ({
			code: demand.code,
			quantity: pushQuantity
		}));

		try {
			const res = await fetch("/api/forecast-demand/push", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ demands: pushItems, pushed_by: "system" })
			});
			if (res.ok) {
				bulkPushQuantity = 1;
				message = `已向 ${pushItems.length} 条需求拆分下推执行订单。`;
				await refreshDemands();
			} else {
				message = "下推失败。";
			}
		} catch (err) {
			message = "下推出错。";
		}
	}

	async function pushDemand(code: string) {
		const demand = demands.find((item) => item.code === code);
		if (!demand) return;
		if (isDemandClosed(demand)) {
			message = "已结案需求不能继续下推。";
			return;
		}

		const pushQuantity = Number(pushDrafts[code] || 0);
		const remainingQuantity = getRemainingQuantity(demand);
		if (pushQuantity <= 0 || pushQuantity > remainingQuantity) {
			message = `下推数量必须大于 0，且不能超过剩余数量 ${remainingQuantity}。`;
			return;
		}

		try {
			const res = await fetch("/api/forecast-demand/push", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					demands: [{ code, quantity: pushQuantity }],
					pushed_by: "system"
				})
			});
			if (res.ok) {
				pushDrafts = {
					...pushDrafts,
					[code]: 0,
				};
				message = pushQuantity === remainingQuantity
					? "下推数量已完成，需求自动结案。"
					: "需求已拆分下推到执行订单。";
				await refreshDemands();
			} else {
				message = "下推失败。";
			}
		} catch (err) {
			message = "下推出错。";
		}
	}

	async function closeDemand(code: string) {
		try {
			const res = await fetch("/api/forecast-demand/close", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ codes: [code], close: true })
			});
			if (res.ok) {
				message = "需求已手动结案。";
				await refreshDemands();
			} else {
				message = "结案失败。";
			}
		} catch (err) {
			message = "结案出错。";
		}
	}

	async function reopenDemand(code: string) {
		try {
			const res = await fetch("/api/forecast-demand/close", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ codes: [code], close: false })
			});
			if (res.ok) {
				message = "需求已重新打开。";
				await refreshDemands();
			} else {
				message = "打开需求失败。";
			}
		} catch (err) {
			message = "打开需求出错。";
		}
	}

	function cancelEdit() {
		editingCode = "";
		form = emptyForm();
		isFormDrawerOpen = false;
	}

	async function resetDemands() {
		try {
			// Call seed-lineage POST (which will clear everything in D1 or mock store)
			const res = await fetch("/api/forecast-demand/seed-lineage", {
				method: "POST"
			});

			if (res.ok) {
				pushDrafts = {};
				clearSelection();
				cancelEdit();
				selectedProjectGroupKey = "all";
				search = "";
				message = "所有系统预置数据已成功清空。";
				await refreshDemands();
			} else {
				message = "数据清空失败。";
			}
		} catch (err) {
			message = "数据清空出错。";
		}
	}

	async function refreshDemands() {
		try {
			const res = await fetch("/api/forecast-demand");
			if (res.ok) {
				demands = await res.json();
				clearSelection();
			} else {
				message = "获取数据失败。";
			}
		} catch (err) {
			message = "获取数据出错。";
		}
	}

	function getPushedQuantity(demand: ForecastDemand) {
		return demand.pushes.reduce((sum, push) => sum + push.quantity, 0);
	}

	function getRemainingQuantity(demand: ForecastDemand) {
		return Math.max(0, demand.quantity - getPushedQuantity(demand));
	}

	function isDemandClosed(demand: ForecastDemand) {
		return demand.manuallyClosed || getRemainingQuantity(demand) === 0;
	}

	function getDemandStatus(demand: ForecastDemand) {
		if (demand.manuallyClosed) return "手动结案";
		if (getRemainingQuantity(demand) === 0) return "自动结案";
		if (getPushedQuantity(demand) > 0) return "部分下推";
		return "需求池";
	}

	function normalizeGroupText(value: string, fallback: string) {
		const normalized = value.trim();
		return normalized || fallback;
	}

	function getProjectCustomerKey(project: string, customer: string) {
		return JSON.stringify([project, customer]);
	}

	function buildProjectCustomerGroups(source: ForecastDemand[]) {
		const groups = new Map<string, ProjectCustomerGroup>();

		for (const demand of source) {
			const project = normalizeGroupText(demand.project, "未归属项目");
			const customer = normalizeGroupText(demand.customer, "未指定客户");
			const key = getProjectCustomerKey(project, customer);
			const group = groups.get(key);

			if (group) {
				group.demands.push(demand);
			} else {
				groups.set(key, {
					key,
					project,
					customer,
					demands: [demand],
					demandCount: 0,
					totalEstimate: 0,
					totalPushed: 0,
					totalRemaining: 0,
					openCount: 0,
					closedCount: 0,
					status: "待下推",
				});
			}
		}

		return Array.from(groups.values())
			.map((group) => {
				const demandCount = group.demands.length;
				const totalEstimate = group.demands.reduce((sum, demand) => sum + demand.quantity, 0);
				const totalPushed = group.demands.reduce((sum, demand) => sum + getPushedQuantity(demand), 0);
				const totalRemaining = group.demands.reduce((sum, demand) => sum + getRemainingQuantity(demand), 0);
				const closedCount = group.demands.filter(isDemandClosed).length;
				const openCount = demandCount - closedCount;
				const status: ProjectCustomerGroup["status"] =
					openCount === 0 ? "全部结案" : totalPushed > 0 ? "推进中" : "待下推";

				return {
					...group,
					demandCount,
					totalEstimate,
					totalPushed,
					totalRemaining,
					openCount,
					closedCount,
					status,
				};
			})
			.sort(
				(a, b) =>
					b.totalRemaining - a.totalRemaining ||
					b.demandCount - a.demandCount ||
					a.project.localeCompare(b.project, "zh-CN") ||
					a.customer.localeCompare(b.customer, "zh-CN"),
			);
	}

	function getGroupCompletionRate(group: ProjectCustomerGroup) {
		if (group.demandCount === 0) return 0;
		return Math.round((group.closedCount / group.demandCount) * 100);
	}

	function selectProjectCustomerGroup(key: string) {
		selectedProjectGroupKey = key;
		clearSelection();
	}

	function currentDate() {
		return new Date().toISOString().slice(0, 10);
	}

	function getCurrentYearWeek() {
		const now = new Date();
		const target = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
		const day = target.getUTCDay() || 7;
		target.setUTCDate(target.getUTCDate() + 4 - day);
		const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
		const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
		return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
	}
</script>

<svelte:head>
	<title>Forecast 需求池 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<h1 class="mt-2 text-3xl font-black tracking-normal">Forecast 需求池</h1>
			</div>

			<div class="join w-full max-w-xl">
				<label class="input input-bordered join-item flex flex-1 items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input
						class="grow"
						type="search"
						placeholder="查找编码、项目、客户、物料、状态或数量"
						bind:value={search}
					/>
				</label>
				{#if search}
					<button class="btn btn-outline join-item" type="button" on:click={() => (search = "")} title="清除查找">
						<Icon icon="mdi:close" class="text-lg" />
					</button>
				{/if}
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-info">
						<Icon icon="mdi:account-group-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">项目客户组</div>
					<div class="stat-value mt-1 text-2xl font-black text-info">{totalProjectGroups}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:package-variant-closed" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">预估总量</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalEstimate}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:share-circle" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">已下推</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{totalPushed}</div>
				</div>
			</div>
			<div class="stats border-warning/20 bg-warning/5 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:clock-alert-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-warning/80 text-xs font-bold">剩余待下推</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{totalRemaining}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:check-circle-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">已结案组</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{closedProjectGroups}</div>
				</div>
			</div>
		</section>

		<div class="space-y-4">
			{#if isFormDrawerOpen}
				<button
					class="fixed inset-0 z-40 cursor-default bg-base-content/20"
					type="button"
					aria-label="关闭需求表单"
					on:click={cancelEdit}
				></button>
			{/if}

			<aside
				class="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-base-300 bg-base-100 p-4 shadow-2xl transition-transform duration-200"
				class:translate-x-full={!isFormDrawerOpen}
			>

			<section class="hidden">
				<div class="border-base-300 bg-base-200/30 border-b px-4 py-3">
					<h2 class="flex items-center gap-2 text-sm font-bold">
						<Icon icon="mdi:information-outline" class="text-info text-lg" />
						核心流转规则
					</h2>
					<p class="text-base-content/60 mt-1 text-xs leading-relaxed">
						预估数量可拆分下推，执行订单数量不能超过剩余量。
					</p>
				</div>
				<div class="flex flex-wrap gap-1.5 p-4">
					{#each flowSteps as step, index}
						<span
							class="badge badge-sm gap-1"
							class:badge-neutral={index === 0}
							class:badge-outline={index !== 0}
						>
							{index + 1}. {step.label}
						</span>
					{/each}
				</div>
			</section>

			<section class="card border-base-300 bg-base-100 border shadow-sm">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-4 py-3">
					<h2 class="flex items-center gap-2 text-sm font-bold">
						<Icon icon={editingCode ? "mdi:pencil-circle-outline" : "mdi:plus-circle"} class="text-primary text-lg" />
						{editingCode ? "修改预估需求" : "创建预估需求"}
					</h2>
					<div class="flex items-center gap-2">
						<span class="badge badge-sm font-mono">{editingCode ? "EDIT" : "NEW"}</span>
						<button class="btn btn-ghost btn-xs btn-square" type="button" on:click={cancelEdit} title="关闭">
							<Icon icon="mdi:close" class="text-lg" />
						</button>
					</div>
				</div>

				{#if !editingCode}
					<div class="tabs tabs-boxed bg-base-200/50 p-1 mx-4 mb-2">
						<button type="button" class="tab tab-xs flex-1 {creationMode === 'project' ? 'tab-active' : ''}" on:click={() => (creationMode = 'project')}>
							项目导入
						</button>
						<button type="button" class="tab tab-xs flex-1 {creationMode === 'manual' ? 'tab-active' : ''}" on:click={() => (creationMode = 'manual')}>
							手动录入
						</button>
					</div>
				{/if}

				{#if creationMode === 'project' && !editingCode}
					<form class="grid gap-3 p-4" on:submit|preventDefault={submitBatchProjectDemands}>
						<div class="grid grid-cols-2 gap-3">
							<label class="form-control">
								<div class="label py-1">
									<span class="label-text text-xs font-semibold">需求年周 <span class="text-error">*</span></span>
								</div>
								<input class="input input-bordered input-sm" type="week" bind:value={form.yearWeek} required />
							</label>

							<label class="form-control">
								<div class="label py-1">
									<span class="label-text text-xs font-semibold">整车数量 <span class="text-error">*</span></span>
								</div>
								<input
									class="input input-bordered input-sm font-bold text-success"
									type="number"
									min="1"
									step="1"
									bind:value={projectVehicleQty}
									required
								/>
							</label>
						</div>

						<label class="form-control">
							<div class="label py-1">
								<span class="label-text text-xs font-semibold">选择项目档案 <span class="text-error">*</span></span>
							</div>
							<select class="select select-bordered select-sm w-full font-bold" bind:value={selectedProjectId} on:change={onProjectChange} required>
								<option value={null}>-- 请选择项目 --</option>
								{#each projectOptions as p}
									<option value={p.id}>{p.project_name} (客户: {p.customer_name})</option>
								{/each}
							</select>
						</label>

						{#if selectedProjectId}
							<div class="mt-2 space-y-2">
								<div class="text-[11px] font-bold text-base-content/60 flex items-center justify-between">
									<span>关联产品及用量：</span>
									<span class="text-primary font-mono truncate max-w-[180px]">{form.customer}</span>
								</div>

								{#if projectProductsList.length === 0}
									<div class="text-xs text-base-content/40 bg-base-200/40 border border-dashed rounded-lg p-6 text-center">
										该项目下暂无产品，请先在“项目资料”录入。
									</div>
								{:else}
									<div class="border border-base-200 rounded-lg p-2 space-y-2 bg-base-200/20 max-h-[280px] overflow-y-auto">
										{#each projectProductsList as product, idx}
											{#if product.selected}
												<div class="flex flex-col gap-1.5 p-2 bg-base-100 rounded-md border border-base-350 relative transition hover:shadow-sm">
													<button
														type="button"
														class="btn btn-ghost btn-xs btn-square text-error absolute top-1.5 right-1.5"
														on:click={() => removeProductFromBatch(idx)}
														title="排除该产品"
													>
														<Icon icon="mdi:close-circle-outline" class="text-base" />
													</button>

													<div class="flex items-start gap-2 pr-6">
														<input type="checkbox" class="checkbox checkbox-xs checkbox-primary mt-0.5" bind:checked={product.selected} />
														<div class="text-xs">
															<div class="font-bold text-base-content/95">{product.product_name}</div>
															<div class="font-mono text-[10px] text-base-content/45 mt-0.5">{product.material_code}</div>
														</div>
													</div>

													<div class="flex items-center gap-2 mt-1.5 pt-1.5 border-t border-dashed border-base-200 text-[11px]">
														<span class="text-base-content/50">单车: {product.unit_usage} {product.unit}</span>
														<span class="text-base-content/30">|</span>
														<span class="text-base-content/75 font-semibold">预估数:</span>
														<input
															type="number"
															min="1"
															class="input input-bordered input-xs w-20 font-bold text-success text-center"
															value={product.customQty !== undefined ? product.customQty : Math.round(projectVehicleQty * product.unit_usage)}
															on:input={(e) => updateProductCustomQty(idx, Number((e.target as HTMLInputElement).value))}
														/>
													</div>
												</div>
											{:else}
												<div class="flex items-center justify-between p-1.5 bg-base-200/50 rounded-md border border-base-200 opacity-60 text-xs">
													<span class="truncate font-medium line-through max-w-[200px] text-[11px]">
														{product.product_name} ({product.material_code})
													</span>
													<button
														type="button"
														class="btn btn-ghost btn-xs text-primary text-[10px] h-6 min-h-6"
														on:click={() => (product.selected = true)}
													>
														恢复
													</button>
												</div>
											{/if}
										{/each}
									</div>
								{/if}
							</div>
						{/if}

						<div class="flex gap-2 pt-2">
							<button class="btn btn-primary btn-sm flex-1" type="submit" disabled={!selectedProjectId || projectProductsList.filter(p => p.selected).length === 0}>
								<Icon icon="mdi:plus" class="text-sm" />
								批量录入预估需求
							</button>
							<button class="btn btn-ghost btn-sm border-base-300 border" type="button" on:click={resetDemands}>
								<Icon icon="mdi:refresh" class="text-sm" />
								重置
							</button>
						</div>

						{#if message}
							<div class="alert alert-info py-2 text-xs rounded-lg">{message}</div>
						{/if}
					</form>
				{:else}
					<form class="grid gap-4 p-4" on:submit|preventDefault={submitDemand}>
						<div class="rounded-lg border border-base-300 bg-base-100 p-3">
							<div class="mb-3 flex items-center gap-2 border-b border-base-200 pb-2">
								<Icon icon="mdi:file-document-edit-outline" class="text-primary text-base" />
								<span class="text-xs font-bold text-base-content/75">需求信息</span>
							</div>
							<div class="grid gap-3 sm:grid-cols-2">
								<label class="form-control">
									<div class="label py-1">
										<span class="label-text text-xs font-semibold">项目名称 <span class="text-error">*</span></span>
									</div>
									<input class="input input-bordered input-sm w-full" type="text" bind:value={form.project} required />
								</label>

								<label class="form-control">
									<div class="label py-1">
										<span class="label-text text-xs font-semibold">需求年周 <span class="text-error">*</span></span>
									</div>
									<input class="input input-bordered input-sm w-full" type="week" bind:value={form.yearWeek} required />
								</label>

								<label class="form-control sm:col-span-2">
									<div class="label py-1">
										<span class="label-text text-xs font-semibold">客户名称 <span class="text-error">*</span></span>
									</div>
									<input class="input input-bordered input-sm w-full" type="text" bind:value={form.customer} required />
								</label>
							</div>
						</div>

						<div class="rounded-lg border border-base-300 bg-base-100 p-3">
							<div class="mb-3 flex items-center gap-2 border-b border-base-200 pb-2">
								<Icon icon="mdi:cube-outline" class="text-primary text-base" />
								<span class="text-xs font-bold text-base-content/75">物料信息</span>
							</div>
							<div class="grid gap-3 sm:grid-cols-2">
								<label class="form-control">
									<div class="label py-1">
										<span class="label-text text-xs font-semibold">物料编码 <span class="text-error">*</span></span>
									</div>
									<input class="input input-bordered input-sm w-full font-mono" type="text" bind:value={form.materialCode} required />
								</label>

								<label class="form-control">
									<div class="label py-1">
										<span class="label-text text-xs font-semibold">预估数量 <span class="text-error">*</span></span>
									</div>
									<input
										class="input input-bordered input-sm w-full font-bold text-success"
										type="number"
										min="1"
										step="1"
										bind:value={form.quantity}
										required
									/>
								</label>

								<label class="form-control sm:col-span-2">
									<div class="label py-1">
										<span class="label-text text-xs font-semibold">物料名称 <span class="text-error">*</span></span>
									</div>
									<input class="input input-bordered input-sm w-full" type="text" bind:value={form.materialName} required />
								</label>
							</div>
						</div>

						<div class="flex gap-2 pt-1">
							<button class="btn btn-primary btn-sm flex-1" type="submit">
								<Icon icon={editingCode ? "mdi:content-save-outline" : "mdi:plus"} class="text-sm" />
								{editingCode ? "保存修改" : "提交需求"}
							</button>
							{#if editingCode}
								<button class="btn btn-outline btn-sm" type="button" on:click={cancelEdit}>
									<Icon icon="mdi:close" class="text-sm" />
									取消
								</button>
							{/if}
							<button class="btn btn-ghost btn-sm border-base-300 border" type="button" on:click={resetDemands}>
								<Icon icon="mdi:refresh" class="text-sm" />
								重置
							</button>
						</div>

						{#if message}
							<div class="alert alert-info py-2 text-xs rounded-lg">{message}</div>
						{/if}
					</form>
				{/if}
			</section>
			</aside>

			{#if isDrawerOpen}
				<button
					class="fixed inset-0 z-40 cursor-default bg-base-content/20"
					type="button"
					aria-label="关闭追溯抽屉"
					on:click={() => (isDrawerOpen = false)}
				></button>
			{/if}

			<aside
				class="fixed inset-y-0 right-0 z-50 w-full max-w-[450px] overflow-y-auto border-l border-base-300 bg-base-100 shadow-2xl transition-transform duration-200"
				class:translate-x-full={!isDrawerOpen}
			>
				<div class="flex h-full flex-col">
					<!-- Drawer Header -->
					<div class="border-base-300 bg-base-200/50 flex items-center justify-between border-b px-5 py-4 shrink-0">
						<div>
							<h2 class="text-base font-bold flex items-center gap-2">
								<Icon icon="mdi:sitemap-outline" class="text-primary text-lg" />
								全链路单据追溯
							</h2>
							<p class="text-base-content/50 mt-0.5 text-xs font-mono">
								主需求：{selectedForecast ? selectedForecast.code : '-'}
							</p>
						</div>
						<button class="btn btn-ghost btn-xs btn-square" type="button" on:click={() => (isDrawerOpen = false)} title="关闭">
							<Icon icon="mdi:close" class="text-lg" />
						</button>
					</div>

					<!-- Drawer Body -->
					<div class="flex-1 overflow-y-auto p-5">
						{#if isLoadingLineage}
							<div class="flex h-48 flex-col items-center justify-center gap-2">
								<span class="loading loading-spinner loading-md text-primary"></span>
								<span class="text-base-content/50 text-xs">正在捞取全链路数据...</span>
							</div>
						{:else if selectedForecast}
							<!-- Compact vertical timeline -->
							<ul class="timeline timeline-vertical timeline-compact w-full text-sm">
								
								<!-- Node 1: EO (Execution Order) -->
								<li class="grid grid-cols-[30px_1fr] items-start">
									<div class="timeline-middle flex flex-col items-center h-full">
										<div class="badge badge-circle p-0 w-6 h-6 border-none flex items-center justify-center {lineageData.orders.length > 0 ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/40'}">
											{#if lineageData.orders.length > 0}
												<Icon icon="mdi:check" class="text-xs" />
											{:else}
												<Icon icon="mdi:checkbox-blank-circle-outline" class="text-xs" />
											{/if}
										</div>
										<div class="w-0.5 bg-base-300 flex-1 min-h-[40px]"></div>
									</div>
									<div class="timeline-end pb-6 pl-2 w-full">
										<div class="collapse collapse-arrow border border-base-300 bg-base-100 rounded-box shadow-sm" class:opacity-50={lineageData.orders.length === 0}>
											<input type="checkbox" bind:checked={isNode1Open} />
											<div class="collapse-title text-sm font-bold flex items-center justify-between pr-8">
												<span>节点 1：衍生执行订单 (EO)</span>
												<span class="text-xs opacity-75 text-right font-normal">
													[已下推 {lineageData.orders.length} 笔 / 共 {lineageData.orders.reduce((sum, o) => sum + o.push_qty, 0)} 件]
												</span>
											</div>
											<div class="collapse-content">
												{#if lineageData.orders.length === 0}
													<p class="text-base-content/40 text-xs py-2">💡 提示：暂无执行订单数据，请先拆分下推。</p>
												{:else}
													<ul class="space-y-2 mt-2 border-t border-base-200 pt-2 font-mono text-xs">
														{#each lineageData.orders as order}
															<li class="flex items-center justify-between rounded bg-base-200/50 p-2 hover:bg-base-200">
																<div class="flex items-center gap-1.5 min-w-0">
																	<Icon icon="mdi:file-document-outline" class="text-base text-base-content/60" />
																	<span class="truncate font-semibold">{order.execution_code}</span>
																	<span class="text-base-content/60 shrink-0">/ {order.push_qty} 件</span>
																</div>
																<div class="flex items-center gap-1.5 shrink-0">
																	<span class="badge badge-xs {order.status === 2 ? 'badge-primary' : 'badge-ghost'}">
																		{order.status === 2 ? '生产中' : '已排产'}
																	</span>
																	<a href="/customer-orders?search={order.execution_code}" target="_blank" class="btn btn-ghost btn-xs btn-square text-primary" title="在新标签页查看">
																		<Icon icon="mdi:arrow-right" class="text-sm" />
																	</a>
																</div>
															</li>
														{/each}
													</ul>
												{/if}
											</div>
										</div>
									</div>
								</li>

								<!-- Node 2: PLN (Production Plan) -->
								<li class="grid grid-cols-[30px_1fr] items-start">
									<div class="timeline-middle flex flex-col items-center h-full">
										<div class="w-0.5 bg-base-300 h-4"></div>
										<div class="badge badge-circle p-0 w-6 h-6 border-none flex items-center justify-center {lineageData.plans.length > 0 ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/40'}">
											{#if lineageData.plans.length > 0}
												<Icon icon="mdi:check" class="text-xs" />
											{:else}
												<Icon icon="mdi:checkbox-blank-circle-outline" class="text-xs" />
											{/if}
										</div>
										<div class="w-0.5 bg-base-300 flex-1 min-h-[40px]"></div>
									</div>
									<div class="timeline-end pb-6 pl-2 w-full">
										<div class="collapse collapse-arrow border border-base-300 bg-base-100 rounded-box shadow-sm" class:opacity-50={lineageData.plans.length === 0}>
											<input type="checkbox" bind:checked={isNode2Open} />
											<div class="collapse-title text-sm font-bold flex items-center justify-between pr-8">
												<span>节点 2：对应生产计划 (PLN)</span>
												<span class="text-xs opacity-75 text-right font-normal">
													[已生成 {lineageData.plans.length} 笔计划]
												</span>
											</div>
											<div class="collapse-content">
												{#if lineageData.plans.length === 0}
													<p class="text-base-content/40 text-xs py-2">💡 提示：等待执行订单确认后下发计划。</p>
												{:else}
													<ul class="space-y-2 mt-2 border-t border-base-200 pt-2 font-mono text-xs">
														{#each lineageData.plans as plan}
															<li class="flex items-center justify-between rounded bg-base-200/50 p-2 hover:bg-base-200">
																<div class="flex items-center gap-1.5 min-w-0">
																	<Icon icon="mdi:calendar-check" class="text-base text-base-content/60" />
																	<div class="truncate">
																		<span class="font-semibold block">{plan.plan_code}</span>
																		<span class="text-base-content/50 text-[10px] block mt-0.5">源自: {plan.execution_code.split('-').pop()}</span>
																	</div>
																	<span class="text-base-content/60 shrink-0">/ {plan.plan_qty} 件</span>
																</div>
																<div class="flex items-center gap-1.5 shrink-0">
																	<span class="badge badge-xs {plan.status === '已下发' ? 'badge-success' : 'badge-warning'}">
																		{plan.status}
																	</span>
																	<a href="/production-plans?search={plan.plan_code}" target="_blank" class="btn btn-ghost btn-xs btn-square text-primary" title="在新标签页查看">
																		<Icon icon="mdi:arrow-right" class="text-sm" />
																	</a>
																</div>
															</li>
														{/each}
													</ul>
												{/if}
											</div>
										</div>
									</div>
								</li>

								<!-- Node 3: MES (Shop-floor Execution) -->
								<li class="grid grid-cols-[30px_1fr] items-start">
									<div class="timeline-middle flex flex-col items-center h-full">
										<div class="w-0.5 bg-base-300 h-4"></div>
										<div class="badge badge-circle p-0 w-6 h-6 border-none flex items-center justify-center {lineageData.mes.length > 0 ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/40'}">
											{#if lineageData.mes.length > 0}
												<Icon icon="mdi:check" class="text-xs" />
											{:else}
												<Icon icon="mdi:checkbox-blank-circle-outline" class="text-xs" />
											{/if}
										</div>
										<div class="w-0.5 bg-base-300 flex-1 min-h-[40px]"></div>
									</div>
									<div class="timeline-end pb-6 pl-2 w-full">
										<div class="collapse collapse-arrow border border-base-300 bg-base-100 rounded-box shadow-sm" class:opacity-50={lineageData.mes.length === 0}>
											<input type="checkbox" bind:checked={isNode3Open} />
											<div class="collapse-title text-sm font-bold flex items-center justify-between pr-8">
												<span>节点 3：车间生产执行 (MES)</span>
												<span class="text-xs opacity-75 text-right font-normal">
													[{lineageData.mes.length > 0 ? '已报工' : '暂无实时报工'}]
												</span>
											</div>
											<div class="collapse-content">
												{#if lineageData.mes.length === 0}
													<p class="text-base-content/40 text-xs py-2">💡 提示：等待计划下发车间后触发实时报工反馈</p>
												{:else}
													<ul class="space-y-2 mt-2 border-t border-base-200 pt-2 font-mono text-xs">
														{#each lineageData.mes as report}
															<li class="flex items-center justify-between rounded bg-base-200/50 p-2 hover:bg-base-200">
																<div class="flex items-center gap-1.5 min-w-0">
																	<Icon icon="mdi:account-hard-hat" class="text-base text-base-content/60" />
																	<div class="truncate">
																		<span class="font-semibold block">{report.reporting_code}</span>
																		<span class="text-base-content/50 text-[10px] block mt-0.5">计划: {report.plan_code}</span>
																	</div>
																	<span class="text-base-content/60 shrink-0">/ {report.reported_qty} 件</span>
																</div>
																<div class="flex items-center gap-1.5 shrink-0">
																	<span class="badge badge-xs badge-success">
																		{report.status}
																	</span>
																	<a href="/production-reporting?search={report.reporting_code}" target="_blank" class="btn btn-ghost btn-xs btn-square text-primary" title="在新标签页查看">
																		<Icon icon="mdi:arrow-right" class="text-sm" />
																	</a>
																</div>
															</li>
														{/each}
													</ul>
												{/if}
											</div>
										</div>
									</div>
								</li>

								<!-- Node 4: WMS (Outbound) -->
								<li class="grid grid-cols-[30px_1fr] items-start">
									<div class="timeline-middle flex flex-col items-center h-full">
										<div class="w-0.5 bg-base-300 h-4"></div>
										<div class="badge badge-circle p-0 w-6 h-6 border-none flex items-center justify-center {lineageData.wms.length > 0 ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/40'}">
											{#if lineageData.wms.length > 0}
												<Icon icon="mdi:check" class="text-xs" />
											{:else}
												<Icon icon="mdi:checkbox-blank-circle-outline" class="text-xs" />
											{/if}
										</div>
									</div>
									<div class="timeline-end pb-2 pl-2 w-full">
										<div class="collapse collapse-arrow border border-base-300 bg-base-100 rounded-box shadow-sm" class:opacity-50={lineageData.wms.length === 0}>
											<input type="checkbox" bind:checked={isNode4Open} />
											<div class="collapse-title text-sm font-bold flex items-center justify-between pr-8">
												<span>节点 4：销售出库中心 (WMS)</span>
												<span class="text-xs opacity-75 text-right font-normal">
													[{lineageData.wms.reduce((sum, w) => sum + w.delivered_qty, 0)} / {lineageData.orders.reduce((sum, o) => sum + o.push_qty, 0) || 27} 已交付]
												</span>
											</div>
											<div class="collapse-content">
												{#if lineageData.wms.length === 0}
													<p class="text-base-content/40 text-xs py-2">💡 提示：入库后自动匹配发货计划</p>
												{:else}
													<ul class="space-y-2 mt-2 border-t border-base-200 pt-2 font-mono text-xs">
														{#each lineageData.wms as outbound}
															<li class="flex items-center justify-between rounded bg-base-200/50 p-2 hover:bg-base-200">
																<div class="flex items-center gap-1.5 min-w-0">
																	<Icon icon="mdi:package-variant-closed" class="text-base text-base-content/60" />
																	<span class="truncate font-semibold">{outbound.outbound_code}</span>
																	<span class="text-base-content/60 shrink-0">/ {outbound.delivered_qty} 件</span>
																</div>
																<div class="flex items-center gap-1.5 shrink-0">
																	<span class="badge badge-xs badge-success">
																		{outbound.status}
																	</span>
																	<a href="/sales-outbound?search={outbound.outbound_code}" target="_blank" class="btn btn-ghost btn-xs btn-square text-primary" title="在新标签页查看">
																		<Icon icon="mdi:arrow-right" class="text-sm" />
																	</a>
																</div>
															</li>
														{/each}
													</ul>
												{/if}
											</div>
										</div>
									</div>
								</li>

							</ul>
						{/if}
					</div>
				</div>
			</aside>

			<section class="grid grid-cols-1 gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
				<aside class="card border-base-300 bg-base-100 min-w-0 overflow-hidden border shadow-sm xl:sticky xl:top-4 xl:self-start">
					<div class="border-base-300 bg-base-200/30 flex items-center justify-between gap-3 border-b px-4 py-3">
						<div class="min-w-0">
							<h2 class="truncate text-base font-bold">项目客户分组</h2>
							<p class="text-base-content/50 mt-0.5 text-xs">按项目 + 客户归集 Forecast 需求</p>
						</div>
						<span class="badge badge-primary badge-sm shrink-0">{projectCustomerGroups.length} 组</span>
					</div>

					<div class="border-base-300 border-b p-3">
						<button
							class={`w-full rounded-md border px-3 py-2 text-left transition-colors ${
								selectedProjectGroupKey === "all"
									? "border-primary bg-primary text-primary-content"
									: "border-base-300 bg-base-100 hover:bg-base-200/70"
							}`}
							type="button"
							aria-pressed={selectedProjectGroupKey === "all"}
							on:click={() => selectProjectCustomerGroup("all")}
						>
							<div class="flex items-center justify-between gap-2">
								<span class="text-sm font-bold">全部项目客户</span>
								<span class="badge badge-sm">{searchMatchedDemands.length} 条</span>
							</div>
							<div class="mt-1 text-xs opacity-75">查看当前搜索范围内的全部需求</div>
						</button>
					</div>

					<div class="max-h-[560px] space-y-2 overflow-y-auto p-3">
						{#if projectCustomerGroups.length === 0}
							<div class="text-base-content/50 py-8 text-center text-xs">暂无项目客户分组</div>
						{:else}
							{#each projectCustomerGroups as group}
								<button
									class={`w-full rounded-md border p-3 text-left transition-colors ${
										selectedProjectGroupKey === group.key
											? "border-primary bg-primary/10"
											: "border-base-200 bg-base-100 hover:bg-base-200/60"
									}`}
									type="button"
									aria-pressed={selectedProjectGroupKey === group.key}
									on:click={() => selectProjectCustomerGroup(group.key)}
								>
									<div class="flex items-start justify-between gap-2">
										<div class="min-w-0">
											<div class="truncate text-sm font-bold">{group.project}</div>
											<div class="text-base-content/50 mt-0.5 truncate text-xs">{group.customer}</div>
										</div>
										<span class="badge badge-ghost badge-sm shrink-0">{group.demandCount} 条</span>
									</div>

									<div class="mt-3 grid grid-cols-3 gap-2 text-[11px]">
										<div>
											<div class="text-base-content/45">预估</div>
											<div class="font-mono font-bold">{group.totalEstimate}</div>
										</div>
										<div>
											<div class="text-primary/70">已下推</div>
											<div class="text-primary font-mono font-bold">{group.totalPushed}</div>
										</div>
										<div>
											<div class="text-warning/80">剩余</div>
											<div class="text-warning font-mono font-bold">{group.totalRemaining}</div>
										</div>
									</div>

									<div class="mt-3 flex items-center justify-between gap-2">
										<span
											class="badge badge-xs"
											class:badge-ghost={group.status === "待下推"}
											class:badge-secondary={group.status === "推进中"}
											class:badge-success={group.status === "全部结案"}
										>
											{group.status}
										</span>
										<span class="text-base-content/50 text-[11px]">结案 {getGroupCompletionRate(group)}%</span>
									</div>
								</button>
							{/each}
						{/if}
					</div>
				</aside>

				<section class="card border-base-300 bg-base-100 min-w-0 overflow-hidden border shadow-sm">
			<div class="border-base-300 bg-base-200/30 flex items-center justify-between gap-3 border-b px-4 py-3">
				<div>
					<h2 class="text-base font-bold">需求数据台账</h2>
					<p class="text-base-content/50 mt-0.5 text-xs">当前分组：{activeGroupLabel}，呈现 {filteredDemands.length} 条主线需求</p>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<button class="btn btn-primary btn-sm" type="button" on:click={openCreateDrawer}>
						<Icon icon="mdi:plus" class="text-lg" />
						新增预估需求
					</button>
					<button class="btn btn-ghost btn-sm border-base-300 border" type="button" on:click={refreshDemands}>
						<Icon icon="mdi:arrow-rotate-right" class="text-lg" />
						刷新
					</button>
				</div>
			</div>

			<div
				class={`border-base-300 flex flex-col gap-3 border-b px-4 py-3 transition-colors lg:flex-row lg:items-center lg:justify-between ${selectedCount > 0 ? "bg-primary/5" : "bg-base-100"}`}
			>
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="badge badge-sm"
						class:badge-primary={selectedCount > 0}
						class:badge-ghost={selectedCount === 0}
					>
						已选 {selectedCount} 条
					</span>
					{#if selectedCount > 0}
						<button class="btn btn-ghost btn-xs" type="button" on:click={clearSelection}>
							<Icon icon="mdi:close" class="text-base" />
							清除选择
						</button>
					{/if}
					<span class="text-base-content/50 text-xs">
						选择表格行后，可在工具栏统一下推、结案、修改或删除。
					</span>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<div class="join shadow-sm" class:opacity-50={selectedOpenCount === 0}>
						<input
							class="input input-bordered input-sm join-item w-24 text-center"
							type="number"
							min="1"
							max={bulkRemainingLimit || undefined}
							step="1"
							bind:value={bulkPushQuantity}
							disabled={selectedOpenCount === 0}
						/>
						<button
							class="btn btn-primary btn-sm join-item"
							type="button"
							on:click={pushSelectedDemands}
							disabled={selectedOpenCount === 0}
						>
							<Icon icon="mdi:call-split" class="text-lg" />
							下推
						</button>
					</div>
					<button
						class="btn btn-outline btn-sm"
						type="button"
						on:click={closeSelectedDemands}
						disabled={selectedOpenCount === 0}
					>
						<Icon icon="mdi:check-circle-outline" class="text-lg" />
						结案
					</button>
					<button
						class="btn btn-outline btn-sm"
						type="button"
						on:click={() => handleDrillDown(selectedDemands[0])}
						disabled={selectedCount !== 1}
					>
						<Icon icon="mdi:sitemap-outline" class="text-lg" />
						纵向下查
					</button>
					<button
						class="btn btn-outline btn-sm"
						type="button"
						on:click={editSelectedDemand}
						disabled={selectedCount !== 1}
					>
						<Icon icon="mdi:pencil-outline" class="text-lg" />
						修改
					</button>
					<button
						class="btn btn-outline btn-sm text-error hover:bg-error/10 hover:text-error"
						type="button"
						on:click={deleteSelectedDemands}
						disabled={selectedCount === 0}
					>
						<Icon icon="mdi:delete-outline" class="text-lg" />
						删除
					</button>
				</div>
			</div>

			<div class="overflow-x-auto">
				<table class="table table-sm table-zebra w-full">
					<thead class="bg-base-200/60 text-base-content/80">
						<tr>
							<th class="w-10 py-3">
								<input
									class="checkbox checkbox-primary checkbox-sm"
									type="checkbox"
									checked={allVisibleSelected}
									on:click={toggleVisibleSelection}
								/>
							</th>
							<th class="py-3">需求编码</th>
							<th>项目/客户</th>
							<th>物料明细</th>
							<th class="text-right">预估</th>
							<th class="text-primary text-right">已下推</th>
							<th class="text-warning text-right">剩余</th>
							<th>关联执行单</th>
							<th>当前状态</th>
							<th class="hidden">业务操作</th>
						</tr>
					</thead>
					<tbody class="divide-base-200 divide-y">
						{#if filteredDemands.length === 0}
							<tr>
								<td class="text-base-content/60 py-8 text-center" colspan="9">无匹配需求</td>
							</tr>
						{:else}
							{#each filteredDemands as demand}
								<tr
									class={`transition-colors hover:bg-base-200/40 ${selectedCodes.includes(demand.code) ? "bg-primary/10" : ""} ${isDemandClosed(demand) ? "opacity-75" : ""}`}
								>
									<td>
										<input
											class="checkbox checkbox-primary checkbox-sm"
											type="checkbox"
											checked={selectedCodes.includes(demand.code)}
											on:click={() => toggleDemandSelection(demand.code)}
										/>
									</td>
									<td class="font-mono text-xs font-bold text-base-content/70">{demand.code}</td>
									<td>
										<div class="text-sm font-semibold">{demand.project}</div>
										<div class="text-base-content/50 text-xs">{demand.customer}</div>
									</td>
									<td>
										<div class="font-semibold">{demand.materialName}</div>
										<div class="font-mono text-xs opacity-50">{demand.materialCode}</div>
									</td>
									<td class="text-right text-sm font-bold">{demand.quantity}</td>
									<td class="text-primary text-right text-sm font-bold">{getPushedQuantity(demand)}</td>
									<td class="bg-warning/5 text-warning text-right text-sm font-bold">
										{getRemainingQuantity(demand)}
									</td>
									<td>
										{#if demand.pushes.length === 0}
											<span class="text-base-content/50 text-xs">未下推</span>
										{:else}
											<div class="max-w-56 space-y-1">
												{#each demand.pushes as push}
													<div class="badge badge-ghost badge-sm gap-1 font-mono text-xs">
														<Icon icon="mdi:link-variant" class="text-[10px]" />
														<span class="font-mono">{push.orderCode}</span>
														<span class="text-base-content/60"> / {push.quantity}</span>
													</div>
												{/each}
											</div>
										{/if}
									</td>
									<td>
										<span
											class="badge badge-sm"
											class:badge-primary={getDemandStatus(demand) === "需求池"}
											class:badge-secondary={getDemandStatus(demand) === "部分下推"}
											class:badge-success={getDemandStatus(demand) === "自动结案"}
											class:badge-warning={getDemandStatus(demand) === "手动结案"}
										>
											{getDemandStatus(demand)}
										</span>
									</td>
									<td class="hidden">
										<div class="flex items-center justify-end gap-1">
											<div class="join shadow-sm" class:opacity-40={isDemandClosed(demand)}>
												<input
													class="input input-bordered input-xs join-item w-16 text-center focus:input-primary"
													type="number"
													min="1"
													max={getRemainingQuantity(demand)}
													step="1"
													placeholder="数量"
													bind:value={pushDrafts[demand.code]}
													disabled={isDemandClosed(demand)}
												/>
												<button
													class="btn btn-primary btn-xs join-item font-normal"
													type="button"
													on:click={() => pushDemand(demand.code)}
													title="拆分下推"
													disabled={isDemandClosed(demand)}
												>
													下推
												</button>
											</div>
											<details class="dropdown dropdown-end">
												<summary class="btn btn-ghost btn-xs btn-square border-base-300 list-none border" title="更多操作">
													<Icon icon="mdi:dots-vertical" class="text-lg" />
												</summary>
												<ul
													class="dropdown-content menu rounded-box border-base-200 bg-base-100 z-30 mt-1 w-32 border p-1.5 text-xs shadow-xl"
												>
													{#if isDemandClosed(demand) && demand.manuallyClosed}
														<li>
															<button type="button" on:click={() => reopenDemand(demand.code)}>
																<Icon icon="mdi:lock-open-outline" class="text-base" />
																重新打开
															</button>
														</li>
													{:else}
														<li>
															<button
																type="button"
																on:click={() => closeDemand(demand.code)}
																disabled={isDemandClosed(demand)}
															>
																<Icon icon="mdi:check-circle-outline" class="text-base" />
																手动结案
															</button>
														</li>
													{/if}
													<li>
														<button type="button" on:click={() => editDemand(demand)}>
															<Icon icon="mdi:pencil-outline" class="text-base" />
															修改
														</button>
													</li>
													<li>
														<button class="text-error" type="button" on:click={() => deleteDemand(demand.code)}>
															<Icon icon="mdi:delete-outline" class="text-base" />
															删除
														</button>
													</li>
												</ul>
											</details>
										</div>
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
			</section>
			</section>
		</div>
	</main>
</div>
