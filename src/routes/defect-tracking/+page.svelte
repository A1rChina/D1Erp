<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";
	import { page } from "$app/stores";

	type DefectRecord = {
		id: number;
		defect_code: string;
		material_code: string;
		material_name: string;
		material_type: string; // raw | wip | fg
		defect_qty: number;
		defect_reason: string | null;
		disposition: string; // 待处理 | 已返工 | 已报废 | 让步接收 | 退回供应商
		ref_code: string | null;
		operator: string;
		remark: string | null;
		created_at: string;
		updated_at: string;
	};

	type ApiResponse<T = unknown> = {
		success?: boolean;
		data?: T;
		error?: string;
	};

	// State variables
	let defects: DefectRecord[] = [];
	let loading = true;

	// Common items for dropdown selection
	const commonMaterials = [
		{ code: "PRD-CAB-001", name: "高配控制柜", type: "fg" },
		{ code: "PRD-BOX-002", name: "标准配电箱", type: "fg" },
		{ code: "RM-AL-001", name: "铝合金型材", type: "raw" },
		{ code: "RM-CAB-001", name: "金属柜体板", type: "raw" },
		{ code: "RM-COP-001", name: "排导铜带", type: "raw" },
	];

	// Common defect reasons
	const commonReasons = [
		"表面划伤 / 磕碰",
		"尺寸偏大 / 超差",
		"钣金变形 / 凹陷",
		"焊点开裂 / 虚焊",
		"组装配合松动",
		"电气绝缘低 / 击穿",
		"原材料锈蚀 / 氧化",
		"标签贴错 / 漏贴",
		"其他装配缺陷",
	];

	// Search & filters
	let searchQuery = "";
	let filterType = "all"; // all | raw | wip | fg
	let filterStatus = "all"; // all | 待处理 | 已返工 | 已报废 | 让步接收 | 退回供应商

	// Modals
	let showRegisterModal = false;
	let showDisposeModal = false;
	let selectedDefect: DefectRecord | null = null;

	// Toast state
	let toastMsg = "";
	let toastIsError = false;
	let toastTimeout: any;

	// Manual registration form values
	let regMaterialCode = "";
	let regMaterialName = "";
	let regMaterialType = "fg";
	let regQty = 1;
	let regReason = commonReasons[0];
	let regOperator = "";
	let regRemark = "";

	// Disposition form values
	let disposeDecision = "已返工"; // 已返工 | 已报废 | 让步接收 | 退回供应商
	let disposeRemark = "";

	function showToast(msg: string, isError = false) {
		toastMsg = msg;
		toastIsError = isError;
		if (toastTimeout) clearTimeout(toastTimeout);
		toastTimeout = setTimeout(() => {
			toastMsg = "";
		}, 4000);
	}

	onMount(async () => {
		// Read query param search
		const searchParam = $page.url.searchParams.get("search");
		if (searchParam) {
			searchQuery = searchParam;
		}

		// Restore operator name from localStorage
		regOperator = localStorage.getItem("d1-manager.defect-tracking.operator") || "";

		await loadDefects();
	});

	async function loadDefects() {
		loading = true;
		try {
			const res = await fetch("/api/inventory?type=defect");
			if (res.ok) {
				const json = (await res.json()) as ApiResponse<DefectRecord[]>;
				defects = json.data || [];
			} else {
				showToast("获取质量不良记录失败", true);
			}
		} catch (err: any) {
			showToast("加载数据出错: " + err.message, true);
		} finally {
			loading = false;
		}
	}

	function handleMaterialSelect(e: Event) {
		const code = (e.target as HTMLSelectElement).value;
		if (!code) return;
		const matched = commonMaterials.find((m) => m.code === code);
		if (matched) {
			regMaterialCode = matched.code;
			regMaterialName = matched.name;
			regMaterialType = matched.type;
		}
	}

	async function submitRegisterDefect() {
		if (!regMaterialCode.trim() || !regMaterialName.trim() || regQty <= 0) {
			showToast("物料编码、名称和数量填写不正确", true);
			return;
		}
		if (!regOperator.trim()) {
			showToast("请填写登记操作员姓名", true);
			return;
		}

		try {
			localStorage.setItem("d1-manager.defect-tracking.operator", regOperator.trim());
			const res = await fetch("/api/inventory", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "record_defect",
					material_code: regMaterialCode.trim(),
					material_name: regMaterialName.trim(),
					material_type: regMaterialType,
					defect_qty: regQty,
					defect_reason: regReason,
					operator: regOperator.trim(),
					remark: regRemark.trim(),
				}),
			});

			if (res.ok) {
				const json = (await res.json()) as ApiResponse<{ defect_code: string }>;
				if (json.success) {
					showToast(`成功登记不良品！编号: ${json.data?.defect_code || ""}`);
					showRegisterModal = false;
					// Reset
					regMaterialCode = "";
					regMaterialName = "";
					regQty = 1;
					regRemark = "";
					await loadDefects();
				} else {
					showToast(json.error || "不良登记失败", true);
				}
			} else {
				showToast("请求服务端失败", true);
			}
		} catch (err: any) {
			showToast("登记提交出错: " + err.message, true);
		}
	}

	function openDisposeModal(defect: DefectRecord) {
		selectedDefect = defect;
		disposeRemark = "";
		// Set default decision based on material type
		if (defect.material_type === "raw") {
			disposeDecision = "退回供应商";
		} else {
			disposeDecision = "已返工";
		}
		showDisposeModal = true;
	}

	async function submitDisposition() {
		if (!selectedDefect) return;

		try {
			const res = await fetch("/api/inventory", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "update_defect",
					id: selectedDefect.id,
					disposition: disposeDecision,
					remark: disposeRemark.trim() || null,
				}),
			});

			if (res.ok) {
				const json = (await res.json()) as ApiResponse;
				if (json.success) {
					showToast(`缺陷 [${selectedDefect.defect_code}] 处置成功，决策为：${disposeDecision}`);
					showDisposeModal = false;
					selectedDefect = null;
					await loadDefects();
				} else {
					showToast(json.error || "处置提交失败", true);
				}
			} else {
				showToast("请求服务端失败", true);
			}
		} catch (err: any) {
			showToast("处置提交出错: " + err.message, true);
		}
	}

	// Reactive filters
	$: filteredDefects = defects.filter((d) => {
		if (filterType !== "all" && d.material_type !== filterType) return false;
		if (filterStatus !== "all" && d.disposition !== filterStatus) return false;
		if (searchQuery.trim()) {
			const q = searchQuery.trim().toLowerCase();
			return (
				d.defect_code.toLowerCase().includes(q) ||
				d.material_code.toLowerCase().includes(q) ||
				d.material_name.toLowerCase().includes(q) ||
				(d.ref_code || "").toLowerCase().includes(q) ||
				(d.operator || "").toLowerCase().includes(q)
			);
		}
		return true;
	});

	// Metrics
	$: totalDefectsCount = defects.length;
	$: totalDefectQty = defects.reduce((sum, d) => sum + d.defect_qty, 0);
	$: pendingQty = defects.filter((d) => d.disposition === "待处理").reduce((sum, d) => sum + d.defect_qty, 0);
	$: disposedQty = defects.filter((d) => d.disposition !== "待处理").reduce((sum, d) => sum + d.defect_qty, 0);
	
	// Disposition Rate
	$: dispositionRate = totalDefectsCount > 0 
		? parseFloat(((defects.filter((d) => d.disposition !== "待处理").length / totalDefectsCount) * 100).toFixed(1)) 
		: 100.0;

	// Visual stats: Reason breakdown
	$: reasonStats = (() => {
		const map: Record<string, number> = {};
		defects.forEach((d) => {
			const reason = d.defect_reason || "未填写原因";
			map[reason] = (map[reason] || 0) + d.defect_qty;
		});
		const list = Object.entries(map).map(([reason, qty]) => ({ reason, qty }));
		const sum = list.reduce((s, item) => s + item.qty, 0);
		return list
			.map((item) => ({
				reason: item.reason,
				qty: item.qty,
				percent: sum > 0 ? parseFloat(((item.qty / sum) * 100).toFixed(0)) : 0,
			}))
			.sort((a, b) => b.qty - a.qty)
			.slice(0, 4);
	})();

	// Visual stats: Material TOP 5
	$: materialStats = (() => {
		const map: Record<string, { name: string; qty: number }> = {};
		defects.forEach((d) => {
			const code = d.material_code;
			if (!map[code]) map[code] = { name: d.material_name, qty: 0 };
			map[code].qty += d.defect_qty;
		});
		const list = Object.entries(map).map(([code, val]) => ({
			code,
			name: val.name,
			qty: val.qty,
		}));
		const maxQty = list.length > 0 ? Math.max(...list.map((l) => l.qty)) : 1;
		return list
			.map((item) => ({
				...item,
				barPercent: Math.max(5, Math.round((item.qty / maxQty) * 100)),
			}))
			.sort((a, b) => b.qty - a.qty)
			.slice(0, 5);
	})();
</script>

<svelte:head>
	<title>不良跟踪与质量控制 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50 pb-12">
	<!-- Top breadcrumbs and headers -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:clipboard-alert-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">不良跟踪与处置中心</h1>
						<p class="text-base-content/65 mt-1 text-sm">
							承接生产报工产生的不良品，支持手动登记缺陷，实现返工、报废、让步接收的全生命周期质量管控。
						</p>
					</div>
				</div>
			</div>

			<!-- Actions -->
			<div class="flex items-center gap-2">
				<button class="btn btn-outline btn-sm" on:click={loadDefects} title="同步数据库">
					<Icon icon="mdi:refresh" class="text-lg" />
					同步更新
				</button>
				<button class="btn btn-primary btn-sm font-bold shadow-md" on:click={() => showRegisterModal = true}>
					<Icon icon="mdi:plus-circle" class="text-base" />
					登记质量不良
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-7xl space-y-6 px-6 py-6">
		<!-- 1. Statistics Cards -->
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<!-- Total Defect Qty -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-error opacity-75">
						<Icon icon="mdi:alert-octagon" class="text-3xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">累计缺陷数量</div>
					<div class="stat-value mt-1 text-2xl font-black text-error">{totalDefectQty} <span class="text-xs font-normal opacity-50">件</span></div>
					<div class="stat-desc mt-1">共 {totalDefectsCount} 笔异常登记</div>
				</div>
			</div>
			<!-- Pending Disposition -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning opacity-75">
						<Icon icon="mdi:clock-alert-outline" class="text-3xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">待处置件数</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{pendingQty} <span class="text-xs font-normal opacity-50">件</span></div>
					<div class="stat-desc mt-1 font-semibold text-warning-content">需要质量经理及时审批</div>
				</div>
			</div>
			<!-- Disposed Qty -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success opacity-75">
						<Icon icon="mdi:shield-check-outline" class="text-3xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">已处置闭环数量</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{disposedQty} <span class="text-xs font-normal opacity-50">件</span></div>
					<div class="stat-desc mt-1">已成功分流隔离并更新库存</div>
				</div>
			</div>
			<!-- Disposition Rate -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary opacity-75">
						<Icon icon="mdi:progress-check" class="text-3xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">异常处置完成率</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{dispositionRate}%</div>
					<div class="stat-desc mt-1">
						<progress class="progress progress-primary w-full" value={dispositionRate} max="100"></progress>
					</div>
				</div>
			</div>
		</section>

		<!-- 2. Workspace Split Grid -->
		<div class="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
			<!-- Left workspace: Filter + main list -->
			<div class="space-y-6">
				<!-- Filters and Tabs panel -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<!-- Filters tab -->
						<div class="flex items-center gap-1.5 flex-wrap">
							<span class="text-xs font-bold opacity-50 mr-1.5">物料类型:</span>
							<button 
								class="btn btn-xs font-bold {filterType === 'all' ? 'btn-primary' : 'btn-outline'}" 
								on:click={() => filterType = "all"}
							>全部</button>
							<button 
								class="btn btn-xs font-bold {filterType === 'raw' ? 'btn-primary' : 'btn-outline'}" 
								on:click={() => filterType = "raw"}
							>原材料</button>
							<button 
								class="btn btn-xs font-bold {filterType === 'wip' ? 'btn-primary' : 'btn-outline'}" 
								on:click={() => filterType = "wip"}
							>在制品</button>
							<button 
								class="btn btn-xs font-bold {filterType === 'fg' ? 'btn-primary' : 'btn-outline'}" 
								on:click={() => filterType = "fg"}
							>成品</button>
						</div>

						<!-- Status selector -->
						<div class="flex items-center gap-2">
							<span class="text-xs font-bold opacity-50">处置状态:</span>
							<select 
								class="select select-xs select-bordered w-32 font-bold"
								bind:value={filterStatus}
							>
								<option value="all">全部状态</option>
								<option value="待处理">待处理</option>
								<option value="已返工">已返工</option>
								<option value="已报废">已报废</option>
								<option value="让步接收">让步接收</option>
								<option value="退回供应商">退回供应商</option>
							</select>
						</div>
					</div>
				</section>

				<!-- Search Area -->
				<section class="relative">
					<Icon icon="mdi:magnify" class="absolute left-4 top-3.5 text-base-content/40 text-lg" />
					<input 
						type="text" 
						placeholder="输入不良品单号、物料编码、物料名称、关联单号或登记人模糊搜索..." 
						class="input input-bordered w-full pl-11 shadow-sm text-sm focus:outline-primary/50"
						bind:value={searchQuery}
					/>
				</section>

				<!-- Main defects table -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-0">
						<div class="overflow-x-auto w-full">
							<table class="table table-sm w-full border-collapse">
								<thead>
									<tr class="bg-base-200/50 text-xs">
										<th>不良品单号</th>
										<th>物料详情</th>
										<th>物料类别</th>
										<th class="text-right">不良数量</th>
										<th>不良原因</th>
										<th>处置状态</th>
										<th>登记人</th>
										<th>登记时间</th>
										<th class="text-center">操作</th>
									</tr>
								</thead>
								<tbody>
									{#each filteredDefects as defect}
										<tr class="hover:bg-base-200/10">
											<td class="font-mono font-bold text-xs text-primary">{defect.defect_code}</td>
											<td>
												<div class="font-bold text-xs">{defect.material_name}</div>
												<div class="text-[10px] text-base-content/50 font-mono mt-0.5">{defect.material_code}</div>
											</td>
											<td>
												<span class="badge badge-sm badge-ghost text-[10px] font-bold">
													{defect.material_type === "raw" ? "原材料" : defect.material_type === "wip" ? "在制品" : "成品"}
												</span>
											</td>
											<td class="text-right font-black text-xs text-error">{defect.defect_qty} 件</td>
											<td class="text-xs max-w-[120px] truncate" title={defect.defect_reason}>{defect.defect_reason || "-"}</td>
											<td>
												<span class="badge badge-sm font-bold text-[10px] border {
													defect.disposition === '待处理' ? 'bg-warning/20 border-warning text-warning-content' :
													defect.disposition === '已返工' ? 'bg-info/20 border-info text-info-content' :
													defect.disposition === '已报废' ? 'bg-error/20 border-error text-error-content' :
													'bg-success/20 border-success text-success-content'
												}">{defect.disposition}</span>
											</td>
											<td class="text-xs">{defect.operator}</td>
											<td class="text-xs opacity-75">{defect.created_at.slice(2, 16)}</td>
											<td class="text-center">
												{#if defect.disposition === "待处理"}
													<button 
														class="btn btn-xs btn-primary font-bold shadow"
														on:click={() => openDisposeModal(defect)}
													>
														<Icon icon="mdi:progress-wrench" class="mr-0.5" />
														处置流转
													</button>
												{:else}
													<span class="text-xs text-success font-semibold flex items-center justify-center gap-0.5" title={defect.remark}>
														<Icon icon="mdi:check-circle" /> 已闭环
													</span>
												{/if}
											</td>
										</tr>
									{/each}
									{#if filteredDefects.length === 0}
										<tr>
											<td colspan="9" class="text-center py-16 text-xs text-base-content/40">
												{#if loading}
													<span class="loading loading-spinner loading-md text-primary block mx-auto mb-2"></span>
													加载数据中...
												{:else}
													暂无匹配的质量缺陷登记记录。
												{/if}
											</td>
										</tr>
									{/if}
								</tbody>
							</table>
						</div>
					</div>
				</section>
			</div>

			<!-- Right Sidebar: Quality statistics & charts -->
			<aside class="space-y-6">
				<!-- Reason breakdown panel -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-5">
						<h4 class="font-black text-sm flex items-center gap-1.5 border-b pb-2 mb-3 text-base-content/85">
							<Icon icon="mdi:chart-pie" class="text-primary text-lg" />
							缺陷原因高发分布
						</h4>
						<div class="space-y-4">
							{#each reasonStats as item}
								<div class="space-y-1">
									<div class="flex justify-between text-xs font-semibold">
										<span class="text-base-content/80 truncate max-w-[180px]">{item.reason}</span>
										<span class="text-error">{item.qty} 件 ({item.percent}%)</span>
									</div>
									<div class="w-full bg-base-200 rounded-full h-1.5">
										<div class="bg-error h-1.5 rounded-full" style="width: {item.percent}%"></div>
									</div>
								</div>
							{/each}
							{#if reasonStats.length === 0}
								<p class="text-xs text-base-content/40 text-center py-4">无相关统计数据</p>
							{/if}
						</div>
					</div>
				</section>

				<!-- TOP 5 Defect Materials -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-5">
						<h4 class="font-black text-sm flex items-center gap-1.5 border-b pb-2 mb-3 text-base-content/85">
							<Icon icon="mdi:playlist-remove" class="text-primary text-lg" />
							异常缺陷物料排行
						</h4>
						<div class="space-y-3.5">
							{#each materialStats as item, index}
								<div class="space-y-1">
									<div class="flex justify-between items-center text-xs">
										<div class="flex items-center gap-1.5 max-w-[200px] truncate">
											<span class="badge badge-xs badge-neutral w-4 h-4 font-bold rounded-full scale-90">{index + 1}</span>
											<span class="font-bold text-base-content/80 truncate">{item.name}</span>
										</div>
										<span class="font-mono text-error font-extrabold">{item.qty} 件</span>
									</div>
									<div class="w-full bg-base-200 rounded-full h-1.5">
										<div class="bg-primary h-1.5 rounded-full" style="width: {item.barPercent}%"></div>
									</div>
									<span class="text-[9px] font-mono text-base-content/40 block ml-5">{item.code}</span>
								</div>
							{/each}
							{#if materialStats.length === 0}
								<p class="text-xs text-base-content/40 text-center py-4">无相关统计数据</p>
							{/if}
						</div>
					</div>
				</section>

				<!-- Quality Policy Guidelines -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-5 text-xs leading-relaxed space-y-2">
						<h4 class="font-black text-sm flex items-center gap-1.5 border-b pb-2 text-base-content/85">
							<Icon icon="mdi:shield-alert" class="text-primary text-lg" />
							缺陷流转及库存指引
						</h4>
						<p class="text-base-content/70">1. **待处理**状态的不良品锁存至**不良品区**，处于冻结状态。</p>
						<p class="text-base-content/70">2. **返工**：不良品扣减，增加**车间在制品**，由车间在流转单重做。</p>
						<p class="text-base-content/70">3. **报废**：不良品扣减并作损耗核销出库。</p>
						<p class="text-base-content/70">4. **让步接收**：直接判定合格，划入成品库并记录成品流水。</p>
					</div>
				</section>
			</aside>
		</div>
	</main>

	<!-- Toast -->
	{#if toastMsg}
		<div class="toast toast-top toast-center z-50">
			<div class="alert shadow-lg text-xs font-bold border rounded-lg {toastIsError ? 'alert-error' : 'alert-success'}">
				<Icon icon={toastIsError ? 'mdi:alert-octagon-outline' : 'mdi:checkbox-marked-circle-outline'} class="text-lg" />
				<span>{toastMsg}</span>
			</div>
		</div>
	{/if}

	<!-- 3. Manual Register Modal -->
	{#if showRegisterModal}
		<div class="modal modal-open z-40 bg-black/40">
			<div class="modal-box max-w-md border border-base-300">
				<h3 class="font-black text-lg flex items-center gap-2 border-b pb-3 text-base-content">
					<Icon icon="mdi:plus-circle" class="text-primary text-xl" />
					登记质量不良品
				</h3>
				<form on:submit|preventDefault={submitRegisterDefect} class="py-4 space-y-4 text-xs">
					<!-- Preset templates -->
					<div class="form-control">
						<!-- svelte-ignore a11y-label-has-associated-control -->
						<label class="label"><span class="label-text font-bold">快速匹配常用物料</span></label>
						<select class="select select-bordered w-full select-sm text-xs font-bold" on:change={handleMaterialSelect}>
							<option value="">-- 请选择物料，自动填充编码名称 --</option>
							{#each commonMaterials as m}
								<option value={m.code}>{m.name} ({m.code})</option>
							{/each}
						</select>
					</div>

					<div class="grid grid-cols-2 gap-3">
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold">物料编码 *</span></label>
							<input type="text" required class="input input-bordered w-full input-sm font-mono" bind:value={regMaterialCode} placeholder="输入如 PRD-CAB-001..." />
						</div>
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold">物料类别 *</span></label>
							<select class="select select-bordered w-full select-sm" bind:value={regMaterialType}>
								<option value="raw">原材料</option>
								<option value="wip">在制品</option>
								<option value="fg">成品</option>
							</select>
						</div>
					</div>

					<div class="form-control">
						<!-- svelte-ignore a11y-label-has-associated-control -->
						<label class="label"><span class="label-text font-bold">物料名称 *</span></label>
						<input type="text" required class="input input-bordered w-full input-sm" bind:value={regMaterialName} placeholder="输入物料/成品名称..." />
					</div>

					<div class="grid grid-cols-2 gap-3">
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold">不良数量 *</span></label>
							<input type="number" required min="1" class="input input-bordered w-full input-sm font-bold text-error" bind:value={regQty} />
						</div>
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold">不良缺陷类型 *</span></label>
							<select class="select select-bordered w-full select-sm" bind:value={regReason}>
								{#each commonReasons as r}
									<option value={r}>{r}</option>
								{/each}
							</select>
						</div>
					</div>

					<div class="form-control">
						<!-- svelte-ignore a11y-label-has-associated-control -->
						<label class="label"><span class="label-text font-bold">登记人 / 质检员 *</span></label>
						<input type="text" required class="input input-bordered w-full input-sm font-bold" bind:value={regOperator} placeholder="输入质检操作员姓名..." />
					</div>

					<div class="form-control">
						<!-- svelte-ignore a11y-label-has-associated-control -->
						<label class="label"><span class="label-text font-bold">备注说明</span></label>
						<textarea class="textarea textarea-bordered w-full text-xs h-16" bind:value={regRemark} placeholder="录入相关的采购批次号、合同号等详细信息..."></textarea>
					</div>

					<div class="modal-action border-t pt-3 flex gap-2">
						<button class="btn btn-outline btn-sm" type="button" on:click={() => showRegisterModal = false}>
							取消
						</button>
						<button class="btn btn-primary btn-sm px-6 font-bold" type="submit">
							确认登记入库
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}

	<!-- 4. Defect Dispose modal -->
	{#if showDisposeModal && selectedDefect}
		<div class="modal modal-open z-40 bg-black/40">
			<div class="modal-box max-w-md border border-base-300">
				<h3 class="font-black text-lg flex items-center gap-2 border-b pb-3 text-base-content">
					<Icon icon="mdi:progress-wrench" class="text-primary text-xl" />
					质量缺陷处置决策 - {selectedDefect.defect_code}
				</h3>
				<form on:submit|preventDefault={submitDisposition} class="py-4 space-y-4 text-xs">
					<!-- Display defect details -->
					<div class="bg-base-200/50 p-3 rounded border border-base-200 space-y-2">
						<div class="flex justify-between">
							<span class="opacity-50">缺陷物料:</span>
							<span class="font-bold">{selectedDefect.material_name} ({selectedDefect.material_code})</span>
						</div>
						<div class="flex justify-between">
							<span class="opacity-50">待处置数量:</span>
							<span class="font-bold text-error">{selectedDefect.defect_qty} 件</span>
						</div>
						<div class="flex justify-between">
							<span class="opacity-50">上报登记人:</span>
							<span>{selectedDefect.operator}</span>
						</div>
						<div class="flex justify-between">
							<span class="opacity-50">不良原因:</span>
							<span class="text-warning-content font-semibold bg-warning/10 px-1 rounded">{selectedDefect.defect_reason || "无"}</span>
						</div>
					</div>

					<!-- Decision choice -->
					<div class="form-control">
						<!-- svelte-ignore a11y-label-has-associated-control -->
						<label class="label"><span class="label-text font-bold">处置决策类型 *</span></label>
						<select class="select select-bordered w-full select-sm font-bold" bind:value={disposeDecision}>
							{#if selectedDefect.material_type !== "raw"}
								<option value="已返工">返工处理 (Deduct Defect, Inbound to WIP)</option>
							{/if}
							<option value="已报废">报废核销 (Deduct Defect, Scrap Outbound)</option>
							{#if selectedDefect.material_type === "fg"}
								<option value="让步接收">让步接收 (Deduct Defect, Inbound to Finished Goods)</option>
							{/if}
							{#if selectedDefect.material_type === "raw"}
								<option value="退回供应商">退回供应商 (Deduct Defect, Return to Supplier)</option>
							{/if}
						</select>
					</div>

					<!-- Decision remark -->
					<div class="form-control">
						<!-- svelte-ignore a11y-label-has-associated-control -->
						<label class="label"><span class="label-text font-bold">处置说明备注 *</span></label>
						<textarea required class="textarea textarea-bordered w-full text-xs h-20" bind:value={disposeRemark} placeholder="请输入具体的质量判定结果或处置依据（返工车间、报废批准人等）..."></textarea>
					</div>

					<div class="alert bg-primary/5 text-primary text-[10px] border border-primary/20 p-2.5 rounded flex items-start gap-2">
						<Icon icon="mdi:information-outline" class="text-base shrink-0 mt-0.5" />
						<div>
							<span>点击提交后，系统将自动核销不良品区库存，并根据选择的处置类型更新在制品、成品或执行报废，写入相应的库存交易流水记录。</span>
						</div>
					</div>

					<div class="modal-action border-t pt-3 flex gap-2">
						<button class="btn btn-outline btn-sm" type="button" on:click={() => { showDisposeModal = false; selectedDefect = null; }}>
							取消
						</button>
						<button class="btn btn-primary btn-sm px-6 font-bold" type="submit">
							提交处置结果
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</div>
