<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	// ===== Types =====
	type InventoryItem = {
		id: number;
		material_code: string;
		material_name: string;
		material_type: string;
		warehouse_location: string;
		qty_on_hand: number;
		unit: string;
		safety_stock?: number;
		updated_at: string;
	};

	type Transaction = {
		id: number;
		trans_code: string;
		material_code: string;
		material_name: string;
		material_type: string;
		trans_type: string;
		qty: number;
		qty_before: number;
		qty_after: number;
		ref_code: string;
		warehouse_location: string;
		operator: string;
		remark: string;
		created_at: string;
	};

	type FGRecord = {
		id: number;
		record_code: string;
		project_name: string;
		customer_name: string;
		material_code: string;
		material_name: string;
		trans_type: string;
		qty: number;
		operator: string;
		remark: string;
		created_at: string;
	};

	type DefectRecord = {
		id: number;
		defect_code: string;
		material_code: string;
		material_name: string;
		material_type: string;
		defect_qty: number;
		defect_reason: string;
		disposition: string;
		ref_code: string;
		operator: string;
		remark: string;
		created_at: string;
	};

	type ProjectOption = { id: number; project_name: string; customer_name: string };

	// ===== State =====
	let activeTab: "query" | "raw" | "wip" | "fg" | "defect" = "query";
	let search = "";
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isLoading = false;

	// Raw materials
	let rawItems: InventoryItem[] = [];
	let selectedRawItem: InventoryItem | null = null;
	let rawTransactions: Transaction[] = [];

	// WIP
	let wipItems: InventoryItem[] = [];

	// Finished Goods
	let fgItems: InventoryItem[] = [];
	let fgRecords: FGRecord[] = [];

	// Defects
	let defects: DefectRecord[] = [];

	// Projects for FG modal
	let projects: ProjectOption[] = [];

	// Search/Filter states for the "query" tab
	let filterStartDate = "";
	let filterEndDate = "";
	let filterProject = "";
	let filterMaterialCode = "";
	let filterMaterialType = "";
	let filterTransType = "";

	let allTransactions: (Transaction & { project_name?: string })[] = [];

	// Modals
	let isAdjustModalOpen = false;
	let adjustForm = {
		material_code: "",
		material_name: "",
		material_type: "raw",
		qty_delta: 0,
		warehouse_location: "默认仓",
		operator: "",
		remark: "",
		ref_code: ""
	};

	let isFGModalOpen = false;
	let fgForm = {
		project_id: 0,
		project_name: "",
		customer_name: "",
		material_code: "",
		material_name: "",
		trans_type: "inbound" as "inbound" | "outbound",
		qty: 1,
		operator: "",
		remark: ""
	};

	let isDefectModalOpen = false;
	let defectForm = {
		material_code: "",
		material_name: "",
		material_type: "raw",
		defect_qty: 1,
		defect_reason: "",
		ref_code: "",
		operator: "",
		remark: ""
	};

	let isUpdateDefectModalOpen = false;
	let updateDefectForm = { id: 0, disposition: "待处理", remark: "" };

	// ===== Computed =====
	$: lowStockItems = rawItems.filter(
		(i) => i.safety_stock !== undefined && i.safety_stock > 0 && i.qty_on_hand < i.safety_stock
	);

	$: filteredRaw = search.trim()
		? rawItems.filter(
				(i) =>
					i.material_code.toLowerCase().includes(search.toLowerCase()) ||
					i.material_name.toLowerCase().includes(search.toLowerCase())
			)
		: rawItems;

	$: filteredWip = search.trim()
		? wipItems.filter(
				(i) =>
					i.material_code.toLowerCase().includes(search.toLowerCase()) ||
					i.material_name.toLowerCase().includes(search.toLowerCase())
			)
		: wipItems;

	$: filteredFg = search.trim()
		? fgRecords.filter(
				(r) =>
					r.material_code.toLowerCase().includes(search.toLowerCase()) ||
					r.material_name.toLowerCase().includes(search.toLowerCase()) ||
					(r.project_name || "").toLowerCase().includes(search.toLowerCase())
			)
		: fgRecords;

	$: filteredDefects = search.trim()
		? defects.filter(
				(d) =>
					d.material_code.toLowerCase().includes(search.toLowerCase()) ||
					d.material_name.toLowerCase().includes(search.toLowerCase()) ||
					d.disposition.toLowerCase().includes(search.toLowerCase())
			)
		: defects;

	$: pendingDefects = defects.filter((d) => d.disposition === "待处理").length;
	$: fgTotal = fgItems.reduce((s, i) => s + i.qty_on_hand, 0);

	$: filteredTransactions = allTransactions.filter((tx) => {
		if (filterStartDate && tx.created_at.slice(0, 10) < filterStartDate) return false;
		if (filterEndDate && tx.created_at.slice(0, 10) > filterEndDate) return false;
		if (filterProject) {
			const projName = tx.project_name || "";
			if (!projName.toLowerCase().includes(filterProject.toLowerCase())) return false;
		}
		if (filterMaterialCode) {
			const query = filterMaterialCode.trim().toLowerCase();
			const codeMatch = tx.material_code.toLowerCase().includes(query);
			const nameMatch = tx.material_name.toLowerCase().includes(query);
			if (!codeMatch && !nameMatch) return false;
		}
		if (filterMaterialType && tx.material_type !== filterMaterialType) return false;
		if (filterTransType && tx.trans_type !== filterTransType) return false;
		return true;
	});

	$: totalInboundFiltered = filteredTransactions
		.filter((t) => t.trans_type === "inbound")
		.reduce((sum, t) => sum + t.qty, 0);

	$: totalOutboundFiltered = filteredTransactions
		.filter((t) => t.trans_type === "outbound")
		.reduce((sum, t) => sum + t.qty, 0);

	$: netChangeFiltered = totalInboundFiltered - totalOutboundFiltered;

	onMount(async () => {
		await loadAllTransactions();
		fetchProjects();
		loadRawItems();
	});

	async function loadRawItems() {
		try {
			const res = await fetch("/api/inventory?type=raw");
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) rawItems = json.data;
			}
		} catch { /* ignore */ }
	}

	function clearQueryFilters() {
		filterStartDate = "";
		filterEndDate = "";
		filterProject = "";
		filterMaterialCode = "";
		filterMaterialType = "";
		filterTransType = "";
	}

	async function loadAllTransactions() {
		isLoading = true;
		search = "";
		try {
			const res = await fetch("/api/inventory?type=all_transactions");
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) allTransactions = json.data;
			}
		} catch {
			showMessage("加载数据失败", "error");
		} finally {
			isLoading = false;
		}
	}

	async function selectRawItem(item: InventoryItem) {
		if (selectedRawItem?.id === item.id) {
			selectedRawItem = null;
			rawTransactions = [];
			return;
		}
		selectedRawItem = item;
		try {
			const res = await fetch(`/api/inventory?type=transactions&material_code=${encodeURIComponent(item.material_code)}`);
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) rawTransactions = json.data;
			}
		} catch { /* ignore */ }
	}

	async function fetchProjects() {
		try {
			const res = await fetch("/api/project-master");
			if (res.ok) {
				const json = await res.json() as any;
				if (json.success) projects = json.data;
			}
		} catch { /* ignore */ }
	}

	// ===== Adjust Inventory =====
	function openAdjustModal(item?: InventoryItem) {
		adjustForm = {
			material_code: item?.material_code || "",
			material_name: item?.material_name || "",
			material_type: item?.material_type || "raw",
			qty_delta: 0,
			warehouse_location: item?.warehouse_location || "默认仓",
			operator: "",
			remark: "",
			ref_code: ""
		};
		isAdjustModalOpen = true;
	}

	async function submitAdjust() {
		if (!adjustForm.material_code || !adjustForm.material_name || adjustForm.qty_delta === 0) {
			showMessage("请填写物料信息和变动数量（非零）", "error");
			return;
		}
		try {
			const res = await fetch("/api/inventory", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "adjust_inventory", ...adjustForm })
			});
			const json = await res.json() as any;
			if (res.ok && json.success) {
				isAdjustModalOpen = false;
				showMessage(`库存调整成功！流水单号: ${json.data?.trans_code || ""}`, "success");
				await loadAllTransactions();
				selectedRawItem = null;
			} else {
				showMessage(json.error || "操作失败", "error");
			}
		} catch {
			showMessage("请求出错", "error");
		}
	}

	// ===== Finished Goods =====
	function openFGModal(type: "inbound" | "outbound") {
		fgForm = {
			project_id: projects[0]?.id || 0,
			project_name: projects[0]?.project_name || "",
			customer_name: projects[0]?.customer_name || "",
			material_code: "",
			material_name: "",
			trans_type: type,
			qty: 1,
			operator: "",
			remark: ""
		};
		isFGModalOpen = true;
	}

	function onFGProjectChange() {
		const p = projects.find((x) => x.id === fgForm.project_id);
		if (p) {
			fgForm.project_name = p.project_name;
			fgForm.customer_name = p.customer_name;
		}
	}

	async function submitFG() {
		if (!fgForm.material_code || !fgForm.material_name || fgForm.qty <= 0) {
			showMessage("请填写成品物料和数量", "error");
			return;
		}
		try {
			const res = await fetch("/api/inventory", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "record_fg", ...fgForm })
			});
			const json = await res.json() as any;
			if (res.ok && json.success) {
				isFGModalOpen = false;
				const label = fgForm.trans_type === "inbound" ? "成品入库" : "发货出库";
				showMessage(`${label}记录创建成功！单号: ${json.data?.record_code || ""}`, "success");
				await loadAllTransactions();
			} else {
				showMessage(json.error || "操作失败", "error");
			}
		} catch {
			showMessage("请求出错", "error");
		}
	}

	// ===== Defects =====
	function openDefectModal() {
		defectForm = {
			material_code: "",
			material_name: "",
			material_type: "raw",
			defect_qty: 1,
			defect_reason: "",
			ref_code: "",
			operator: "",
			remark: ""
		};
		isDefectModalOpen = true;
	}

	async function submitDefect() {
		if (!defectForm.material_code || defectForm.defect_qty <= 0) {
			showMessage("请填写物料编码和不良数量", "error");
			return;
		}
		try {
			const res = await fetch("/api/inventory", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "record_defect", ...defectForm })
			});
			const json = await res.json() as any;
			if (res.ok && json.success) {
				isDefectModalOpen = false;
				showMessage(`不良品登记成功！单号: ${json.data?.defect_code || ""}`, "success");
				await loadAllTransactions();
			} else {
				showMessage(json.error || "操作失败", "error");
			}
		} catch {
			showMessage("请求出错", "error");
		}
	}

	function openUpdateDefect(d: DefectRecord) {
		updateDefectForm = { id: d.id, disposition: d.disposition, remark: d.remark };
		isUpdateDefectModalOpen = true;
	}

	async function submitUpdateDefect() {
		try {
			const res = await fetch("/api/inventory", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "update_defect", ...updateDefectForm })
			});
			const json = await res.json() as any;
			if (res.ok && json.success) {
				isUpdateDefectModalOpen = false;
				showMessage("处置状态已更新", "success");
				await loadAllTransactions();
			}
		} catch {
			showMessage("更新失败", "error");
		}
	}

	function showMessage(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4500);
	}

	function getDispositionBadge(d: string) {
		if (d === "待处理") return "badge-error";
		if (d === "返工") return "badge-warning";
		if (d === "报废") return "badge-ghost";
		if (d === "让步接收") return "badge-info";
		return "badge-ghost";
	}

	function getMaterialTypeLabel(t: string) {
		if (t === "raw") return "原材料";
		if (t === "wip") return "在制品";
		if (t === "fg") return "成品";
		if (t === "defect") return "不良品";
		return t;
	}
</script>

<svelte:head>
	<title>库存台账 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Header -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>仓库中心</li>
						<li>库存台账</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:warehouse" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">库存台账</h1>
						<p class="text-base-content/65 mt-1 text-sm">统一查看原材料、在制品、成品、不良品库存，进行出入库操作与流水追溯。</p>
					</div>
				</div>
			</div>
			<div class="flex items-center gap-2">
				<button class="btn btn-ghost btn-sm border border-base-300 flex items-center gap-1.5" on:click={loadAllTransactions}>
					<Icon icon="mdi:refresh" class="text-base" />
					刷新
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] px-6 py-6 space-y-6">
		<!-- Summary quick stats (Removed) -->

		{#if message}
			<div class="alert shadow-sm py-3 text-sm flex items-center justify-between
				{messageType === 'success' ? 'alert-success' : messageType === 'error' ? 'alert-error' : 'alert-info'}">
				<div class="flex items-center gap-2">
					<Icon icon={messageType === 'success' ? 'mdi:check-circle' : messageType === 'error' ? 'mdi:alert-circle' : 'mdi:information'} class="text-lg" />
					<span>{message}</span>
				</div>
				<button class="btn btn-ghost btn-xs btn-square" on:click={() => (message = "")}><Icon icon="mdi:close" /></button>
			</div>
		{/if}

		<!-- Low stock alert banner -->
		{#if lowStockItems.length > 0}
			<div class="alert alert-warning shadow-sm py-3 text-sm">
				<Icon icon="mdi:alert" class="text-lg" />
				<div>
					<span class="font-bold">库存预警：</span>
					{lowStockItems.map((i) => `${i.material_name}（现有 ${i.qty_on_hand} ${i.unit}，安全库存 ${i.safety_stock} ${i.unit}）`).join("；")}
				</div>
			</div>
		{/if}

		{#if isLoading}
			<div class="card border-base-300 bg-base-100 border shadow-sm flex h-64 items-center justify-center">
				<span class="loading loading-spinner loading-lg text-primary"></span>
			</div>
		{:else}
			<!-- ===== COMPREHENSIVE QUERY ===== -->
			<div class="space-y-6">
				<!-- Filter Form Card -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4 font-sans">
						<h2 class="text-base font-bold flex items-center gap-2">
							<Icon icon="mdi:filter-variant" class="text-primary text-lg" />
							台账高级筛选面板
						</h2>
						<button class="btn btn-ghost btn-xs text-xs flex items-center gap-1 text-base-content/60 hover:text-primary font-sans font-normal" on:click={clearQueryFilters}>
							<Icon icon="mdi:filter-off-outline" />
							重置所有筛选
						</button>
					</div>
					<div class="p-5 font-sans">
						<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
							<!-- Start Date -->
							<div class="form-control">
								<label class="label py-0.5" for="filter-start-date">
									<span class="label-text text-[11px] font-bold text-base-content/60">开始日期</span>
								</label>
								<input
									id="filter-start-date"
									type="date"
									class="input input-bordered input-sm text-xs w-full"
									bind:value={filterStartDate}
								/>
							</div>

							<!-- End Date -->
							<div class="form-control">
								<label class="label py-0.5" for="filter-end-date">
									<span class="label-text text-[11px] font-bold text-base-content/60">结束日期</span>
								</label>
								<input
									id="filter-end-date"
									type="date"
									class="input input-bordered input-sm text-xs w-full"
									bind:value={filterEndDate}
								/>
							</div>

							<!-- Project selection -->
							<div class="form-control">
								<label class="label py-0.5" for="filter-project">
									<span class="label-text text-[11px] font-bold text-base-content/60">关联项目</span>
								</label>
								<select id="filter-project" class="select select-bordered select-sm text-xs w-full font-semibold" bind:value={filterProject}>
									<option value="">-- 全部项目 --</option>
									{#each projects as p}
										<option value={p.project_name}>{p.project_name} ({p.customer_name})</option>
									{/each}
								</select>
							</div>

							<!-- Product code/name search -->
							<div class="form-control">
								<label class="label py-0.5" for="filter-material">
									<span class="label-text text-[11px] font-bold text-base-content/60">产品编码 / 名称</span>
								</label>
								<input
									id="filter-material"
									type="text"
									placeholder="搜索编码/名称..."
									class="input input-bordered input-sm text-xs w-full"
									bind:value={filterMaterialCode}
								/>
							</div>

							<!-- Material type -->
							<div class="form-control">
								<label class="label py-0.5" for="filter-material-type">
									<span class="label-text text-[11px] font-bold text-base-content/60">物料类型</span>
								</label>
								<select id="filter-material-type" class="select select-bordered select-sm text-xs w-full font-semibold" bind:value={filterMaterialType}>
									<option value="">-- 全部类型 --</option>
									<option value="raw">原材料</option>
									<option value="wip">在制品 (WIP)</option>
									<option value="fg">成品</option>
									<option value="defect">不良品</option>
								</select>
							</div>

							<!-- Transaction type -->
							<div class="form-control">
								<label class="label py-0.5" for="filter-trans-type">
									<span class="label-text text-[11px] font-bold text-base-content/60">变动类型</span>
								</label>
								<select id="filter-trans-type" class="select select-bordered select-sm text-xs w-full font-semibold" bind:value={filterTransType}>
									<option value="">-- 全部变动 --</option>
									<option value="inbound">入库</option>
									<option value="outbound">出库</option>
									<option value="adjust">调整</option>
								</select>
							</div>
						</div>
					</div>
				</section>

				<!-- Results Table Card -->
				<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden">
					<div class="border-base-300 bg-base-200/30 flex flex-col md:flex-row md:items-center justify-between border-b px-5 py-4 font-sans gap-4">
						<div>
							<h2 class="text-base font-bold flex items-center gap-1.5">
								<Icon icon="mdi:format-list-bulleted" class="text-primary text-lg" />
								台账流水明细列表
							</h2>
							<p class="text-base-content/50 text-xs mt-0.5">
								根据当前筛选条件，共找到 <span class="font-bold text-primary">{filteredTransactions.length}</span> 条变更记录
							</p>
						</div>
						<div class="flex flex-wrap items-center gap-2 text-xs shrink-0 font-sans">
							<div class="bg-success/15 text-success rounded-lg px-3 py-1.5 font-semibold flex items-center gap-1.5 border border-success/15">
								<Icon icon="mdi:arrow-down-bold-circle-outline" class="text-base text-success" />
								<span>累计入库: <strong class="text-sm font-black">{totalInboundFiltered}</strong> 件</span>
							</div>
							<div class="bg-error/15 text-error rounded-lg px-3 py-1.5 font-semibold flex items-center gap-1.5 border border-error/15">
								<Icon icon="mdi:arrow-up-bold-circle-outline" class="text-base text-error" />
								<span>累计出库: <strong class="text-sm font-black">{totalOutboundFiltered}</strong> 件</span>
							</div>
							<div class="rounded-lg px-3 py-1.5 font-semibold flex items-center gap-1.5 border
								{netChangeFiltered >= 0 ? 'bg-primary/10 text-primary border-primary/15' : 'bg-warning/10 text-warning border-warning/15'}">
								<Icon icon={netChangeFiltered >= 0 ? "mdi:trending-up" : "mdi:trending-down"} class="text-base" />
								<span>库存净变动: <strong class="text-sm font-black">{netChangeFiltered >= 0 ? '+' : ''}{netChangeFiltered}</strong> 件</span>
							</div>
						</div>
					</div>
					<div class="overflow-x-auto">
						{#if filteredTransactions.length === 0}
							<div class="text-base-content/50 py-20 text-center text-sm font-sans">
								<Icon icon="mdi:database-off-outline" class="text-4xl mx-auto opacity-25 mb-2" />
								<p>没有找到符合当前筛选条件的台账记录</p>
							</div>
						{:else}
							<table class="table table-sm table-zebra w-full font-mono text-xs">
								<thead class="bg-base-200/60 text-base-content/80 font-sans">
									<tr>
										<th class="pl-5 py-3">交易单号</th>
										<th>日期时间</th>
										<th>关联项目</th>
										<th>物料编码 / 名称</th>
										<th>物料类别</th>
										<th class="text-center">变动类型</th>
										<th class="text-right">变动数量</th>
										<th>变动前后</th>
										<th>经办人</th>
										<th>参考单号</th>
										<th class="pr-5">备注</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-base-200">
									{#each filteredTransactions as tx}
										<tr class="hover:bg-base-200/25 transition">
											<td class="pl-5 py-3 font-bold text-primary/80">{tx.trans_code}</td>
											<td class="text-[11px] text-base-content/60">{tx.created_at}</td>
											<td class="font-sans font-semibold text-xs text-base-content/75">{tx.project_name || "—"}</td>
											<td class="font-sans">
												<div class="font-bold text-xs">{tx.material_name}</div>
												<div class="text-[10px] text-base-content/55 font-mono">{tx.material_code}</div>
											</td>
											<td class="font-sans">
												<span class="badge badge-outline badge-xs font-semibold py-1.5">
													{getMaterialTypeLabel(tx.material_type)}
												</span>
											</td>
											<td class="text-center font-sans">
												<span class="badge badge-xs font-semibold py-1.5 
													{tx.trans_type === 'inbound' ? 'badge-success text-success-content' : tx.trans_type === 'outbound' ? 'badge-error text-error-content' : 'badge-warning text-warning-content'}">
													{tx.trans_type === 'inbound' ? '入库' : tx.trans_type === 'outbound' ? '出库' : '调整'}
												</span>
											</td>
											<td class="text-right font-bold text-sm
												{tx.trans_type === 'inbound' ? 'text-success' : tx.trans_type === 'outbound' ? 'text-error' : 'text-warning'}">
												{tx.trans_type === 'outbound' ? '-' : '+'}{tx.qty}
											</td>
											<td class="text-[11px] text-base-content/50">
												{tx.qty_before} → {tx.qty_after}
											</td>
											<td class="font-sans text-xs text-base-content/65">{tx.operator || "—"}</td>
											<td class="text-[11px] text-base-content/55">{tx.ref_code || "—"}</td>
											<td class="font-sans text-xs text-base-content/60 pr-5 truncate max-w-[150px]" title={tx.remark}>
												{tx.remark || "—"}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{/if}
					</div>
				</section>
			</div>
		{/if}
	</main>
</div>

<!-- ===== Modals ===== -->

<!-- Inventory Adjust Modal -->
{#if isAdjustModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-md">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:warehouse" class="text-primary" />库存数量调整
			</h3>
			<div class="space-y-3 py-4">
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="adj-code"><span class="label-text text-xs font-bold">物料编码 <span class="text-error">*</span></span></label>
						<input id="adj-code" type="text" class="input input-bordered input-sm font-mono" bind:value={adjustForm.material_code} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="adj-type"><span class="label-text text-xs font-bold">物料类型</span></label>
						<select id="adj-type" class="select select-bordered select-sm" bind:value={adjustForm.material_type}>
							<option value="raw">原材料</option>
							<option value="wip">在制品</option>
							<option value="fg">成品</option>
						</select>
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="adj-name"><span class="label-text text-xs font-bold">物料名称 <span class="text-error">*</span></span></label>
					<input id="adj-name" type="text" class="input input-bordered input-sm" bind:value={adjustForm.material_name} />
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="adj-qty"><span class="label-text text-xs font-bold">变动数量 <span class="text-error">*</span></span></label>
						<input id="adj-qty" type="number" class="input input-bordered input-sm font-bold
							{adjustForm.qty_delta > 0 ? 'text-success' : adjustForm.qty_delta < 0 ? 'text-error' : ''}"
							placeholder="正=入库 负=出库" bind:value={adjustForm.qty_delta} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="adj-loc"><span class="label-text text-xs">库位</span></label>
						<input id="adj-loc" type="text" class="input input-bordered input-sm" bind:value={adjustForm.warehouse_location} />
					</div>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="adj-op"><span class="label-text text-xs">操作人</span></label>
						<input id="adj-op" type="text" class="input input-bordered input-sm" bind:value={adjustForm.operator} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="adj-ref"><span class="label-text text-xs">关联单号</span></label>
						<input id="adj-ref" type="text" class="input input-bordered input-sm font-mono" bind:value={adjustForm.ref_code} />
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="adj-remark"><span class="label-text text-xs">备注</span></label>
					<textarea id="adj-remark" class="textarea textarea-bordered textarea-xs min-h-[48px]" bind:value={adjustForm.remark}></textarea>
				</div>
			</div>
			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isAdjustModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitAdjust}>确认调整</button>
			</div>
		</div>
	</div>
{/if}

<!-- FG Modal -->
{#if isFGModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-md">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon={fgForm.trans_type === 'inbound' ? 'mdi:arrow-down-circle' : 'mdi:arrow-up-circle'} class="text-primary" />
				{fgForm.trans_type === "inbound" ? "成品入库" : "发货出库"}
			</h3>
			<div class="space-y-3 py-4">
				<div class="form-control">
					<label class="label py-1" for="fg-proj"><span class="label-text text-xs font-bold">关联项目</span></label>
					<select id="fg-proj" class="select select-bordered select-sm" bind:value={fgForm.project_id} on:change={onFGProjectChange}>
						{#each projects as p}
							<option value={p.id}>{p.project_name} ({p.customer_name})</option>
						{/each}
					</select>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="fg-code"><span class="label-text text-xs font-bold">成品物料编码 <span class="text-error">*</span></span></label>
						<input id="fg-code" type="text" class="input input-bordered input-sm font-mono" bind:value={fgForm.material_code} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="fg-qty"><span class="label-text text-xs font-bold">数量 <span class="text-error">*</span></span></label>
						<input id="fg-qty" type="number" min="1" class="input input-bordered input-sm font-bold
							{fgForm.trans_type === 'inbound' ? 'text-success' : 'text-error'}"
							bind:value={fgForm.qty} />
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="fg-name"><span class="label-text text-xs font-bold">成品名称 <span class="text-error">*</span></span></label>
					<input id="fg-name" type="text" class="input input-bordered input-sm" bind:value={fgForm.material_name} />
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="fg-op"><span class="label-text text-xs">操作人</span></label>
						<input id="fg-op" type="text" class="input input-bordered input-sm" bind:value={fgForm.operator} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="fg-type-sel"><span class="label-text text-xs font-bold">操作类型</span></label>
						<select id="fg-type-sel" class="select select-bordered select-sm" bind:value={fgForm.trans_type}>
							<option value="inbound">成品入库</option>
							<option value="outbound">发货出库</option>
						</select>
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="fg-remark"><span class="label-text text-xs">备注</span></label>
					<textarea id="fg-remark" class="textarea textarea-bordered textarea-xs min-h-[48px]" bind:value={fgForm.remark}></textarea>
				</div>
			</div>
			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isFGModalOpen = false)}>取消</button>
				<button class="btn btn-sm {fgForm.trans_type === 'inbound' ? 'btn-success' : 'btn-error'}" on:click={submitFG}>
					确认{fgForm.trans_type === "inbound" ? "入库" : "出库"}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Defect Modal -->
{#if isDefectModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-md">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:alert-decagram" class="text-error" />登记不良品
			</h3>
			<div class="space-y-3 py-4">
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="def-code"><span class="label-text text-xs font-bold">物料编码 <span class="text-error">*</span></span></label>
						<input id="def-code" type="text" class="input input-bordered input-sm font-mono" bind:value={defectForm.material_code} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="def-type"><span class="label-text text-xs font-bold">发现环节</span></label>
						<select id="def-type" class="select select-bordered select-sm" bind:value={defectForm.material_type}>
							<option value="raw">原材料来料</option>
							<option value="wip">在制品生产</option>
							<option value="fg">成品检验</option>
						</select>
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="def-name"><span class="label-text text-xs font-bold">物料名称</span></label>
					<input id="def-name" type="text" class="input input-bordered input-sm" bind:value={defectForm.material_name} />
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="def-qty"><span class="label-text text-xs font-bold">不良数量 <span class="text-error">*</span></span></label>
						<input id="def-qty" type="number" min="1" class="input input-bordered input-sm font-bold text-error" bind:value={defectForm.defect_qty} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="def-ref"><span class="label-text text-xs">关联单号</span></label>
						<input id="def-ref" type="text" class="input input-bordered input-sm font-mono" bind:value={defectForm.ref_code} />
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="def-reason"><span class="label-text text-xs font-bold">不良原因描述</span></label>
					<textarea id="def-reason" class="textarea textarea-bordered textarea-sm min-h-[60px]" placeholder="描述不良现象和原因..." bind:value={defectForm.defect_reason}></textarea>
				</div>
				<div class="form-control">
					<label class="label py-1" for="def-op"><span class="label-text text-xs">登记人</span></label>
					<input id="def-op" type="text" class="input input-bordered input-sm" bind:value={defectForm.operator} />
				</div>
			</div>
			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isDefectModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-error" on:click={submitDefect}>确认登记</button>
			</div>
		</div>
	</div>
{/if}

<!-- Update Defect Disposition Modal -->
{#if isUpdateDefectModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-sm">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:clipboard-edit-outline" class="text-warning" />更新不良品处置
			</h3>
			<div class="space-y-3 py-4">
				<div class="form-control">
					<label class="label py-1" for="upd-disp"><span class="label-text text-xs font-bold">处置结果</span></label>
					<select id="upd-disp" class="select select-bordered select-sm" bind:value={updateDefectForm.disposition}>
						<option value="待处理">待处理</option>
						<option value="返工">返工</option>
						<option value="报废">报废</option>
						<option value="让步接收">让步接收</option>
					</select>
				</div>
				<div class="form-control">
					<label class="label py-1" for="upd-remark"><span class="label-text text-xs">处置备注</span></label>
					<textarea id="upd-remark" class="textarea textarea-bordered textarea-xs min-h-[56px]" bind:value={updateDefectForm.remark}></textarea>
				</div>
			</div>
			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isUpdateDefectModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-warning" on:click={submitUpdateDefect}>更新处置</button>
			</div>
		</div>
	</div>
{/if}
