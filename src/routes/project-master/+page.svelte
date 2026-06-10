<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type ProjectMaster = {
		id: number;
		project_code: string;
		project_name: string;
		customer_name: string;
		status: number; // 1: 活跃, 2: 已归档
		remark: string | null;
		created_at: string;
		updated_at: string;
		product_count?: number;
	};

	type ProjectProduct = {
		id: number;
		project_id: number;
		product_name: string;
		material_code: string;
		unit_usage: number;
		unit: string;
		remark: string | null;
		created_at: string;
	};

	// State variables
	let projects: ProjectMaster[] = [];
	let filteredProjects: ProjectMaster[] = [];
	let selectedProject: ProjectMaster | null = null;
	let selectedProjectProducts: ProjectProduct[] = [];

	let search = "";
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isProjectsLoading = true;
	let isProductsLoading = false;

	// Project Modal State
	let isProjectModalOpen = false;
	let projectModalMode: "create" | "edit" = "create";
	let projectForm = {
		id: 0,
		project_code: "",
		project_name: "",
		customer_name: "",
		status: 1,
		remark: "",
	};

	// Product Modal State
	let isProductModalOpen = false;
	let productModalMode: "create" | "edit" = "create";
	let productForm = {
		id: 0,
		project_id: 0,
		product_name: "",
		material_code: "",
		unit_usage: 1.0,
		unit: "件",
		remark: "",
	};

	// Computed: filtered projects
	$: {
		const searchNormalized = search.trim().toLowerCase();
		filteredProjects = searchNormalized
			? projects.filter(
					(p) =>
						p.project_code.toLowerCase().includes(searchNormalized) ||
						p.project_name.toLowerCase().includes(searchNormalized) ||
						p.customer_name.toLowerCase().includes(searchNormalized)
				)
			: projects;
	}

	// Status Stats
	$: totalProjectsCount = projects.length;
	$: activeProjectsCount = projects.filter((p) => p.status === 1).length;
	$: totalProductsCount = selectedProjectProducts.length;

	onMount(async () => {
		await fetchProjects();
		if (projects.length > 0) {
			selectProject(projects[0]);
		}
	});

	// Fetch Projects
	async function fetchProjects() {
		isProjectsLoading = true;
		try {
			const res = await fetch("/api/project-master");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					projects = json.data;
				}
			}
		} catch (err) {
			showToast("获取项目列表失败。", "error");
		} finally {
			isProjectsLoading = false;
		}
	}

	// Select Project and Fetch Products
	async function selectProject(project: ProjectMaster) {
		selectedProject = project;
		isProductsLoading = true;
		selectedProjectProducts = [];
		try {
			const res = await fetch(`/api/project-master?project_id=${project.id}`);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					selectedProjectProducts = json.data.products;
				}
			}
		} catch (err) {
			showToast("获取项目产品明细失败。", "error");
		} finally {
			isProductsLoading = false;
		}
	}

	// Show toast messages
	function showToast(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4000);
	}

	// Project Modal Operations
	function openCreateProjectModal() {
		projectModalMode = "create";
		projectForm = {
			id: 0,
			project_code: `PRJ-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`,
			project_name: "",
			customer_name: "",
			status: 1,
			remark: "",
		};
		isProjectModalOpen = true;
	}

	function openEditProjectModal(project: ProjectMaster) {
		projectModalMode = "edit";
		projectForm = {
			id: project.id,
			project_code: project.project_code,
			project_name: project.project_name,
			customer_name: project.customer_name,
			status: project.status,
			remark: project.remark || "",
		};
		isProjectModalOpen = true;
	}

	async function submitProject() {
		if (!projectForm.project_code || !projectForm.project_name || !projectForm.customer_name) {
			showToast("请填写所有必填字段", "error");
			return;
		}

		try {
			const action = projectModalMode === "create" ? "create_project" : "update_project";
			const res = await fetch("/api/project-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action, ...projectForm }),
			});

			const json = (await res.json()) as any;
			if (res.ok && json.success) {
				isProjectModalOpen = false;
				showToast(projectModalMode === "create" ? "项目创建成功！" : "项目更新成功！", "success");
				await fetchProjects();
				
				// Re-select project
				if (projectModalMode === "create" && json.data) {
					selectProject(json.data);
				} else if (selectedProject && selectedProject.id === projectForm.id) {
					// Refresh selected details
					const updatedProj = projects.find((p) => p.id === projectForm.id);
					if (updatedProj) {
						selectedProject = updatedProj;
					}
				}
			} else {
				showToast(json.error || "操作失败", "error");
			}
		} catch (err) {
			showToast("请求出错，请重试。", "error");
		}
	}

	async function archiveProject(project: ProjectMaster) {
		if (!confirm(`确定要归档项目 ${project.project_name} 吗？`)) return;

		try {
			const res = await fetch("/api/project-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "archive_project", id: project.id }),
			});
			if (res.ok) {
				showToast("项目已归档", "success");
				await fetchProjects();
				if (selectedProject?.id === project.id) {
					const updated = projects.find((p) => p.id === project.id);
					if (updated) selectedProject = updated;
				}
			} else {
				showToast("归档失败", "error");
			}
		} catch (err) {
			showToast("请求出错", "error");
		}
	}

	// Product Modal Operations
	function openCreateProductModal() {
		if (!selectedProject) return;
		productModalMode = "create";
		productForm = {
			id: 0,
			project_id: selectedProject.id,
			product_name: "",
			material_code: "",
			unit_usage: 1.0,
			unit: "件",
			remark: "",
		};
		isProductModalOpen = true;
	}

	function openEditProductModal(product: ProjectProduct) {
		productModalMode = "edit";
		productForm = {
			id: product.id,
			project_id: product.project_id,
			product_name: product.product_name,
			material_code: product.material_code,
			unit_usage: product.unit_usage,
			unit: product.unit,
			remark: product.remark || "",
		};
		isProductModalOpen = true;
	}

	async function submitProduct() {
		if (!productForm.product_name || !productForm.material_code || productForm.unit_usage == null) {
			showToast("请填写所有必填字段", "error");
			return;
		}

		try {
			const action = productModalMode === "create" ? "add_product" : "update_product";
			const res = await fetch("/api/project-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action, ...productForm }),
			});

			const json = (await res.json()) as any;
			if (res.ok && json.success) {
				isProductModalOpen = false;
				showToast(productModalMode === "create" ? "产品物料录入成功！" : "产品物料更新成功！", "success");
				if (selectedProject) {
					await selectProject(selectedProject);
					await fetchProjects(); // update project list product_count
				}
			} else {
				showToast(json.error || "保存失败", "error");
			}
		} catch (err) {
			showToast("请求出错，请重试。", "error");
		}
	}

	async function deleteProduct(product: ProjectProduct) {
		if (!confirm(`确定要删除产品物料 ${product.product_name} (${product.material_code}) 吗？`)) return;

		try {
			const res = await fetch("/api/project-master", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "delete_product", id: product.id }),
			});
			const json = await res.json() as any;
			if (res.ok && json.success) {
				showToast("产品已删除", "success");
				if (selectedProject) {
					await selectProject(selectedProject);
					await fetchProjects(); // update counts
				}
			} else {
				showToast(json.error || "删除失败", "error");
			}
		} catch (err) {
			showToast("请求出错", "error");
		}
	}
</script>

<svelte:head>
	<title>项目资料管理 | D1 Manager</title>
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
						<li>项目资料</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:briefcase-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">项目与产品档案</h1>
						<p class="text-base-content/65 mt-1 text-sm">维护业务线中客户、项目名称、项目产品、物料编码及单车用量等基础核心数据。</p>
					</div>
				</div>
			</div>
			
			<div class="flex flex-col sm:flex-row gap-3 w-full max-w-lg">
				<label class="input input-bordered flex flex-1 items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input class="grow" type="search" placeholder="搜索项目、客户或编码..." bind:value={search} />
				</label>
				<button class="btn btn-primary" on:click={openCreateProjectModal}>
					<Icon icon="mdi:plus" class="text-lg" />
					新增项目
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
						<Icon icon="mdi:briefcase-check-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">项目总数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalProjectsCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:check-circle-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">活跃项目</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{activeProjectsCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:package-variant-closed" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">当前项目产品数</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{totalProductsCount}</div>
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
		<div class="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-6">
			
			<!-- Left Column: Projects List -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden min-h-[500px]">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">项目档案库</h2>
						<p class="text-base-content/50 text-xs mt-0.5">登记和归档所有客户及关联项目信息</p>
					</div>
					<button class="btn btn-ghost btn-sm border-base-300 border" on:click={fetchProjects}>
						<Icon icon="mdi:refresh" class="text-lg" />
						刷新
					</button>
				</div>

				<div class="overflow-x-auto">
					{#if isProjectsLoading}
						<div class="flex h-64 flex-col items-center justify-center gap-2">
							<span class="loading loading-spinner loading-md text-primary"></span>
							<span class="text-base-content/50 text-xs">正在载入项目数据...</span>
						</div>
					{:else if filteredProjects.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">暂无匹配的项目档案</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="py-3 pl-5">项目编码</th>
									<th>项目名称</th>
									<th>客户名称</th>
									<th class="text-center">产品数</th>
									<th class="text-center">状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody class="divide-base-200 divide-y">
								{#each filteredProjects as project}
									<tr
										class="cursor-pointer transition-colors hover:bg-base-200/40 {selectedProject?.id === project.id ? 'bg-primary/10 hover:bg-primary/15 font-semibold' : ''}"
										on:click={() => selectProject(project)}
									>
										<td class="font-mono text-xs pl-5 py-3.5 text-primary">
											{project.project_code}
										</td>
										<td>
											<div class="text-xs">{project.project_name}</div>
										</td>
										<td>
											<div class="text-xs">{project.customer_name}</div>
										</td>
										<td class="text-center font-bold text-xs">{project.product_count || 0}</td>
										<td class="text-center align-middle whitespace-nowrap">
											<span
												class="badge badge-xs font-semibold py-1.5"
												class:badge-success={project.status === 1}
												class:badge-ghost={project.status === 2}
											>
												{project.status === 1 ? '活跃' : '已归档'}
											</span>
										</td>
										<td class="text-center" on:click|stopPropagation>
											<div class="flex items-center justify-center gap-1">
												<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEditProjectModal(project)} title="修改">
													<Icon icon="mdi:pencil-outline" class="text-sm" />
												</button>
												{#if project.status === 1}
													<button class="btn btn-ghost btn-xs btn-square text-error" on:click={() => archiveProject(project)} title="归档">
														<Icon icon="mdi:archive-arrow-down-outline" class="text-sm" />
													</button>
												{/if}
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</section>

			<!-- Right Column: Project details and product BOM -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden flex flex-col min-h-[500px]">
				{#if selectedProject}
					<div class="border-base-300 bg-base-200/30 border-b px-5 py-4 shrink-0 flex items-center justify-between">
						<div class="space-y-1">
							<div class="flex items-center gap-2">
								<Icon icon="mdi:briefcase" class="text-primary text-lg" />
								<h2 class="font-bold text-lg">{selectedProject.project_name}</h2>
								<span class="badge badge-sm font-semibold {selectedProject.status === 1 ? 'badge-success' : 'badge-ghost'}">
									{selectedProject.status === 1 ? '活跃' : '已归档'}
								</span>
							</div>
							<div class="text-xs text-base-content/50 font-mono">
								项目编码: {selectedProject.project_code} | 客户: {selectedProject.customer_name}
							</div>
						</div>
						
						<div class="flex items-center gap-2">
							{#if selectedProject.status === 1}
								<button class="btn btn-primary btn-sm" on:click={openCreateProductModal}>
									<Icon icon="mdi:plus" class="text-sm" />
									录入产品
								</button>
							{/if}
							<button class="btn btn-ghost btn-sm border border-base-300" on:click={() => selectedProject && openEditProjectModal(selectedProject)}>
								<Icon icon="mdi:pencil-outline" class="text-sm" />
								编辑项目
							</button>
						</div>
					</div>

					<!-- Project details banner -->
					{#if selectedProject.remark}
						<div class="bg-base-200/40 px-5 py-2.5 text-xs text-base-content/75 border-b border-base-200 flex items-start gap-1">
							<Icon icon="mdi:information-outline" class="text-base text-base-content/55 mt-0.5" />
							<span>备注：{selectedProject.remark}</span>
						</div>
					{/if}

					<!-- Products list / BOM mapping -->
					<div class="flex-1 overflow-y-auto p-5">
						{#if isProductsLoading}
							<div class="flex h-48 flex-col items-center justify-center gap-2">
								<span class="loading loading-spinner loading-md text-primary"></span>
								<span class="text-base-content/50 text-xs">正在调取项目产品物料明细...</span>
							</div>
						{:else}
							<div class="space-y-4">
								<div class="flex items-center justify-between">
									<h3 class="font-bold text-sm text-base-content/70 flex items-center gap-1">
										<Icon icon="mdi:package-variant" />
										项目关联产品清单 ({selectedProjectProducts.length})
									</h3>
								</div>

								{#if selectedProjectProducts.length === 0}
									<div class="border border-dashed border-base-300 rounded-box p-8 text-center text-xs text-base-content/40 bg-base-50/50">
										<Icon icon="mdi:package-variant-closed" class="text-4xl mx-auto opacity-35 mb-2" />
										<p>该项目目前暂未录入任何产品及物料。</p>
										{#if selectedProject.status === 1}
											<button class="btn btn-primary btn-sm btn-outline mt-3" on:click={openCreateProductModal}>
												立即录入首个产品
											</button>
										{/if}
									</div>
								{:else}
									<div class="overflow-x-auto border border-base-300 rounded-box">
										<table class="table table-sm w-full">
											<thead class="bg-base-200/50 text-xs">
												<tr>
													<th>产品名称 / 型号规格</th>
													<th>物料编码 (Material Code)</th>
													<th class="text-right">单车用量 (Qty/Vehicle)</th>
													<th>单位</th>
													<th>备注说明</th>
													{#if selectedProject.status === 1}
														<th class="text-center w-24">操作</th>
													{/if}
												</tr>
											</thead>
											<tbody>
												{#each selectedProjectProducts as product}
													<tr class="hover:bg-base-200/25 transition">
														<td>
															<div class="font-bold text-xs">{product.product_name}</div>
														</td>
														<td>
															<span class="font-mono text-xs text-primary">{product.material_code}</span>
														</td>
														<td class="text-right font-bold text-xs text-success">{product.unit_usage}</td>
														<td>
															<span class="badge badge-outline badge-xs">{product.unit}</span>
														</td>
														<td class="text-xs max-w-[200px] truncate text-base-content/60" title={product.remark}>
															{product.remark || '-'}
														</td>
														{#if selectedProject.status === 1}
															<td>
																<div class="flex items-center justify-center gap-1">
																	<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEditProductModal(product)} title="修改">
																		<Icon icon="mdi:pencil-outline" class="text-sm" />
																	</button>
																	<button class="btn btn-ghost btn-xs btn-square text-error" on:click={() => deleteProduct(product)} title="删除">
																		<Icon icon="mdi:trash-can-outline" class="text-sm" />
																	</button>
																</div>
															</td>
														{/if}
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
						<Icon icon="mdi:briefcase-search" class="text-4xl opacity-30 mb-2" />
						<p class="text-sm">请从左侧项目档案库中选择一个项目</p>
						<p class="text-[11px] opacity-75 mt-1">以查看并录入该项目的产品信息、物料编码及单车用量</p>
					</div>
				{/if}
			</section>

		</div>
	</main>
</div>

<!-- Project Form Modal -->
{#if isProjectModalOpen}
	<div class="modal modal-open">
		<div class="modal-box">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:briefcase" class="text-primary" />
				{projectModalMode === 'create' ? '新增项目档案' : '编辑项目档案'}
			</h3>
			<p class="py-1 text-xs text-base-content/55">
				项目是业务流程的基础单元，包含客户信息以及关联的零件或产品物料。
			</p>

			<div class="space-y-4 py-4">
				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="proj-code">
							<span class="label-text text-xs font-bold">项目唯一编码 <span class="text-error">*</span></span>
						</label>
						<input
							id="proj-code"
							type="text"
							class="input input-bordered input-sm font-mono"
							placeholder="如 PRJ-2026-001"
							bind:value={projectForm.project_code}
							disabled={projectModalMode === 'edit'}
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="proj-name">
							<span class="label-text text-xs font-bold">项目名称 <span class="text-error">*</span></span>
						</label>
						<input
							id="proj-name"
							type="text"
							class="input input-bordered input-sm"
							placeholder="如 Project-A"
							bind:value={projectForm.project_name}
						/>
					</div>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-control col-span-2">
						<label class="label py-1" for="cust-name">
							<span class="label-text text-xs font-bold">客户名称 <span class="text-error">*</span></span>
						</label>
						<input
							id="cust-name"
							type="text"
							class="input input-bordered input-sm"
							placeholder="输入所属客户全称，如 华东客户"
							bind:value={projectForm.customer_name}
						/>
					</div>
				</div>

				{#if projectModalMode === 'edit'}
					<div class="form-control">
						<label class="label py-1" for="proj-status">
							<span class="label-text text-xs font-bold">项目状态</span>
						</label>
						<select id="proj-status" class="select select-bordered select-sm w-full" bind:value={projectForm.status}>
							<option value={1}>活跃 (Active)</option>
							<option value={2}>已归档 (Archived)</option>
						</select>
					</div>
				{/if}

				<div class="form-control">
					<label class="label py-1" for="proj-remark">
						<span class="label-text text-xs">备注信息</span>
					</label>
					<textarea
						id="proj-remark"
						class="textarea textarea-bordered textarea-xs min-h-[60px]"
						placeholder="填写项目备注说明..."
						bind:value={projectForm.remark}
					></textarea>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isProjectModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitProject}>保存提交</button>
			</div>
		</div>
	</div>
{/if}

<!-- Product Form Modal (录入客户、项目下面的产品名称、产品物料编码、单车用量) -->
{#if isProductModalOpen}
	<div class="modal modal-open">
		<div class="modal-box">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:package-variant" class="text-primary" />
				{productModalMode === 'create' ? '录入产品与单车用量' : '编辑产品物料参数'}
			</h3>
			<p class="py-1 text-xs text-base-content/55">
				录入项目名下的具体产品物料、物料编码以及其在每辆车/设备上的单车用量。
			</p>

			<div class="space-y-4 py-4">
				<div class="form-control">
					<label class="label py-1" for="prod-name">
						<span class="label-text text-xs font-bold">产品名称 / 规格型号 <span class="text-error">*</span></span>
					</label>
					<input
						id="prod-name"
						type="text"
						class="input input-bordered input-sm"
						placeholder="如 集成控制柜"
						bind:value={productForm.product_name}
					/>
				</div>

				<div class="form-control">
					<label class="label py-1" for="prod-mat-code">
						<span class="label-text text-xs font-bold">产品物料编码 (Material Code) <span class="text-error">*</span></span>
					</label>
					<input
						id="prod-mat-code"
						type="text"
						class="input input-bordered input-sm font-mono"
						placeholder="如 IC-CAB-028"
						bind:value={productForm.material_code}
					/>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-control">
						<label class="label py-1" for="prod-usage">
							<span class="label-text text-xs font-bold">单车用量 <span class="text-error">*</span></span>
						</label>
						<input
							id="prod-usage"
							type="number"
							step="0.01"
							min="0.001"
							class="input input-bordered input-sm font-bold text-success"
							placeholder="如 1.0"
							bind:value={productForm.unit_usage}
						/>
					</div>

					<div class="form-control">
						<label class="label py-1" for="prod-unit">
							<span class="label-text text-xs font-bold">单位 <span class="text-error">*</span></span>
						</label>
						<input
							id="prod-unit"
							type="text"
							class="input input-bordered input-sm"
							placeholder="套 / 件 / 束"
							bind:value={productForm.unit}
						/>
					</div>
				</div>

				<div class="form-control">
					<label class="label py-1" for="prod-remark">
						<span class="label-text text-xs">备注说明</span>
					</label>
					<textarea
						id="prod-remark"
						class="textarea textarea-bordered textarea-xs min-h-[50px]"
						placeholder="录入其他需要备注的物料工艺规格、包装形式等..."
						bind:value={productForm.remark}
					></textarea>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isProductModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitProduct}>保存录入</button>
			</div>
		</div>
	</div>
{/if}
