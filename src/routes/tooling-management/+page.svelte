<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type ProductOption = {
		id: number;
		product_name: string;
		material_code: string;
		project_name: string;
		customer_name: string;
	};

	type ProductGroup = {
		groupKey: string;
		project_name: string;
		customer_name: string;
		products: ProductOption[];
		selectedCount: number;
	};

	type Tooling = {
		id: number;
		tooling_code: string;
		tooling_name: string;
		status: number; // 1-启用, 2-停用
		takt_minutes: number;
		remark: string | null;
		created_at: string;
		updated_at: string;
		products: any[];
	};

	// State variables
	let toolings: Tooling[] = [];
	let filteredToolings: Tooling[] = [];
	let productOptions: ProductOption[] = [];
	let groupedProductOptions: ProductGroup[] = [];
	let selectedTooling: Tooling | null = null;

	let search = "";
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isLoading = true;

	// Tooling Form Modal State
	let isToolingModalOpen = false;
	let toolingModalMode: "create" | "edit" = "create";
	let toolingForm = {
		id: 0,
		tooling_code: "",
		tooling_name: "",
		status: 1,
		takt_minutes: 0,
		remark: "",
		product_ids: [] as number[],
	};

	// Computed stats
	$: {
		const searchNormalized = search.trim().toLowerCase();
		filteredToolings = searchNormalized
			? toolings.filter(
					(t) =>
						t.tooling_code.toLowerCase().includes(searchNormalized) ||
						t.tooling_name.toLowerCase().includes(searchNormalized) ||
						t.products.some(
							(p) =>
								p.product_name.toLowerCase().includes(searchNormalized) ||
								p.material_code.toLowerCase().includes(searchNormalized)
						)
				)
			: toolings;
	}

	$: totalCount = toolings.length;
	$: activeCount = toolings.filter((t) => t.status === 1).length;
	$: linkedProductCount = toolings.reduce((sum, tooling) => sum + tooling.products.length, 0);
	$: selectedProductCount = toolingForm.product_ids.length;
	$: {
		const grouped = new Map<string, ProductGroup>();
		for (const prod of productOptions) {
			const projectName = prod.project_name || "未归属项目";
			const customerName = prod.customer_name || "未记录客户";
			const groupKey = `${customerName}::${projectName}`;
			const group =
				grouped.get(groupKey) ||
				({
					groupKey,
					project_name: projectName,
					customer_name: customerName,
					products: [],
					selectedCount: 0,
				} satisfies ProductGroup);

			group.products.push(prod);
			grouped.set(groupKey, group);
		}

		groupedProductOptions = Array.from(grouped.values())
			.map((group) => ({
				...group,
				selectedCount: group.products.filter((prod) => toolingForm.product_ids.includes(prod.id)).length,
				products: [...group.products].sort((a, b) => {
					const codeSort = a.material_code.localeCompare(b.material_code, "zh-Hans-CN");
					return codeSort || a.product_name.localeCompare(b.product_name, "zh-Hans-CN");
				}),
			}))
			.sort((a, b) => {
				return a.project_name.localeCompare(b.project_name, "zh-Hans-CN");
			});
	}

	onMount(async () => {
		await fetchAllData();
		if (toolings.length > 0) {
			selectTooling(toolings[0]);
		}
	});

	async function fetchAllData() {
		const selectedToolingId = selectedTooling?.id;
		isLoading = true;
		try {
			const res = await fetch("/api/tooling-management");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					toolings = json.data.toolings;
					productOptions = json.data.products;
					if (selectedToolingId) {
						selectedTooling = toolings.find((t) => t.id === selectedToolingId) ?? toolings[0] ?? null;
					}
				}
			}
		} catch (err) {
			showToast("获取数据失败。", "error");
		} finally {
			isLoading = false;
		}
	}

	function selectTooling(tooling: Tooling) {
		selectedTooling = tooling;
	}

	function showToast(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4000);
	}

	// Modal opens
	function openCreateToolingModal() {
		toolingModalMode = "create";
		toolingForm = {
			id: 0,
			tooling_code: `TL-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`,
			tooling_name: "",
			status: 1,
			takt_minutes: 0,
			remark: "",
			product_ids: [],
		};
		isToolingModalOpen = true;
	}

	function openEditToolingModal(tooling: Tooling) {
		toolingModalMode = "edit";
		toolingForm = {
			id: tooling.id,
			tooling_code: tooling.tooling_code,
			tooling_name: tooling.tooling_name,
			status: tooling.status,
			takt_minutes: tooling.takt_minutes ?? 0,
			remark: tooling.remark || "",
			product_ids: tooling.products.map((p) => p.id),
		};
		isToolingModalOpen = true;
	}

	async function submitTooling() {
		if (!toolingForm.tooling_code || !toolingForm.tooling_name) {
			showToast("请填写工装编码和名称", "error");
			return;
		}

		try {
			const action = toolingModalMode === "create" ? "create_tooling" : "update_tooling";
			const res = await fetch("/api/tooling-management", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action, ...toolingForm }),
			});

			const json = (await res.json()) as any;
			if (res.ok && json.success) {
				const savedToolingId = toolingModalMode === "create" ? json.data?.id : toolingForm.id;
				isToolingModalOpen = false;
				showToast(toolingModalMode === "create" ? "工装添加成功！" : "工装更新成功！", "success");
				await fetchAllData();
				
				// Keep selection or select new
				const updated = toolings.find((t) => t.id === savedToolingId);
				if (updated) selectedTooling = updated;
			} else {
				showToast(json.error || "保存失败", "error");
			}
		} catch (err) {
			showToast("请求出错，请稍后再试。", "error");
		}
	}

	async function deleteTooling(tooling: Tooling) {
		if (!confirm(`确定要删除工装 ${tooling.tooling_name} (${tooling.tooling_code}) 吗？`)) return;

		try {
			const res = await fetch("/api/tooling-management", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "delete_tooling", id: tooling.id }),
			});
			if (res.ok) {
				showToast("工装已成功删除", "success");
				await fetchAllData();
				if (selectedTooling?.id === tooling.id) {
					selectedTooling = toolings.length > 0 ? toolings[0] : null;
				}
			} else {
				showToast("删除失败", "error");
			}
		} catch (err) {
			showToast("请求出错", "error");
		}
	}

	// Quick Runs Dialog
	function setProductSelection(productId: number, selected: boolean) {
		if (selected && !toolingForm.product_ids.includes(productId)) {
			toolingForm.product_ids = [...toolingForm.product_ids, productId];
		} else if (!selected) {
			toolingForm.product_ids = toolingForm.product_ids.filter((id) => id !== productId);
		}
	}

</script>

<svelte:head>
	<title>工装管理 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Navigation header -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>基础资料</li>
						<li>工装管理</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:tools" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">工装管理台账</h1>
						<p class="text-base-content/65 mt-1 text-sm">维护工装基础档案、生产节拍及多产品共用关系，服务生产计划排产。</p>
					</div>
				</div>
			</div>
			
			<div class="flex flex-col sm:flex-row gap-3 w-full max-w-lg">
				<label class="input input-bordered flex flex-1 items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input class="grow" type="search" placeholder="搜索工装名称、编码或产品..." bind:value={search} />
				</label>
				<button class="btn btn-primary" on:click={openCreateToolingModal}>
					<Icon icon="mdi:plus" class="text-lg" />
					新增工装
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">
		<!-- Stats Grid -->
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:tools" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">工装总数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:check-circle-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">启用工装</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{activeCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:link-variant" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">关联产品</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{linkedProductCount}</div>
				</div>
			</div>
		</section>

		<!-- Alert notification -->
		{#if message}
			<div class="alert shadow-sm py-3 text-sm flex items-center justify-between {messageType === 'success' ? 'alert-success' : messageType === 'error' ? 'alert-error' : 'alert-info'}">
				<div class="flex items-center gap-2">
					<Icon icon={messageType === 'success' ? 'mdi:check-circle' : messageType === 'error' ? 'mdi:alert-circle' : 'mdi:information'} class="text-lg" />
					<span>{message}</span>
				</div>
				<button class="btn btn-ghost btn-xs btn-square" on:click={() => (message = "")}>
					<Icon icon="mdi:close" />
				</button>
			</div>
		{/if}

		<!-- Main table layout -->
		<div class="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6">
			<!-- Left Pane: Tooling List -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden min-h-[500px]">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">工装信息列表</h2>
						<p class="text-base-content/50 text-xs mt-0.5">登记工装基础信息、生产节拍及对应产品共用关联</p>
					</div>
					<button class="btn btn-ghost btn-sm border-base-300 border" on:click={fetchAllData}>
						<Icon icon="mdi:refresh" class="text-lg" />
						刷新
					</button>
				</div>

				<div class="overflow-x-auto">
					{#if isLoading}
						<div class="flex h-64 flex-col items-center justify-center gap-2">
							<span class="loading loading-spinner loading-md text-primary"></span>
							<span class="text-base-content/50 text-xs">正在载入工装数据...</span>
						</div>
					{:else if filteredToolings.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">暂无匹配的工装台账</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="py-3 pl-5">工装编码</th>
									<th>工装名称</th>
									<th>生产节拍</th>
									<th>关联产品数</th>
									<th class="text-center">状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody class="divide-base-200 divide-y">
								{#each filteredToolings as tooling}
									<tr
										class="cursor-pointer transition-colors hover:bg-base-200/40 {selectedTooling?.id === tooling.id ? 'bg-primary/10 hover:bg-primary/15 font-semibold' : ''}"
										on:click={() => selectTooling(tooling)}
									>
										<td class="font-mono text-xs pl-5 py-3.5 text-primary">
											{tooling.tooling_code}
										</td>
										<td>
											<div class="text-xs font-bold">{tooling.tooling_name}</div>
										</td>
										<td class="font-mono text-xs">{(tooling.takt_minutes ?? 0).toLocaleString()} 分钟</td>
										<td class="text-center font-bold text-xs">{tooling.products.length}</td>
										<td class="text-center">
											<span class="badge badge-xs font-semibold py-1.5 {tooling.status === 1 ? 'badge-success' : 'badge-ghost'}">
												{tooling.status === 1 ? '启用' : '停用'}
											</span>
										</td>
										<td class="text-center" on:click|stopPropagation>
											<div class="flex items-center justify-center gap-1">
												<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEditToolingModal(tooling)} title="修改">
													<Icon icon="mdi:pencil-outline" class="text-sm" />
												</button>
												<button class="btn btn-ghost btn-xs btn-square text-error" on:click={() => deleteTooling(tooling)} title="删除">
													<Icon icon="mdi:trash-can-outline" class="text-sm" />
												</button>
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</section>

			<!-- Right Pane: Details & Linked Products -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden flex flex-col min-h-[500px]">
				{#if selectedTooling}
					<div class="border-base-300 bg-base-200/30 border-b px-5 py-4 shrink-0 flex items-center justify-between">
						<div class="space-y-1">
							<div class="flex items-center gap-2">
								<Icon icon="mdi:tools" class="text-primary text-lg" />
								<h2 class="font-bold text-lg">{selectedTooling.tooling_name}</h2>
								<span class="badge badge-sm font-semibold {selectedTooling.status === 1 ? 'badge-success' : 'badge-ghost'}">
									{selectedTooling.status === 1 ? '启用' : '停用'}
								</span>
							</div>
							<div class="text-xs text-base-content/50 font-mono">
								工装编码: {selectedTooling.tooling_code} | 生产节拍: {(selectedTooling.takt_minutes ?? 0).toLocaleString()} 分钟/件
							</div>
						</div>
						
						<div class="flex items-center gap-2">
							<button class="btn btn-ghost btn-sm border border-base-300" on:click={() => openEditToolingModal(selectedTooling!)}>
								<Icon icon="mdi:pencil-outline" class="text-sm" />
								编辑
							</button>
						</div>
					</div>

					<!-- Remark banner -->
					{#if selectedTooling.remark}
						<div class="bg-base-200/40 px-5 py-2.5 text-xs text-base-content/75 border-b border-base-200 flex items-start gap-1">
							<Icon icon="mdi:information-outline" class="text-base text-base-content/55 mt-0.5" />
							<span>备注说明：{selectedTooling.remark}</span>
						</div>
					{/if}

					<!-- Associated Products -->
					<div class="flex-1 overflow-y-auto p-5 space-y-4">
						<h3 class="font-bold text-sm text-base-content/70 flex items-center gap-1.5">
							<Icon icon="mdi:link-variant" />
							共用/匹配的产品清单 ({selectedTooling.products.length})
						</h3>

						{#if selectedTooling.products.length === 0}
							<div class="border border-dashed border-base-300 rounded-box p-12 text-center text-xs text-base-content/40 bg-base-50/50">
								<Icon icon="mdi:link-variant-off" class="text-4xl mx-auto opacity-35 mb-2" />
								<p>此工装暂未绑定任何产品。</p>
								<p class="mt-1">通过“编辑工装”可以添加匹配产品。</p>
							</div>
						{:else}
							<div class="overflow-x-auto border border-base-300 rounded-box">
								<table class="table table-sm w-full">
									<thead class="bg-base-200/50 text-xs">
										<tr>
											<th>所属项目</th>
											<th>产品名称 / 规格型号</th>
											<th>产品物料编码</th>
										</tr>
									</thead>
									<tbody>
										{#each selectedTooling.products as prod}
											<tr class="hover:bg-base-200/25 transition">
												<td>
													<div class="text-xs font-semibold">{prod.project_name || '-'}</div>
												</td>
												<td>
													<div class="font-bold text-xs">{prod.product_name}</div>
												</td>
												<td>
													<span class="font-mono text-xs text-primary">{prod.material_code}</span>
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
					</div>
				{:else}
					<div class="flex-1 flex flex-col items-center justify-center text-base-content/40 p-8 text-center">
						<Icon icon="mdi:tools-off" class="text-4xl opacity-30 mb-2" />
						<p class="text-sm">请从左侧列表中选择一个工装</p>
						<p class="text-[11px] opacity-75 mt-1">以查看其生产节拍及共用的项目产品范围</p>
					</div>
				{/if}
			</section>
		</div>
	</main>
</div>

<!-- Tooling Create/Edit Modal -->
{#if isToolingModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-2xl">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:tools" class="text-primary" />
				{toolingModalMode === 'create' ? '新增工装档案' : '修改工装档案'}
			</h3>
			<p class="py-1 text-xs text-base-content/55">
				录入工装资产的基础信息、生产节拍，并指定可共用该工装的产品范围。
			</p>

			<div class="space-y-4 py-4">
				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="tooling-code">
							<span class="label-text text-xs font-bold">工装唯一编码 <span class="text-error">*</span></span>
						</label>
						<input
							id="tooling-code"
							type="text"
							class="input input-bordered input-sm font-mono"
							placeholder="如 TL-C390-01"
							bind:value={toolingForm.tooling_code}
							disabled={toolingModalMode === 'edit'}
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="tooling-name">
							<span class="label-text text-xs font-bold">工装名称 <span class="text-error">*</span></span>
						</label>
						<input
							id="tooling-name"
							type="text"
							class="input input-bordered input-sm"
							placeholder="如 门槛加强梁弯曲模"
							bind:value={toolingForm.tooling_name}
						/>
					</div>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="takt-minutes">
							<span class="label-text text-xs font-bold">生产节拍 (分钟/件)</span>
						</label>
						<input
							id="takt-minutes"
							type="number"
							min="0"
							step="0.01"
							class="input input-bordered input-sm font-mono text-right"
							bind:value={toolingForm.takt_minutes}
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="tooling-status">
							<span class="label-text text-xs font-bold">状态</span>
						</label>
						<select id="tooling-status" class="select select-bordered select-sm w-full" bind:value={toolingForm.status}>
							<option value={1}>启用 (Active)</option>
							<option value={2}>停用 (Inactive)</option>
						</select>
					</div>
				</div>

				<!-- Many-to-Many products relation checkbox list -->
				<div class="form-control">
					<div class="label py-1">
						<span class="label-text text-xs font-bold">关联/共用此工装的产品清单</span>
						<span class="label-text-alt text-[11px] text-base-content/45">
							已选 {selectedProductCount} / {productOptions.length}
						</span>
					</div>
					{#if productOptions.length === 0}
						<div class="text-xs text-base-content/40 bg-base-200/40 border border-dashed rounded-lg p-6 text-center">
							系统内暂无产品可供绑定，请先去“项目资料”录入产品。
						</div>
					{:else}
						<div class="rounded-lg border border-base-200 bg-base-200/20 p-2">
							<div class="max-h-[240px] space-y-2 overflow-y-auto">
								{#each groupedProductOptions as group}
									<details class="rounded-md border border-base-300 bg-base-100/80" open>
										<summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-xs">
											<span class="flex min-w-0 items-center gap-2">
												<Icon icon="mdi:folder-outline" class="shrink-0 text-base text-primary/70" />
												<span class="min-w-0 truncate font-bold">{group.project_name}</span>
												<span class="min-w-0 truncate text-base-content/45">{group.customer_name}</span>
											</span>
											<span class="shrink-0 text-[11px] text-base-content/50">
												已选 {group.selectedCount} / {group.products.length}
											</span>
										</summary>
										<div class="space-y-1 border-t border-base-200 p-2">
											{#each group.products as prod}
												{@const isSelected = toolingForm.product_ids.includes(prod.id)}
												<label class="flex cursor-pointer items-center gap-2.5 rounded-md border p-2 text-xs transition hover:bg-base-200/60 {isSelected ? 'border-primary/20 bg-primary/5 font-semibold' : 'border-transparent'}">
													<input
														type="checkbox"
														class="checkbox checkbox-xs checkbox-primary"
														checked={isSelected}
														on:change={(event) => setProductSelection(prod.id, event.currentTarget.checked)}
													/>
													<span class="flex min-w-0 flex-1 items-center justify-between gap-2">
														<span class="min-w-0 truncate">{prod.product_name}</span>
														<span class="font-mono text-[10px] text-base-content/45">{prod.material_code}</span>
													</span>
												</label>
											{/each}
										</div>
									</details>
								{/each}
							</div>
						</div>
					{/if}
				</div>

				<div class="form-control">
					<label class="label py-1" for="tooling-remark">
						<span class="label-text text-xs">备注信息</span>
					</label>
					<textarea
						id="tooling-remark"
						class="textarea textarea-bordered textarea-xs min-h-[50px]"
						placeholder="填写备注，如品牌、采购批次、维护要求等..."
						bind:value={toolingForm.remark}
					></textarea>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isToolingModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitTooling}>保存提交</button>
			</div>
		</div>
	</div>
{/if}
