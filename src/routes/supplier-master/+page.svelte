<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type Supplier = {
		id: number;
		supplier_code: string;
		supplier_name: string;
		contact: string | null;
		phone: string | null;
		address: string | null;
		status: number; // 1:活跃 2:停用
		remark: string | null;
		created_at: string;
		material_count?: number;
	};

	type RawMaterial = {
		id: number;
		material_code: string;
		material_name: string;
		spec: string | null;
		unit: string;
		is_shared: number;
		safety_stock: number;
		status: number;
	};

	let suppliers: Supplier[] = [];
	let filteredSuppliers: Supplier[] = [];
	let selectedSupplier: Supplier | null = null;
	let selectedMaterials: RawMaterial[] = [];

	let search = "";
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isLoading = true;
	let isMatsLoading = false;
	let showInactive = false;

	let isModalOpen = false;
	let modalMode: "create" | "edit" = "create";
	let form = {
		id: 0,
		supplier_code: "",
		supplier_name: "",
		contact: "",
		phone: "",
		address: "",
		status: 1,
		remark: ""
	};

	$: {
		const s = search.trim().toLowerCase();
		let list = showInactive ? suppliers : suppliers.filter((x) => x.status === 1);
		filteredSuppliers = s
			? list.filter(
					(x) =>
						x.supplier_code.toLowerCase().includes(s) ||
						x.supplier_name.toLowerCase().includes(s) ||
						(x.contact || "").toLowerCase().includes(s)
				)
			: list;
	}

	$: totalCount = suppliers.length;
	$: activeCount = suppliers.filter((s) => s.status === 1).length;
	$: totalMaterials = selectedMaterials.length;

	onMount(async () => {
		await fetchSuppliers();
		if (suppliers.length > 0) selectSupplier(suppliers[0]);
	});

	async function fetchSuppliers() {
		isLoading = true;
		try {
			const res = await fetch("/api/supplier-master");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) suppliers = json.data;
			}
		} catch {
			showToast("获取供应商列表失败", "error");
		} finally {
			isLoading = false;
		}
	}

	async function selectSupplier(s: Supplier) {
		selectedSupplier = s;
		isMatsLoading = true;
		selectedMaterials = [];
		try {
			const res = await fetch(`/api/supplier-master?supplier_id=${s.id}`);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) selectedMaterials = json.data.materials;
			}
		} catch {
			/* ignore */
		} finally {
			isMatsLoading = false;
		}
	}

	function openCreate() {
		modalMode = "create";
		const n = suppliers.length + 1;
		form = {
			id: 0,
			supplier_code: `SUP-${String(n).padStart(3, "0")}`,
			supplier_name: "",
			contact: "",
			phone: "",
			address: "",
			status: 1,
			remark: ""
		};
		isModalOpen = true;
	}

	function openEdit(s: Supplier) {
		modalMode = "edit";
		form = {
			id: s.id,
			supplier_code: s.supplier_code,
			supplier_name: s.supplier_name,
			contact: s.contact || "",
			phone: s.phone || "",
			address: s.address || "",
			status: s.status,
			remark: s.remark || ""
		};
		isModalOpen = true;
	}

	async function submitForm() {
		if (!form.supplier_code || !form.supplier_name) {
			showToast("供应商编码和名称为必填项", "error");
			return;
		}
		try {
			const action = modalMode === "create" ? "create_supplier" : "update_supplier";
			const res = await fetch("/api/supplier-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action, ...form })
			});
			const json = (await res.json()) as any;
			if (res.ok && json.success) {
				isModalOpen = false;
				showToast(modalMode === "create" ? "供应商创建成功！" : "供应商信息已更新！", "success");
				await fetchSuppliers();
				if (modalMode === "create" && json.data) {
					selectSupplier(json.data);
				} else if (selectedSupplier?.id === form.id) {
					const updated = suppliers.find((s) => s.id === form.id);
					if (updated) selectSupplier(updated);
				}
			} else {
				showToast(json.error || "操作失败", "error");
			}
		} catch {
			showToast("请求出错，请重试", "error");
		}
	}

	async function toggleStatus(s: Supplier) {
		const nextStatus = s.status === 1 ? 2 : 1;
		const label = nextStatus === 2 ? "停用" : "重新启用";
		if (!confirm(`确认${label}供应商「${s.supplier_name}」？`)) return;
		try {
			const res = await fetch("/api/supplier-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "toggle_status", id: s.id, status: nextStatus })
			});
			if (res.ok) {
				showToast(`供应商已${label}`, "success");
				await fetchSuppliers();
				if (selectedSupplier?.id === s.id) {
					const updated = suppliers.find((x) => x.id === s.id);
					if (updated) selectedSupplier = updated;
				}
			}
		} catch {
			showToast("操作失败", "error");
		}
	}

	function showToast(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4000);
	}
</script>

<svelte:head>
	<title>供应商档案 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Header -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>基础资料</li>
						<li>供应商档案</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:truck-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">供应商档案</h1>
						<p class="text-base-content/65 mt-1 text-sm">管理原材料供应商基础信息，维护供货关系与联系方式。</p>
					</div>
				</div>
			</div>
			<div class="flex items-center gap-3">
				<label class="input input-bordered flex items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input class="grow w-48" type="search" placeholder="搜索供应商..." bind:value={search} />
				</label>
				<button class="btn btn-primary" on:click={openCreate}>
					<Icon icon="mdi:plus" class="text-lg" />
					新增供应商
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">
		<!-- Stats -->
		<section class="grid grid-cols-2 gap-4 sm:grid-cols-3">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30"><Icon icon="mdi:domain" class="text-2xl" /></div>
					<div class="stat-title text-xs font-bold opacity-60">供应商总数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success"><Icon icon="mdi:check-circle-outline" class="text-2xl" /></div>
					<div class="stat-title text-xs font-bold opacity-60">活跃供应商</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{activeCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary"><Icon icon="mdi:package-variant-closed" class="text-2xl" /></div>
					<div class="stat-title text-xs font-bold opacity-60">当前供应商物料数</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{totalMaterials}</div>
				</div>
			</div>
		</section>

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

		<div class="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-6">
			<!-- Left: Supplier List -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden min-h-[500px]">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">供应商列表</h2>
						<p class="text-base-content/50 text-xs mt-0.5">管理所有供货商基础档案</p>
					</div>
					<label class="flex items-center gap-2 text-xs cursor-pointer">
						<input type="checkbox" class="toggle toggle-sm toggle-primary" bind:checked={showInactive} />
						<span class="text-base-content/60">含停用</span>
					</label>
				</div>
				<div class="overflow-x-auto">
					{#if isLoading}
						<div class="flex h-64 flex-col items-center justify-center gap-2">
							<span class="loading loading-spinner loading-md text-primary"></span>
							<span class="text-base-content/50 text-xs">正在载入...</span>
						</div>
					{:else if filteredSuppliers.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">暂无匹配供应商</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="py-3 pl-5">供应商编码</th>
									<th>名称</th>
									<th>联系人</th>
									<th class="text-center">物料数</th>
									<th class="text-center">状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody class="divide-base-200 divide-y">
								{#each filteredSuppliers as sup}
									<tr
										class="cursor-pointer transition-colors hover:bg-base-200/40
											{selectedSupplier?.id === sup.id ? 'bg-primary/10 hover:bg-primary/15 font-semibold' : ''}
											{sup.status === 2 ? 'opacity-50' : ''}"
										on:click={() => selectSupplier(sup)}
									>
										<td class="font-mono text-xs pl-5 py-3.5 text-primary">{sup.supplier_code}</td>
										<td class="text-xs">{sup.supplier_name}</td>
										<td class="text-xs text-base-content/60">{sup.contact || "—"}</td>
										<td class="text-center text-xs font-bold">{sup.material_count ?? 0}</td>
										<td class="text-center">
											<span class="badge badge-xs font-semibold py-1.5
												{sup.status === 1 ? 'badge-success' : 'badge-ghost'}">
												{sup.status === 1 ? "活跃" : "停用"}
											</span>
										</td>
										<td class="text-center" on:click|stopPropagation>
											<div class="flex items-center justify-center gap-1">
												<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEdit(sup)} title="编辑">
													<Icon icon="mdi:pencil-outline" class="text-sm" />
												</button>
												<button
													class="btn btn-ghost btn-xs btn-square {sup.status === 1 ? 'text-error' : 'text-success'}"
													on:click={() => toggleStatus(sup)}
													title={sup.status === 1 ? "停用" : "启用"}
												>
													<Icon icon={sup.status === 1 ? "mdi:pause-circle-outline" : "mdi:play-circle-outline"} class="text-sm" />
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

			<!-- Right: Supplier Details -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden flex flex-col min-h-[500px]">
				{#if selectedSupplier}
					<div class="border-base-300 bg-base-200/30 border-b px-5 py-4 shrink-0">
						<div class="flex items-start justify-between">
							<div class="space-y-1">
								<div class="flex items-center gap-2">
									<Icon icon="mdi:domain" class="text-primary text-lg" />
									<h2 class="font-bold text-lg">{selectedSupplier.supplier_name}</h2>
									<span class="badge badge-sm font-semibold {selectedSupplier.status === 1 ? 'badge-success' : 'badge-ghost'}">
										{selectedSupplier.status === 1 ? "活跃" : "停用"}
									</span>
								</div>
								<div class="text-xs text-base-content/50 font-mono">
									编码: {selectedSupplier.supplier_code}
								</div>
							</div>
							<button class="btn btn-ghost btn-sm border border-base-300" on:click={() => openEdit(selectedSupplier!)}>
								<Icon icon="mdi:pencil-outline" class="text-sm" />编辑
							</button>
						</div>
					</div>

					<!-- Contact Info -->
					<div class="px-5 py-4 border-b border-base-200 shrink-0">
						<h3 class="text-xs font-bold text-base-content/60 mb-3 uppercase tracking-wider">联系信息</h3>
						<div class="grid grid-cols-2 gap-3 text-sm">
							<div class="flex items-center gap-2">
								<Icon icon="mdi:account-outline" class="text-base-content/40 text-base" />
								<span class="text-xs">{selectedSupplier.contact || "—"}</span>
							</div>
							<div class="flex items-center gap-2">
								<Icon icon="mdi:phone-outline" class="text-base-content/40 text-base" />
								<span class="text-xs font-mono">{selectedSupplier.phone || "—"}</span>
							</div>
							<div class="flex items-center gap-2 col-span-2">
								<Icon icon="mdi:map-marker-outline" class="text-base-content/40 text-base shrink-0" />
								<span class="text-xs">{selectedSupplier.address || "—"}</span>
							</div>
							{#if selectedSupplier.remark}
								<div class="flex items-start gap-2 col-span-2">
									<Icon icon="mdi:information-outline" class="text-base-content/40 text-base mt-0.5 shrink-0" />
									<span class="text-xs text-base-content/60">{selectedSupplier.remark}</span>
								</div>
							{/if}
						</div>
					</div>

					<!-- Related Materials -->
					<div class="flex-1 overflow-y-auto p-5">
						<h3 class="text-xs font-bold text-base-content/60 mb-3 flex items-center gap-1 uppercase tracking-wider">
							<Icon icon="mdi:package-variant" class="text-sm" />
							供应的原材料 ({selectedMaterials.length})
						</h3>
						{#if isMatsLoading}
							<div class="flex h-24 items-center justify-center">
								<span class="loading loading-spinner loading-sm text-primary"></span>
							</div>
						{:else if selectedMaterials.length === 0}
							<div class="border border-dashed border-base-300 rounded-box p-8 text-center text-xs text-base-content/40">
								<Icon icon="mdi:package-variant-closed" class="text-3xl mx-auto opacity-25 mb-2" />
								<p>该供应商暂未关联任何原材料</p>
								<p class="mt-1 opacity-75">请在「原材料档案」中设置供应商</p>
							</div>
						{:else}
							<div class="overflow-x-auto border border-base-300 rounded-box">
								<table class="table table-sm w-full">
									<thead class="bg-base-200/50 text-xs">
										<tr>
											<th>物料编码</th>
											<th>原材料名称</th>
											<th>规格</th>
											<th class="text-center">共用</th>
											<th class="text-right">安全库存</th>
										</tr>
									</thead>
									<tbody>
										{#each selectedMaterials as mat}
											<tr class="hover:bg-base-200/25 transition">
												<td class="font-mono text-xs text-primary">{mat.material_code}</td>
												<td class="text-xs font-bold">{mat.material_name}</td>
												<td class="text-xs text-base-content/60">{mat.spec || "—"}</td>
												<td class="text-center">
													{#if mat.is_shared}
														<span class="badge badge-warning badge-xs font-bold">共用</span>
													{:else}
														<span class="badge badge-ghost badge-xs">专用</span>
													{/if}
												</td>
												<td class="text-right text-xs font-bold">{mat.safety_stock} {mat.unit}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
					</div>
				{:else}
					<div class="flex-1 flex flex-col items-center justify-center text-base-content/40 p-8 text-center">
						<Icon icon="mdi:domain" class="text-5xl opacity-20 mb-3" />
						<p class="text-sm">请从左侧选择一个供应商</p>
						<p class="text-[11px] opacity-75 mt-1">查看联系信息和供应原材料列表</p>
					</div>
				{/if}
			</section>
		</div>
	</main>
</div>

<!-- Modal -->
{#if isModalOpen}
	<div class="modal modal-open">
		<div class="modal-box">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:domain" class="text-primary" />
				{modalMode === "create" ? "新增供应商" : "编辑供应商信息"}
			</h3>
			<div class="space-y-4 py-4">
				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="sup-code">
							<span class="label-text text-xs font-bold">供应商编码 <span class="text-error">*</span></span>
						</label>
						<input id="sup-code" type="text" class="input input-bordered input-sm font-mono"
							placeholder="如 SUP-001" bind:value={form.supplier_code} disabled={modalMode === "edit"} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="sup-name">
							<span class="label-text text-xs font-bold">供应商名称 <span class="text-error">*</span></span>
						</label>
						<input id="sup-name" type="text" class="input input-bordered input-sm"
							placeholder="供应商全称" bind:value={form.supplier_name} />
					</div>
				</div>
				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="sup-contact">
							<span class="label-text text-xs">联系人</span>
						</label>
						<input id="sup-contact" type="text" class="input input-bordered input-sm"
							placeholder="姓名" bind:value={form.contact} />
					</div>
					<div class="form-control">
						<label class="label py-1" for="sup-phone">
							<span class="label-text text-xs">联系电话</span>
						</label>
						<input id="sup-phone" type="text" class="input input-bordered input-sm font-mono"
							placeholder="如 138-XXXX-XXXX" bind:value={form.phone} />
					</div>
				</div>
				<div class="form-control">
					<label class="label py-1" for="sup-address">
						<span class="label-text text-xs">地址/所在地</span>
					</label>
					<input id="sup-address" type="text" class="input input-bordered input-sm"
						placeholder="省市/城市" bind:value={form.address} />
				</div>
				{#if modalMode === "edit"}
					<div class="form-control">
						<label class="label py-1" for="sup-status">
							<span class="label-text text-xs font-bold">状态</span>
						</label>
						<select id="sup-status" class="select select-bordered select-sm w-full" bind:value={form.status}>
							<option value={1}>活跃 (Active)</option>
							<option value={2}>停用 (Inactive)</option>
						</select>
					</div>
				{/if}
				<div class="form-control">
					<label class="label py-1" for="sup-remark">
						<span class="label-text text-xs">备注</span>
					</label>
					<textarea id="sup-remark" class="textarea textarea-bordered textarea-xs min-h-[56px]"
						placeholder="供应商备注说明..." bind:value={form.remark}></textarea>
				</div>
			</div>
			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitForm}>保存提交</button>
			</div>
		</div>
	</div>
{/if}
