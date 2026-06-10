<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type RawMaterial = {
		id: number;
		material_code: string;
		material_name: string;
		spec: string | null;
		unit: string;
		is_shared: 0 | 1;
		supplier_id: number | null;
		supplier_name: string | null;
		safety_stock: number;
		status: 1 | 2; // 1: 启用, 2: 停用
		remark: string | null;
		bom_count: number;
	};

	type BomEntry = {
		id: number;
		material_id: number;
		project_id: number;
		project_name: string;
		customer_name: string;
		product_name: string;
		product_material_code: string | null;
		usage_per_unit: number;
		unit: string;
		remark: string | null;
	};

	type SupplierOption = {
		id: number;
		supplier_code: string;
		supplier_name: string;
		status: number;
	};

	type ProjectOption = {
		id: number;
		project_name: string;
		customer_name: string;
	};

	// ─── State ───────────────────────────────────────────────────────────────
	let materials: RawMaterial[] = [];
	let filteredMaterials: RawMaterial[] = [];
	let selectedMaterial: RawMaterial | null = null;
	let selectedBom: BomEntry[] = [];

	let suppliers: SupplierOption[] = [];
	let projects: ProjectOption[] = [];

	let search = "";
	let showInactive = false;
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isLoading = true;
	let isBomLoading = false;

	// Material Modal
	let isMaterialModalOpen = false;
	let materialModalMode: "create" | "edit" = "create";
	let materialForm = {
		id: 0,
		material_code: "",
		material_name: "",
		spec: "",
		unit: "",
		is_shared: 0 as 0 | 1,
		supplier_id: null as number | null,
		safety_stock: 0,
		status: 1 as 1 | 2,
		remark: "",
	};

	// BOM Modal
	let isBomModalOpen = false;
	let bomModalMode: "create" | "edit" = "create";
	let bomForm = {
		id: 0,
		material_id: 0,
		project_id: null as number | null,
		product_name: "",
		product_material_code: "",
		usage_per_unit: 1.0,
		unit: "件",
		remark: "",
	};

	// ─── Computed ─────────────────────────────────────────────────────────────
	$: {
		const q = search.trim().toLowerCase();
		let base = showInactive ? materials : materials.filter((m) => m.status === 1);
		filteredMaterials = q
			? base.filter(
					(m) =>
						m.material_code.toLowerCase().includes(q) ||
						m.material_name.toLowerCase().includes(q) ||
						(m.supplier_name && m.supplier_name.toLowerCase().includes(q))
				)
			: base;
	}

	$: totalCount = materials.length;
	$: sharedCount = materials.filter((m) => m.is_shared === 1).length;
	$: dedicatedCount = materials.filter((m) => m.is_shared === 0).length;

	// ─── Lifecycle ────────────────────────────────────────────────────────────
	onMount(async () => {
		await Promise.all([fetchMaterials(), fetchSuppliers(), fetchProjects()]);
		if (materials.length > 0) {
			selectMaterial(materials[0]);
		}
	});

	// ─── API calls ────────────────────────────────────────────────────────────
	async function fetchMaterials() {
		isLoading = true;
		try {
			const res = await fetch("/api/material-master");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					materials = json.data;
				}
			}
		} catch {
			showToast("获取原材料列表失败。", "error");
		} finally {
			isLoading = false;
		}
	}

	async function selectMaterial(material: RawMaterial) {
		selectedMaterial = material;
		isBomLoading = true;
		selectedBom = [];
		try {
			const res = await fetch(`/api/material-master?material_id=${material.id}`);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					selectedBom = json.data.bom ?? [];
				}
			}
		} catch {
			showToast("获取BOM明细失败。", "error");
		} finally {
			isBomLoading = false;
		}
	}

	async function fetchSuppliers() {
		try {
			const res = await fetch("/api/supplier-master");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					suppliers = (json.data as SupplierOption[]).filter((s) => s.status === 1);
				}
			}
		} catch {
			/* silent */
		}
	}

	async function fetchProjects() {
		try {
			const res = await fetch("/api/project-master");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					projects = json.data as ProjectOption[];
				}
			}
		} catch {
			/* silent */
		}
	}

	// ─── Toast ────────────────────────────────────────────────────────────────
	function showToast(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4000);
	}

	// ─── Material Modal ───────────────────────────────────────────────────────
	function openCreateMaterialModal() {
		materialModalMode = "create";
		materialForm = {
			id: 0,
			material_code: `MAT-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
			material_name: "",
			spec: "",
			unit: "",
			is_shared: 0,
			supplier_id: null,
			safety_stock: 0,
			status: 1,
			remark: "",
		};
		isMaterialModalOpen = true;
	}

	function openEditMaterialModal(material: RawMaterial) {
		materialModalMode = "edit";
		materialForm = {
			id: material.id,
			material_code: material.material_code,
			material_name: material.material_name,
			spec: material.spec || "",
			unit: material.unit,
			is_shared: material.is_shared,
			supplier_id: material.supplier_id,
			safety_stock: material.safety_stock,
			status: material.status,
			remark: material.remark || "",
		};
		isMaterialModalOpen = true;
	}

	async function submitMaterial() {
		if (!materialForm.material_code || !materialForm.material_name || !materialForm.unit) {
			showToast("请填写所有必填字段", "error");
			return;
		}
		try {
			const action = materialModalMode === "create" ? "create_material" : "update_material";
			const res = await fetch("/api/material-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action, ...materialForm }),
			});
			const json = (await res.json()) as any;
			if (res.ok && json.success) {
				isMaterialModalOpen = false;
				showToast(materialModalMode === "create" ? "原材料创建成功！" : "原材料更新成功！", "success");
				await fetchMaterials();
				if (materialModalMode === "create" && json.data) {
					selectMaterial(json.data);
				} else if (selectedMaterial && selectedMaterial.id === materialForm.id) {
					const updated = materials.find((m) => m.id === materialForm.id);
					if (updated) selectedMaterial = updated;
				}
			} else {
				showToast(json.error || "操作失败", "error");
			}
		} catch {
			showToast("请求出错，请重试。", "error");
		}
	}

	// ─── BOM Modal ────────────────────────────────────────────────────────────
	let projectProducts: any[] = [];
	async function fetchProjectProducts(projectId: number) {
		if (!projectId) {
			projectProducts = [];
			return;
		}
		try {
			const res = await fetch(`/api/project-master?project_id=${projectId}`);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					projectProducts = (json.data.products || []).map((p: any) => ({
						...p,
						selected: false,
						usage_per_unit: 1.0,
						unit: p.unit || "件",
						remark: ""
					}));
				}
			}
		} catch {
			/* silent */
		}
	}

	$: if (bomForm.project_id) {
		fetchProjectProducts(Number(bomForm.project_id));
	} else {
		projectProducts = [];
	}

	function openCreateBomModal() {
		if (!selectedMaterial) return;
		bomModalMode = "create";
		bomForm = {
			id: 0,
			material_id: selectedMaterial.id,
			project_id: null,
			product_name: "",
			product_material_code: "",
			usage_per_unit: 1.0,
			unit: "件",
			remark: "",
		};
		projectProducts = [];
		isBomModalOpen = true;
	}

	function openEditBomModal(bom: BomEntry) {
		bomModalMode = "edit";
		bomForm = {
			id: bom.id,
			material_id: bom.material_id,
			project_id: bom.project_id,
			product_name: bom.product_name,
			product_material_code: bom.product_material_code || "",
			usage_per_unit: bom.usage_per_unit,
			unit: bom.unit,
			remark: bom.remark || "",
		};
		isBomModalOpen = true;
	}

	function onBomProjectChange() {
		bomForm.product_name = "";
		bomForm.product_material_code = "";
	}

	async function submitBom() {
		if (!bomForm.project_id) {
			showToast("请选择关联项目", "error");
			return;
		}

		try {
			let payload: any = {};
			if (bomModalMode === "create") {
				if (projectProducts.length > 0) {
					const selected = projectProducts.filter((p) => p.selected);
					if (selected.length === 0) {
						showToast("请勾选至少一个关联产品", "error");
						return;
					}
					// Validate
					for (const item of selected) {
						if (item.usage_per_unit == null || item.usage_per_unit <= 0) {
							showToast(`请输入【${item.product_name}】的有效单台用量`, "error");
							return;
						}
						if (!item.unit || !item.unit.trim()) {
							showToast(`请输入【${item.product_name}】的计量单位`, "error");
							return;
						}
					}
					payload = {
						action: "add_bom",
						material_id: bomForm.material_id,
						project_id: bomForm.project_id,
						items: selected.map((item) => ({
							product_name: item.product_name,
							product_material_code: item.material_code,
							usage_per_unit: parseFloat(item.usage_per_unit as any),
							unit: item.unit.trim(),
							remark: item.remark ? item.remark.trim() : null
						}))
					};
				} else {
					if (!bomForm.product_name || !bomForm.product_material_code || bomForm.usage_per_unit == null || !bomForm.unit) {
						showToast("请填写所有必填字段", "error");
						return;
					}
					payload = {
						action: "add_bom",
						material_id: bomForm.material_id,
						project_id: bomForm.project_id,
						product_name: bomForm.product_name,
						product_material_code: bomForm.product_material_code,
						usage_per_unit: parseFloat(bomForm.usage_per_unit as any),
						unit: bomForm.unit,
						remark: bomForm.remark || null
					};
				}
			} else {
				if (!bomForm.product_name || !bomForm.product_material_code || bomForm.usage_per_unit == null || !bomForm.unit) {
					showToast("请填写所有必填字段", "error");
					return;
				}
				payload = {
					action: "update_bom",
					id: bomForm.id,
					product_name: bomForm.product_name,
					product_material_code: bomForm.product_material_code,
					usage_per_unit: parseFloat(bomForm.usage_per_unit as any),
					unit: bomForm.unit,
					remark: bomForm.remark || null
				};
			}

			const res = await fetch("/api/material-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const json = (await res.json()) as any;
			if (res.ok && json.success) {
				isBomModalOpen = false;
				showToast(bomModalMode === "create" ? "BOM录入成功！" : "BOM更新成功！", "success");
				if (selectedMaterial) {
					await selectMaterial(selectedMaterial);
					await fetchMaterials();
				}
			} else {
				showToast(json.error || "保存失败", "error");
			}
		} catch {
			showToast("请求出错，请重试。", "error");
		}
	}

	async function deleteBom(bom: BomEntry) {
		if (!confirm(`确定要删除此BOM条目（${bom.project_name} / ${bom.product_name}）吗？`)) return;
		try {
			const res = await fetch("/api/material-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "delete_bom", id: bom.id }),
			});
			const json = await res.json() as any;
			if (res.ok && json.success) {
				showToast("BOM已删除", "success");
				if (selectedMaterial) {
					await selectMaterial(selectedMaterial);
					await fetchMaterials();
				}
			} else {
				showToast(json.error || "删除失败", "error");
			}
		} catch {
			showToast("请求出错", "error");
		}
	}
</script>

<svelte:head>
	<title>原材料档案 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Top Breadcrumbs & Title -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>基础资料</li>
						<li>原材料档案</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:layers-triple-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">原材料档案</h1>
						<p class="text-base-content/65 mt-1 text-sm">管理原材料编码、规格、共用标识、供应商及产品BOM关联。</p>
					</div>
				</div>
			</div>

			<div class="flex flex-col sm:flex-row gap-3 w-full max-w-lg">
				<label class="input input-bordered flex flex-1 items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input class="grow" type="search" placeholder="搜索型材编码、名称或供应商..." bind:value={search} />
				</label>
				<button class="btn btn-primary" on:click={openCreateMaterialModal}>
					<Icon icon="mdi:plus" class="text-lg" />
					新增型材/原材料
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">
		<!-- Summary Cards -->
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:layers-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">原材料总数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:share-variant-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">共用料数量</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{sharedCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:tag-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">专用料数量</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{dedicatedCount}</div>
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

		<!-- Main Workspace Layout (Two columns) -->
		<div class="grid grid-cols-1 lg:grid-cols-[1fr_1.4fr] gap-6">

			<!-- Left Column: Materials List -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden min-h-[500px]">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">型材 / 原材料清单</h2>
						<p class="text-base-content/50 text-xs mt-0.5">点击行可查看使用该型材的BOM关联产品</p>
					</div>
					<div class="flex items-center gap-2">
						<label class="flex items-center gap-1.5 cursor-pointer text-xs text-base-content/60">
							<input type="checkbox" class="toggle toggle-xs toggle-primary" bind:checked={showInactive} />
							显示停用
						</label>
						<button class="btn btn-ghost btn-sm border-base-300 border" on:click={fetchMaterials}>
							<Icon icon="mdi:refresh" class="text-lg" />
							刷新
						</button>
					</div>
				</div>

				<div class="overflow-x-auto">
					{#if isLoading}
						<div class="flex h-64 flex-col items-center justify-center gap-2">
							<span class="loading loading-spinner loading-md text-primary"></span>
							<span class="text-base-content/50 text-xs">正在载入原材料数据...</span>
						</div>
					{:else if filteredMaterials.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">暂无匹配的原材料档案</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="py-3 pl-5">型材物料编码</th>
									<th>型材/原材料名称</th>
									<th>供应商</th>
									<th class="text-center">共用标识</th>
									<th class="text-center">BOM数</th>
									<th class="text-center">状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody class="divide-base-200 divide-y">
								{#each filteredMaterials as material}
									<tr
										class="cursor-pointer transition-colors hover:bg-base-200/40
											{selectedMaterial?.id === material.id ? 'bg-primary/10 hover:bg-primary/15 font-semibold' : ''}
											{material.is_shared === 1 ? 'bg-warning/5' : ''}"
										on:click={() => selectMaterial(material)}
									>
										<td class="font-mono text-xs pl-5 py-3.5 text-primary">
											{material.material_code}
										</td>
										<td>
											<div class="text-xs">{material.material_name}</div>
											{#if material.spec}
												<div class="text-[10px] text-base-content/45">{material.spec}</div>
											{/if}
										</td>
										<td>
											<div class="text-xs truncate max-w-[100px]" title={material.supplier_name ?? ''}>
												{#if material.supplier_name}
													{material.supplier_name}
												{:else}
													—
												{/if}
											</div>
										</td>
										<td class="text-center">
											<span
												class="badge badge-xs font-semibold py-1.5"
												class:badge-warning={material.is_shared === 1}
												class:badge-ghost={material.is_shared === 0}
											>
												{material.is_shared === 1 ? '共用' : '专用'}
											</span>
										</td>
										<td class="text-center">
											{#if material.bom_count > 0}
												<span class="badge badge-xs badge-primary font-bold">{material.bom_count}</span>
											{:else}
												<span class="text-xs text-base-content/30">0</span>
											{/if}
										</td>
										<td class="text-center align-middle whitespace-nowrap">
											<span
												class="badge badge-xs font-semibold py-1.5"
												class:badge-success={material.status === 1}
												class:badge-ghost={material.status === 2}
											>
												{material.status === 1 ? '启用' : '停用'}
											</span>
										</td>
										<td class="text-center" on:click|stopPropagation>
											<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEditMaterialModal(material)} title="修改">
												<Icon icon="mdi:pencil-outline" class="text-sm" />
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</section>

			<!-- Right Column: Material Detail & BOM -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden flex flex-col min-h-[500px]">
				{#if selectedMaterial}
					<!-- Detail Header -->
					<div class="border-base-300 bg-base-200/30 border-b px-5 py-4 shrink-0 flex items-center justify-between">
						<div class="space-y-1">
							<div class="flex items-center gap-2 flex-wrap">
								<Icon icon="mdi:layers-triple" class="text-primary text-lg" />
								<h2 class="font-bold text-lg">{selectedMaterial.material_name}</h2>
								<span class="badge badge-sm font-semibold {selectedMaterial.is_shared === 1 ? 'badge-warning' : 'badge-ghost'}">
									{selectedMaterial.is_shared === 1 ? '共用料' : '专用料'}
								</span>
								<span class="badge badge-sm font-semibold {selectedMaterial.status === 1 ? 'badge-success' : 'badge-ghost'}">
									{selectedMaterial.status === 1 ? '启用' : '停用'}
								</span>
							</div>
							<div class="flex flex-wrap gap-3 text-xs text-base-content/55">
								<span class="font-mono bg-base-200 px-1.5 py-0.5 rounded">{selectedMaterial.material_code}</span>
								{#if selectedMaterial.spec}
									<span>规格：{selectedMaterial.spec}</span>
								{/if}
								<span>单位：{selectedMaterial.unit}</span>
								{#if selectedMaterial.safety_stock > 0}
									<span class="flex items-center gap-1 text-warning font-semibold">
										<Icon icon="mdi:shield-alert-outline" class="text-sm" />
										安全库存：{selectedMaterial.safety_stock}
									</span>
								{/if}
							</div>
							{#if selectedMaterial.supplier_name}
								<div class="text-xs text-base-content/50 flex items-center gap-1">
									<Icon icon="mdi:truck-outline" class="text-sm" />
									供应商：{selectedMaterial.supplier_name}
								</div>
							{/if}
						</div>

						<div class="flex items-center gap-2 shrink-0">
							<button class="btn btn-primary btn-sm" on:click={openCreateBomModal}>
								<Icon icon="mdi:plus" class="text-sm" />
								关联使用该型材的产品
							</button>
							<button class="btn btn-ghost btn-sm border border-base-300" on:click={() => selectedMaterial && openEditMaterialModal(selectedMaterial)}>
								<Icon icon="mdi:pencil-outline" class="text-sm" />
								编辑型材
							</button>
						</div>
					</div>

					<!-- Remark Banner -->
					{#if selectedMaterial.remark}
						<div class="bg-base-200/40 px-5 py-2.5 text-xs text-base-content/75 border-b border-base-200 flex items-start gap-1">
							<Icon icon="mdi:information-outline" class="text-base text-base-content/55 mt-0.5" />
							<span>备注：{selectedMaterial.remark}</span>
						</div>
					{/if}

					<!-- BOM Section -->
					<div class="flex-1 overflow-y-auto p-5">
						{#if isBomLoading}
							<div class="flex h-48 flex-col items-center justify-center gap-2">
								<span class="loading loading-spinner loading-md text-primary"></span>
								<span class="text-base-content/50 text-xs">正在载入BOM数据...</span>
							</div>
						{:else}
							<div class="space-y-4">
								<div class="flex items-center justify-between">
									<h3 class="font-bold text-sm text-base-content/70 flex items-center gap-1">
										<Icon icon="mdi:sitemap-outline" />
										产品BOM关联清单（{selectedBom.length}）
									</h3>
								</div>

								<!-- BOM Linkage Description Card -->
								<div class="alert alert-info shadow-sm py-3.5 flex flex-col items-start gap-2 bg-info/10 border-info/20 text-info-content">
									<div class="flex items-center gap-1.5 font-bold text-sm text-blue-900 dark:text-blue-200">
										<Icon icon="mdi:link-variant" class="text-base text-info" />
										<span>BOM 纽带定义与应用说明</span>
									</div>
									<p class="text-xs leading-relaxed text-base-content/85" style="line-height: 1.6;">
										此处的 BOM（物料清单）建立了
										<strong class="text-blue-900 dark:text-blue-200 font-bold bg-blue-100/60 dark:bg-blue-950/60 px-1 py-0.5 rounded">项目产品代码 (纽带端 B)</strong>
										与
										<strong class="text-blue-900 dark:text-blue-200 font-bold bg-blue-100/60 dark:bg-blue-950/60 px-1 py-0.5 rounded">型材物料代码 (纽带端 A)</strong>
										之间的联系纽带。
										后续在“需求中心”下推预测需求（生成生产计划）时，系统将动态依据此 BOM 比例关系，
										<strong>解析并计算出对应执行单所需型材的物料需求数量</strong>，此明细作为
										<strong class="text-blue-900 dark:text-blue-200 font-bold bg-blue-100/60 dark:bg-blue-950/60 px-1 py-0.5 rounded">缺料分析</strong>
										与
										<strong class="text-blue-900 dark:text-blue-200 font-bold bg-blue-100/60 dark:bg-blue-950/60 px-1 py-0.5 rounded">仓库到货</strong>
										催办的核心数据源。
									</p>
								</div>

								{#if selectedBom.length === 0}
									<div class="border border-dashed border-base-300 rounded-box p-8 text-center text-xs text-base-content/40 bg-base-50/50">
										<Icon icon="mdi:sitemap" class="text-4xl mx-auto opacity-35 mb-2" />
										<p>该原材料暂未关联任何产品BOM。</p>
										<button class="btn btn-primary btn-sm btn-outline mt-3" on:click={openCreateBomModal}>
											录入首个BOM关联
										</button>
									</div>
								{:else}
									<div class="overflow-x-auto border border-base-300 rounded-box bg-base-100">
										<table class="table table-sm w-full">
											<thead class="bg-base-200/50 text-xs">
												<tr>
													<th>项目名称</th>
													<th>客户</th>
													<th>产品物料编码</th>
													<th>产品名称</th>
													<th class="text-right">单台用量</th>
													<th>单位</th>
													<th>备注</th>
													<th class="text-center w-20">操作</th>
												</tr>
											</thead>
											<tbody>
												{#each selectedBom as bom}
													<tr class="hover:bg-base-200/25 transition">
														<td>
															<div class="font-bold text-xs truncate max-w-[120px]" title={bom.project_name}>
																{bom.project_name}
															</div>
														</td>
														<td>
															<div class="text-xs text-base-content/60 truncate max-w-[120px]" title={bom.customer_name}>
																{bom.customer_name}
															</div>
														</td>
														<td>
															<div class="font-mono text-xs text-primary truncate max-w-[120px]" title={bom.product_material_code || ''}>
																{bom.product_material_code || '-'}
															</div>
														</td>
														<td>
															<div class="text-xs truncate max-w-[120px]" title={bom.product_name}>
																{bom.product_name}
															</div>
														</td>
														<td class="text-right font-bold text-xs text-success">{bom.usage_per_unit}</td>
														<td>
															<span class="badge badge-outline badge-xs">{bom.unit}</span>
														</td>
														<td>
															<div class="text-xs max-w-[120px] truncate text-base-content/60" title={bom.remark ?? ''}>
																{bom.remark || '-'}
															</div>
														</td>
														<td>
															<div class="flex items-center justify-center gap-1">
																<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEditBomModal(bom)} title="修改">
																	<Icon icon="mdi:pencil-outline" class="text-sm" />
																</button>
																<button class="btn btn-ghost btn-xs btn-square text-error" on:click={() => deleteBom(bom)} title="删除">
																	<Icon icon="mdi:trash-can-outline" class="text-sm" />
																</button>
															</div>
														</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								{/if}
							</div>
						{/if}
					</div>
				{:else}
					<div class="flex-1 flex flex-col items-center justify-center text-base-content/40 p-8 text-center">
						<Icon icon="mdi:layers-search-outline" class="text-4xl opacity-30 mb-2" />
						<p class="text-sm">请从左侧列表中选择一条原材料</p>
						<p class="text-[11px] opacity-75 mt-1">以查看规格详情及关联的产品BOM信息</p>
					</div>
				{/if}
			</section>

		</div>
	</main>
</div>

<!-- Material Form Modal -->
{#if isMaterialModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-lg">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:layers-triple" class="text-primary" />
				{materialModalMode === 'create' ? '新增型材/原材料档案' : '编辑型材/原材料档案'}
			</h3>
			<p class="py-1 text-xs text-base-content/55">
				维护原材料的基础信息、规格参数、供应商及共用属性。
			</p>

			<div class="space-y-4 py-4">
				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="mat-code">
							<span class="label-text text-xs font-bold">物料编码 <span class="text-error">*</span></span>
						</label>
						<input
							id="mat-code"
							type="text"
							class="input input-bordered input-sm font-mono"
							placeholder="如 MAT-2026-0001"
							bind:value={materialForm.material_code}
							disabled={materialModalMode === 'edit'}
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="mat-name">
							<span class="label-text text-xs font-bold">原材料名称 <span class="text-error">*</span></span>
						</label>
						<input
							id="mat-name"
							type="text"
							class="input input-bordered input-sm"
							placeholder="如 铝合金外壳"
							bind:value={materialForm.material_name}
						/>
					</div>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="mat-spec">
							<span class="label-text text-xs font-bold">规格型号</span>
						</label>
						<input
							id="mat-spec"
							type="text"
							class="input input-bordered input-sm"
							placeholder="如 200×100×50mm"
							bind:value={materialForm.spec}
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="mat-unit">
							<span class="label-text text-xs font-bold">计量单位 <span class="text-error">*</span></span>
						</label>
						<input
							id="mat-unit"
							type="text"
							class="input input-bordered input-sm"
							placeholder="件 / 米 / 千克"
							bind:value={materialForm.unit}
						/>
					</div>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="mat-supplier">
							<span class="label-text text-xs font-bold">供应商</span>
						</label>
						<select id="mat-supplier" class="select select-bordered select-sm w-full" bind:value={materialForm.supplier_id}>
							<option value={null}>— 不指定 —</option>
							{#each suppliers as s}
								<option value={s.id}>{s.supplier_name}</option>
							{/each}
						</select>
					</div>

					<div class="form-control">
						<label class="label py-1" for="mat-safety">
							<span class="label-text text-xs font-bold">安全库存</span>
						</label>
						<input
							id="mat-safety"
							type="number"
							min="0"
							step="1"
							class="input input-bordered input-sm"
							placeholder="0"
							bind:value={materialForm.safety_stock}
						/>
					</div>
				</div>

				<div class="flex items-center justify-between bg-base-200/40 rounded-lg px-4 py-3">
					<div>
						<div class="text-xs font-bold">共用料标识</div>
						<div class="text-[11px] text-base-content/50 mt-0.5">共用料可跨多个项目使用，专用料仅限单一项目</div>
					</div>
					<label class="flex items-center gap-2 cursor-pointer">
						<span class="text-xs {materialForm.is_shared === 0 ? 'text-base-content/70 font-semibold' : 'text-base-content/40'}">专用</span>
						<input
							type="checkbox"
							class="toggle toggle-warning toggle-sm"
							checked={materialForm.is_shared === 1}
							on:change={(e) => (materialForm.is_shared = (e.currentTarget as HTMLInputElement).checked ? 1 : 0)}
						/>
						<span class="text-xs {materialForm.is_shared === 1 ? 'text-warning font-semibold' : 'text-base-content/40'}">共用</span>
					</label>
				</div>

				{#if materialModalMode === 'edit'}
					<div class="form-control">
						<label class="label py-1" for="mat-status">
							<span class="label-text text-xs font-bold">状态</span>
						</label>
						<select id="mat-status" class="select select-bordered select-sm w-full" bind:value={materialForm.status}>
							<option value={1}>启用 (Active)</option>
							<option value={2}>停用 (Inactive)</option>
						</select>
					</div>
				{/if}

				<div class="form-control">
					<label class="label py-1" for="mat-remark">
						<span class="label-text text-xs">备注信息</span>
					</label>
					<textarea
						id="mat-remark"
						class="textarea textarea-bordered textarea-xs min-h-[60px]"
						placeholder="填写原材料备注信息..."
						bind:value={materialForm.remark}
					></textarea>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isMaterialModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitMaterial}>保存提交</button>
			</div>
		</div>
	</div>
{/if}

<!-- BOM Form Modal -->
{#if isBomModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-lg">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:sitemap-outline" class="text-primary" />
				{bomModalMode === 'create' ? '添加BOM纽带关联' : '编辑BOM纽带关联'}
			</h3>
			<p class="py-1 text-xs text-base-content/55">
				建立产品代码与型材物料代码之间的计算纽带，录入单台定额用量。
			</p>

			<!-- parent raw material profile details info card -->
			{#if selectedMaterial}
				<div class="bg-base-200/50 rounded-lg p-3 text-xs space-y-1 mb-3 border border-base-300">
					<div class="flex justify-between items-center">
						<span class="opacity-60 text-[11px]">关联型材物料编码 (纽带端 A)：</span>
						<span class="font-mono font-bold text-warning">{selectedMaterial.material_code}</span>
					</div>
					<div class="flex justify-between items-center">
						<span class="opacity-60 text-[11px]">型材物料名称：</span>
						<span class="font-bold text-base-content/85">{selectedMaterial.material_name}</span>
					</div>
					{#if selectedMaterial.spec}
						<div class="flex justify-between items-center">
							<span class="opacity-60 text-[11px]">规格型号：</span>
							<span class="text-base-content/75">{selectedMaterial.spec}</span>
						</div>
					{/if}
				</div>
			{/if}

			<div class="space-y-4 py-3">
				<div class="form-control">
					<label class="label py-1" for="bom-project">
						<span class="label-text text-xs font-bold">关联项目 <span class="text-error">*</span></span>
					</label>
					<select
						id="bom-project"
						class="select select-bordered select-sm w-full"
						bind:value={bomForm.project_id}
						on:change={onBomProjectChange}
					>
						<option value={null}>— 请选择项目 —</option>
						{#each projects as p}
							<option value={p.id}>{p.project_name}（{p.customer_name}）</option>
						{/each}
					</select>
				</div>

				{#if bomModalMode === 'edit'}
					<!-- EDIT MODE: Single Product Edit -->
					<div class="form-control">
						<label class="label py-1" for="bom-product-name-display">
							<span class="label-text text-xs font-bold text-base-content/50">关联产品名称</span>
						</label>
						<input
							id="bom-product-name-display"
							type="text"
							class="input input-bordered input-sm bg-base-200 text-base-content/60 font-sans"
							value={bomForm.product_name}
							readonly
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="bom-product-code-display">
							<span class="label-text text-xs font-bold text-base-content/50">产品物料编码</span>
						</label>
						<input
							id="bom-product-code-display"
							type="text"
							class="input input-bordered input-sm bg-base-200 text-base-content/60 font-mono"
							value={bomForm.product_material_code}
							readonly
						/>
					</div>

					<div class="grid grid-cols-2 gap-4">
						<div class="form-control">
							<label class="label py-1" for="bom-usage">
								<span class="label-text text-xs font-bold">单台用量 <span class="text-error">*</span></span>
							</label>
							<input
								id="bom-usage"
								type="number"
								step="0.01"
								min="0.001"
								class="input input-bordered input-sm font-bold text-success"
								placeholder="如 1.0"
								bind:value={bomForm.usage_per_unit}
							/>
						</div>

						<div class="form-control">
							<label class="label py-1" for="bom-unit">
								<span class="label-text text-xs font-bold">单位 <span class="text-error">*</span></span>
							</label>
							<input
								id="bom-unit"
								type="text"
								class="input input-bordered input-sm"
								placeholder="套 / 件 / 束"
								bind:value={bomForm.unit}
							/>
						</div>
					</div>

					<div class="form-control">
						<label class="label py-1" for="bom-remark">
							<span class="label-text text-xs font-bold text-base-content/70">备注说明</span>
						</label>
						<textarea
							id="bom-remark"
							class="textarea textarea-bordered textarea-xs min-h-[50px]"
							placeholder="如有特殊工艺要求或安装位置说明，请在此注明..."
							bind:value={bomForm.remark}
						></textarea>
					</div>
				{:else}
					<!-- CREATE MODE: Multi-select Products or Manual Fallback -->
					<div class="form-control">
						<label class="label py-1" for="bom-product">
							<span class="label-text text-xs font-bold">关联产品 (支持多选) <span class="text-error">*</span></span>
						</label>
						{#if bomForm.project_id == null}
							<div class="text-xs text-base-content/40 bg-base-200 px-3 py-2 rounded">
								请先选择关联项目
							</div>
						{:else if projectProducts.length > 0}
							<!-- Multi-select list with individual inputs -->
							<div class="text-[11px] text-base-content/50 mb-2">
								💡 勾选需要关联的产品，并在展开的输入框中设置对应的单台用量、单位与备注：
							</div>
							<div class="max-h-60 overflow-y-auto border border-base-300 rounded-box divide-y divide-base-200 bg-base-50">
								{#each projectProducts as p}
									<div class="p-3 flex flex-col gap-2 transition hover:bg-base-200/40">
										<label class="flex items-center gap-3 cursor-pointer">
											<input
												type="checkbox"
												class="checkbox checkbox-primary checkbox-xs rounded"
												bind:checked={p.selected}
											/>
											<div class="flex-1 min-w-0">
												<div class="text-xs font-bold text-base-content/85 truncate">{p.product_name}</div>
												<div class="font-mono text-[10px] text-base-content/50">{p.material_code}</div>
											</div>
										</label>

										{#if p.selected}
											<div class="grid grid-cols-[1.2fr_1fr_2fr] gap-2 pl-7 pt-1 items-end">
												<div>
													<span class="text-[10px] text-base-content/60 block mb-0.5 font-semibold">单台用量</span>
													<input
														type="number"
														step="0.01"
														min="0.001"
														class="input input-bordered input-xs w-full text-success font-bold text-xs"
														placeholder="用量"
														bind:value={p.usage_per_unit}
													/>
												</div>
												<div>
													<span class="text-[10px] text-base-content/60 block mb-0.5 font-semibold">单位</span>
													<input
														type="text"
														class="input input-bordered input-xs w-full text-xs"
														placeholder="单位"
														bind:value={p.unit}
													/>
												</div>
												<div>
													<span class="text-[10px] text-base-content/60 block mb-0.5 font-semibold">备注</span>
													<input
														type="text"
														class="input input-bordered input-xs w-full text-xs"
														placeholder="选填备注"
														bind:value={p.remark}
													/>
												</div>
											</div>
										{/if}
									</div>
								{/each}
							</div>
						{:else}
							<!-- Manual Fallback Mode -->
							<div class="space-y-3">
								<div class="text-[11px] text-warning bg-warning/5 border border-warning/20 px-3 py-2 rounded">
									⚠️ 该项目下暂无产品档案，请输入单个产品信息进行关联：
								</div>
								<div class="grid grid-cols-2 gap-3">
									<div>
										<label class="label py-0.5" for="manual-product-code">
											<span class="label-text text-[10px] opacity-60">产品物料编码 *</span>
										</label>
										<input
											id="manual-product-code"
											type="text"
											class="input input-bordered input-sm w-full font-mono text-xs"
											placeholder="如 IC-CAB-028"
											bind:value={bomForm.product_material_code}
										/>
									</div>
									<div>
										<label class="label py-0.5" for="manual-product-name">
											<span class="label-text text-[10px] opacity-60">产品名称 *</span>
										</label>
										<input
											id="manual-product-name"
											type="text"
											class="input input-bordered input-sm w-full text-xs"
											placeholder="如 集成控制柜"
											bind:value={bomForm.product_name}
										/>
									</div>
								</div>

								<div class="grid grid-cols-2 gap-4">
									<div class="form-control">
										<label class="label py-1" for="manual-bom-usage">
											<span class="label-text text-xs font-bold">单台用量 <span class="text-error">*</span></span>
										</label>
										<input
											id="manual-bom-usage"
											type="number"
											step="0.01"
											min="0.001"
											class="input input-bordered input-sm font-bold text-success"
											placeholder="如 1.0"
											bind:value={bomForm.usage_per_unit}
										/>
									</div>

									<div class="form-control">
										<label class="label py-1" for="manual-bom-unit">
											<span class="label-text text-xs font-bold">单位 <span class="text-error">*</span></span>
										</label>
										<input
											id="manual-bom-unit"
											type="text"
											class="input input-bordered input-sm"
											placeholder="套 / 件 / 束"
											bind:value={bomForm.unit}
										/>
									</div>
								</div>

								<div class="form-control">
									<label class="label py-1" for="manual-bom-remark">
										<span class="label-text text-xs">备注说明</span>
									</label>
									<textarea
										id="manual-bom-remark"
										class="textarea textarea-bordered textarea-xs min-h-[50px]"
										placeholder="如有特殊工艺要求或安装位置说明，请在此注明..."
										bind:value={bomForm.remark}
									></textarea>
								</div>
							</div>
						{/if}
					</div>
				{/if}
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isBomModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitBom}>保存录入</button>
			</div>
		</div>
	</div>
{/if}
