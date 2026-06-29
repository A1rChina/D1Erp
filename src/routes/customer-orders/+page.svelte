<script lang="ts">
	import { page } from "$app/stores";
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";
	import DeliveryPlanForm from "../../components/DeliveryPlanForm.svelte";

	type ExecutionOrder = {
		execution_code: string;
		forecast_code: string;
		push_qty: number;
		pushed_at: string;
		pushed_by: string;
		project_name: string;
		customer_name: string;
		material_name: string;
		material_code: string;
		status: number; // 1: 已生成, 2: 催料中, 3: 已入库
	};

	type ProfileRequirement = {
		id: number;
		execution_code: string;
		material_code: string;
		material_name: string;
		required_qty: number;
		estimated_arrival: string;
		status: string; // 待催办, 在途, 部分到货, 已到货
		inbound_qty: number;
		created_at: string;
		is_shared?: number;
	};

	type InboundRecord = {
		id: number;
		inbound_code: string;
		execution_code: string;
		material_code: string;
		material_name: string;
		inbound_qty: number;
		operator: string;
		created_at: string;
	};

	let orders: ExecutionOrder[] = [];
	let filteredOrders: ExecutionOrder[] = [];
	let selectedOrder: ExecutionOrder | null = null;
	let materials: ProfileRequirement[] = [];
	let inbounds: InboundRecord[] = [];
	
	let search = "";
	let message = "";
	let isLoading = true;
	let isDetailsLoading = false;
	let activeTab = "expedite"; // expedite | history

	// JIT Coverage Analysis state
	let isAnalyzingCoverage = false;
	let coverageData = {
		coveredUntilDate: "无交付计划",
		firstShortageDate: "",
		firstShortageItem: "",
		total_deliveries: 0,
		delivered_count: 0,
		fg_satisfied_count: 0,
		prod_satisfied_count: 0,
		shortage_count: 0,
		fg_satisfaction_rate: 0,
		overall_satisfaction_rate: 0,
		steps: [] as any[]
	};

	$: selectedOrderStep = selectedOrder
		? (coverageData.steps?.find(s => s.forecast_code === selectedOrder!.forecast_code && s.status === '材料不足缺料') ||
		   coverageData.steps?.find(s => s.forecast_code === selectedOrder!.forecast_code))
		: null;

	// Delivery Requirements Entry Modal state
	let isDeliveryModalOpen = false;
	let demands: any[] = []; // forecast demands list
	let deliveryReqs: any[] = []; // all delivery requirements
	let selectedForecastCodeForPlan = "";

	// Computed list of delivery requirements for the selected forecast in the modal
	$: filteredDeliveryReqsForSelected = selectedForecastCodeForPlan
		? deliveryReqs.filter(dr => dr.forecast_code === selectedForecastCodeForPlan && dr.status !== '已交付')
		: [];

	async function fetchDemands() {
		try {
			const res = await fetch("/api/forecast-demand");
			if (res.ok) {
				demands = (await res.json()) as any;
			}
		} catch (err) {
			console.error("获取Forecast需求失败", err);
		}
	}

	async function fetchDeliveryRequirements() {
		try {
			const res = await fetch("/api/delivery-requirements");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					deliveryReqs = json.data;
				}
			}
		} catch (err) {
			console.error("获取交付计划失败", err);
		}
	}

	async function openDeliveryModal(defaultForecastCode?: string) {
		isDeliveryModalOpen = true;
		
		await fetchDemands();
		await fetchDeliveryRequirements();

		if (defaultForecastCode) {
			selectedForecastCodeForPlan = defaultForecastCode;
		} else if (selectedOrder) {
			selectedForecastCodeForPlan = selectedOrder.forecast_code;
		} else if (demands.length > 0) {
			selectedForecastCodeForPlan = demands[0].code;
		} else {
			selectedForecastCodeForPlan = "";
		}
	}

	async function deleteDeliveryReq(deliveryCode: string) {
		if (!confirm(`您确定要删除交付需求「${deliveryCode}」吗？`)) {
			return;
		}
		try {
			const res = await fetch("/api/delivery-requirements", {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ delivery_code: deliveryCode })
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					message = "该交付需求已成功删除。";
					// Refresh data
					await fetchDeliveryRequirements();
					await runCoverageAnalysis();
					setTimeout(() => { if (message === "该交付需求已成功删除。") message = ""; }, 4000);
				} else {
					message = json.error || "删除失败";
				}
			}
		} catch (err: any) {
			message = "删除请求失败: " + err.message;
		}
	}


	// Inbound receiving handled on Warehouse page

	$: {
		const searchNormalized = search.trim().toLowerCase();
		const activeOrders = orders.filter(o => o.status !== 3);
		filteredOrders = searchNormalized
			? activeOrders.filter(
					o =>
						o.execution_code.toLowerCase().includes(searchNormalized) ||
						o.forecast_code.toLowerCase().includes(searchNormalized) ||
						o.project_name.toLowerCase().includes(searchNormalized) ||
						o.customer_name.toLowerCase().includes(searchNormalized) ||
						o.material_name.toLowerCase().includes(searchNormalized) ||
						o.material_code.toLowerCase().includes(searchNormalized)
				)
			: activeOrders;
	}

	onMount(async () => {
		// Read search param from URL if present to auto-select
		const urlSearch = $page.url.searchParams.get("search");
		await fetchOrders();
		await runCoverageAnalysis();
		
		if (urlSearch) {
			search = urlSearch;
			const matched = orders.find(o => o.execution_code === urlSearch && o.status !== 3);
			if (matched) {
				selectOrder(matched);
			}
		} else {
			const firstActive = orders.find(o => o.status !== 3);
			if (firstActive) {
				selectOrder(firstActive);
			}
		}
	});

	async function runCoverageAnalysis() {
		isAnalyzingCoverage = true;
		try {
			const res = await fetch("/api/production-plans?action=coverage-analysis");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					coverageData = json.data;
				}
			}
		} catch (err) {
			console.error("物料齐套交付满足期分析出错", err);
		} finally {
			isAnalyzingCoverage = false;
		}
	}

	async function fetchOrders() {
		isLoading = true;
		try {
			const res = await fetch("/api/customer-orders");
			if (res.ok) {
				const json = (await res.json()) as { success: boolean; data: ExecutionOrder[] };
				if (json.success) {
					orders = json.data;
				}
			}
		} catch (err) {
			message = "获取订单失败。";
		} finally {
			isLoading = false;
		}
	}

	async function selectOrder(order: ExecutionOrder) {
		selectedOrder = order;
		isDetailsLoading = true;
		materials = [];
		inbounds = [];
		try {
			const res = await fetch(`/api/customer-orders?execution_code=${encodeURIComponent(order.execution_code)}`);
			if (res.ok) {
				const json = (await res.json()) as { success: boolean; data: { materials: ProfileRequirement[]; inbounds: InboundRecord[] } };
				if (json.success) {
					materials = json.data.materials;
					inbounds = json.data.inbounds;
				}
			}
		} catch (err) {
			message = "获取订单明细失败。";
		} finally {
			isDetailsLoading = false;
		}
	}

	type MaterialGroup = {
		name: string;
		isAlternative: boolean;
		required_qty: number;
		inbound_qty: number;
		status: string;
		estimated_arrival: string;
		items: ProfileRequirement[];
	};

	let groupedMaterials: MaterialGroup[] = [];

	$: {
		const groupsMap = new Map<string, ProfileRequirement[]>();
		const singleMaterials: ProfileRequirement[] = [];

		materials.forEach(m => {
			if (m.is_shared === 1) {
				const list = groupsMap.get(m.material_name) || [];
				list.push(m);
				groupsMap.set(m.material_name, list);
			} else {
				singleMaterials.push(m);
			}
		});

		const grouped = Array.from(groupsMap.entries()).map(([name, items]) => {
			const isAlternative = items.length > 1;
			const required_qty = Math.max(...items.map(i => i.required_qty));
			const inbound_qty = items.reduce((sum, i) => sum + i.inbound_qty, 0);
			const status = items[0].status;
			const estimated_arrival = items[0].estimated_arrival;

			return {
				name,
				isAlternative,
				required_qty,
				inbound_qty,
				status,
				estimated_arrival,
				items
			};
		});

		const singles = singleMaterials.map(m => ({
			name: m.material_name,
			isAlternative: false,
			required_qty: m.required_qty,
			inbound_qty: m.inbound_qty,
			status: m.status,
			estimated_arrival: m.estimated_arrival,
			items: [m]
		}));

		groupedMaterials = [...grouped, ...singles];
	}

	let selectedGroupMaterialCode: Record<string, string> = {};

	$: {
		groupedMaterials.forEach(g => {
			if (g.isAlternative && !selectedGroupMaterialCode[g.name]) {
				selectedGroupMaterialCode[g.name] = g.items[0].material_code;
			}
		});
	}

	async function updateMaterialExpediting(material: ProfileRequirement, nextStatus: string, nextArrival: string) {
		try {
			const res = await fetch("/api/customer-orders", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					execution_code: material.execution_code,
					material_code: material.material_code,
					status: nextStatus,
					estimated_arrival: nextArrival
				})
			});
			if (res.ok) {
				const json = (await res.json()) as { success: boolean };
				if (json.success) {
					// Refresh details
					if (selectedOrder) {
						await selectOrder(selectedOrder);
						await fetchOrders(); // status might have changed
						await runCoverageAnalysis(); // Refresh coverage analysis!
					}
				}
			}
		} catch (err) {
			message = "更新催料信息出错。";
		}
	}

	// Inbound receiving handled on Warehouse page
</script>

<svelte:head>
	<title>客户订单与型材催料 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Top Breadcrumbs & Title -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:file-document-edit-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">客户订单 & 执行单 EO</h1>
						<p class="text-base-content/65 mt-1 text-sm">管理衍生执行订单（EO），进行专用/共用型材催料跟进及仓储入库接收下推。</p>
					</div>
				</div>
			</div>
			
			<div class="join w-full max-w-sm">
				<label class="input input-bordered join-item flex flex-1 items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input class="grow" type="search" placeholder="输入订单、项目、客户或物料" bind:value={search} />
				</label>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">


		<!-- JIT Coverage Analysis Dashboard -->
		<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden">
			<div class="bg-base-200/50 px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-base-300">
				<div class="flex items-center gap-2">
					<div class="bg-primary/10 text-primary p-2 rounded-lg">
						<Icon icon="mdi:calendar-search" class="text-xl" />
					</div>
					<div>
						<h2 class="text-lg font-black tracking-tight flex items-center gap-2">
							交付计划时段齐套与库存满足分析
							{#if isAnalyzingCoverage}
								<span class="loading loading-ring loading-xs text-primary"></span>
							{/if}
						</h2>
						<p class="text-xs text-base-content/60 mt-0.5">基于客户交付计划的成品与 BOM 原材料 (引入在途预计到货) 滚动时序库存模拟</p>
					</div>
				</div>
				<div class="flex items-center gap-2">
					<button 
						type="button" 
						class="btn btn-sm btn-primary gap-1.5"
						on:click={() => openDeliveryModal()}
					>
						<Icon icon="mdi:calendar-edit" class="text-base" />
						录入交付计划
					</button>
					<button 
						type="button" 
						class="btn btn-sm btn-outline border-base-300 gap-1.5"
						on:click={runCoverageAnalysis}
					>
						<Icon icon="mdi:calculator-variant" class="text-base" />
						重算齐套
					</button>
				</div>
			</div>

			<div class="p-6 space-y-6">
				<!-- 4 KPI Cards -->
				<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
					<!-- Card 1: Safe Delivery Period -->
					<div class="flex flex-col p-4 rounded-xl border {coverageData.shortage_count > 0 ? 'bg-amber-500/5 border-amber-500/25 text-amber-900 dark:text-amber-100' : 'bg-success/5 border-success/20 text-success-content'}">
						<div class="flex items-center justify-between">
							<span class="text-xs font-bold opacity-75">安全交付截止期</span>
							<Icon icon="mdi:calendar-check" class="text-lg" />
						</div>
						<div class="mt-2 text-2xl font-black">{coverageData.coveredUntilDate}</div>
						<div class="mt-1 text-xs opacity-75">
							{#if coverageData.firstShortageDate}
								<span class="font-bold">⚠️ 首笔缺料日期: {coverageData.firstShortageDate}</span>
							{:else}
								<span>所有交付计划均获物料保障</span>
							{/if}
						</div>
					</div>

					<!-- Card 2: Overall JIT satisfaction rate -->
					<div class="flex flex-col p-4 rounded-xl border bg-primary/5 border-primary/20 text-primary-content">
						<div class="flex items-center justify-between">
							<span class="text-xs font-bold opacity-75">时段齐套满足率 (JIT)</span>
							<Icon icon="mdi:chart-donut-variant" class="text-lg text-primary" />
						</div>
						<div class="mt-2 text-2xl font-black text-primary">{coverageData.overall_satisfaction_rate}%</div>
						<div class="mt-1 text-xs opacity-75">
							可排产/已交付: {coverageData.delivered_count + coverageData.fg_satisfied_count + coverageData.prod_satisfied_count} / {coverageData.total_deliveries} 笔
						</div>
					</div>

					<!-- Card 3: Finished Goods Covered Rate -->
					<div class="flex flex-col p-4 rounded-xl border bg-info/5 border-info/20 text-info-content">
						<div class="flex items-center justify-between">
							<span class="text-xs font-bold opacity-75">成品现货直供率</span>
							<Icon icon="mdi:warehouse" class="text-lg text-info" />
						</div>
						<div class="mt-2 text-2xl font-black text-info">{coverageData.fg_satisfaction_rate}%</div>
						<div class="mt-1 text-xs opacity-75">
							无需生产现货满足: {coverageData.fg_satisfied_count} 笔
						</div>
					</div>

					<!-- Card 4: Shortages Pending Expediting -->
					<div class="flex flex-col p-4 rounded-xl border {coverageData.shortage_count > 0 ? 'bg-error/5 border-error/25 text-error-content' : 'bg-base-200/50 border-base-300' }">
						<div class="flex items-center justify-between">
							<span class="text-xs font-bold opacity-75">严重缺料待催办</span>
							<Icon icon="mdi:alert-octagon" class="text-lg {coverageData.shortage_count > 0 ? 'text-error' : 'opacity-55'}" />
						</div>
						<div class="mt-2 text-2xl font-black {coverageData.shortage_count > 0 ? 'text-error' : ''}">{coverageData.shortage_count} 笔</div>
						<div class="mt-1 text-xs opacity-75">
							{#if coverageData.shortage_count > 0}
								<span>影响生产交付，亟需催料跟进</span>
							{:else}
								<span>暂无缺料交付需求</span>
							{/if}
						</div>
					</div>
				</div>

				<!-- Detailed timeline step collapse -->
				<div class="collapse collapse-arrow border border-base-300 bg-base-100 rounded-xl">
					<input type="checkbox" /> 
					<div class="collapse-title text-sm font-bold flex items-center gap-2">
						<Icon icon="mdi:format-list-checks" class="text-primary text-base" />
						<span>点击展开 / 折叠交付需求齐套滚动演变明细表</span>
					</div>
					<div class="collapse-content px-0">
						<div class="overflow-x-auto border-t border-base-200">
							<table class="table table-sm w-full">
								<thead class="bg-base-200/40 text-xs text-base-content/80 font-bold">
									<tr>
										<th class="py-2.5 pl-5">交期</th>
										<th>交付计划号</th>
										<th>成品名称 / 规格</th>
										<th class="text-right">数量</th>
										<th>成品抵扣</th>
										<th>待排产数</th>
										<th>分析状态</th>
										<th>缺料明细 (BOM)</th>
									</tr>
								</thead>
								<tbody class="text-xs">
									{#if !coverageData.steps || coverageData.steps.filter(s => s.status !== '已交付' && s.status !== '材料齐套可排产').length === 0}
										<tr>
											<td colspan="8" class="text-center py-8 text-base-content/50">无交付计划可供计算</td>
										</tr>
									{:else}
										{#each coverageData.steps.filter(s => s.status !== '已交付' && s.status !== '材料齐套可排产') as step}
											<tr class="hover">
												<td class="pl-5 py-2.5 font-bold font-mono">{step.delivery_date}</td>
												<td class="font-mono text-primary text-[11px]">
													<button 
														type="button" 
														class="hover:underline flex items-center gap-0.5 font-mono" 
														on:click={() => {
															search = step.delivery_code;
															const matched = orders.find(o => o.execution_code === step.delivery_code);
															if (matched) selectOrder(matched);
														}}
													>
														<Icon icon="mdi:link-variant" class="text-[10px]" />
														{step.delivery_code}
													</button>
												</td>
												<td>
													<span class="font-semibold">{step.material_name}</span>
													<span class="text-[10px] opacity-60 font-mono block">{step.material_code}</span>
												</td>
												<td class="text-right font-bold">{step.delivery_qty}</td>
												<td class="text-success font-semibold">
													{step.fg_covered_qty > 0 ? `-${step.fg_covered_qty}` : '0'}
												</td>
												<td class="font-bold text-amber-700">
													{step.production_required_qty > 0 ? step.production_required_qty : '0'}
												</td>
												<td>
													<span class="badge badge-xs font-bold py-1.5 px-2 {
														step.status === '已交付' ? 'badge-neutral' :
														step.status === '成品现货满足' ? 'badge-success text-white' :
														step.status === '材料齐套可排产' ? 'badge-primary text-white' :
														'badge-error text-white'
													}">
														{step.status}
													</span>
												</td>
												<td class="text-error font-medium">
													{#if step.status === '材料不足缺料' && step.shortages}
														<div class="max-w-xs truncate" title={step.shortages.map((s: any) => `${s.material_name} 缺 ${s.short.toFixed(1)} ${s.unit || '米'}`).join(', ')}>
															{#each step.shortages as s, idx}
																{idx > 0 ? ', ' : ''}{s.material_name}: 缺 {s.short.toFixed(1)}
															{/each}
														</div>
													{:else}
														<span class="text-base-content/40">-</span>
													{/if}
												</td>
											</tr>
										{/each}
									{/if}
								</tbody>
							</table>
						</div>
					</div>
				</div>
			</div>
		</section>

		{#if message}
			<div class="alert alert-info shadow-sm py-3 text-sm flex items-center justify-between">
				<div class="flex items-center gap-2">
					<Icon icon="mdi:information" class="text-lg text-info-content" />
					<span>{message}</span>
				</div>
				<button class="btn btn-ghost btn-xs btn-square" on:click={() => (message = "")}>
					<Icon icon="mdi:close" />
				</button>
			</div>
		{/if}

		<!-- Main Workspace (Split Pane) -->
		<div class="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6">
			
			<!-- Left: EO Ledger -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden min-h-[500px]">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">衍生执行订单 (EO) 台账</h2>
						<p class="text-base-content/50 text-xs mt-0.5">展示通过 Forecast 需求拆分下推派生的执行单</p>
					</div>
					<button class="btn btn-ghost btn-sm border-base-300 border" on:click={fetchOrders}>
						<Icon icon="mdi:refresh" class="text-lg" />
						刷新
					</button>
				</div>

				<div class="overflow-x-auto">
					{#if isLoading}
						<div class="flex h-64 flex-col items-center justify-center gap-2">
							<span class="loading loading-spinner loading-md text-primary"></span>
							<span class="text-base-content/50 text-xs">正在读取执行单列表...</span>
						</div>
					{:else if filteredOrders.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">暂无匹配的执行订单</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="py-3 pl-5">执行订单号</th>
									<th>项目/客户</th>
									<th>产品名称/规格</th>
									<th class="text-right">订单数</th>
									<th>状态</th>
								</tr>
							</thead>
							<tbody class="divide-base-200 divide-y">
								{#each filteredOrders as order}
									<tr
										class="cursor-pointer transition-colors hover:bg-base-200/40 {selectedOrder?.execution_code === order.execution_code ? 'bg-primary/10 hover:bg-primary/15 font-semibold' : ''}"
										on:click={() => selectOrder(order)}
									>
										<td class="font-mono text-xs pl-5 py-3.5 text-primary">
											<div class="flex items-center gap-1">
												<Icon icon="mdi:link-variant" class="text-[10px]" />
												{order.execution_code}
											</div>
										</td>
										<td>
											<div class="text-xs">{order.project_name}</div>
											<div class="text-base-content/50 text-[10px] mt-0.5">{order.customer_name}</div>
										</td>
										<td>
											<div class="text-xs">{order.material_name}</div>
											<div class="text-base-content/50 font-mono text-[10px] mt-0.5">{order.material_code}</div>
										</td>
										<td class="text-right font-bold text-xs pr-4">{order.push_qty}</td>
										<td>
											<span
												class="badge badge-xs font-semibold py-1.5"
												class:badge-ghost={order.status === 1}
												class:badge-warning={order.status === 2}
												class:badge-success={order.status === 3}
											>
												{order.status === 1 ? '已生成' : order.status === 2 ? '催料中' : '已入库'}
											</span>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</section>

			<!-- Right: Material Details Workspace -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden flex flex-col min-h-[500px]">
				{#if selectedOrder}
					<div class="border-base-300 bg-base-200/30 border-b px-5 py-3 shrink-0">
						<div class="flex items-center justify-between">
							<h2 class="font-bold text-sm flex items-center gap-2">
								<Icon icon="mdi:warehouse" class="text-primary text-base" />
								单据追溯：{selectedOrder.execution_code}
							</h2>
							<span
								class="badge badge-sm font-semibold"
								class:badge-ghost={selectedOrder.status === 1}
								class:badge-warning={selectedOrder.status === 2}
								class:badge-success={selectedOrder.status === 3}
							>
								{selectedOrder.status === 1 ? '待催办' : selectedOrder.status === 2 ? '型材催料中' : '型材已入库'}
							</span>
						</div>
						<div class="text-[10px] text-base-content/50 mt-1 font-mono">
							关联 Forecast: {selectedOrder.forecast_code} | 下推数量: {selectedOrder.push_qty} 件
						</div>
					</div>

					<!-- Workspace Tabs -->
					<div class="tabs tabs-bordered bg-base-100 border-b border-base-300 px-5 shrink-0 flex">
						<button
							class="tab flex-1 py-3 text-xs font-bold {activeTab === 'expedite' ? 'tab-active text-primary border-primary' : 'text-base-content/60'}"
							on:click={() => (activeTab = "expedite")}
						>
							<Icon icon="mdi:truck-fast-outline" class="text-base inline mr-1" />
							型材催料跟进
						</button>
						<button
							class="tab flex-1 py-3 text-xs font-bold {activeTab === 'history' ? 'tab-active text-primary border-primary' : 'text-base-content/60'}"
							on:click={() => (activeTab = "history")}
						>
							<Icon icon="mdi:history" class="text-base inline mr-1" />
							采购入库明细
						</button>
					</div>

					<div class="flex-1 overflow-y-auto p-5">
						{#if isDetailsLoading}
							<div class="flex h-48 flex-col items-center justify-center gap-2">
								<span class="loading loading-spinner loading-md text-primary"></span>
								<span class="text-base-content/50 text-xs">正在调取型材数据...</span>
							</div>
						{:else if activeTab === "expedite"}
							<!-- Expediting Details Workspace -->
							<div class="space-y-4">
								{#if selectedOrder && !selectedOrderStep}
									<div class="alert alert-warning text-xs p-3.5 shadow-sm rounded-lg flex items-start gap-2 bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-200">
										<Icon icon="mdi:calendar-alert" class="text-xl shrink-0 mt-0.5" />
										<div class="flex-1">
											<span class="font-bold block">⚠️ 缺失交付计划</span>
											<span class="mt-1 block opacity-95">该执行订单关联的 Forecast 需求（{selectedOrder.forecast_code}）尚未录入交付计划，无法进行时段齐套与库存满足分析。</span>
											<button 
												type="button" 
												class="btn btn-xs btn-warning mt-2 font-bold gap-1"
												on:click={() => openDeliveryModal(selectedOrder?.forecast_code)}
											>
												<Icon icon="mdi:plus" />
												立即录入交付计划
											</button>
										</div>
									</div>
								{/if}

								{#if selectedOrderStep}
									{#if selectedOrderStep.status === '材料不足缺料'}
										<div class="alert alert-warning text-xs p-3.5 shadow-sm rounded-lg flex items-start gap-2">
											<Icon icon="mdi:alert-circle-outline" class="text-xl text-warning shrink-0 mt-0.5" />
											<div class="flex-1">
												<span class="font-bold block">⚠️ 时段物料齐套缺料预警</span>
												<span class="mt-1 block opacity-95">该交付计划处于缺料状态。请通过修改下方“预计到货时间”及状态锁定到货期。</span>
												{#if selectedOrderStep.shortages && selectedOrderStep.shortages.length > 0}
													<div class="mt-2 p-2 bg-warning/10 border border-warning/20 rounded font-semibold text-warning-content space-y-1">
														<div>欠料清单：</div>
														{#each selectedOrderStep.shortages as s}
															<div class="flex justify-between items-center text-[10px] border-b border-warning/10 pb-0.5 last:border-0 last:pb-0">
																<span>{s.material_name} ({s.material_code})</span>
																<span>在库可用: {s.on_hand.toFixed(1)} | 缺口: <strong class="text-error">{s.short.toFixed(1)}</strong></span>
															</div>
														{/each}
													</div>
												{/if}
											</div>
										</div>
									{:else}
										<div class="alert alert-success bg-success/15 border-success/20 text-success text-xs p-3.5 shadow-sm rounded-lg flex items-start gap-2">
											<Icon icon="mdi:check-circle-outline" class="text-xl shrink-0 mt-0.5" />
											<div class="flex-1">
												<span class="font-bold block text-emerald-800">🟢 齐套检验通过 (催料豁免)</span>
												<span class="mt-1 block opacity-90">分析结果为 <span class="font-bold">[{selectedOrderStep.status}]</span>，可用库存及预计到货时间完全满足交期，已豁免催料。下方控件已自动锁定。</span>
											</div>
										</div>
									{/if}
								{/if}

								{#if materials.length === 0}
									<p class="text-base-content/40 text-xs py-4 text-center">💡 提示：该订单暂未生成型材物料需求。</p>
								{:else}
									{#each groupedMaterials as g}
										{@const isExempted = selectedOrderStep && selectedOrderStep.status !== '材料不足缺料'}
										{@const activeItem = g.isAlternative 
											? g.items.find(i => i.material_code === selectedGroupMaterialCode[g.name]) || g.items[0]
											: g.items[0]
										}
										{@const isFullyReceived = g.inbound_qty >= g.required_qty}
										<div class="border border-base-300 rounded-box bg-base-100 p-4 space-y-4 hover:shadow-md transition">
											<div class="flex items-start justify-between">
												<div>
													<h3 class="font-bold text-sm text-base-content/80 flex items-center gap-1.5 flex-wrap">
														{g.name}
														{#if g.isAlternative}
															<span class="badge badge-primary badge-xs py-1.5 px-2 font-bold scale-90 origin-left">共用替代组</span>
														{/if}
													</h3>
													{#if !g.isAlternative}
														<p class="font-mono text-xs opacity-50 mt-0.5">{g.items[0].material_code}</p>
													{/if}
												</div>
												<span
													class="badge badge-sm font-semibold"
													class:badge-ghost={activeItem.status === '待催办'}
													class:badge-warning={activeItem.status === '在途' || activeItem.status === '部分到货'}
													class:badge-success={isFullyReceived}
												>
													{isFullyReceived ? '已到货' : activeItem.status === '已到货' ? '待确认' : activeItem.status}
												</span>
											</div>

											<!-- Metrics of material -->
											<div class="grid grid-cols-3 gap-2 bg-base-200/40 rounded-lg p-2.5 text-center text-xs">
												<div>
													<span class="block text-base-content/50 text-[10px]">需求总数</span>
													<span class="font-bold text-sm">{g.required_qty}</span>
												</div>
												<div>
													<span class="block text-base-content/50 text-[10px]">已入库数</span>
													<span class="font-bold text-sm text-success">{g.inbound_qty}</span>
												</div>
												<div>
													<span class="block text-base-content/50 text-[10px]">待入库数</span>
													<span class="font-bold text-sm text-warning">
														{Math.max(0, g.required_qty - g.inbound_qty)}
													</span>
												</div>
											</div>

											<!-- Alternative options list inside card -->
											{#if g.isAlternative}
												<div class="bg-base-200/30 border border-base-300/80 rounded-xl p-3 space-y-2 text-xs">
													<div class="text-[10px] text-base-content/65 font-bold flex items-center gap-1">
														<Icon icon="mdi:swap-horizontal" class="text-primary text-sm" />
														<span>提示：以下物料为共用替代关系，到货任意一种均可扣减总需求</span>
													</div>
													<div class="space-y-1.5 mt-2">
														{#each g.items as item, idx}
															<label class="flex items-center justify-between text-xs py-1.5 border-b border-base-200/40 last:border-0 last:pb-0 cursor-pointer hover:bg-base-200/20 px-1.5 rounded transition">
																<span class="flex items-center gap-2 text-base-content/80 font-medium">
																	<input
																		type="radio"
																		name="radio-group-{g.name}"
																		class="radio radio-primary radio-xs"
																		checked={selectedGroupMaterialCode[g.name] === item.material_code}
																		on:change={() => {
																			selectedGroupMaterialCode[g.name] = item.material_code;
																		}}
																	/>
																	<span>可用材料{String.fromCharCode(65 + idx)}: <span class="font-mono text-[11px] font-bold">{item.material_code}</span>{#if idx === 0} <span class="badge badge-xs badge-primary scale-90 ml-1">推荐</span>{/if}</span>
																</span>
																<span class="text-[10px] text-base-content/55 font-mono">已入库: <strong class="text-success">{item.inbound_qty}</strong></span>
															</label>
														{/each}
													</div>
												</div>
											{/if}

											<!-- Action controls inside the card -->
											<div class="border-t border-base-200 pt-3 grid grid-cols-2 gap-3 items-center">
												<!-- Estimated Arrival Control -->
												<div class="form-control">
													<label class="label py-0" for="eta-{g.name}">
														<span class="label-text text-[10px] text-base-content/65 font-bold">预计到货时间</span>
													</label>
													<input
														id="eta-{g.name}"
														type="date"
														class="input input-bordered input-xs mt-1 w-full text-xs"
														value={activeItem.estimated_arrival || ''}
														disabled={isFullyReceived || isExempted}
														on:change={(e) => updateMaterialExpediting(activeItem, activeItem.status, (e.target as HTMLInputElement).value)}
													/>
												</div>

												<!-- Status change controls -->
												<div class="form-control">
													<label class="label py-0" for="status-{g.name}">
														<span class="label-text text-[10px] text-base-content/65 font-bold">催料动作状态</span>
													</label>
													<select
														id="status-{g.name}"
														class="select select-bordered select-xs mt-1 w-full text-xs"
														value={activeItem.status}
														disabled={isFullyReceived || isExempted}
														on:change={(e) => updateMaterialExpediting(activeItem, (e.target as HTMLSelectElement).value, activeItem.estimated_arrival)}
													>
														<option value="待催办">待催办</option>
														<option value="在途">在途</option>
														<option value="部分到货" disabled>部分到货</option>
														<option value="已到货" disabled>已到货</option>
													</select>
												</div>
											</div>

											<!-- Lower inbound trigger button -->
											{#if g.inbound_qty < g.required_qty}
												<div class="pt-2">
													<a
														class="btn btn-primary btn-sm btn-block text-xs"
														href="/warehouse?search={encodeURIComponent(activeItem.material_code)}"
													>
														<Icon icon="mdi:warehouse" class="text-sm" />
														去仓库收货
													</a>
												</div>
											{:else}
												<div class="pt-2 flex items-center justify-center gap-1 text-[10px] text-success font-semibold">
													<Icon icon="mdi:check-circle" class="text-sm" />
													该型材原料已全部到货入库完毕
												</div>
											{/if}
										</div>
									{/each}
								{/if}
							</div>
						{:else}
							<!-- Inbound History Workspace -->
							<div class="space-y-3">
								{#if inbounds.length === 0}
									<div class="text-base-content/40 py-16 text-center text-xs">
										<Icon icon="mdi:history" class="text-2xl mx-auto opacity-30 mb-2" />
										暂无入库接收记录
									</div>
								{:else}
									{#each inbounds as inbound}
										<div class="border border-base-200 rounded-lg p-3 bg-base-50 flex items-start justify-between hover:bg-base-200/20 transition font-mono text-xs">
											<div class="space-y-1">
												<div class="font-bold flex items-center gap-1 text-primary">
													<Icon icon="mdi:file-document-outline" class="text-xs" />
													{inbound.inbound_code}
												</div>
												<div class="text-[10px] text-base-content/70">
													物料: {inbound.material_name} ({inbound.material_code})
												</div>
												<div class="text-[9px] text-base-content/40">
													接收时间: {inbound.created_at}
												</div>
											</div>
											<div class="text-right space-y-1">
												<div class="font-bold text-success">+{inbound.inbound_qty} 件</div>
												<div class="text-[9px] text-base-content/50">经办: {inbound.operator}</div>
											</div>
										</div>
									{/each}
								{/if}
							</div>
						{/if}
					</div>
				{:else}
					<div class="flex-1 flex flex-col items-center justify-center text-base-content/40 p-8 text-center">
						<Icon icon="mdi:file-document-edit-outline" class="text-4xl opacity-30 mb-2" />
						<p class="text-sm">请选择左侧执行订单台账中的单据</p>
						<p class="text-[11px] opacity-75 mt-1">即可查看对应型材催料进度并跳转收货</p>
					</div>
				{/if}
			</section>

		</div>
	</main>
</div>

<!-- Inbound receiving modal removed (handled in Warehouse module) -->

<!-- Delivery Plan Entry & Management Modal -->
{#if isDeliveryModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-4xl bg-base-100 shadow-2xl rounded-2xl border border-base-200/70 p-6">
			<h3 class="font-black text-lg flex items-center justify-between border-b border-base-200 pb-3 mb-4 text-base-content">
				<span class="flex items-center gap-2">
					<Icon icon="mdi:calendar-edit" class="text-primary text-2xl" />
					交付计划录入与管理
				</span>
				<button type="button" class="btn btn-sm btn-circle btn-ghost" on:click={() => (isDeliveryModalOpen = false)}>✕</button>
			</h3>

			<div class="grid grid-cols-1 md:grid-cols-[1.1fr_0.9fr] gap-6">
				<!-- Left Column: Entry Form -->
				<div class="space-y-4">
					<DeliveryPlanForm
						{demands}
						bind:selectedForecastCode={selectedForecastCodeForPlan}
						on:success={async (e) => {
							message = e.detail.message;
							await fetchDeliveryRequirements();
							await runCoverageAnalysis();
						}}
					/>
				</div>

				<!-- Right Column: Delivery Requirements List for Selected Forecast -->
				<div class="flex flex-col min-h-[300px]">
					<h4 class="font-bold text-xs text-base-content/70 mb-2 flex items-center justify-between">
						<span>已录入的交付计划 ({filteredDeliveryReqsForSelected.length} 笔)</span>
						{#if selectedForecastCodeForPlan}
							<span class="badge badge-sm badge-outline font-mono text-[10px] scale-90">{selectedForecastCodeForPlan}</span>
						{/if}
					</h4>

					<div class="flex-1 overflow-y-auto border border-base-200 rounded-xl bg-base-200/20 p-2 max-h-[420px]">
						{#if !selectedForecastCodeForPlan}
							<div class="text-base-content/40 text-xs text-center py-24">
								<Icon icon="mdi:arrow-left-bold" class="text-2xl mx-auto mb-2 opacity-50 text-primary animate-pulse" />
								请在左侧选择 Forecast 需求，以显示或管理其交付计划
							</div>
						{:else if filteredDeliveryReqsForSelected.length === 0}
							<div class="text-base-content/40 text-xs text-center py-24">
								<Icon icon="mdi:calendar-blank" class="text-2xl mx-auto mb-2 opacity-30" />
								该需求暂未录入任何交付计划
							</div>
						{:else}
							<div class="space-y-2">
								{#each filteredDeliveryReqsForSelected as dr}
									<div class="border border-base-200/80 rounded-xl p-2.5 bg-base-100 flex items-center justify-between text-xs hover:shadow-md transition duration-200">
										<div class="space-y-1">
											<div class="flex items-center gap-1.5">
												<span class="font-mono font-bold text-secondary text-[11px]">{dr.delivery_code}</span>
												<span class="badge badge-xs font-bold py-1 px-1.5 {
													dr.status === '已交付' ? 'badge-success text-white' :
													dr.status === '排产中' ? 'badge-primary text-white' : 'badge-neutral'
												} scale-90 origin-left">{dr.status}</span>
											</div>
											<div class="flex items-center gap-2 text-[10px] text-base-content/65 font-medium">
												<span class="flex items-center gap-0.5">
													<Icon icon="mdi:calendar-clock" class="text-xs" />
													{dr.delivery_date}
												</span>
												<span>|</span>
												<span>数量: <strong class="text-base-content font-bold">{dr.delivery_qty}</strong> 件</span>
											</div>
											{#if dr.remark}
												<div class="text-[9px] opacity-80 text-base-content/85 truncate max-w-[200px]" title={dr.remark}>
													备注: {dr.remark}
												</div>
											{/if}
										</div>
										{#if dr.status === '待排产'}
											<button 
												type="button"
												class="btn btn-ghost btn-xs text-error btn-square hover:bg-error/10 rounded-lg" 
												on:click={() => deleteDeliveryReq(dr.delivery_code)}
												title="删除交付计划"
											>
												<Icon icon="mdi:trash-can-outline" class="text-base" />
											</button>
										{/if}
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</div>
			</div>

			<div class="modal-action border-t border-base-200 pt-3 mt-4 flex justify-end">
				<button type="button" class="btn btn-sm btn-outline border-base-300 px-5" on:click={() => (isDeliveryModalOpen = false)}>关闭</button>
			</div>
		</div>
	</div>
{/if}
