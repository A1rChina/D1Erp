<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type Equipment = {
		id: number;
		equipment_code: string;
		asset_code: string;
		equipment_no: string;
		asset_subclass: string;
		equipment_name: string;
		model: string | null;
		brand_model: string;
		capacity: string | null;
		status: number; // 1-正常, 2-检修中, 3-停机
		remark: string | null;
		created_at: string;
		updated_at: string;
	};

	type EquipmentForm = {
		id: number;
		asset_code: string;
		equipment_no: string;
		asset_subclass: string;
		equipment_name: string;
		brand_model: string;
		status: number;
		remark: string;
	};

	let equipments: Equipment[] = [];
	let filteredEquipments: Equipment[] = [];
	let selectedEquipment: Equipment | null = null;

	let search = "";
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isLoading = true;

	let isEquipmentModalOpen = false;
	let equipmentModalMode: "create" | "edit" = "create";
	let equipmentForm: EquipmentForm = createBlankForm();

	$: {
		const searchNormalized = search.trim().toLowerCase();
		filteredEquipments = searchNormalized
			? equipments.filter((eq) =>
					[
						eq.asset_code,
						eq.equipment_no,
						eq.asset_subclass,
						eq.equipment_name,
						eq.brand_model,
						eq.remark || "",
					].some((value) => value.toLowerCase().includes(searchNormalized))
				)
			: equipments;
	}

	$: totalCount = equipments.length;
	$: runningCount = equipments.filter((eq) => eq.status === 1).length;
	$: maintenanceCount = equipments.filter((eq) => eq.status === 2).length;
	$: downtimeCount = equipments.filter((eq) => eq.status === 3).length;

	onMount(async () => {
		await fetchEquipments();
		if (equipments.length > 0) {
			selectEquipment(equipments[0]);
		}
	});

	function createBlankForm(): EquipmentForm {
		return {
			id: 0,
			asset_code: "",
			equipment_no: "",
			asset_subclass: "数控车床",
			equipment_name: "",
			brand_model: "",
			status: 1,
			remark: "",
		};
	}

	function normalizeEquipment(eq: Equipment): Equipment {
		return {
			...eq,
			asset_code: eq.asset_code || eq.equipment_code,
			equipment_no: eq.equipment_no || eq.equipment_code,
			asset_subclass: eq.asset_subclass || eq.capacity || "",
			brand_model: eq.brand_model || eq.model || "",
		};
	}

	async function fetchEquipments() {
		isLoading = true;
		try {
			const res = await fetch("/api/equipment-management");
			const json = (await res.json()) as { success: boolean; data?: Equipment[]; error?: string };
			if (res.ok && json.success) {
				equipments = (json.data || []).map(normalizeEquipment);
				if (selectedEquipment) {
					selectedEquipment = equipments.find((eq) => eq.id === selectedEquipment?.id) || selectedEquipment;
				}
			} else {
				showToast(json.error || "获取设备列表失败", "error");
			}
		} catch (err) {
			showToast("获取设备列表失败", "error");
		} finally {
			isLoading = false;
		}
	}

	function selectEquipment(eq: Equipment) {
		selectedEquipment = eq;
	}

	function showToast(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4000);
	}

	function statusLabel(status: number) {
		if (status === 1) return "正常";
		if (status === 2) return "检修中";
		return "停机";
	}

	function openCreateEquipmentModal() {
		equipmentModalMode = "create";
		equipmentForm = createBlankForm();
		isEquipmentModalOpen = true;
	}

	function openEditEquipmentModal(eq: Equipment) {
		equipmentModalMode = "edit";
		equipmentForm = {
			id: eq.id,
			asset_code: eq.asset_code,
			equipment_no: eq.equipment_no,
			asset_subclass: eq.asset_subclass,
			equipment_name: eq.equipment_name,
			brand_model: eq.brand_model,
			status: eq.status,
			remark: eq.remark || "",
		};
		isEquipmentModalOpen = true;
	}

	async function submitEquipment() {
		if (!equipmentForm.asset_code || !equipmentForm.equipment_no || !equipmentForm.equipment_name) {
			showToast("请填写资产编号、设备号和名称", "error");
			return;
		}

		try {
			const action = equipmentModalMode === "create" ? "create_equipment" : "update_equipment";
			const res = await fetch("/api/equipment-management", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action, ...equipmentForm }),
			});

			const json = (await res.json()) as { success: boolean; data?: Equipment; error?: string };
			if (res.ok && json.success) {
				isEquipmentModalOpen = false;
				showToast(equipmentModalMode === "create" ? "设备档案已创建" : "设备档案已更新", "success");
				await fetchEquipments();

				if (equipmentModalMode === "create" && json.data) {
					selectEquipment(normalizeEquipment(json.data));
				} else if (selectedEquipment) {
					const updated = equipments.find((eq) => eq.id === selectedEquipment?.id);
					if (updated) selectedEquipment = updated;
				}
			} else {
				showToast(json.error || "保存失败", "error");
			}
		} catch (err) {
			showToast("请求出错，请重试", "error");
		}
	}

	async function deleteEquipment(eq: Equipment) {
		if (!confirm(`确定要删除设备 ${eq.equipment_name} (${eq.asset_code}) 吗？`)) return;

		try {
			const res = await fetch("/api/equipment-management", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "delete_equipment", id: eq.id }),
			});
			if (res.ok) {
				showToast("设备已删除", "success");
				await fetchEquipments();
				if (selectedEquipment?.id === eq.id) {
					selectedEquipment = equipments.length > 0 ? equipments[0] : null;
				}
			} else {
				showToast("删除失败", "error");
			}
		} catch (err) {
			showToast("请求出错", "error");
		}
	}

	async function updateEquipmentStatus(eqId: number, nextStatus: number) {
		const eq = equipments.find((item) => item.id === eqId);
		if (!eq) return;

		try {
			const res = await fetch("/api/equipment-management", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "update_equipment",
					id: eq.id,
					asset_code: eq.asset_code,
					equipment_no: eq.equipment_no,
					asset_subclass: eq.asset_subclass,
					equipment_name: eq.equipment_name,
					brand_model: eq.brand_model,
					remark: eq.remark || "",
					status: nextStatus,
				}),
			});

			if (res.ok) {
				showToast("设备状态已更新", "success");
				await fetchEquipments();
				const updated = equipments.find((item) => item.id === eqId);
				if (updated) selectedEquipment = updated;
			} else {
				showToast("状态更新失败", "error");
			}
		} catch (err) {
			showToast("请求出错", "error");
		}
	}
</script>

<svelte:head>
	<title>设备管理 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>基础资料</li>
						<li>设备管理</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:robot-industrial-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">设备档案台账</h1>
						<p class="text-base-content/65 mt-1 text-sm">按资产编号、设备号、资产子类、名称与品牌型号维护生产设备主数据。</p>
					</div>
				</div>
			</div>

			<div class="flex w-full max-w-lg flex-col gap-3 sm:flex-row">
				<label class="input input-bordered flex flex-1 items-center gap-2">
					<Icon icon="mdi:magnify" class="text-base-content/45 text-lg" />
					<input class="grow" type="search" placeholder="搜索资产编号、设备号、名称..." bind:value={search} />
				</label>
				<button class="btn btn-primary" on:click={openCreateEquipmentModal}>
					<Icon icon="mdi:plus" class="text-lg" />
					新增设备
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:robot-industrial" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">设备总台数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:check-circle-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">正常运行</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{runningCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:tools" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">检修/保养中</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{maintenanceCount}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-error">
						<Icon icon="mdi:power-off" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">异常停机</div>
					<div class="stat-value mt-1 text-2xl font-black text-error">{downtimeCount}</div>
				</div>
			</div>
		</section>

		{#if message}
			<div class="alert flex items-center justify-between py-3 text-sm shadow-sm {messageType === 'success' ? 'alert-success' : messageType === 'error' ? 'alert-error' : 'alert-info'}">
				<div class="flex items-center gap-2">
					<Icon icon={messageType === 'success' ? 'mdi:check-circle' : messageType === 'error' ? 'mdi:alert-circle' : 'mdi:information'} class="text-lg" />
					<span>{message}</span>
				</div>
				<button class="btn btn-ghost btn-xs btn-square" on:click={() => (message = "")}>
					<Icon icon="mdi:close" />
				</button>
			</div>
		{/if}

		<div class="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.75fr]">
			<section class="card border-base-300 bg-base-100 min-h-[500px] overflow-hidden border shadow-sm">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">设备档案库</h2>
						<p class="text-base-content/50 mt-0.5 text-xs">按固定资产口径维护设备主数据</p>
					</div>
					<button class="btn btn-ghost btn-sm border-base-300 border" on:click={fetchEquipments}>
						<Icon icon="mdi:refresh" class="text-lg" />
						刷新
					</button>
				</div>

				<div class="overflow-x-auto">
					{#if isLoading}
						<div class="flex h-64 flex-col items-center justify-center gap-2">
							<span class="loading loading-spinner loading-md text-primary"></span>
							<span class="text-base-content/50 text-xs">正在载入设备数据...</span>
						</div>
					{:else if filteredEquipments.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">暂无匹配的设备数据</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="py-3 pl-5">资产编号</th>
									<th>设备号</th>
									<th>资产子类</th>
									<th>名称</th>
									<th>品牌型号</th>
									<th class="text-center">状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody class="divide-base-200 divide-y">
								{#each filteredEquipments as eq}
									<tr
										class="cursor-pointer transition-colors hover:bg-base-200/40 {selectedEquipment?.id === eq.id ? 'bg-primary/10 hover:bg-primary/15 font-semibold' : ''}"
										on:click={() => selectEquipment(eq)}
									>
										<td class="text-primary py-3.5 pl-5 font-mono text-xs">{eq.asset_code}</td>
										<td class="font-mono text-xs font-bold">{eq.equipment_no}</td>
										<td class="text-xs">{eq.asset_subclass || "-"}</td>
										<td class="text-xs font-bold">{eq.equipment_name}</td>
										<td class="text-xs">{eq.brand_model || "-"}</td>
										<td class="text-center whitespace-nowrap">
											{#if eq.status === 1}
												<span class="badge badge-success badge-xs py-1.5 font-semibold">正常</span>
											{:else if eq.status === 2}
												<span class="badge badge-warning badge-xs py-1.5 font-semibold">检修中</span>
											{:else}
												<span class="badge badge-error badge-xs py-1.5 font-semibold">停机</span>
											{/if}
										</td>
										<td class="text-center" on:click|stopPropagation>
											<div class="flex items-center justify-center gap-1">
												<button class="btn btn-ghost btn-xs btn-square" on:click={() => openEditEquipmentModal(eq)} title="编辑">
													<Icon icon="mdi:pencil-outline" class="text-sm" />
												</button>
												<button class="btn btn-ghost btn-xs btn-square text-error" on:click={() => deleteEquipment(eq)} title="删除">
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

			<section class="card border-base-300 bg-base-100 flex min-h-[500px] flex-col overflow-hidden border shadow-sm">
				{#if selectedEquipment}
					<div class="border-base-300 bg-base-200/30 flex shrink-0 items-center justify-between border-b px-5 py-4">
						<div class="space-y-1">
							<div class="flex items-center gap-2">
								<Icon icon="mdi:robot-industrial" class="text-primary text-lg" />
								<h2 class="text-lg font-bold">{selectedEquipment.equipment_name}</h2>
								<span class="badge {selectedEquipment.status === 1 ? 'badge-success' : selectedEquipment.status === 2 ? 'badge-warning' : 'badge-error'} font-semibold">
									{statusLabel(selectedEquipment.status)}
								</span>
							</div>
							<div class="text-base-content/50 font-mono text-xs">
								{selectedEquipment.asset_code} | {selectedEquipment.equipment_no}
							</div>
						</div>

						<button class="btn btn-ghost btn-sm border-base-300 border" on:click={() => openEditEquipmentModal(selectedEquipment!)}>
							<Icon icon="mdi:pencil-outline" class="text-sm" />
							编辑
						</button>
					</div>

					<div class="flex-1 space-y-6 overflow-y-auto p-6">
						<div class="grid grid-cols-2 gap-4">
							<div class="border-base-300 bg-base-200/30 rounded-lg border p-3">
								<div class="text-base-content/50 text-[10px] font-bold uppercase">资产编号</div>
								<div class="text-base-content/90 mt-1 font-mono text-sm font-semibold">{selectedEquipment.asset_code}</div>
							</div>
							<div class="border-base-300 bg-base-200/30 rounded-lg border p-3">
								<div class="text-base-content/50 text-[10px] font-bold uppercase">设备号</div>
								<div class="text-base-content/90 mt-1 font-mono text-sm font-semibold">{selectedEquipment.equipment_no}</div>
							</div>
							<div class="border-base-300 bg-base-200/30 rounded-lg border p-3">
								<div class="text-base-content/50 text-[10px] font-bold uppercase">资产子类</div>
								<div class="text-base-content/90 mt-1 text-sm font-semibold">{selectedEquipment.asset_subclass || "未定义"}</div>
							</div>
							<div class="border-base-300 bg-base-200/30 rounded-lg border p-3">
								<div class="text-base-content/50 text-[10px] font-bold uppercase">品牌型号</div>
								<div class="text-base-content/90 mt-1 text-sm font-semibold">{selectedEquipment.brand_model || "未定义"}</div>
							</div>
						</div>

						<div class="space-y-2">
							<h3 class="text-base-content/70 text-sm font-bold">更新设备实时状态</h3>
							<div class="flex flex-wrap gap-2.5">
								<button class="btn btn-success btn-sm min-w-[100px] flex-1 text-white" disabled={selectedEquipment.status === 1} on:click={() => updateEquipmentStatus(selectedEquipment!.id, 1)}>
									<Icon icon="mdi:check-circle-outline" class="text-base" />
									设为正常
								</button>
								<button class="btn btn-warning btn-sm min-w-[100px] flex-1" disabled={selectedEquipment.status === 2} on:click={() => updateEquipmentStatus(selectedEquipment!.id, 2)}>
									<Icon icon="mdi:wrench-outline" class="text-base" />
									设为检修
								</button>
								<button class="btn btn-error btn-sm min-w-[100px] flex-1 text-white" disabled={selectedEquipment.status === 3} on:click={() => updateEquipmentStatus(selectedEquipment!.id, 3)}>
									<Icon icon="mdi:power-off" class="text-base" />
									设为停机
								</button>
							</div>
						</div>

						<div class="border-base-300 space-y-2 border-t pt-2">
							<h4 class="text-base-content/70 text-sm font-bold">备注</h4>
							<p class="border-base-200/50 bg-base-200/20 text-base-content/65 rounded-lg border p-3 text-xs leading-relaxed">
								{selectedEquipment.remark || "暂无备注说明信息。"}
							</p>
						</div>
					</div>
				{:else}
					<div class="text-base-content/40 flex flex-1 flex-col items-center justify-center p-8 text-center">
						<Icon icon="mdi:robot-off" class="mb-2 text-4xl opacity-30" />
						<p class="text-sm">请从左侧设备列表中选择一个设备</p>
					</div>
				{/if}
			</section>
		</div>
	</main>
</div>

{#if isEquipmentModalOpen}
	<div class="modal modal-open">
		<div class="modal-box max-w-2xl">
			<h3 class="flex items-center gap-2 text-lg font-bold">
				<Icon icon="mdi:robot-industrial" class="text-primary" />
				{equipmentModalMode === "create" ? "新增设备档案" : "编辑设备档案"}
			</h3>
			<p class="text-base-content/55 py-1 text-xs">设备档案按固定资产台账字段维护，后续生产计划可稳定引用资产编号与设备号。</p>

			<div class="space-y-4 py-4">
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<div class="form-control">
						<label class="label py-1" for="asset-code">
							<span class="label-text text-xs font-bold">资产编号 <span class="text-error">*</span></span>
						</label>
						<input id="asset-code" type="text" class="input input-bordered input-sm font-mono" placeholder="如 F004-4001-240701" bind:value={equipmentForm.asset_code} />
					</div>

					<div class="form-control">
						<label class="label py-1" for="equipment-no">
							<span class="label-text text-xs font-bold">设备号 <span class="text-error">*</span></span>
						</label>
						<input id="equipment-no" type="text" class="input input-bordered input-sm font-mono" placeholder="如 A-01" bind:value={equipmentForm.equipment_no} />
					</div>
				</div>

				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<div class="form-control">
						<label class="label py-1" for="asset-subclass">
							<span class="label-text text-xs font-bold">资产子类</span>
						</label>
						<input id="asset-subclass" type="text" class="input input-bordered input-sm" placeholder="如 数控车床" bind:value={equipmentForm.asset_subclass} />
					</div>

					<div class="form-control">
						<label class="label py-1" for="equipment-name">
							<span class="label-text text-xs font-bold">名称 <span class="text-error">*</span></span>
						</label>
						<input id="equipment-name" type="text" class="input input-bordered input-sm" placeholder="如 德力2.5米" bind:value={equipmentForm.equipment_name} />
					</div>
				</div>

				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<div class="form-control">
						<label class="label py-1" for="brand-model">
							<span class="label-text text-xs font-bold">品牌型号</span>
						</label>
						<input id="brand-model" type="text" class="input input-bordered input-sm" placeholder="如 SCH-250" bind:value={equipmentForm.brand_model} />
					</div>

					<div class="form-control">
						<label class="label py-1" for="eq-status">
							<span class="label-text text-xs font-bold">运行状态</span>
						</label>
						<select id="eq-status" class="select select-bordered select-sm w-full font-bold" bind:value={equipmentForm.status}>
							<option value={1}>正常</option>
							<option value={2}>检修中</option>
							<option value={3}>停机</option>
						</select>
					</div>
				</div>

				<div class="form-control">
					<label class="label py-1" for="eq-remark">
						<span class="label-text text-xs">备注</span>
					</label>
					<textarea id="eq-remark" class="textarea textarea-bordered textarea-xs min-h-[70px]" placeholder="填写供应商、点检要求或其他备注..." bind:value={equipmentForm.remark}></textarea>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-ghost btn-sm" on:click={() => (isEquipmentModalOpen = false)}>取消</button>
				<button class="btn btn-primary btn-sm" on:click={submitEquipment}>保存提交</button>
			</div>
		</div>
	</div>
{/if}
