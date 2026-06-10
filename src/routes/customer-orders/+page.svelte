<script lang="ts">
	import { page } from "$app/stores";
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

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
		status: string; // 待催办, 在途, 已到货
		inbound_qty: number;
		created_at: string;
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

	// Inbound form state
	let isInboundModalOpen = false;
	let selectedMaterialForInbound: ProfileRequirement | null = null;
	let inboundFormQty = 1;
	let inboundOperator = "system";

	$: {
		const searchNormalized = search.trim().toLowerCase();
		filteredOrders = searchNormalized
			? orders.filter(
					o =>
						o.execution_code.toLowerCase().includes(searchNormalized) ||
						o.forecast_code.toLowerCase().includes(searchNormalized) ||
						o.project_name.toLowerCase().includes(searchNormalized) ||
						o.customer_name.toLowerCase().includes(searchNormalized) ||
						o.material_name.toLowerCase().includes(searchNormalized) ||
						o.material_code.toLowerCase().includes(searchNormalized)
				)
			: orders;
	}

	$: totalOrders = orders.length;
	$: expeditingCount = orders.filter(o => o.status === 2).length;
	$: completedCount = orders.filter(o => o.status === 3).length;
	$: completionRate = totalOrders > 0 ? Math.round((completedCount / totalOrders) * 100) : 0;

	onMount(async () => {
		// Read search param from URL if present to auto-select
		const urlSearch = $page.url.searchParams.get("search");
		await fetchOrders();
		
		if (urlSearch) {
			search = urlSearch;
			const matched = orders.find(o => o.execution_code === urlSearch);
			if (matched) {
				selectOrder(matched);
			}
		} else if (orders.length > 0) {
			selectOrder(orders[0]);
		}
	});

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
					}
				}
			}
		} catch (err) {
			message = "更新催料信息出错。";
		}
	}

	function openInboundModal(material: ProfileRequirement) {
		selectedMaterialForInbound = material;
		inboundFormQty = Math.max(1, material.required_qty - material.inbound_qty);
		isInboundModalOpen = true;
	}

	async function submitInbound() {
		if (!selectedMaterialForInbound) return;

		try {
			const res = await fetch("/api/customer-orders/inbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					execution_code: selectedMaterialForInbound.execution_code,
					material_code: selectedMaterialForInbound.material_code,
					inbound_qty: inboundFormQty,
					operator: inboundOperator
				})
			});

			if (res.ok) {
				const json = (await res.json()) as { success: boolean; inbound_code: string };
				if (json.success) {
					isInboundModalOpen = false;
					message = `型材入库接收成功，入库单号: ${json.inbound_code}`;
					setTimeout(() => (message = ""), 4000);
					
					// Refresh
					if (selectedOrder) {
						// Maintain selection and reload
						const prevSelectedCode = selectedOrder.execution_code;
						await fetchOrders();
						const updatedOrder = orders.find(o => o.execution_code === prevSelectedCode);
						if (updatedOrder) {
							await selectOrder(updatedOrder);
						}
					}
				}
			} else {
				message = "下推入库失败。";
			}
		} catch (err) {
			message = "下推入库出错。";
		}
	}
</script>

<svelte:head>
	<title>客户订单与型材催料 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Top Breadcrumbs & Title -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>需求中心</li>
						<li>客户订单 / 执行单EO</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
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
		<!-- Summary Cards -->
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:clipboard-text-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">执行单总数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalOrders}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:truck-fast-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">型材缺料/催料中</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{expeditingCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:warehouse" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">型材足额已入库</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{completedCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:chart-arc" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">到货足额率</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{completionRate}%</div>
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
								{#if materials.length === 0}
									<p class="text-base-content/40 text-xs py-4 text-center">💡 提示：该订单暂未生成型材物料需求。</p>
								{:else}
									{#each materials as material}
										<div class="border border-base-300 rounded-box bg-base-100 p-4 space-y-4 hover:shadow-md transition">
											<div class="flex items-start justify-between">
												<div>
													<h3 class="font-bold text-sm text-base-content/80">{material.material_name}</h3>
													<p class="font-mono text-xs opacity-50 mt-0.5">{material.material_code}</p>
												</div>
												<span
													class="badge badge-sm font-semibold"
													class:badge-ghost={material.status === '待催办'}
													class:badge-warning={material.status === '在途'}
													class:badge-success={material.status === '已到货'}
												>
													{material.status}
												</span>
											</div>

											<!-- Metrics of material -->
											<div class="grid grid-cols-3 gap-2 bg-base-200/40 rounded-lg p-2.5 text-center text-xs">
												<div>
													<span class="block text-base-content/50 text-[10px]">需求总数</span>
													<span class="font-bold text-sm">{material.required_qty}</span>
												</div>
												<div>
													<span class="block text-base-content/50 text-[10px]">已入库数</span>
													<span class="font-bold text-sm text-success">{material.inbound_qty}</span>
												</div>
												<div>
													<span class="block text-base-content/50 text-[10px]">待入库数</span>
													<span class="font-bold text-sm text-warning">
														{Math.max(0, material.required_qty - material.inbound_qty)}
													</span>
												</div>
											</div>

											<!-- Action controls inside the card -->
											<div class="border-t border-base-200 pt-3 grid grid-cols-2 gap-3 items-center">
												<!-- Estimated Arrival Control -->
												<div class="form-control">
													<label class="label py-0" for="eta-{material.id}">
														<span class="label-text text-[10px] text-base-content/65 font-bold">预计到货时间</span>
													</label>
													<input
														id="eta-{material.id}"
														type="date"
														class="input input-bordered input-xs mt-1 w-full text-xs"
														value={material.estimated_arrival || ''}
														disabled={material.status === '已到货'}
														on:change={(e) => updateMaterialExpediting(material, material.status, (e.target as HTMLInputElement).value)}
													/>
												</div>

												<!-- Status change controls -->
												<div class="form-control">
													<label class="label py-0" for="status-{material.id}">
														<span class="label-text text-[10px] text-base-content/65 font-bold">催料动作状态</span>
													</label>
													<select
														id="status-{material.id}"
														class="select select-bordered select-xs mt-1 w-full text-xs"
														value={material.status}
														disabled={material.status === '已到货'}
														on:change={(e) => updateMaterialExpediting(material, (e.target as HTMLSelectElement).value, material.estimated_arrival)}
													>
														<option value="待催办">待催办</option>
														<option value="在途">在途</option>
														<option value="已到货">已到货</option>
													</select>
												</div>
											</div>

											<!-- Lower inbound trigger button -->
											{#if material.inbound_qty < material.required_qty}
												<div class="pt-2">
													<button
														class="btn btn-primary btn-sm btn-block text-xs"
														on:click={() => openInboundModal(material)}
													>
														<Icon icon="mdi:warehouse" class="text-sm" />
														下推仓储入库
													</button>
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
						<p class="text-[11px] opacity-75 mt-1">即可查看对应型材催料进度并下推 WMS 入库</p>
					</div>
				{/if}
			</section>

		</div>
	</main>
</div>

<!-- Inbound Confirmation Modal -->
{#if isInboundModalOpen && selectedMaterialForInbound}
	<div class="modal modal-open">
		<div class="modal-box max-w-sm">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:warehouse" class="text-primary" />
				下推仓储入库确认
			</h3>
			<p class="py-2 text-xs text-base-content/60">
				正在针对执行订单 <span class="font-bold font-mono">{selectedMaterialForInbound.execution_code}</span> 下推采购型材接收。
			</p>

			<div class="space-y-3 py-3">
				<div class="form-control">
					<label class="label" for="inbound-mat-name">
						<span class="label-text text-xs">型材物料</span>
					</label>
					<input
						id="inbound-mat-name"
						type="text"
						class="input input-bordered input-sm w-full bg-base-200"
						value={`${selectedMaterialForInbound.material_name} (${selectedMaterialForInbound.material_code})`}
						disabled
					/>
				</div>

				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label" for="inbound-qty-need">
							<span class="label-text text-xs">未清数量</span>
						</label>
						<input
							id="inbound-qty-need"
							type="text"
							class="input input-bordered input-sm w-full bg-base-200 font-bold"
							value={selectedMaterialForInbound.required_qty - selectedMaterialForInbound.inbound_qty}
							disabled
						/>
					</div>

					<div class="form-control">
						<label class="label" for="inbound-form-qty">
							<span class="label-text text-xs font-bold">本次接收数量</span>
						</label>
						<input
							id="inbound-form-qty"
							type="number"
							min="1"
							max={selectedMaterialForInbound.required_qty - selectedMaterialForInbound.inbound_qty}
							class="input input-bordered input-sm w-full font-bold text-success"
							bind:value={inboundFormQty}
						/>
					</div>
				</div>

				<div class="form-control">
					<label class="label" for="inbound-operator">
						<span class="label-text text-xs">仓管接收经办人</span>
					</label>
					<input
						id="inbound-operator"
						type="text"
						class="input input-bordered input-sm w-full"
						bind:value={inboundOperator}
					/>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isInboundModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitInbound}>确认接收入库</button>
			</div>
		</div>
	</div>
{/if}
